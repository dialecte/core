import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'

import type { Store } from '@/store'

it('a local undo interleaved with a foreign commit → final flags describe the newer commit', async () => {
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
	const document = reader.openDocument(documentId)

	const heldUndoRead = gate.holdAnswer({ member: 'getHistoryStatus' })
	const undo = reader.undo(documentId)
	await heldUndoRead.reached

	await writerDocument.transaction(async function addSecondChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'B', attributes: [] })
	})
	await vi.waitFor(function foreignCommitApplied() {
		expect(reader.state.documents.get(documentId)).toMatchObject({
			canUndo: true,
			canRedo: false,
		})
	})

	heldUndoRead.release()
	await expect(undo).resolves.toMatchObject({ changeId: expect.any(String) })
	await vi.waitFor(function undoAnswerDidNotOverwriteForeignCommit() {
		expect(reader.state.documents.get(documentId)).toMatchObject({
			canUndo: true,
			canRedo: false,
		})
	})

	const children = await document.query.getRecordsByTagName('B')
	expect(children).toHaveLength(1)
})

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
		expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
	})
	const olderNotified = vi.fn()
	document.subscribe(olderNotified)
	releaseOlderRead.resolve()
	await vi.waitFor(function olderReadNotified() {
		expect(olderNotified).toHaveBeenCalled()
	})

	expect(observations).not.toContainEqual({ canUndo: true, canRedo: false })
	expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
})

it('an older history read finishes while a newer read is pending → subscribers receive each available snapshot', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store: Store = new InMemoryStore(name, {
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
	const observations: Array<{ terminal: boolean; canUndo: boolean; canRedo: boolean }> = []
	document.subscribe(function readHistory(terminal) {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ terminal, canUndo: entry.canUndo, canRedo: entry.canRedo })
	})

	const olderReadStarted = Promise.withResolvers<void>()
	const newerReadStarted = Promise.withResolvers<void>()
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let reads = 0
	store.getHistoryStatus = async function delayUnversionedRead(id) {
		const { canUndo, canRedo } = await getHistoryStatus(id)
		reads += 1
		if (reads === 1) {
			olderReadStarted.resolve()
			await releaseOlderRead.promise
		} else if (reads === 2) {
			newerReadStarted.resolve()
			await releaseNewerRead.promise
		}
		return { canUndo, canRedo }
	}

	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await olderReadStarted.promise
	await writer.undo(documentId)
	await newerReadStarted.promise
	const beforeOlderReadCompletion = observations.length
	releaseOlderRead.resolve()
	await vi.waitFor(function olderReadNotified() {
		expect(observations.length).toBeGreaterThan(beforeOlderReadCompletion)
	})
	expect(observations.at(-1)).toMatchObject({
		terminal: true,
		canUndo: true,
		canRedo: false,
	})
	const beforeNewerReadCompletion = observations.length
	releaseNewerRead.resolve()
	await vi.waitFor(function newerReadNotified() {
		expect(observations.length).toBeGreaterThan(beforeNewerReadCompletion)
	})
	expect(observations.at(-1)).toMatchObject({
		terminal: true,
		canUndo: false,
		canRedo: true,
	})
})

it('a custom store without versioned history → undo and redo availability still refresh', async () => {
	const name = `history-fallback-${crypto.randomUUID()}`
	const store: Store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	store.getHistoryStatus = async function withoutVersion(id) {
		const status = await getHistoryStatus(id)
		return { canUndo: status.canUndo, canRedo: status.canRedo }
	}
	const project = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'custom', store },
	}).open(name)
	onTestFinished(async function destroyProject() {
		await project.destroy()
	})
	const documentId = await project.initEmptyDocument()
	const document = project.openDocument(documentId)

	await document.transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	expect(project.state.documents.get(documentId)).toMatchObject({ canUndo: true, canRedo: false })
	await project.undo(documentId)
	expect(project.state.documents.get(documentId)).toMatchObject({ canUndo: false, canRedo: true })
})

it('an earlier request reads a newer version → its newer availability is applied', async () => {
	const name = `history-version-${crypto.randomUUID()}`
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
	const observations: Array<{ canUndo: boolean; canRedo: boolean }> = []
	const document = reader.openDocument(documentId)
	document.subscribe(function readHistory() {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	const firstRead = gate.hold({ member: 'getHistoryStatus' })
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await firstRead.reached
	await writer.undo(documentId)
	await vi.waitFor(function undoObserved() {
		expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
	})
	const lastRead = gate.hold({ member: 'getHistoryStatus' })
	await writer.redo(documentId)
	await lastRead.reached
	firstRead.release()
	await vi.waitFor(function redoObserved() {
		expect(observations.at(-1)).toEqual({ canUndo: true, canRedo: false })
	})
	lastRead.release()
})

it('an older engine request answers after its replacement → its history does not overwrite the replacement', async () => {
	const name = `history-engine-${crypto.randomUUID()}`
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
	const releaseOlder = Promise.withResolvers<void>()
	onTestFinished(async function destroyProject() {
		releaseOlder.resolve()
		await reader.close()
		await writer.destroy()
	})
	const documentId = await writer.initEmptyDocument()
	await reader.open(name)
	const observations: Array<{ canUndo: boolean; canRedo: boolean }> = []
	const document = reader.openDocument(documentId)
	document.subscribe(function readHistory() {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	const olderStarted = Promise.withResolvers<void>()
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let reads = 0
	store.getHistoryStatus = async function delayEngineAnswers(id) {
		const answer = await getHistoryStatus(id)
		reads += 1
		if (reads === 1) {
			olderStarted.resolve()
			await releaseOlder.promise
			return answer
		}
		return { ...answer, version: { ...answer.version, engineId: 'replacement-engine' } }
	}
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await olderStarted.promise
	await writer.undo(documentId)
	await vi.waitFor(function replacementObserved() {
		expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
	})
	const olderNotified = vi.fn()
	document.subscribe(olderNotified)
	releaseOlder.resolve()
	await vi.waitFor(function olderAnswerNotified() {
		expect(olderNotified).toHaveBeenCalled()
	})
	expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
})

it('a store returns to a previously seen engine → its current history is applied', async () => {
	const name = `history-engine-return-${crypto.randomUUID()}`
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
	const observations: Array<{ canUndo: boolean; canRedo: boolean }> = []
	reader.openDocument(documentId).subscribe(function readHistory() {
		const entry = reader.state.documents.get(documentId)
		if (entry) observations.push({ canUndo: entry.canUndo, canRedo: entry.canRedo })
	})
	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let reads = 0
	store.getHistoryStatus = async function changeEngines(id) {
		const answer = await getHistoryStatus(id)
		reads += 1
		return reads === 1
			? { ...answer, version: { ...answer.version, engineId: 'other-engine' } }
			: answer
	}
	await writer.openDocument(documentId).transaction(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	await vi.waitFor(function otherEngineObserved() {
		expect(observations.at(-1)).toEqual({ canUndo: true, canRedo: false })
	})
	await writer.undo(documentId)
	await vi.waitFor(function originalEngineObserved() {
		expect(observations.at(-1)).toEqual({ canUndo: false, canRedo: true })
	})
})
