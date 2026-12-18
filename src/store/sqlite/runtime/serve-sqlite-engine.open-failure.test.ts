import { makeDocument } from '../../contract/store-contract.fixtures'
import { POOL_CAPACITY } from './runtime.constants'
import {
	clientOf,
	fixtureUrl,
	openMessage,
	poolFileDigests,
	uniqueProject,
} from './runtime.fixtures'
import { OPEN_FAILURE } from './runtime.fixtures.constants'
import { installWorkerTestHooks } from './serve-sqlite-engine.test.helpers'

import { describe, expect, it } from 'vitest'

import { rejectionKey } from '@/errors/errors.fixtures'

import type { RuntimeFixtureScenario } from './runtime.fixtures.types'

const { engineWorker, closedPoolWithDocument } = installWorkerTestHooks()

describe('an engine worker opening its project', () => {
	describe('an open that fails before its database is opened', () => {
		const failures = {
			'the dialecte fails to make its hooks': {
				scenario: 'hooks-fail',
				refusal: `Error: ${OPEN_FAILURE.hooks}`,
			},
			'the database cannot be opened': {
				scenario: 'database-fails',
				refusal: `Error: ${OPEN_FAILURE.database}`,
			},
		} satisfies Record<string, { scenario: RuntimeFixtureScenario; refusal: string }>

		it.each(Object.entries(failures))(
			'%s, on a new project → refused with that failure; the next engine makes the project',
			async (_label, { scenario, refusal }) => {
				const project = uniqueProject()
				const failing = engineWorker({ project, url: fixtureUrl({ scenario }) })
				const failingControlRequestRefusalKey = await rejectionKey({
					action: failing.control.request({
						message: openMessage({ project }),
						expect: 'opened',
					}),
				})
				expect(failingControlRequestRefusalKey).toBe(refusal)
				failing.end()
				const { control } = engineWorker({ project })
				await control.request({ message: openMessage({ project }), expect: 'opened' })
				const engine = await clientOf({ control, clientId: 'reader' })
				const engineDocuments = await engine.getDocuments()
				expect(engineDocuments).toEqual([])
			},
		)

		it('the database cannot be opened, on a project with a document → refused, the pool kept byte for byte: the next engine reads it', async () => {
			const project = uniqueProject()
			await closedPoolWithDocument({ project })
			const written = await poolFileDigests({ project })
			expect(Object.keys(written)).toHaveLength(POOL_CAPACITY)
			const failing = engineWorker({ project, url: fixtureUrl({ scenario: 'database-fails' }) })
			const failingControlRequestRefusalKey = await rejectionKey({
				action: failing.control.request({ message: openMessage({ project }), expect: 'opened' }),
			})
			expect(failingControlRequestRefusalKey).toBe(`Error: ${OPEN_FAILURE.database}`)
			const fileDigests = await poolFileDigests({ project })
			expect(fileDigests).toEqual(written)
			failing.end()
			const { control } = engineWorker({ project })
			await control.request({ message: openMessage({ project }), expect: 'opened' })
			const engine = await clientOf({ control, clientId: 'reader' })
			const engineDocuments = await engine.getDocuments()
			expect(engineDocuments).toEqual([makeDocument()])
		})
	})

	it('closed, then opened again in the same worker → the pool resumed, not installed, its data there', async () => {
		const project = uniqueProject()
		const { control } = engineWorker({ project })
		const opened = await control.request({ message: openMessage({ project }), expect: 'opened' })
		expect(opened.resumed).toBe(false)
		await (await clientOf({ control, clientId: 'writer' })).registerDocument(makeDocument())
		await control.request({ message: { type: 'close' }, expect: 'closed' })
		const reopened = await control.request({ message: openMessage({ project }), expect: 'opened' })
		expect(reopened.resumed).toBe(true)
		const client = await clientOf({ control, clientId: 'reader' })
		const documents = await client.getDocuments()
		expect(documents).toEqual([makeDocument()])
	})
})
