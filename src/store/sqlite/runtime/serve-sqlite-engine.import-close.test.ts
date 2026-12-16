import { contractFile, makeDocument } from '../../contract/store-contract.fixtures'
import {
	clientOf,
	fixtureUrl,
	isEngineLockFree,
	openMessage,
	orderFixture,
	startEngineWorker,
	uniqueProject,
} from './runtime.fixtures'
import { FIXTURE_DIALECTE } from './runtime.fixtures.constants'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it, vi } from 'vitest'

import { rejectionKey } from '@/errors/errors.fixtures'

const { engineWorker } = installWorkerTestHooks()

describe('an engine worker whose import leaves its connection inside a transaction', () => {
	it('the import refused, the engine let go with its lock (its worker ending); the next engine finds the document there, no trace of the import', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'stranded-window' }) })
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const engine = await clientOf({ control, clientId: 'c-1' })
		await engine.registerDocument(makeDocument())
		await orderFixture({ order: { type: 'strand-windows' } })
		const refused = await rejectionKey({
			action: engine.importFile({
				file: contractFile({ body: '<B aB="B0"/><B aB="B1"/>' }),
				writeId: 'w-stranded',
			}),
		})
		// every commit of the worker refused: the import fails at its window's commit
		expect(refused).toBe('STORE_COMMIT_FAILED')
		await vi.waitFor(
			async function lockLetGo() {
				const lockFree = await isEngineLockFree({ project })
				expect(lockFree).toBe(true)
			},
			{ timeout: 10_000 },
		)
		const next = engineWorker({ project })
		await next.control.request({ message: openMessage({ project }), expect: 'opened' })
		const reader = await clientOf({ control: next.control, clientId: 'c-2' })
		const readerDocuments = await reader.getDocuments()
		expect(readerDocuments).toEqual([makeDocument()])
		const readerWriteOutcome = await reader.getWriteOutcome({ writeId: 'w-stranded' })
		expect(readerWriteOutcome).toBe('not-applied')
	})
})

describe('an engine worker whose database close throws', () => {
	/** An engine open on the project in the close-throws fixture, a document written, the next close ordered to throw. */
	async function engineWhoseCloseThrows(params: { project: string }): Promise<{
		control: ReturnType<typeof startEngineWorker>['control']
	}> {
		const { control } = engineWorker({
			project: params.project,
			url: fixtureUrl({ scenario: 'close-throws' }),
		})
		await control.request({ message: openMessage(params), expect: 'opened' })
		const writer = await clientOf({ control, clientId: 'writer' })
		await writer.registerDocument(makeDocument())
		await orderFixture({ order: { type: 'close-throws' } })
		return { control }
	}

	it('destroyed → the destroy refused with the close’s error, the engine lock released all the same', async () => {
		const project = uniqueProject()
		const { control } = await engineWhoseCloseThrows({ project })
		const destroying = control.request({
			message: {
				type: 'destroy',
				project,
				dialecteId: FIXTURE_DIALECTE.dialecteId,
				lock: 'if-available',
				budgetMs: 5_000,
			},
			expect: 'destroyed',
		})
		const refused = await rejectionKey({ action: destroying })
		expect(refused).toMatch(/the database would not close/)
		const free = await isEngineLockFree({ project })
		expect(free).toBe(true)
	})

	it('destroyed (refused), then opened again in the same worker → opened, its document there', async () => {
		const project = uniqueProject()
		const { control } = await engineWhoseCloseThrows({ project })
		const destroying = control.request({
			message: {
				type: 'destroy',
				project,
				dialecteId: FIXTURE_DIALECTE.dialecteId,
				lock: 'if-available',
				budgetMs: 5_000,
			},
			expect: 'destroyed',
		})
		await rejectionKey({ action: destroying })
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const reader = await clientOf({ control, clientId: 'reader' })
		const documents = await reader.getDocuments()
		expect(documents).toEqual([makeDocument()])
	})

	it('closed, then opened again in the same worker → opened, its document there', async () => {
		const project = uniqueProject()
		const { control } = await engineWhoseCloseThrows({ project })
		const closing = control.request({ message: { type: 'close' }, expect: 'closed' })
		const refused = await rejectionKey({ action: closing })
		expect(refused).toMatch(/the database would not close/)
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const reader = await clientOf({ control, clientId: 'reader' })
		const documents = await reader.getDocuments()
		expect(documents).toEqual([makeDocument()])
	})
})
