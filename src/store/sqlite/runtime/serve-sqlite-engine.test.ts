import { contractFile, makeDocument, makeRecord } from '../../contract/store-contract.fixtures'
import { POOL_CAPACITY } from './runtime.constants'
import {
	clientOf,
	fixtureUrl,
	holdEngineLock,
	holdPoolFile,
	isEngineLockFree,
	openMessage,
	orderFixture,
	poolState,
	startEngineWorker,
	uniqueProject,
} from './runtime.fixtures'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { rejectionKey } from '@/errors/errors.fixtures'

import type { RuntimeFixtureOrder } from './runtime.fixtures.types'

const { cleanups, engineWorker, closedPoolWithDocument } = installWorkerTestHooks()

describe('an engine worker opening its project', () => {
	it('no private file system → STORE_UNAVAILABLE, nothing created', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'no-opfs' }) })
		const controlRequestRefusalKey = await rejectionKey({
			action: control.request({ message: openMessage({ project }), expect: 'opened' }),
		})
		expect(controlRequestRefusalKey).toBe('STORE_UNAVAILABLE')
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
	})

	describe('the project’s engine lock held elsewhere', () => {
		it('taken only if free → PROJECT_OPEN_ELSEWHERE without waiting, nothing created', async () => {
			const project = uniqueProject()
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const { control } = engineWorker({ project })
			const budgetMs = 10_000
			const startedAt = performance.now()
			const controlRequestRefusalKey = await rejectionKey({
				action: control.request({
					message: openMessage({ project, budgetMs }),
					expect: 'opened',
				}),
			})
			expect(controlRequestRefusalKey).toBe('PROJECT_OPEN_ELSEWHERE')
			// a wait for the lock would last the whole budget; the worker's own start (its SQLite load) counts here too
			expect(performance.now() - startedAt).toBeLessThan(budgetMs)
			const poolStatus = await poolState({ project })
			expect(poolStatus).toEqual({ exists: false, files: 0 })
		})

		it('waited for within 300 ms → PROJECT_ENGINE_BUSY once they have passed', async () => {
			const project = uniqueProject()
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const { control } = engineWorker({ project })
			const startedAt = performance.now()
			const controlRequestRefusalKey = await rejectionKey({
				action: control.request({
					message: openMessage({ project, lock: 'wait', budgetMs: 300 }),
					expect: 'opened',
				}),
			})
			expect(controlRequestRefusalKey).toBe('PROJECT_ENGINE_BUSY')
			expect(performance.now() - startedAt).toBeGreaterThanOrEqual(290)
		})

		it('held by another engine worker → PROJECT_OPEN_ELSEWHERE; that engine goes on', async () => {
			const project = uniqueProject()
			const first = engineWorker({ project })
			await first.control.request({ message: openMessage({ project }), expect: 'opened' })
			const second = engineWorker({ project })
			const secondControlRequestRefusalKey = await rejectionKey({
				action: second.control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(secondControlRequestRefusalKey).toBe('PROJECT_OPEN_ELSEWHERE')
			const engine = await clientOf({ control: first.control, clientId: 'c-1' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([])
		})
	})

	it('a pool file another worker still holds → PROJECT_ENGINE_BUSY naming it, the pool intact; once let go, the data there', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const holder = await holdPoolFile({ project })
		cleanups.push(holder.release)
		const { control } = engineWorker({ project })
		const thrown = await control
			.request({ message: openMessage({ project, budgetMs: 600 }), expect: 'opened' })
			.catch((error: unknown) => error)
		expect(toDialecteError(thrown)).toMatchObject({
			key: 'PROJECT_ENGINE_BUSY',
			meta: { project, retriedOn: [holder.file] },
		})
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: true, files: POOL_CAPACITY })
		await holder.release()
		const next = engineWorker({ project })
		await next.control.request({ message: openMessage({ project }), expect: 'opened' })
		const engine = await clientOf({ control: next.control, clientId: 'reader' })
		const engineDocuments = await engine.getDocuments()
		expect(engineDocuments).toEqual([makeDocument()])
	})

	it.each(['', '.', '..'])(
		'a project named %j → refused PROJECT_NAME_INVALID before any file is touched, the engine lock let go',
		async (project) => {
			const started = startEngineWorker({})
			cleanups.push(started.end)
			const refused = await rejectionKey({
				action: started.control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(refused).toBe('PROJECT_NAME_INVALID')
			const lockFree = await isEngineLockFree({ project })
			expect(lockFree).toBe(true)
		},
	)

	it.each(['', '.', '..'])(
		'a project named %j, its engine lock held elsewhere → refused PROJECT_NAME_INVALID: the name is refused before the lock is asked',
		async (project) => {
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const started = startEngineWorker({})
			cleanups.push(started.end)
			const refused = await rejectionKey({
				action: started.control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(refused).toBe('PROJECT_NAME_INVALID')
		},
	)

	it('a new project where too little space is left → STORE_QUOTA_EXCEEDED, nothing created', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'small-quota' }) })
		const thrown = await control
			.request({ message: openMessage({ project }), expect: 'opened' })
			.catch((error: unknown) => error)
		expect(toDialecteError(thrown)).toMatchObject({
			key: 'STORE_QUOTA_EXCEEDED',
			meta: { project, available: 1000 },
		})
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
	})

	it('an import needing more space than is left → STORE_QUOTA_EXCEEDED, nothing registered, not applied', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'import-quota' }) })
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const engine = await clientOf({ control, clientId: 'c-1' })
		const body = Array.from(
			{ length: 15_000 },
			(_, index) => `<A aA="${'x'.repeat(100)}${index}"/>`,
		)
		const engineImportFileRefusalKey = await rejectionKey({
			action: engine.importFile({
				file: contractFile({ body: body.join('') }),
				writeId: 'w-big',
			}),
		})
		expect(engineImportFileRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
		const engineDocuments = await engine.getDocuments()
		expect(engineDocuments).toEqual([])
		const engineWriteOutcome = await engine.getWriteOutcome({ writeId: 'w-big' })
		expect(engineWriteOutcome).toBe('not-applied')
	})

	describe('the origin out of storage while it writes (the file system refuses the writes)', () => {
		/**
		 * An engine on the `disk-full` fixture, a document registered (and what `prepare` writes), then the disk filled
		 * (after some writes).
		 */
		async function engineOnFullDisk(
			params: {
				afterWrites?: number
				failing?: boolean
				prepare?: (engine: Awaited<ReturnType<typeof clientOf>>) => Promise<void>
			} = {},
		): Promise<Awaited<ReturnType<typeof clientOf>>> {
			const project = uniqueProject()
			const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'disk-full' }) })
			await control.request({ message: openMessage({ project }), expect: 'opened' })
			const engine = await clientOf({ control, clientId: 'c-1' })
			await engine.registerDocument(makeDocument())
			await params.prepare?.(engine)
			await orderDisk(
				params.failing
					? { type: 'write-fails' }
					: { type: 'disk-full', afterWrites: params.afterWrites },
			)
			return engine
		}

		/** The fixture told how its disk is; resolves once the engine worker has taken the order. */
		function orderDisk(order: RuntimeFixtureOrder): Promise<void> {
			return orderFixture({ order })
		}

		it('a commit → STORE_QUOTA_EXCEEDED, nothing of it applied', async () => {
			const engine = await engineOnFullDisk()
			const creates = Array.from({ length: 2_000 }, (_, index) => makeRecord({ id: `r${index}` }))
			const engineCommitRefusalKey = await rejectionKey({
				action: engine.commit({
					documentId: 'doc-1',
					writeId: 'w-1',
					creates,
					updates: [],
					deletes: [],
				}),
			})
			expect(engineCommitRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
			const engineRecordCount = await engine.count('doc-1')
			expect(engineRecordCount).toBe(0)
		})

		type RefusedWrite = {
			/** Written before the disk fills. */
			prepare?: (engine: Awaited<ReturnType<typeof engineOnFullDisk>>) => Promise<void>
			write: (engine: Awaited<ReturnType<typeof engineOnFullDisk>>) => Promise<unknown>
			/** What is read afterwards: nothing of the write there. */
			readAfter: (engine: Awaited<ReturnType<typeof engineOnFullDisk>>) => Promise<unknown>
			expectedAfter: unknown
		}
		const refusedWrites: Record<string, RefusedWrite> = {
			'a bulk write → STORE_QUOTA_EXCEEDED, nothing of it applied': {
				write: (engine) =>
					engine.bulkWrite('doc-1', {
						creates: Array.from({ length: 2_000 }, (_, index) => makeRecord({ id: `r${index}` })),
					}),
				readAfter: (engine) => engine.count('doc-1'),
				expectedAfter: 0,
			},
			'a document registered → STORE_QUOTA_EXCEEDED, not registered': {
				write: (engine) =>
					engine.registerDocument(
						makeDocument({ id: 'doc-2', metadata: { note: 'x'.repeat(100_000) } }),
					),
				readAfter: (engine) => engine.getDocument('doc-2'),
				expectedAfter: undefined,
			},
			'an undo → STORE_QUOTA_EXCEEDED, the history and the record as they were': {
				prepare: (engine) => editTwice({ engine }),
				write: (engine) => engine.undo({ documentId: 'doc-1', changeId: 'undo-1' }),
				readAfter: (engine) => historyAndValue({ engine }),
				expectedAfter: {
					history: expect.objectContaining({ canUndo: true, canRedo: false }),
					value: 'second',
				},
			},
			'a redo → STORE_QUOTA_EXCEEDED, the history and the record as they were': {
				prepare: async (engine) => {
					await editTwice({ engine })
					await engine.undo({ documentId: 'doc-1', changeId: 'undo-1' })
				},
				write: (engine) => engine.redo({ documentId: 'doc-1', changeId: 'redo-1' }),
				readAfter: (engine) => historyAndValue({ engine }),
				expectedAfter: {
					history: expect.objectContaining({ canUndo: true, canRedo: true }),
					value: 'first',
				},
			},
		}

		/** `r1` created with `first`, then set to `second`: two commits to step through. */
		async function editTwice(params: {
			engine: Awaited<ReturnType<typeof engineOnFullDisk>>
		}): Promise<void> {
			const { engine } = params
			function commitOf(commitParams: { writeId: string; value: string; created: boolean }) {
				const { writeId, value, created } = commitParams
				return engine.commit({
					documentId: 'doc-1',
					writeId,
					creates: created ? [makeRecord({ id: 'r1', value })] : [],
					updates: created ? [] : [makeRecord({ id: 'r1', value })],
					deletes: [],
				})
			}
			await commitOf({ writeId: 'w-first', value: 'first', created: true })
			await commitOf({ writeId: 'w-second', value: 'second', created: false })
		}

		/** The document's history and the value of `r1`. */
		async function historyAndValue(params: {
			engine: Awaited<ReturnType<typeof engineOnFullDisk>>
		}): Promise<{ history: unknown; value: string | undefined }> {
			const { engine } = params
			return {
				history: await engine.getHistoryStatus('doc-1'),
				value: (await engine.get('r1', 'doc-1'))?.value,
			}
		}

		for (const [description, { prepare, write, readAfter, expectedAfter }] of Object.entries(
			refusedWrites,
		)) {
			it(description, async () => {
				const engine = await engineOnFullDisk({ prepare })
				const writeRefusalKey = await rejectionKey({ action: write(engine) })
				expect(writeRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
				const stateAfterRefusal = await readAfter(engine)
				expect(stateAfterRefusal).toEqual(expectedAfter)
			})
		}

		it('a commit refused by the file system for another reason while room is left → its own key, STORE_COMMIT_FAILED', async () => {
			const engine = await engineOnFullDisk({ failing: true })
			const creates = Array.from({ length: 2_000 }, (_, index) => makeRecord({ id: `r${index}` }))
			const engineCommitRefusalKey = await rejectionKey({
				action: engine.commit({
					documentId: 'doc-1',
					writeId: 'w-1',
					creates,
					updates: [],
					deletes: [],
				}),
			})
			expect(engineCommitRefusalKey).toBe('STORE_COMMIT_FAILED')
		})

		it('an import, the disk filling once it has started writing → STORE_QUOTA_EXCEEDED, nothing registered', async () => {
			const engine = await engineOnFullDisk({ afterWrites: 20 })
			const body = Array.from({ length: 5_000 }, (_, index) => `<A aA="${index}"/>`).join('')
			const engineImportFileRefusalKey = await rejectionKey({
				action: engine.importFile({ file: contractFile({ body }), writeId: 'w-import' }),
			})
			expect(engineImportFileRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
			// the disk full, SQLite cannot even roll back what it began: the aftermath is read once there is room
			await orderDisk({ type: 'disk-free' })
			const engineWriteOutcome = await engine.getWriteOutcome({ writeId: 'w-import' })
			expect(engineWriteOutcome).toBe('not-applied')
			const engineDocument = await engine.getDocument('doc-1')
			expect(engineDocument).toEqual(makeDocument())
		})
	})

	it('an import whose file would fit at twice its size but not at eight times (2 MiB free, a file of ~400 KB) → STORE_QUOTA_EXCEEDED, nothing registered', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'import-quota' }) })
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const engine = await clientOf({ control, clientId: 'c-1' })
		const file = contractFile({
			body: Array.from({ length: 4_000 }, (_, index) => `<A aA="${'x'.repeat(80)}${index}"/>`).join(
				'',
			),
		})
		const freeBytes = 2 * 1024 * 1024
		expect(2 * file.size).toBeLessThan(freeBytes)
		expect(8 * file.size).toBeGreaterThan(freeBytes)
		const engineImportFileRefusalKey = await rejectionKey({
			action: engine.importFile({ file, writeId: 'w-between' }),
		})
		expect(engineImportFileRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
		const engineDocuments = await engine.getDocuments()
		expect(engineDocuments).toEqual([])
	})
})
