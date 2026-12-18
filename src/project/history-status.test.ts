import { Project } from './project'

import { afterEach, describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'
import { resolveTestStorage } from '@/test/test-storage'

import type { AnyDialecteConfig } from '@/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

const CONFIG = TEST_DIALECTE_CONFIG as unknown as AnyDialecteConfig

function projectName(): string {
	return `history-status-test-${crypto.randomUUID()}`
}

function openProject(name: string) {
	return new Project({ configs: { default: CONFIG }, storage: resolveTestStorage({}) }).open(name)
}

function minimalXml(): string {
	return `<Root xmlns="${CONFIG.namespaces.default.uri}"><A/></Root>`
}

async function importOne(project: Project<AnyDialecteConfig>): Promise<string> {
	const file = new File([minimalXml()], 'test.xml', { type: 'application/xml' })
	const { documentId } = await project.importFile(file)
	return documentId
}

async function commitRootChange(params: {
	project: Project<AnyDialecteConfig>
	documentId: string
}): Promise<void> {
	const { project, documentId } = params
	const doc = project.openDocument(documentId)
	await doc.transaction(async (tx) => {
		const root = await tx.getRoot()
		await tx.update(root, { attributes: { root: crypto.randomUUID() } })
	})
}

/**
 * Poll until `predicate()` is true, or a generous ceiling elapses (letting the assertion below fail
 * with a clear diagnostic instead of a silent timeout). BroadcastChannel delivery and the
 * fire-and-forget flag refresh it triggers (`refreshHistoryStatus`, never awaited by
 * `onChannelMessage` — see project.ts) are both variable-latency IPC/IO with no public "settled"
 * signal, so a flat sleep that is comfortable locally can be too short under CI load. Polling the
 * actual condition converges immediately when it's already true and only waits as long as needed
 * otherwise.
 */
async function waitUntil(params: { predicate: () => boolean; timeoutMs?: number }): Promise<void> {
	const { predicate, timeoutMs = 2000 } = params
	const deadline = Date.now() + timeoutMs
	while (!predicate() && Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 5))
	}
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('canUndo/canRedo history status', () => {
	const cleanups: Array<() => Promise<void>> = []

	afterEach(async () => {
		for (const fn of cleanups) await fn()
		cleanups.length = 0
	})

	it('fresh document → both false', async () => {
		const project = await openProject(projectName())
		cleanups.push(() => project.destroy())

		const documentId = await importOne(project)
		const entry = project.state.documents.get(documentId)

		expect(entry?.canUndo).toBe(false)
		expect(entry?.canRedo).toBe(false)
	})

	it('after a commit → canUndo true, canRedo false (synchronously, no channel echo)', async () => {
		const project = await openProject(projectName())
		cleanups.push(() => project.destroy())

		const documentId = await importOne(project)
		await commitRootChange({ project, documentId })
		// No settle(): a local commit refreshes the flags inline, not via a
		// channel round-trip.

		const entry = project.state.documents.get(documentId)
		expect(entry?.canUndo).toBe(true)
		expect(entry?.canRedo).toBe(false)
	})

	it('undo to bottom → canUndo false, canRedo true, lastUpdate bumped', async () => {
		const project = await openProject(projectName())
		cleanups.push(() => project.destroy())

		const documentId = await importOne(project)
		await commitRootChange({ project, documentId })

		const before = project.state.documents.get(documentId)?.lastUpdate
		await project.undo(documentId)

		const entry = project.state.documents.get(documentId)
		expect(entry?.canUndo).toBe(false)
		expect(entry?.canRedo).toBe(true)
		expect(entry?.lastUpdate).toBeGreaterThanOrEqual(before!)
	})

	it('redo → canUndo true, canRedo false again', async () => {
		const project = await openProject(projectName())
		cleanups.push(() => project.destroy())

		const documentId = await importOne(project)
		await commitRootChange({ project, documentId })
		await project.undo(documentId)
		await project.redo(documentId)

		const entry = project.state.documents.get(documentId)
		expect(entry?.canUndo).toBe(true)
		expect(entry?.canRedo).toBe(false)
	})

	it('commit after undo truncates the redo branch → canRedo false', async () => {
		const project = await openProject(projectName())
		cleanups.push(() => project.destroy())

		const documentId = await importOne(project)
		await commitRootChange({ project, documentId })
		await commitRootChange({ project, documentId })
		await project.undo(documentId)
		expect(project.state.documents.get(documentId)?.canRedo).toBe(true)

		await commitRootChange({ project, documentId })
		await waitUntil({ predicate: () => project.state.documents.get(documentId)?.canRedo === false })

		const entry = project.state.documents.get(documentId)
		expect(entry?.canUndo).toBe(true)
		expect(entry?.canRedo).toBe(false)
	})

	it('reopening the project restores flags from persisted history', async () => {
		const name = projectName()
		const project = await openProject(name)

		const documentId = await importOne(project)
		await commitRootChange({ project, documentId })
		await waitUntil({ predicate: () => project.state.documents.get(documentId)?.canUndo === true })
		await project.close()

		const reopened = await openProject(name)
		cleanups.push(() => reopened.destroy())

		const entry = reopened.state.documents.get(documentId)
		expect(entry?.canUndo).toBe(true)
		expect(entry?.canRedo).toBe(false)
	})

	it('a second Project instance converges via the channel', async () => {
		const name = projectName()
		const projectA = await openProject(name)
		const documentId = await importOne(projectA)

		const projectB = await openProject(name)
		cleanups.push(async () => projectB.close())
		cleanups.push(() => projectA.destroy())

		await commitRootChange({ project: projectA, documentId })
		await waitUntil({ predicate: () => projectB.state.documents.get(documentId)?.canUndo === true })

		const entryB = projectB.state.documents.get(documentId)
		expect(entryB?.lastUpdate).not.toBeNull()
		expect(entryB?.canUndo).toBe(true)
		expect(entryB?.canRedo).toBe(false)
	})

	it.each([
		{
			operation: 'commit',
			prepare: async function prepareCommit() {},
			act: commitRootChange,
			expected: { canUndo: true, canRedo: false },
		},
		{
			operation: 'undo',
			prepare: commitRootChange,
			act: async function undo(params: {
				project: Project<AnyDialecteConfig>
				documentId: string
			}) {
				await params.project.undo(params.documentId)
			},
			expected: { canUndo: false, canRedo: true },
		},
		{
			operation: 'redo',
			prepare: async function prepareRedo(params: {
				project: Project<AnyDialecteConfig>
				documentId: string
			}) {
				await commitRootChange(params)
				await params.project.undo(params.documentId)
			},
			act: async function redo(params: {
				project: Project<AnyDialecteConfig>
				documentId: string
			}) {
				await params.project.redo(params.documentId)
			},
			expected: { canUndo: true, canRedo: false },
		},
	])(
		'another Project performs $operation → its subscriber sees the refreshed history flags',
		async ({ prepare, act, expected }) => {
			const name = projectName()
			const writer = await openProject(name)
			const documentId = await importOne(writer)
			await prepare({ project: writer, documentId })

			const reader = await openProject(name)
			cleanups.push(() => reader.close())
			cleanups.push(() => writer.destroy())
			const notified = Promise.withResolvers<unknown>()
			const unsubscribe = reader.openDocument(documentId).subscribe(function readHistory(terminal) {
				if (!terminal) return
				const entry = reader.state.documents.get(documentId)
				notified.resolve({ canUndo: entry?.canUndo, canRedo: entry?.canRedo })
			})
			try {
				await act({ project: writer, documentId })

				const observed = await notified.promise
				expect(observed).toEqual(expected)
			} finally {
				unsubscribe()
			}
		},
	)
})
