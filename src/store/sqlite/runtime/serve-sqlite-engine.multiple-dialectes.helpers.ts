import { CONTRACT_SESSION_DIAGNOSTICS } from '../../contract/store-contract.constants'
import { makeDocument } from '../../contract/store-contract.fixtures'
import {
	clientOf,
	fixtureUrl,
	holdEngineLock,
	isEngineLockFree,
	openMessage,
	poolState,
	removePoolDirectory,
	startEngineWorker,
} from './runtime.fixtures'
import {
	LOCK_QUEUE_TIMEOUT_MS,
	SECOND_FIXTURE_CONFIG,
	SECOND_FIXTURE_DIAGNOSTICS,
	TWO_DIALECTES_FIXTURE,
	UNGIVEN_FIXTURE_DIALECTE_ID,
} from './runtime.fixtures.constants'

import { expect, vi } from 'vitest'

import { toDialecteError } from '@/errors'
import { TEST_DIALECTE_CONFIG } from '@/test'
import { TEST_CONFIG_KEY } from '@/test/constant'

import type { EngineApi } from '../served/engine.types'
import type { FixtureDialecteRef, RuntimeFixtureScenario } from './runtime.fixtures.types'

/** An instance of the worker file given both; ended after the case, the pools of `project` under both removed. */
function startTwoDialecteRuntimeFixture(params: {
	project: string
	registerCleanup: (cleanup: () => Promise<void> | void) => void
	scenario?: RuntimeFixtureScenario
}): ReturnType<typeof startEngineWorker> {
	const { first, second } = TWO_DIALECTES_FIXTURE
	const started = startEngineWorker({
		url: fixtureUrl({ scenario: params.scenario ?? 'two-dialectes' }),
	})
	params.registerCleanup(started.end)
	for (const { dialecteId } of [first, second]) {
		params.registerCleanup(() => removePoolDirectory({ project: params.project, dialecteId }))
	}
	return started
}

function refusedWith(thrown: unknown): ReturnType<typeof toDialecteError> {
	return toDialecteError(thrown)
}

/** The answer to an open of `project` as `asked`, or the error that refused it. */
function openAs(params: {
	control: ReturnType<typeof startEngineWorker>['control']
	project: string
	asked: FixtureDialecteRef
}) {
	const { control, project, asked } = params
	return control
		.request({ message: openMessage({ project, ...asked }), expect: 'opened' })
		.catch(refusedWith)
}

/** The answer to a destroy of `project` as `asked`, or the error that refused it. */
function destroyAs(params: {
	control: ReturnType<typeof startEngineWorker>['control']
	project: string
	asked: FixtureDialecteRef
}) {
	const { control, project, asked } = params
	return control
		.request({
			message: {
				type: 'destroy',
				project,
				dialecteId: asked.dialecteId,
				lock: 'if-available',
				budgetMs: 5_000,
			},
			expect: 'destroyed',
		})
		.catch(refusedWith)
}

/** The project's engine lock under that dialecte held by the page until the returned release (or the case's end). */
async function holdRuntimeProjectLock(params: {
	project: string
	dialecteId: string
	registerCleanup: (cleanup: () => Promise<void> | void) => void
}): Promise<() => void> {
	const { project, dialecteId, registerCleanup } = params
	const release = await holdEngineLock({ project, dialecteId })
	registerCleanup(release)
	return release
}

/** A worker opened `project` as `served` and stored a document in it, its engine left open. */
async function openAsServed(params: {
	project: string
	served: FixtureDialecteRef
	registerCleanup: (cleanup: () => Promise<void> | void) => void
}): Promise<{ started: ReturnType<typeof startEngineWorker>; engine: EngineApi }> {
	const { project, served, registerCleanup } = params
	const started = startTwoDialecteRuntimeFixture({ project, registerCleanup })
	const opened = await openAs({ control: started.control, project, asked: served })
	expect(opened).toMatchObject({ type: 'opened', dialecteId: served.dialecteId })
	const engine = await clientOf({ control: started.control, clientId: 'writer' })
	await engine.registerDocument(makeDocument({ id: served.dialecteId }))
	return { started, engine }
}

/** A worker opened `project` as `served`, stored a document in it and closed: its pool paused in that worker. */
async function closedAsServed(params: {
	project: string
	served: FixtureDialecteRef
	registerCleanup: (cleanup: () => Promise<void> | void) => void
}): Promise<ReturnType<typeof startEngineWorker>> {
	const { started } = await openAsServed(params)
	await started.control.request({ message: { type: 'close' }, expect: 'closed' })
	return started
}

/** No lock taken and no file made for the project under that dialecte. */
async function expectNothingMade(params: { project: string; dialecteId: string }): Promise<void> {
	await vi.waitFor(
		async function lockFree() {
			const lockFree = await isEngineLockFree(params)
			expect(lockFree).toBe(true)
		},
		{ timeout: LOCK_QUEUE_TIMEOUT_MS },
	)
	const poolStatus = await poolState(params)
	expect(poolStatus).toEqual({ exists: false, files: 0 })
}

/** `served`'s project in the worker read again: opened again from its paused pool, its document there. */
async function expectServedKept(params: {
	started: ReturnType<typeof startEngineWorker>
	project: string
	served: FixtureDialecteRef
}): Promise<void> {
	const { started, project, served } = params
	const openReply = await openAs({ control: started.control, project, asked: served })
	expect(openReply).toMatchObject({
		type: 'opened',
		resumed: true,
	})
	const reader = await clientOf({ control: started.control, clientId: 'reader' })
	const readerDocuments = await reader.getDocuments()
	expect(readerDocuments).toEqual([makeDocument({ id: served.dialecteId })])
}

export function multipleDialectesTestSupport() {
	const { first, second } = TWO_DIALECTES_FIXTURE
	const FIRST = {
		ref: first,
		source: CONTRACT_SESSION_DIAGNOSTICS.source,
		configKey: TEST_CONFIG_KEY,
		namespaceUri: TEST_DIALECTE_CONFIG.namespaces.default.uri,
	}
	const SECOND = {
		ref: second,
		source: SECOND_FIXTURE_DIAGNOSTICS.source,
		configKey: SECOND_FIXTURE_CONFIG.key,
		namespaceUri: SECOND_FIXTURE_CONFIG.namespaceUri,
	}
	const ungiven: FixtureDialecteRef = {
		dialecteId: UNGIVEN_FIXTURE_DIALECTE_ID,
		dialecteVersion: first.dialecteVersion,
	}
	const IN_BOTH_ORDERS = {
		'the first dialecte, then the second': [FIRST, SECOND],
		'the second dialecte, then the first': [SECOND, FIRST],
	}
	const SERVED_THEN_OTHER = {
		'A is the first dialecte, B the second': { served: first, other: second },
		'A is the second dialecte, B the first': { served: second, other: first },
	}
	return {
		first,
		second,
		FIRST,
		SECOND,
		ungiven,
		IN_BOTH_ORDERS,
		SERVED_THEN_OTHER,
		twoDialectesWorker: startTwoDialecteRuntimeFixture,
		refusedWith,
		openAs,
		destroyAs,
		holdLockOf: holdRuntimeProjectLock,
		openAsServed,
		closedAsServed,
		expectNothingMade,
		expectServedKept,
	}
}
