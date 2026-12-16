import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'
import { quietReports, reportedFailures } from '@/utils/tell-listener.fixtures'

it('a newer commit refresh fails while an older read waits → the successful undo flags are applied', async () => {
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
	await writerDocument.transaction(async function addFirstChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await reader.open(name)

	const reports = quietReports()
	const failure = new Error('history read refused')
	const heldAnswer = gate.holdAnswer({ member: 'getHistoryStatus' })
	const undo = reader.undo(documentId)
	await heldAnswer.reached

	store.getHistoryStatus = async function refuseHistoryRead() {
		throw failure
	}
	await writerDocument.transaction(async function addSecondChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'B', attributes: [] })
	})
	await vi.waitFor(function readFailureReported() {
		expect(reportedFailures({ reports })).toContain(failure)
	})
	heldAnswer.release()

	await expect(undo).resolves.toMatchObject({ changeId: expect.any(String) })
	expect(reader.state.documents.get(documentId)).toMatchObject({
		canUndo: false,
		canRedo: true,
	})
})
