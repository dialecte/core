import { CONTRACT_ENGINE_URL } from '../../contract/store-contract.constants'
import { contractFile, makeDocument } from '../../contract/store-contract.fixtures'
import { holdContractImport, untilHeld } from '../../contract/store-contract.import-session'
import { EngineStore } from '../served/engine-store'
import {
	TEST_ENGINE_URL,
	holdEngineLock,
	holdPoolFile,
	poolState,
	removePoolDirectory,
	startEngineWorker,
	uniqueProject,
} from './runtime.fixtures'
import { FIXTURE_DIALECTE } from './runtime.fixtures.constants'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

import { rejectionKey } from '@/errors/errors.fixtures'
import { createSqliteWorkerConnector } from '@/store/sqlite/adapter/sqlite-worker-connector'

const { cleanups, engineWorker, closedPoolWithDocument } = installWorkerTestHooks()

describe('an engine worker destroying its project', () => {
	it('through a store → the pool directory gone; a new connection reads empty', async () => {
		const name = uniqueProject()
		cleanups.push(() => removePoolDirectory({ project: name }))
		async function open() {
			const store = new EngineStore({
				name,
				connector: createSqliteWorkerConnector({
					...FIXTURE_DIALECTE,
					name,
					engineUrl: TEST_ENGINE_URL,
				}),
			})
			await store.open()
			return store
		}
		const store = await open()
		await store.registerDocument(makeDocument())
		await store.destroy()
		const poolStatus = await poolState({ project: name })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
		const next = await open()
		const nextDocuments = await next.getDocuments()
		expect(nextDocuments).toEqual([])
		await next.destroy()
	})

	it('with no engine open in the worker → the pool directory gone', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const { control } = engineWorker({ project })
		await control.request({
			message: {
				type: 'destroy',
				project,
				dialecteId: FIXTURE_DIALECTE.dialecteId,
				lock: 'if-available',
				budgetMs: 1_000,
			},
			expect: 'destroyed',
		})
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
	})

	it.each(['', '.', '..'])(
		'a project named %j, its engine lock held elsewhere → refused PROJECT_NAME_INVALID: the name is refused before the lock is asked',
		async (project) => {
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const started = startEngineWorker({})
			cleanups.push(started.end)
			const refused = await rejectionKey({
				action: started.control.request({
					message: {
						type: 'destroy',
						project,
						dialecteId: FIXTURE_DIALECTE.dialecteId,
						lock: 'if-available',
						budgetMs: 1_000,
					},
					expect: 'destroyed',
				}),
			})
			expect(refused).toBe('PROJECT_NAME_INVALID')
		},
	)

	it('a pool file another worker holds a moment (as a worker just ended does) → the removal retried within the budget, the directory gone', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const holder = await holdPoolFile({ project })
		cleanups.push(holder.release)
		const { control } = engineWorker({ project })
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
		setTimeout(function letGo() {
			void holder.release()
		}, 300)
		await destroying
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
	})

	it('a pool file another worker holds → PROJECT_DESTROY_FAILED, the directory still there', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const holder = await holdPoolFile({ project })
		cleanups.push(holder.release)
		const { control } = engineWorker({ project })
		const controlRequestRefusalKey = await rejectionKey({
			action: control.request({
				message: {
					type: 'destroy',
					project,
					dialecteId: FIXTURE_DIALECTE.dialecteId,
					lock: 'if-available',
					budgetMs: 1_000,
				},
				expect: 'destroyed',
			}),
		})
		expect(controlRequestRefusalKey).toBe('PROJECT_DESTROY_FAILED')
		const poolStatus = await poolState({ project })
		expect(poolStatus.exists).toBe(true)
	})
})

describe('a client of an engine worker', () => {
	it('released during its own held import → the import aborted in the engine: not applied, nothing of the file', async () => {
		const name = uniqueProject()
		const engineUrl = CONTRACT_ENGINE_URL
		const connector = createSqliteWorkerConnector({ ...FIXTURE_DIALECTE, name, engineUrl })
		cleanups.push(() => connector.destroy())
		const link = await connector.connect()
		const engine = await link.engine()
		const hold = holdContractImport()
		cleanups.push(hold.release)
		const importing = engine.importFile({
			file: contractFile({ body: `<B aB="B0" bB="${hold.value}"/>` }),
			writeId: 'w-held',
		})
		await untilHeld({ hold, importing })
		const other = await connector.connect()
		const reader = await other.engine()
		await reader.registerDocument(makeDocument({ id: 'kept' }))
		link.close()
		// the released connection's own call ends: refused, never left waiting
		const importingRefusalKey = await rejectionKey({ action: importing })
		expect(importingRefusalKey).toBe('STORE_CLOSED')
		hold.release()
		await expect
			.poll(() => reader.getWriteOutcome({ writeId: 'w-held' }), { timeout: 5_000 })
			.toBe('not-applied')
		const readerDocuments = await reader.getDocuments()
		expect(readerDocuments).toEqual([makeDocument({ id: 'kept' })])
		other.close()
	})
})
