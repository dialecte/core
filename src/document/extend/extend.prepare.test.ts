import { openExtendProject, settle } from './extend.fixtures.constants'
import {
	BROKEN_NESTED_MODULES,
	BUILD_ERROR,
	COUNTING_MODULES,
} from './extend.test-modules.constants'

import { afterEach, describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'

// A view made by `document.extend(modules)` refuses a prepare while another transaction runs.
describe('a Document and its extended view - one transaction at a time', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		return openExtendProject({ projects })
	}
	it('prepare on the view while a transaction runs on the base → CONCURRENT_TRANSACTION', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)
		let inner: unknown

		await document.transaction(async () => {
			inner = await settle(() =>
				view.prepare(async (tx) => {
					await tx.counting.addChild({ ref: first, value: 'inner' })
				}),
			)
		})

		expect(toDialecteError(inner)?.key).toBe('CONCURRENT_TRANSACTION')
	})

	it('prepare on the base while a transaction runs on the view → CONCURRENT_TRANSACTION', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)
		let inner: unknown

		await view.transaction(async () => {
			inner = await settle(() =>
				document.prepare(async (tx) => {
					await tx.addChild(first, { tagName: 'AA_1', attributes: { aAA_1: 'inner' } })
				}),
			)
		})

		expect(toDialecteError(inner)?.key).toBe('CONCURRENT_TRANSACTION')
	})

	it('a refused prepare → the guard counter unchanged, a later transaction runs', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)

		let refused: unknown
		await document.transaction(async () => {
			refused = await settle(() => view.prepare(async () => {}))
		})
		const thrown = await settle(() =>
			view.transaction(async (tx) => {
				await tx.counting.addChild({ ref: first, value: 'later' })
			}),
		)

		expect(toDialecteError(refused)?.key).toBe('CONCURRENT_TRANSACTION')
		expect(thrown).toBeUndefined()
		const counted = await view.query.counting.countChildren()
		expect(counted).toBe(1)
	})

	it('a prepare whose transaction cannot be built → the throw is raw, the guard counter unchanged, a later transaction runs', async () => {
		const { document, first } = await open()
		const view = document.extend(BROKEN_NESTED_MODULES)

		const thrown = await settle(() => view.prepare(async () => {}))
		const loading = view.state.loading
		const later = await settle(() =>
			document.transaction(async (tx) => {
				await tx.addChild(first, { tagName: 'AA_1', attributes: { aAA_1: 'later' } })
			}),
		)

		expect({ raw: thrown === BUILD_ERROR, loading, later }).toEqual({
			raw: true,
			loading: false,
			later: undefined,
		})
	})
})
