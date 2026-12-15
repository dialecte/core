import { openExtendProject, settle } from './extend.fixtures.constants'
import { COUNTING_MODULES } from './extend.test-modules.constants'

import { afterEach, describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'

// A view made by `document.extend(modules)` shares the transaction guard of the Document it comes from.
describe('a Document and its extended view - one transaction at a time', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		return openExtendProject({ projects })
	}

	it('a transaction on the view while one runs on the base → CONCURRENT_TRANSACTION', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)
		let inner: unknown

		await document.transaction(async () => {
			inner = await settle(() =>
				view.transaction(async (tx) => {
					await tx.counting.addChild({ ref: first, value: 'inner' })
				}),
			)
		})

		expect(toDialecteError(inner)?.key).toBe('CONCURRENT_TRANSACTION')
	})

	it('a transaction on the base while one runs on the view → CONCURRENT_TRANSACTION', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)
		let inner: unknown

		await view.transaction(async () => {
			inner = await settle(() =>
				document.transaction(async (tx) => {
					await tx.addChild(first, { tagName: 'AA_1', attributes: { aAA_1: 'inner' } })
				}),
			)
		})

		expect(toDialecteError(inner)?.key).toBe('CONCURRENT_TRANSACTION')
	})

	it('a prepared transaction of the base, discarded, then a transaction on the view → runs', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)

		const prepared = await document.prepare(async (tx) => {
			await tx.addChild(first, { tagName: 'AA_1', attributes: { aAA_1: 'dropped' } })
		})
		prepared.discard()
		const thrown = await settle(() =>
			view.transaction(async (tx) => {
				await tx.counting.addChild({ ref: first, value: 'kept' })
			}),
		)

		expect(thrown).toBeUndefined()
		const counted = await view.query.counting.countChildren()
		expect(counted).toBe(1)
	})
})
