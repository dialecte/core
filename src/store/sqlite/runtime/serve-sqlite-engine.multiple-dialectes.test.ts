import { sessionRecords } from '../../contract/store-contract.fixtures'
import { clientOf, fixtureFile, poolState, uniqueProject } from './runtime.fixtures'
import { UNSERVED_DIALECTE_VERSION } from './runtime.fixtures.constants'
import { multipleDialectesTestSupport } from './serve-sqlite-engine.multiple-dialectes.helpers'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

const { registerCleanup } = installWorkerTestHooks()
const {
	first,
	second,
	ungiven,
	IN_BOTH_ORDERS,
	twoDialectesWorker,
	openAs,
	destroyAs,
	holdLockOf,
	expectNothingMade,
} = multipleDialectesTestSupport()

describe('an engine worker given two dialectes', () => {
	it.each(Object.entries(IN_BOTH_ORDERS))(
		'a worker each, asked for %s → a project of each opened, each answer naming the dialecte asked, each running its own hooks and config',
		async (_order, asks) => {
			const project = uniqueProject()
			for (const { ref, source, configKey, namespaceUri } of asks) {
				const { control } = twoDialectesWorker({ project, registerCleanup })
				const openReply = await openAs({ control, project, asked: ref })
				expect(openReply).toMatchObject({
					type: 'opened',
					dialecteId: ref.dialecteId,
					dialecteVersion: ref.dialecteVersion,
				})
				const engine = await clientOf({ control, clientId: 'importer' })
				const imported = await engine.importFile({
					file: fixtureFile({ namespaceUri, body: sessionRecords(1) }),
					writeId: 'w-hooks',
				})
				// its hooks, its default config key, then its namespace written back by an export
				expect(imported.diagnostics.map((diagnostic) => diagnostic.source)).toEqual([source])
				expect(imported.record.configKey).toBe(configKey)
				const exported = await engine.exportFile({
					documentId: imported.record.id,
					exportId: 'e-config',
				})
				const exportedFileText = await exported.file.text()
				expect(exportedFileText).toContain(`xmlns="${namespaceUri}"`)
			}
			for (const { ref } of asks) {
				const poolStatus = await poolState({ project, dialecteId: ref.dialecteId })
				expect(poolStatus).toMatchObject({
					exists: true,
				})
			}
		},
	)

	it.each(['open', 'destroy'] as const)(
		'a dialecte it was not given, asked to %s while its lock is held elsewhere → failed PROJECT_DIALECTE_MISMATCH naming the ids given, not PROJECT_OPEN_ELSEWHERE; no file; the next message answered',
		async (verb) => {
			const project = uniqueProject()
			const { control } = twoDialectesWorker({ project, registerCleanup })
			const release = await holdLockOf({
				project,
				dialecteId: ungiven.dialecteId,
				registerCleanup,
			})
			const refused =
				verb === 'open'
					? await openAs({ control, project, asked: ungiven })
					: await destroyAs({ control, project, asked: ungiven })
			expect(refused).toMatchObject({
				key: 'PROJECT_DIALECTE_MISMATCH',
				detail: expect.stringContaining(ungiven.dialecteId),
			})
			expect(refused).toMatchObject({ detail: expect.stringContaining(first.dialecteId) })
			expect(refused).toMatchObject({ detail: expect.stringContaining(second.dialecteId) })
			expect(refused).toHaveProperty('meta', {
				project,
				realmDialecteId: ungiven.dialecteId,
				engineDialecteIds: [first.dialecteId, second.dialecteId],
			})
			release()
			await expectNothingMade({ project, dialecteId: ungiven.dialecteId })
			const openReply = await openAs({ control, project, asked: second })
			expect(openReply).toMatchObject({
				type: 'opened',
				dialecteId: second.dialecteId,
			})
		},
	)

	it.each(Object.entries(IN_BOTH_ORDERS))(
		'a given dialecte asked at another version, %s → PROJECT_DIALECTE_VERSION_MISMATCH for each, nothing created',
		async (_order, asks) => {
			const project = uniqueProject()
			const { control } = twoDialectesWorker({ project, registerCleanup })
			for (const { ref } of asks) {
				const asked = { dialecteId: ref.dialecteId, dialecteVersion: UNSERVED_DIALECTE_VERSION }
				const openReply = await openAs({ control, project, asked })
				expect(openReply).toMatchObject({
					key: 'PROJECT_DIALECTE_VERSION_MISMATCH',
					meta: {
						project,
						dialecteId: ref.dialecteId,
						engineVersion: ref.dialecteVersion,
						realmVersion: UNSERVED_DIALECTE_VERSION,
					},
				})
				await expectNothingMade({ project, dialecteId: ref.dialecteId })
			}
		},
	)
})
