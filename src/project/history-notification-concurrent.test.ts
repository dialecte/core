import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'

import type { Store } from '@/store'

it('a newer undo is announced while the local undo read waits → the local answer is applied', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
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
	const writerDocument = writer.openDocument(documentId)
	for (const tagName of ['A', 'B', 'C'] as const) {
		await writerDocument.transaction(async function addChild(tx) {
			const root = await tx.getRoot()
			await tx.addChild(root, { tagName, attributes: [] })
		})
	}
	await reader.open(name)
	const localAnswer = gate.holdAnswer({ member: 'getHistoryStatus' })
	const undo = reader.undo(documentId)
	await localAnswer.reached
	const foreignAnswer = gate.holdAnswer({ member: 'getHistoryStatus' })
	await writer.undo(documentId)
	await foreignAnswer.reached

	localAnswer.release()
	await expect(undo).resolves.toMatchObject({ changeId: expect.any(String) })
	expect(reader.state.documents.get(documentId)).toMatchObject({ canUndo: true, canRedo: true })
	foreignAnswer.release()
})

it.each(['unversioned', 'mixed'] as const)(
	'overlapping %s history reads finish newer first → the older answer does not replace it',
	async (versions) => {
		const name = `history-notification-${crypto.randomUUID()}`
		const writer = await new Project({
			configs: { default: TEST_DIALECTE_CONFIG },
			storage: { type: 'inMemory' },
		}).open(name)
		const store: Store = new InMemoryStore(name, {
			runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
		})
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
		const notified = vi.fn()
		reader.openDocument(documentId).subscribe(notified)
		const getHistoryStatus = store.getHistoryStatus.bind(store)
		let reads = 0
		store.getHistoryStatus = async function historyWithOptionalVersion(id) {
			const read = ++reads
			const status = await getHistoryStatus(id)
			if (versions === 'mixed' && read === 1) return status
			return { canUndo: status.canUndo, canRedo: status.canRedo }
		}

		const older = gate.holdAnswer({ member: 'getHistoryStatus' })
		await writer.openDocument(documentId).transaction(async function addChild(tx) {
			const root = await tx.getRoot()
			await tx.addChild(root, { tagName: 'A', attributes: [] })
		})
		await older.reached
		const newer = gate.holdAnswer({ member: 'getHistoryStatus' })
		await writer.undo(documentId)
		await newer.reached
		newer.release()
		await vi.waitFor(function newerNotified() {
			expect(notified).toHaveBeenCalledWith(true)
			expect(reader.state.documents.get(documentId)).toMatchObject({
				canUndo: false,
				canRedo: true,
			})
		})
		const callsBeforeOlder = notified.mock.calls.length
		older.release()
		await vi.waitFor(function olderNotified() {
			expect(notified.mock.calls.length).toBeGreaterThan(callsBeforeOlder)
		})
		expect(reader.state.documents.get(documentId)).toMatchObject({
			canUndo: false,
			canRedo: true,
		})
	},
)
