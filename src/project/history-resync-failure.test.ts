import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'
import { quietReports, reportedFailures } from '@/utils/tell-listener.fixtures'

import type { StoreNotice } from '@/store'

it('resync finds a change but its history read fails → document subscribers still see the change', async () => {
	const name = `history-resync-failure-${crypto.randomUUID()}`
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
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	const reports = quietReports()
	const failure = new Error('history read refused')
	store.getHistoryStatus = async function refuseHistoryRead() {
		throw failure
	}

	tell({ type: 'resync' })

	await vi.waitFor(function changeAndFailureReported() {
		expect(notified).toHaveBeenCalled()
		expect(reportedFailures({ reports })).toContain(failure)
	})
	const children = await document.query.getRecordsByTagName('A')
	expect(children).toHaveLength(1)
})
