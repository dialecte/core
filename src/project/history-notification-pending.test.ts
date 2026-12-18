import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'

it('a foreign change while its history read waits → subscribers see the change before availability refreshes', async () => {
	const name = `history-notification-pending-${crypto.randomUUID()}`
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
	await reader.open(name)
	const document = reader.openDocument(documentId)
	const observations: Array<{ terminal: boolean; canUndo: boolean; canRedo: boolean }> = []
	document.subscribe(function observeChange(terminal) {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ terminal, canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	const heldAnswer = gate.holdAnswer({ member: 'getHistoryStatus' })

	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await heldAnswer.reached

	expect(observations).toContainEqual({ terminal: false, canUndo: false, canRedo: false })
	const children = await document.query.getRecordsByTagName('A')
	expect(children).toHaveLength(1)
	heldAnswer.release()
	await vi.waitFor(function availabilityRefreshed() {
		expect(observations.at(-1)).toEqual({ terminal: true, canUndo: true, canRedo: false })
	})
})
