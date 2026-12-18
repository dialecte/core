import { makeDocument } from '../../contract/store-contract.fixtures'
import { EngineStore } from '../served/engine-store'
import { POOL_CAPACITY } from './runtime.constants'
import {
	TEST_ENGINE_URL,
	clientOf,
	damageDatabaseHeader,
	engineLockQueue,
	fixtureUrl,
	holdEngineLock,
	holdPoolFile,
	makeBlankPool,
	openMessage,
	poolFileDigests,
	poolState,
	removePoolDirectory,
	uniqueProject,
} from './runtime.fixtures'
import {
	FIXTURE_DIALECTE,
	INSTALL_REFUSAL,
	LOCK_QUEUE_TIMEOUT_MS,
	LOCK_RACE_BUDGET_MS,
	ONE_BUDGET_SLACK_MS,
	UNSAFE_POOL_SQLITE,
} from './runtime.fixtures.constants'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { rejectionKey } from '@/errors/errors.fixtures'
import { Project } from '@/project/project'
import { createSqliteWorkerConnector } from '@/store/sqlite/adapter/sqlite-worker-connector'
import { TEST_DIALECTE_CONFIG } from '@/test'

import type { RuntimeFixtureScenario } from './runtime.fixtures.types'
import type { AnyDialecteConfig } from '@/types'

const { cleanups, engineWorker, closedPoolWithDocument } = installWorkerTestHooks()

