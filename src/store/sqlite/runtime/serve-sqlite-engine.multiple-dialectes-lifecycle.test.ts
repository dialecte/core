import { makeDocument, sessionRecords } from '../../contract/store-contract.fixtures'
import {
	clientOf,
	fixtureFile,
	poolFileDigests,
	poolState,
	removePoolDirectory,
	uniqueProject,
} from './runtime.fixtures'
import { REPEATED_FIXTURE } from './runtime.fixtures.constants'
import { multipleDialectesTestSupport } from './serve-sqlite-engine.multiple-dialectes.helpers'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

const { registerCleanup } = installWorkerTestHooks()
const {
	first,
	second,
	FIRST,
	SERVED_THEN_OTHER,
	twoDialectesWorker,
	openAs,
	destroyAs,
	holdLockOf,
	openAsServed,
	closedAsServed,
	expectNothingMade,
	expectServedKept,
} = multipleDialectesTestSupport()

describe('an engine worker given two dialectes', () => {
	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a worker that served (A, x), closed, asked to open (B, x) (%s), (B, x)’s lock held elsewhere → refused ASSERTION_FAILED, not PROJECT_OPEN_ELSEWHERE; A’s pool kept, (A, x) opens again with its data',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const started = await closedAsServed({ project, served, registerCleanup })
			const digests = await poolFileDigests({ project, dialecteId: served.dialecteId })
			const release = await holdLockOf({
				project,
				dialecteId: other.dialecteId,
				registerCleanup,
			})
			const openReply = await openAs({ control: started.control, project, asked: other })
			expect(openReply).toMatchObject({
				key: 'ASSERTION_FAILED',
			})
			release()
			await expectNothingMade({ project, dialecteId: other.dialecteId })
			const fileDigests = await poolFileDigests({ project, dialecteId: served.dialecteId })
			expect(fileDigests).toEqual(digests)
			await expectServedKept({ started, project, served })
		},
	)

	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a worker that served (A, x), closed, asked to destroy (B, x) (%s), (B, x)’s lock held elsewhere → refused ASSERTION_FAILED, not PROJECT_OPEN_ELSEWHERE; nothing of B, A’s project kept: reopened (resumed), its data read',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const started = await closedAsServed({ project, served, registerCleanup })
			const digests = await poolFileDigests({ project, dialecteId: served.dialecteId })
			const release = await holdLockOf({
				project,
				dialecteId: other.dialecteId,
				registerCleanup,
			})
			const destroyReply = await destroyAs({ control: started.control, project, asked: other })
			expect(destroyReply).toMatchObject({
				key: 'ASSERTION_FAILED',
			})
			release()
			await expectNothingMade({ project, dialecteId: other.dialecteId })
			const fileDigests = await poolFileDigests({ project, dialecteId: served.dialecteId })
			expect(fileDigests).toEqual(digests)
			await expectServedKept({ started, project, served })
		},
	)

	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a worker holding (A, x) paused, asked to destroy (A, y), destroy (B, y) and open (A, y) (%s) → each refused ASSERTION_FAILED, x’s data read back',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const otherProject = uniqueProject()
			registerCleanup(() =>
				removePoolDirectory({ project: otherProject, dialecteId: served.dialecteId }),
			)
			const started = await closedAsServed({ project, served, registerCleanup })
			const { control } = started
			const servedDestroyReply = await destroyAs({ control, project: otherProject, asked: served })
			expect(servedDestroyReply).toMatchObject({
				key: 'ASSERTION_FAILED',
			})
			const otherDestroyReply = await destroyAs({ control, project: otherProject, asked: other })
			expect(otherDestroyReply).toMatchObject({
				key: 'ASSERTION_FAILED',
			})
			const openReply = await openAs({ control, project: otherProject, asked: served })
			expect(openReply).toMatchObject({
				key: 'ASSERTION_FAILED',
			})
			await expectServedKept({ started, project, served })
		},
	)

	it.each([
		['destroy (B, x), A the first dialecte', { served: first, asked: second, sameProject: true }],
		['destroy (B, x), A the second dialecte', { served: second, asked: first, sameProject: true }],
		['destroy (A, y), A the first dialecte', { served: first, asked: first, sameProject: false }],
		[
			'destroy (A, y), A the second dialecte',
			{ served: second, asked: second, sameProject: false },
		],
	] as const)(
		'a worker whose engine for (A, x) is still open, asked to %s → refused ASSERTION_FAILED, A’s client still reads its document',
		async (_case, { served, asked, sameProject }) => {
			const project = uniqueProject()
			const askedProject = sameProject ? project : uniqueProject()
			registerCleanup(() =>
				removePoolDirectory({ project: askedProject, dialecteId: asked.dialecteId }),
			)
			const { started, engine } = await openAsServed({ project, served, registerCleanup })
			const destroyReply = await destroyAs({
				control: started.control,
				project: askedProject,
				asked,
			})
			expect(destroyReply).toMatchObject({ key: 'ASSERTION_FAILED' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([makeDocument({ id: served.dialecteId })])
		},
	)

	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a worker that served (A, x) and destroyed it, asked to open (B, x) (%s) → opened: the project served is forgotten',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const { control } = await closedAsServed({ project, served, registerCleanup })
			const destroyReply = await destroyAs({ control, project, asked: served })
			expect(destroyReply).toMatchObject({
				type: 'destroyed',
			})
			const openReply = await openAs({ control, project, asked: other })
			expect(openReply).toMatchObject({
				type: 'opened',
				dialecteId: other.dialecteId,
			})
		},
	)

	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a fresh worker whose open of (A, x) was refused for its lock held elsewhere (%s), asked to open (B, x) → opened: a refused open serves nothing',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const { control } = twoDialectesWorker({ project, registerCleanup })
			const release = await holdLockOf({
				project,
				dialecteId: served.dialecteId,
				registerCleanup,
			})
			const refusedOpenReply = await openAs({ control, project, asked: served })
			expect(refusedOpenReply).toMatchObject({
				key: 'PROJECT_OPEN_ELSEWHERE',
			})
			release()
			const otherOpenReply = await openAs({ control, project, asked: other })
			expect(otherOpenReply).toMatchObject({
				type: 'opened',
				dialecteId: other.dialecteId,
			})
		},
	)

	it.each(Object.entries(SERVED_THEN_OTHER))(
		'a fresh worker that destroyed (B, x), asked to open (A, x) in the same instance (%s) → opened: a destroy serves nothing',
		async (_case, { served, other }) => {
			const project = uniqueProject()
			const holder = await closedAsServed({ project, served: other, registerCleanup })
			holder.end()
			const { control } = twoDialectesWorker({ project, registerCleanup })
			const destroyReply = await destroyAs({ control, project, asked: other })
			expect(destroyReply).toMatchObject({
				type: 'destroyed',
			})
			const openReply = await openAs({ control, project, asked: served })
			expect(openReply).toMatchObject({
				type: 'opened',
				dialecteId: served.dialecteId,
			})
		},
	)

	it.each([
		['A is the first dialecte, B the second', { destroyed: second, kept: first }],
		['A is the second dialecte, B the first', { destroyed: first, kept: second }],
	] as const)(
		'a fresh worker asked to destroy (B, x), A and B each holding a project x (%s) → B’s files removed, A’s project kept',
		async (_case, { destroyed, kept }) => {
			const project = uniqueProject()
			for (const served of [first, second]) {
				const holder = await closedAsServed({ project, served, registerCleanup })
				holder.end()
			}
			const fresh = twoDialectesWorker({ project, registerCleanup })
			const destroyReply = await destroyAs({ control: fresh.control, project, asked: destroyed })
			expect(destroyReply).toMatchObject({
				type: 'destroyed',
			})
			const destroyedPoolStatus = await poolState({ project, dialecteId: destroyed.dialecteId })
			expect(destroyedPoolStatus).toEqual({
				exists: false,
				files: 0,
			})
			const keptPoolStatus = await poolState({ project, dialecteId: kept.dialecteId })
			expect(keptPoolStatus).toMatchObject({
				exists: true,
			})
			const reader = twoDialectesWorker({ project, registerCleanup })
			const openReply = await openAs({ control: reader.control, project, asked: kept })
			expect(openReply).toMatchObject({
				type: 'opened',
			})
			const engine = await clientOf({ control: reader.control, clientId: 'reader' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([makeDocument({ id: kept.dialecteId })])
		},
	)

	it('a list holding one id twice, with another dialecte between → the first declaration of the id served: its hooks, its version accepted, the other version refused PROJECT_DIALECTE_VERSION_MISMATCH; the other dialecte served too', async () => {
		const project = uniqueProject()
		const scenario = 'same-id-twice'
		const { control } = twoDialectesWorker({ project, scenario, registerCleanup })
		const firstOpenReply = await openAs({ control, project, asked: first })
		expect(firstOpenReply).toMatchObject({
			type: 'opened',
			dialecteVersion: first.dialecteVersion,
		})
		const engine = await clientOf({ control, clientId: 'importer' })
		const imported = await engine.importFile({
			file: fixtureFile({ namespaceUri: FIRST.namespaceUri, body: sessionRecords(1) }),
			writeId: 'w-first-found',
		})
		expect(imported.diagnostics.map((diagnostic) => diagnostic.source)).toEqual([FIRST.source])
		const repeated = {
			dialecteId: first.dialecteId,
			dialecteVersion: REPEATED_FIXTURE.dialecteVersion,
		}
		const refusing = twoDialectesWorker({ project, scenario, registerCleanup })
		const repeatedOpenReply = await openAs({ control: refusing.control, project, asked: repeated })
		expect(repeatedOpenReply).toMatchObject({
			key: 'PROJECT_DIALECTE_VERSION_MISMATCH',
			meta: { dialecteId: first.dialecteId, engineVersion: first.dialecteVersion },
		})
		const besides = twoDialectesWorker({ project, scenario, registerCleanup })
		const secondOpenReply = await openAs({ control: besides.control, project, asked: second })
		expect(secondOpenReply).toMatchObject({
			type: 'opened',
			dialecteId: second.dialecteId,
		})
	})
})
