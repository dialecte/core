import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'

import type { ProjectChannelMessage } from './types'
import type { Store } from '@/store'

it('a foreign commit at a known version -> no history read; immediate and terminal notifications remain', async () => {
	const name = `history-known-version-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const documentId = await writer.initEmptyDocument()
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	const store: Store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	store.subscribe = undefined
	const getHistoryStatus = store.getHistoryStatus!.bind(store)
	let historyReads = 0
	store.getHistoryStatus = async function countHistoryReads(id) {
		historyReads += 1
		return getHistoryStatus(id)
	}
	const reader = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'custom', store },
	}).open(name)
	const channel = reader.createChannel()
	onTestFinished(async function destroyProjects() {
		channel.close()
		await reader.close()
		await writer.destroy()
	})

	const document = reader.openDocument(documentId)
	const notifications: Array<{ terminal: boolean; canUndo: boolean; canRedo: boolean }> = []
	document.subscribe(function observeChange(terminal) {
		const entry = reader.state.documents.get(documentId)
		if (entry) notifications.push({ terminal, canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	const knownHistory = await store.getHistoryStatus(documentId)
	const readsBeforeKnownMessages = historyReads
	const knownVersion = knownHistory.version
	if (!knownVersion) throw new Error('the store keeps no version')
	expect(knownVersion.count).toBeGreaterThan(0)
	const olderVersion = { ...knownVersion, count: knownVersion.count - 1 }
	const readCounts: number[] = []

	for (const [index, version] of [knownVersion, olderVersion].entries()) {
		const message: ProjectChannelMessage = {
			type: 'commit',
			documentId,
			timestamp: Date.now(),
			changeId: `known-history-${index}`,
			changes: { unknown: true },
			version,
		}
		const start = notifications.length
		channel.postMessage(message)
		await vi.waitFor(function terminalNotificationReceived() {
			expect(notifications.slice(start).at(-1)?.terminal).toBe(true)
		})
		expect(notifications.slice(start)).toEqual([
			{ terminal: false, canUndo: true, canRedo: false },
			{ terminal: true, canUndo: true, canRedo: false },
		])
		readCounts.push(historyReads)
	}

	expect(readCounts).toEqual([readsBeforeKnownMessages, readsBeforeKnownMessages])
})
