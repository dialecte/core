import {
	inMemoryTestStore,
	openScopedProject,
	type VersionedReadLog,
	versionedStore,
} from '../query/read-scope/read-scope.fixtures'
import { COUNTING_MODULES } from './extend.test-modules.constants'

import { afterEach, describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { XMLNS_DEFAULT_NAMESPACE } from '@/test'

/** A document of two `A` elements, `one` and `two`, each without `AA_1`. */
const GUARD_SOURCE_XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

/** Settles a write: its error, or nothing when it went through. */
async function settle(write: () => Promise<unknown>): Promise<unknown> {
	try {
		await write()
		return undefined
	} catch (thrown) {
		return thrown
	}
}

// A view made by `document.extend(modules)` shares the transaction guard of the Document it comes from.
describe('a Document and its extended view - one transaction at a time', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		const log: VersionedReadLog = []
		const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
		const opened = await openScopedProject({ store, log, sourceXml: GUARD_SOURCE_XML })
		projects.push(opened.project)
		return opened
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