describe('an engine worker opening its project', () => {
	describe('a pool that fails to get ready (its files cannot be opened, none held elsewhere)', () => {
		/** The install-failure fixtures: every file refused, or one file refused while the others are acquired. */
		const failures = {
			'every file refused': { scenario: 'install-fails' },
			'one file refused, the others acquired': { scenario: 'install-fails-on-one' },
		} satisfies Record<string, { scenario: RuntimeFixtureScenario }>

		it.each(Object.entries(failures))(
			'%s → refused, the pool kept byte for byte: a later engine finds its document',
			async (_label, { scenario }) => {
				const project = uniqueProject()
				await closedPoolWithDocument({ project })
				const written = await poolFileDigests({ project })
				expect(Object.keys(written)).toHaveLength(POOL_CAPACITY)
				const broken = engineWorker({ project, url: fixtureUrl({ scenario }) })
				const brokenControlRequestRefusalKey = await rejectionKey({
					action: broken.control.request({ message: openMessage({ project }), expect: 'opened' }),
				})
				expect(brokenControlRequestRefusalKey).toBe(INSTALL_REFUSAL.text)
				const fileDigests = await poolFileDigests({ project })
				expect(fileDigests).toEqual(written)
				broken.end()
				const { control } = engineWorker({ project })
				await control.request({ message: openMessage({ project }), expect: 'opened' })
				const engine = await clientOf({ control, clientId: 'reader' })
				const engineDocuments = await engine.getDocuments()
				expect(engineDocuments).toEqual([makeDocument()])
			},
		)

		it.each(Object.entries(failures))(
			'%s, while another engine waits for its lock → that engine opens as the lock is let go and finds the document',
			async (_label, { scenario }) => {
				const project = uniqueProject()
				await closedPoolWithDocument({ project })
				// the page holds the lock until both engines wait for it, the failing one first: locks are granted in order
				const release = await holdEngineLock({ project })
				cleanups.push(release)
				const waiting = openMessage({ project, lock: 'wait', budgetMs: LOCK_RACE_BUDGET_MS })
				const broken = engineWorker({ project, url: fixtureUrl({ scenario }) })
				const refused = rejectionKey({
					action: broken.control.request({ message: waiting, expect: 'opened' }),
				})
				await expect
					.poll(() => engineLockQueue({ project }), { timeout: LOCK_QUEUE_TIMEOUT_MS })
					.toEqual({ held: 1, pending: 1 })
				const reader = engineWorker({ project })
				// settled either way, so a red case never leaves its rejection unhandled; a refusal says its key
				const opened = reader.control.request({ message: waiting, expect: 'opened' }).then(
					() => 'opened',
					(thrown: unknown) => toDialecteError(thrown)?.key ?? String(thrown),
				)
				await expect
					.poll(() => engineLockQueue({ project }), { timeout: LOCK_QUEUE_TIMEOUT_MS })
					.toEqual({ held: 1, pending: 2 })
				release()
				const refusedOutcome = await refused
				expect(refusedOutcome).toBe(INSTALL_REFUSAL.text)
				const openedOutcome = await opened
				expect(openedOutcome).toBe('opened')
				const engine = await clientOf({ control: reader.control, clientId: 'reader' })
				const engineDocuments = await engine.getDocuments()
				expect(engineDocuments).toEqual([makeDocument()])
			},
		)
	})

	it('a pool that failed to get ready, opened again in the same worker → installed this time, its document there', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const written = await poolFileDigests({ project })
		expect(Object.keys(written)).toHaveLength(POOL_CAPACITY)
		const { control } = engineWorker({
			project,
			url: fixtureUrl({ scenario: 'install-fails-once' }),
		})
		const controlRequestRefusalKey = await rejectionKey({
			action: control.request({ message: openMessage({ project }), expect: 'opened' }),
		})
		expect(controlRequestRefusalKey).toBe(INSTALL_REFUSAL.text)
		const fileDigests = await poolFileDigests({ project })
		expect(fileDigests).toEqual(written)
		await control.request({ message: openMessage({ project }), expect: 'opened' })
		const engine = await clientOf({ control, clientId: 'reader' })
		const engineDocuments = await engine.getDocuments()
		expect(engineDocuments).toEqual([makeDocument()])
	})

	describe('an sqlite-wasm older than 3.54.1 (it removes the whole pool when an install fails)', () => {
		it('a project with a document → ASSERTION_FAILED naming the version, its files untouched and the lock let go: a later engine finds the document', async () => {
			const project = uniqueProject()
			await closedPoolWithDocument({ project })
			const written = await poolFileDigests({ project })
			expect(Object.keys(written)).toHaveLength(POOL_CAPACITY)
			const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'sqlite-3-53' }) })
			const thrown = await control
				.request({ message: openMessage({ project }), expect: 'opened' })
				.catch((error: unknown) => error)
			expect(toDialecteError(thrown)).toMatchObject({
				key: 'ASSERTION_FAILED',
				meta: { project, sqliteVersion: UNSAFE_POOL_SQLITE.libVersion },
			})
			const fileDigests = await poolFileDigests({ project })
			expect(fileDigests).toEqual(written)
			const next = engineWorker({ project })
			await next.control.request({ message: openMessage({ project }), expect: 'opened' })
			const engine = await clientOf({ control: next.control, clientId: 'reader' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([makeDocument()])
		})

		it('its engine lock held elsewhere → ASSERTION_FAILED, not PROJECT_OPEN_ELSEWHERE: refused before the lock is asked', async () => {
			const project = uniqueProject()
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'sqlite-3-53' }) })
			const controlRequestRefusalKey = await rejectionKey({
				action: control.request({
					message: openMessage({ project, lock: 'if-available' }),
					expect: 'opened',
				}),
			})
			expect(controlRequestRefusalKey).toBe('ASSERTION_FAILED')
		})

		it('a new project → ASSERTION_FAILED, nothing created', async () => {
			const project = uniqueProject()
			const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'sqlite-3-53' }) })
			const controlRequestRefusalKey = await rejectionKey({
				action: control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(controlRequestRefusalKey).toBe('ASSERTION_FAILED')
			const poolStatus = await poolState({ project })
			expect(poolStatus).toEqual({ exists: false, files: 0 })
		})
	})

	describe('a project whose pool holds data but whose database is gone (its header damaged, the pages there)', () => {
		const damages = {
			'its header digest damaged': { damage: 'digest' },
			'its header blanked': { damage: 'blank' },
		} satisfies Record<string, { damage: 'digest' | 'blank' }>

		it.each(Object.entries(damages))(
			'%s → PROJECT_DATABASE_LOST, every file byte for byte: the next engine is refused the same',
			async (_label, { damage }) => {
				const project = uniqueProject()
				await closedPoolWithDocument({ project })
				await damageDatabaseHeader({ project, damage })
				const damaged = await poolFileDigests({ project })
				const { control } = engineWorker({ project })
				const thrown = await control
					.request({ message: openMessage({ project }), expect: 'opened' })
					.catch((error: unknown) => error)
				expect(toDialecteError(thrown)).toMatchObject({
					key: 'PROJECT_DATABASE_LOST',
					meta: { project },
				})
				const fileDigests = await poolFileDigests({ project })
				expect(fileDigests).toEqual(damaged)
				const next = engineWorker({ project })
				const nextControlRequestRefusalKey = await rejectionKey({
					action: next.control.request({ message: openMessage({ project }), expect: 'opened' }),
				})
				expect(nextControlRequestRefusalKey).toBe('PROJECT_DATABASE_LOST')
			},
		)

		it('its header damaged while the worker that closed the project keeps the pool paused, opened again in that worker → PROJECT_DATABASE_LOST, every file byte for byte', async () => {
			const project = uniqueProject()
			const { control } = engineWorker({ project })
			await control.request({ message: openMessage({ project }), expect: 'opened' })
			const writer = await clientOf({ control, clientId: 'writer' })
			await writer.registerDocument(makeDocument())
			await control.request({ message: { type: 'close' }, expect: 'closed' })
			await damageDatabaseHeader({ project, damage: 'digest' })
			const damaged = await poolFileDigests({ project })
			function open(): Promise<string> {
				return rejectionKey({
					action: control.request({ message: openMessage({ project }), expect: 'opened' }),
				})
			}
			const keyOfOpen = await open()
			expect(keyOfOpen).toBe('PROJECT_DATABASE_LOST')
			const fileDigests = await poolFileDigests({ project })
			expect(fileDigests).toEqual(damaged)
			// the pool the worker keeps paused removed there
			await control.request({
				message: {
					type: 'destroy',
					project,
					dialecteId: FIXTURE_DIALECTE.dialecteId,
					lock: 'if-available',
					budgetMs: 5_000,
				},
				expect: 'destroyed',
			})
			const poolStatus = await poolState({ project })
			expect(poolStatus).toEqual({ exists: false, files: 0 })
			const keyOfOpenAfterDestroy = await open()
			expect(keyOfOpenAfterDestroy).toBe('resolved')
			const reader = await clientOf({ control, clientId: 'reader' })
			const readerDocuments = await reader.getDocuments()
			expect(readerDocuments).toEqual([])
		})

		it('refused through a Project, which then destroys the project → the pool gone; opened again → an empty project', async () => {
			const name = uniqueProject()
			await closedPoolWithDocument({ project: name })
			await damageDatabaseHeader({ project: name, damage: 'digest' })
			cleanups.push(() => removePoolDirectory({ project: name }))
			const store = new EngineStore({
				name,
				connector: createSqliteWorkerConnector({
					...FIXTURE_DIALECTE,
					name,
					engineUrl: TEST_ENGINE_URL,
				}),
			})
			const project = new Project({
				configs: { default: TEST_DIALECTE_CONFIG as unknown as AnyDialecteConfig },
				storage: { type: 'custom', store },
			})
			const projectOpenRefusalKey = await rejectionKey({ action: project.open(name) })
			expect(projectOpenRefusalKey).toBe('PROJECT_DATABASE_LOST')
			await project.destroy()
			const poolStatus = await poolState({ project: name })
			expect(poolStatus).toEqual({ exists: false, files: 0 })
			await project.open(name)
			const projectDocuments = await project.getDocuments()
			expect(projectDocuments).toEqual([])
			await project.destroy()
		})

		it('a paused pool taken back after a wait for its lock, one of its files held → PROJECT_ENGINE_BUSY within one budget for both', async () => {
			const project = uniqueProject()
			const { control } = engineWorker({ project })
			await control.request({ message: openMessage({ project }), expect: 'opened' })
			await control.request({ message: { type: 'close' }, expect: 'closed' })
			const holder = await holdPoolFile({ project })
			cleanups.push(holder.release)
			const release = await holdEngineLock({ project })
			cleanups.push(release)
			const budgetMs = 2_000
			const startedAt = performance.now()
			const reopening = control
				.request({ message: openMessage({ project, lock: 'wait', budgetMs }), expect: 'opened' })
				.catch((error: unknown) => error)
			// the lock let go three quarters into the budget: the probe has the rest of it, not a budget of its own
			setTimeout(release, (budgetMs * 3) / 4)
			// refused by the probe (the file it retried on), not by the wait for the lock
			const reopeningOutcome = await reopening
			expect(toDialecteError(reopeningOutcome)).toMatchObject({
				key: 'PROJECT_ENGINE_BUSY',
				meta: { project, retriedOn: [holder.file] },
			})
			expect(performance.now() - startedAt).toBeLessThan(budgetMs + ONE_BUDGET_SLACK_MS)
		})

		it('refused, then opened again in the same worker → refused again; destroyed there → opened empty', async () => {
			const project = uniqueProject()
			await closedPoolWithDocument({ project })
			await damageDatabaseHeader({ project, damage: 'digest' })
			const { control } = engineWorker({ project })
			function open(): Promise<string> {
				return rejectionKey({
					action: control.request({ message: openMessage({ project }), expect: 'opened' }),
				})
			}
			const keyOfFirstOpen = await open()
			expect(keyOfFirstOpen).toBe('PROJECT_DATABASE_LOST')
			const keyOfSecondOpen = await open()
			expect(keyOfSecondOpen).toBe('PROJECT_DATABASE_LOST')
			await control.request({
				message: {
					type: 'destroy',
					project,
					dialecteId: FIXTURE_DIALECTE.dialecteId,
					lock: 'if-available',
					budgetMs: 5_000,
				},
				expect: 'destroyed',
			})
			const poolStatus = await poolState({ project })
			expect(poolStatus).toEqual({ exists: false, files: 0 })
			const keyOfOpenAfterDestroy = await open()
			expect(keyOfOpenAfterDestroy).toBe('resolved')
			const engine = await clientOf({ control, clientId: 'reader' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([])
		})
	})

	describe('a pool that never held a database (an install or a creation that ended early) → opened as a new project', () => {
		const pools = {
			'every file a blank header': { sizes: Array.from({ length: POOL_CAPACITY }, () => 4096) },
			'a partial pool: a blank header and a file not yet written': { sizes: [4096, 0] },
		} satisfies Record<string, { sizes: number[] }>

		it('a partial pool where too little space is left → STORE_QUOTA_EXCEEDED, as for a new project; its files unchanged', async () => {
			const project = uniqueProject()
			await makeBlankPool({ project, sizes: [4096, 0] })
			const blank = await poolFileDigests({ project })
			const { control } = engineWorker({ project, url: fixtureUrl({ scenario: 'small-quota' }) })
			const controlRequestRefusalKey = await rejectionKey({
				action: control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(controlRequestRefusalKey).toBe('STORE_QUOTA_EXCEEDED')
			const fileDigests = await poolFileDigests({ project })
			expect(fileDigests).toEqual(blank)
		})

		it.each(Object.entries(pools))('%s', async (_label, { sizes }) => {
			const project = uniqueProject()
			await makeBlankPool({ project, sizes })
			const { control } = engineWorker({ project })
			await control.request({ message: openMessage({ project }), expect: 'opened' })
			const engine = await clientOf({ control, clientId: 'writer' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([])
			await engine.registerDocument(makeDocument())
			const documents = await engine.getDocuments()
			expect(documents).toEqual([makeDocument()])
		})
	})
})
