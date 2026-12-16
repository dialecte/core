import { makeDocument } from '../../contract/store-contract.fixtures'
import {
	clientOf,
	fixtureUrl,
	isEngineLockFree,
	openMessage,
	poolFileDigests,
	poolState,
	removePoolDirectory,
	startEngineWorker,
	uniqueProject,
} from './runtime.fixtures'
import { FIXTURE_DIALECTE, OTHER_FIXTURE_DIALECTE } from './runtime.fixtures.constants'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { rejectionKey } from '@/errors/errors.fixtures'

const { cleanups, engineWorker, closedPoolWithDocument } = installWorkerTestHooks()

describe('a view coming back to its project (the creation id it knows)', () => {
	it('the project there with that id → opened; destroyed meanwhile → refused PROJECT_DESTROYED_WHILE_AWAY, nothing made; made again since → refused, its files as they were', async () => {
		const project = uniqueProject()
		const first = engineWorker({ project })
		const opened = await first.control.request({
			message: openMessage({ project }),
			expect: 'opened',
		})
		await first.control.request({ message: { type: 'close' }, expect: 'closed' })
		first.end()
		const again = engineWorker({ project })
		const reopened = await again.control.request({
			message: { ...openMessage({ project }), expectedCreationId: opened.creationId },
			expect: 'opened',
		})
		expect(reopened.creationId).toBe(opened.creationId)
		await again.control.request({
			message: {
				type: 'destroy',
				project,
				dialecteId: FIXTURE_DIALECTE.dialecteId,
				lock: 'wait',
				budgetMs: 5_000,
			},
			expect: 'destroyed',
		})
		const away = engineWorker({ project })
		const awayControlRequestRefusalKey = await rejectionKey({
			action: away.control.request({
				message: { ...openMessage({ project }), expectedCreationId: opened.creationId },
				expect: 'opened',
			}),
		})
		expect(awayControlRequestRefusalKey).toBe('PROJECT_DESTROYED_WHILE_AWAY')
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
		// another tab makes the project again under its name
		await closedPoolWithDocument({ project })
		const madeAgain = await poolFileDigests({ project })
		const back = engineWorker({ project })
		const backControlRequestRefusalKey = await rejectionKey({
			action: back.control.request({
				message: { ...openMessage({ project }), expectedCreationId: opened.creationId },
				expect: 'opened',
			}),
		})
		expect(backControlRequestRefusalKey).toBe('PROJECT_DESTROYED_WHILE_AWAY')
		const fileDigests = await poolFileDigests({ project })
		expect(fileDigests).toEqual(madeAgain)
		const lockFree = await isEngineLockFree({ project })
		expect(lockFree).toBe(true)
	})
})

describe('two dialectes, one project name', () => {
	/** The engine of the other dialecte on `project`, its pool removed after the case. */
	function otherEngineWorker(params: { project: string }): ReturnType<typeof startEngineWorker> {
		const started = startEngineWorker({ url: fixtureUrl({ scenario: 'other-dialecte' }) })
		cleanups.push(started.end, () =>
			removePoolDirectory({
				project: params.project,
				dialecteId: OTHER_FIXTURE_DIALECTE.dialecteId,
			}),
		)
		return started
	}

	it('each dialecte’s engine opens its own project at once: two directories, two locks, documents apart', async () => {
		const project = uniqueProject()
		const ours = engineWorker({ project })
		const theirs = otherEngineWorker({ project })
		await ours.control.request({ message: openMessage({ project }), expect: 'opened' })
		await theirs.control.request({
			message: openMessage({ project, ...OTHER_FIXTURE_DIALECTE }),
			expect: 'opened',
		})
		const ourEngine = await clientOf({ control: ours.control, clientId: 'ours' })
		const theirEngine = await clientOf({ control: theirs.control, clientId: 'theirs' })
		await ourEngine.registerDocument(makeDocument({ id: 'ours' }))
		const theirDocuments = await theirEngine.getDocuments()
		expect(theirDocuments).toEqual([])
		const poolStatus = await poolState({ project })
		expect(poolStatus).toMatchObject({ exists: true })
		const otherDialectePoolStatus = await poolState({
			project,
			dialecteId: OTHER_FIXTURE_DIALECTE.dialecteId,
		})
		expect(otherDialectePoolStatus).toMatchObject({ exists: true })
	})

	it('an open asking another dialecte than the engine’s → PROJECT_DIALECTE_MISMATCH naming both, no lock taken, nothing created', async () => {
		const project = uniqueProject()
		const { control } = otherEngineWorker({ project })
		const refused = await control
			.request({ message: openMessage({ project }), expect: 'opened' })
			.catch(function refusedWith(thrown: unknown) {
				return toDialecteError(thrown)
			})
		expect(refused).toMatchObject({ key: 'PROJECT_DIALECTE_MISMATCH' })
		expect(refused).toHaveProperty('meta', {
			project,
			realmDialecteId: FIXTURE_DIALECTE.dialecteId,
			engineDialecteIds: [OTHER_FIXTURE_DIALECTE.dialecteId],
		})
		const otherDialecteLockFree = await isEngineLockFree({
			project,
			dialecteId: OTHER_FIXTURE_DIALECTE.dialecteId,
		})
		expect(otherDialecteLockFree).toBe(true)
		const lockFree = await isEngineLockFree({ project })
		expect(lockFree).toBe(true)
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
		const otherDialectePoolStatus = await poolState({
			project,
			dialecteId: OTHER_FIXTURE_DIALECTE.dialecteId,
		})
		expect(otherDialectePoolStatus).toEqual({
			exists: false,
			files: 0,
		})
	})

	it('an open asking another version of the engine’s dialecte → PROJECT_DIALECTE_VERSION_MISMATCH, nothing created', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project })
		const refused = await control
			.request({ message: openMessage({ project, dialecteVersion: '9.9.9' }), expect: 'opened' })
			.catch(function refusedWith(thrown: unknown) {
				return toDialecteError(thrown)
			})
		expect(refused).toMatchObject({
			key: 'PROJECT_DIALECTE_VERSION_MISMATCH',
			meta: { engineVersion: FIXTURE_DIALECTE.dialecteVersion, realmVersion: '9.9.9' },
		})
		const poolStatus = await poolState({ project })
		expect(poolStatus).toEqual({ exists: false, files: 0 })
	})

	it('a destroy asking another dialecte → PROJECT_DIALECTE_MISMATCH, the project of that name kept', async () => {
		const project = uniqueProject()
		await closedPoolWithDocument({ project })
		const { control } = otherEngineWorker({ project })
		const controlRequestRefusalKey = await rejectionKey({
			action: control.request({
				message: {
					type: 'destroy',
					project,
					dialecteId: FIXTURE_DIALECTE.dialecteId,
					lock: 'if-available',
					budgetMs: 5_000,
				},
				expect: 'destroyed',
			}),
		})
		expect(controlRequestRefusalKey).toBe('PROJECT_DIALECTE_MISMATCH')
		const poolStatus = await poolState({ project })
		expect(poolStatus).toMatchObject({ exists: true })
	})
})
