import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { InMemoryStore } from '@/store'
import { gateStore, TEST_DIALECTE_CONFIG } from '@/test'
import { quietReports, reportedFailures } from '@/utils/tell-listener.fixtures'

import type { Store } from '@/store'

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

it('an unrelated history read fails while undo waits → undo still returns the applied step', async () => {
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
	const channel = reader.createChannel()
	const heardChangeIds: string[] = []
	channel.onmessage = function hearCommit(
		event: MessageEvent<{ type: string; changeId?: string }>,
	) {
		if (event.data.type === 'commit' && event.data.changeId)
			heardChangeIds.push(event.data.changeId)
	}
	onTestFinished(function closeChannel() {
		channel.close()
	})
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

	const undone = await undo
	expect(undone).not.toBe(false)
	if (undone === false) throw new Error('undo applied no step')
	await vi.waitFor(function channelHeardCommit() {
		expect(heardChangeIds).toContain(undone.changeId)
	})
	expect(reader.state.documents.get(documentId)).toMatchObject({ canUndo: false, canRedo: true })
	const undoneChildren = await document.query.getRecordsByTagName('A')
	const laterChildren = await document.query.getRecordsByTagName('B')
	expect({ undone: undoneChildren.length, later: laterChildren.length }).toEqual({
		undone: 0,
		later: 1,
	})
})

it('a later unversioned history read fails while undo waits → undo availability still refreshes', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store: Store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	const getStatusWithoutVersion = store.getHistoryStatus.bind(store)
	store.getHistoryStatus = async function withoutVersion(id) {
		const status = await getStatusWithoutVersion(id)
		return { canUndo: status.canUndo, canRedo: status.canRedo }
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
	const writerDocument = writer.openDocument(documentId)
	for (const tagName of ['A', 'B', 'C'] as const) {
		await writerDocument.transaction(async function addChild(tx) {
			const root = await tx.getRoot()
			await tx.addChild(root, { tagName, attributes: [] })
		})
	}
	await reader.open(name)
	const reports = quietReports()
	const failure = new Error('history read refused')
	const heldAnswer = gate.holdAnswer({ member: 'getHistoryStatus' })
	const undo = reader.undo(documentId)
	await heldAnswer.reached

	const getHistoryStatus = store.getHistoryStatus.bind(store)
	store.getHistoryStatus = async function refuseHistoryRead() {
		throw failure
	}
	await writer.undo(documentId)
	await vi.waitFor(function readFailureReported() {
		expect(reportedFailures({ reports })).toContain(failure)
	})
	store.getHistoryStatus = getHistoryStatus
	heldAnswer.release()

	await expect(undo).resolves.toMatchObject({ changeId: expect.any(String) })
	expect(reader.state.documents.get(documentId)).toMatchObject({ canUndo: true, canRedo: true })
})

it('a later change has a failed unversioned read → availability recovers from the current history', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const writer = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'inMemory' },
	}).open(name)
	const store: Store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	const getStatusWithoutVersion = store.getHistoryStatus.bind(store)
	store.getHistoryStatus = async function withoutVersion(id) {
		const status = await getStatusWithoutVersion(id)
		return { canUndo: status.canUndo, canRedo: status.canRedo }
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

	const getHistoryStatus = store.getHistoryStatus.bind(store)
	let failNext = true
	store.getHistoryStatus = async function refuseOneHistoryRead(id) {
		if (failNext) {
			failNext = false
			throw failure
		}
		return getHistoryStatus(id)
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
	await vi.waitFor(function currentAvailability() {
		expect(reader.state.documents.get(documentId)).toMatchObject({ canUndo: false, canRedo: true })
	})
})
