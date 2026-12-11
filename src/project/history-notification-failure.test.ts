import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'
import { quietReports, reportedFailures } from '@/utils/tell-listener.fixtures'

it('a foreign commit whose history read fails → document subscribers still woken and the read failure reported', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	const reader = new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'custom', store },
	})
	onTestFinished(async function destroyProject() {
		await reader.close()
		await writer.destroy()
	})
	const documentId = await writer.initEmptyDocument()
	await reader.open(name)
	const document = reader.openDocument(documentId)
	const notified = vi.fn()
	document.subscribe(notified)
	const reports = quietReports()
	const failure = new Error('history read refused')
	store.getHistoryStatus = async function refuseHistoryRead() {
		throw failure
	}

	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})

	await vi.waitFor(function readFailureReported() {
		expect(reportedFailures({ reports })).toContain(failure)
	})
	expect(notified).toHaveBeenCalled()
	expect(document.state.lastUpdate).not.toBeNull()
	const children = await document.query.getRecordsByTagName('A')
	expect(children).toHaveLength(1)
})
