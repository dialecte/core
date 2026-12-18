import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'
import { quietReports, reportedFailures } from '@/utils/tell-listener.fixtures'

import type { StoreNotice } from '@/store'

it('one resync history read fails while another waits → the failure is reported without waiting', async () => {
	const name = `history-resync-pending-${crypto.randomUUID()}`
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
	const release = Promise.withResolvers<void>()
	onTestFinished(async function destroyProject() {
		release.resolve()
		await reader.close()
		await writer.destroy()
	})
	const failedDocument = await writer.initEmptyDocument()
	const waitingDocument = await writer.initEmptyDocument()
	await reader.open(name)
	const notified = vi.fn()
	reader.openDocument(failedDocument).subscribe(notified)
	const waiting = Promise.withResolvers<void>()
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	const failure = new Error('history read refused')
	store.getHistoryStatus = async function failOrWait(documentId) {
		if (documentId === failedDocument) throw failure
		if (documentId === waitingDocument) {
			waiting.resolve()
			await release.promise
		}
		return getHistoryStatus(documentId)
	}
	const reports = quietReports()
	const channel = reader.createChannel()
	onTestFinished(function closeChannel() {
		channel.close()
	})
	const heard = vi.fn()
	channel.onmessage = function hear(event: MessageEvent<{ type: string }>) {
		if (event.data.type === 'resync') heard()
	}

	tell({ type: 'resync' })
	await waiting.promise
	await vi.waitFor(function failedDocumentNotified() {
		expect(notified).toHaveBeenCalled()
		expect(reportedFailures({ reports })).toContain(failure)
		expect(heard).toHaveBeenCalled()
	})
	release.resolve()
})
