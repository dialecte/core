import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'

it('an older history read finishes after an undo → subscribers keep the latest availability', async () => {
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
	const releaseOlderRead = Promise.withResolvers<void>()
	onTestFinished(async function destroyProject() {
		releaseOlderRead.resolve()
		await reader.close()
		await writer.destroy()
	})
	const documentId = await writer.initEmptyDocument()
	await reader.open(name)
	const document = reader.openDocument(documentId)
	const observations: Array<{ canUndo: boolean; canRedo: boolean }> = []
	document.subscribe(function readHistory() {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ canUndo: entry.canUndo, canRedo: entry.canRedo })
	})

	const olderReadStarted = Promise.withResolvers<void>()
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let reads = 0
	store.getHistoryStatus = async function delayOlderRead(id) {
		const status = await getHistoryStatus(id)
		reads += 1
		if (reads === 1) {
			olderReadStarted.resolve()
			await releaseOlderRead.promise
		}
		return status
	}

	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await olderReadStarted.promise
	await writer.undo(documentId)
	await vi.waitFor(function newerReadNotified() {
		expect(observations).toHaveLength(1)
	})
	releaseOlderRead.resolve()
	await vi.waitFor(function olderReadNotified() {
		expect(observations).toHaveLength(2)
	})

	expect(observations).toEqual([
		{ canUndo: false, canRedo: true },
		{ canUndo: false, canRedo: true },
	])
})

it('an older history read finishes while a newer read is pending → subscribers receive updated availability', async () => {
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
	const releaseOlderRead = Promise.withResolvers<void>()
	const releaseNewerRead = Promise.withResolvers<void>()
	onTestFinished(async function destroyProject() {
		releaseOlderRead.resolve()
		releaseNewerRead.resolve()
		await reader.close()
		await writer.destroy()
	})
	const documentId = await writer.initEmptyDocument()
	await reader.open(name)
	const document = reader.openDocument(documentId)
	const observations: Array<{ canUndo: boolean; canRedo: boolean }> = []
	document.subscribe(function readHistory() {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ canUndo: entry.canUndo, canRedo: entry.canRedo })
	})

	const olderReadStarted = Promise.withResolvers<void>()
	const newerReadStarted = Promise.withResolvers<void>()
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let reads = 0
	store.getHistoryStatus = async function delayReads(id) {
		const status = await getHistoryStatus(id)
		reads += 1
		if (reads === 1) {
			olderReadStarted.resolve()
			await releaseOlderRead.promise
		} else if (reads === 2) {
			newerReadStarted.resolve()
			await releaseNewerRead.promise
		}
		return status
	}

	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await olderReadStarted.promise
	await writer.undo(documentId)
	await newerReadStarted.promise
	releaseOlderRead.resolve()
	await new Promise<void>(function allowOlderReadToFinish(resolve) {
		setTimeout(resolve, 0)
	})
	releaseNewerRead.resolve()
	await vi.waitFor(function bothReadsNotified() {
		expect(observations).toHaveLength(2)
	})

	expect(observations).toEqual([
		{ canUndo: false, canRedo: true },
		{ canUndo: false, canRedo: true },
	])
})
