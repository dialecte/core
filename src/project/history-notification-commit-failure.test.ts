import { Project } from './project'

import { expect, it, onTestFinished, vi } from 'vitest'

import { createDialecteError } from '@/errors'
import { InMemoryStore } from '@/store'
import { TEST_DIALECTE_CONFIG } from '@/test'

import type { Store } from '@/store'

it.each(['transaction', 'prepared commit'] as const)(
	'a local %s whose post-write history read fails → its commit is still broadcast',
	async (operation) => {
		const name = `history-notification-${crypto.randomUUID()}`
		const store: Store = new InMemoryStore(name, {
			runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
		})
		store.subscribe = undefined
		const project = await new Project({
			configs: { default: TEST_DIALECTE_CONFIG },
			storage: { type: 'custom', store },
		}).open(name)
		onTestFinished(async function destroyProject() {
			await project.destroy()
		})
		const documentId = await project.initEmptyDocument()
		const document = project.openDocument(documentId)
		const channel = project.createChannel()
		onTestFinished(function closeChannel() {
			channel.close()
		})
		const messages: unknown[] = []
		channel.onmessage = function hear(event) {
			messages.push(event.data)
		}
		const failure = new Error('history read refused')
		store.getHistoryStatus = async function refuseHistoryRead() {
			throw failure
		}

		const commit =
			operation === 'transaction'
				? document.transaction(async function addChild(tx) {
						const root = await tx.getRoot()
						await tx.addChild(root, { tagName: 'A', attributes: [] })
					})
				: document
						.prepare(async function addChild(tx) {
							const root = await tx.getRoot()
							await tx.addChild(root, { tagName: 'A', attributes: [] })
						})
						.then(function commitPrepared(prepared) {
							return prepared.commit()
						})

		await expect(commit).rejects.toMatchObject({ cause: { cause: failure } })
		const children = await document.query.getRecordsByTagName('A')
		expect(children).toHaveLength(1)
		await vi.waitFor(function commitBroadcast() {
			expect(messages).toContainEqual(
				expect.objectContaining({ type: 'commit', documentId, changeId: expect.any(String) }),
			)
		})
		expect(
			messages.filter(
				(message) =>
					typeof message === 'object' &&
					message !== null &&
					'type' in message &&
					message.type === 'commit',
			),
		).toHaveLength(1)
	},
)

it.each(['transaction', 'prepared commit'] as const)(
	'a local %s lands before its history read loses connection → its commit is posted once with its changes',
	async (operation) => {
		const name = `history-notification-${crypto.randomUUID()}`
		const store: Store = new InMemoryStore(name, {
			runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
		})
		store.subscribe = undefined
		const project = await new Project({
			configs: { default: TEST_DIALECTE_CONFIG },
			storage: { type: 'custom', store },
		}).open(name)
		onTestFinished(async function destroyProject() {
			await project.destroy()
		})
		const documentId = await project.initEmptyDocument()
		const document = project.openDocument(documentId)
		const terminalStates: boolean[] = []
		document.subscribe(function hearTerminal(terminal) {
			if (terminal) terminalStates.push(document.state.loading)
		})
		const posted = vi.spyOn(BroadcastChannel.prototype, 'postMessage')
		onTestFinished(function restorePostMessage() {
			posted.mockRestore()
		})
		const failure = createDialecteError('STORE_CONNECTION_LOST', { detail: 'history read lost' })
		store.getHistoryStatus = async function loseHistoryRead() {
			throw failure
		}

		const commit =
			operation === 'transaction'
				? document.transaction(async function addChild(tx) {
						const root = await tx.getRoot()
						await tx.addChild(root, { tagName: 'A', attributes: [] })
					})
				: document
						.prepare(async function addChild(tx) {
							const root = await tx.getRoot()
							await tx.addChild(root, { tagName: 'A', attributes: [] })
						})
						.then(function commitPrepared(prepared) {
							return prepared.commit()
						})

		await expect(commit).rejects.toThrow()
		expect(terminalStates.at(-1)).toBe(false)
		const children = await document.query.getRecordsByTagName('A')
		expect(children).toHaveLength(1)
		const commits = posted.mock.calls
			.map(([message]) => message)
			.filter((message) => message.type === 'commit' && message.documentId === documentId)
		expect(commits).toHaveLength(1)
		expect(commits[0].changes).toMatchObject({
			created: [expect.objectContaining({ tagName: 'A' })],
		})
	},
)

it('a prepared commit lands before a history read is refused as not applied → it cannot be committed again', async () => {
	const name = `history-notification-${crypto.randomUUID()}`
	const store: Store = new InMemoryStore(name, {
		runtime: { configs: { default: TEST_DIALECTE_CONFIG }, defaultConfigKey: 'default' },
	})
	store.subscribe = undefined
	const project = await new Project({
		configs: { default: TEST_DIALECTE_CONFIG },
		storage: { type: 'custom', store },
	}).open(name)
	onTestFinished(async function destroyProject() {
		await project.destroy()
	})
	const documentId = await project.initEmptyDocument()
	const document = project.openDocument(documentId)
	const prepared = await document.prepare(async function addChild(tx) {
		const root = await tx.getRoot()
		await tx.addChild(root, { tagName: 'A', attributes: [] })
	})
	const failure = createDialecteError('STORE_CONNECTION_LOST', {
		detail: 'history read lost',
		meta: { outcome: 'not-applied' },
	})
	store.getHistoryStatus = async function loseHistoryRead() {
		throw failure
	}

	await expect(prepared.commit()).rejects.toThrow()
	await expect(prepared.commit()).resolves.toBeUndefined()
	const children = await document.query.getRecordsByTagName('A')
	expect(children).toHaveLength(1)
})
