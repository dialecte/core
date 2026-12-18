import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'

import type { StoreNotice } from '@/store'

it('a history read from before resync finishes while resync reads → stale availability is not applied', async () => {
	const name = `history-resync-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	let tell: (notice: StoreNotice) => void = function nobody() {}
	store.subscribe = function captureListener(listener) {
		tell = listener
		return function stopListening() {}
	}
	const gate = gateStore({ store })
	const reader = new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'custom', store: gate.store },
	})
	onTestFinished(async function destroyProject() {
		gate.releaseAll()
		await reader.close()
		await writer.destroy()
	})
	const documentId = await writer.initEmptyDocument()
	await reader.open(name)
	const observations: Array<{ terminal: boolean; canUndo: boolean; canRedo: boolean }> = []
	reader.openDocument(documentId).subscribe(function readHistory(terminal) {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ terminal, canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	const oldRead = gate.holdAnswer({ member: 'getHistoryStatus' })
	tell({
		type: 'change',
		own: false,
		message: {
			type: 'commit',
			documentId,
			timestamp: Date.now(),
			changeId: 'old-change',
			changes: { unknown: true },
		},
	})
	await oldRead.reached
	await writer.undo(documentId)
	const resyncRead = gate.holdAnswer({ member: 'getHistoryStatus' })
	tell({ type: 'resync' })
	await resyncRead.reached

	const beforeOldReadCompletion = observations.length
	oldRead.release()
	await vi.waitFor(function oldReadNotified() {
		expect(observations.length).toBeGreaterThan(beforeOldReadCompletion)
	})
	expect(observations.at(-1)).toMatchObject({
		terminal: true,
		canUndo: false,
		canRedo: false,
	})
	const beforeResyncCompletion = observations.length
	resyncRead.release()
	await vi.waitFor(function resyncNotified() {
		expect(observations.length).toBeGreaterThan(beforeResyncCompletion)
	})
	expect(observations.at(-1)).toMatchObject({
		terminal: true,
		canUndo: false,
		canRedo: true,
	})
})
