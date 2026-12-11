import {
	inMemoryTestStore,
	PROBE_EXTENSIONS,
	openScopedProject,
	type VersionedReadLog,
	versionedStore,
} from '../query/read-scope/read-scope.fixtures'
import {
	COUNTING_MODULES,
	PROBE_NEW_METHOD_MODULES,
	PROBE_SAME_METHOD_MODULES,
	SECOND_MODULES,
} from './extend.test-modules.constants'
import { modulesKeyed, thrownBy } from './reserved-keys.test-modules.constants'

import { afterEach, describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { XMLNS_DEFAULT_NAMESPACE } from '@/test'

import type { CountingQuery, CountingTransaction } from './extend.test-modules.types'

/** A document of two `A` elements, `one` and `two`, each without `AA_1`. */
const EXTEND_SOURCE_XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

/** Settles a write: its error, or nothing when it went through. */
async function settle(write: () => Promise<unknown>): Promise<unknown> {
	try {
		await write()
		return undefined
	} catch (thrown) {
		return thrown
	}
}

// `document.extend(modules)` answers a view of the same document with the modules bound; the Document it is called on
// is not changed.
describe('a Document extended with modules', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		const log: VersionedReadLog = []
		const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
		const opened = await openScopedProject({ store, log, sourceXml: EXTEND_SOURCE_XML })
		projects.push(opened.project)
		return opened
	}

	it('a transaction of the extended view → tx.<module> holds its query and transaction groups', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)

		const counted = await view.transaction(async (tx) => {
			const module = tx.counting
			expect(typeof module?.countChildren).toBe('function')
			expect(typeof module?.addChild).toBe('function')
			await module?.addChild({ ref: first, value: 'x' })
			return module?.countChildren()
		})

		expect(counted).toBe(1)
	})

	it('a prepare of the extended view → prepared.query.<module> holds its query groups, staged writes seen', async () => {
		const { document, first } = await open()
		const view = document.extend(COUNTING_MODULES)

		const prepared = await view.prepare(async (tx) => {
			await tx.counting.addChild({ ref: first, value: 'x' })
		})
		const counted = await prepared.query.counting.countChildren()
		prepared.discard()

		expect(counted).toBe(1)
	})

	it('the base Document after extend → unchanged, no module added', async () => {
		const { document } = await open()

		document.extend({ ...COUNTING_MODULES, ...PROBE_NEW_METHOD_MODULES })

		const query = document.query as unknown as CountingQuery
		expect(query.counting).toBeUndefined()
		expect(query.probe?.countChildren).toBeUndefined()
		expect(Object.keys(query.probe ?? {})).toEqual(Object.keys(PROBE_EXTENSIONS.probe.query))
		await document.transaction(async (tx) => {
			expect((tx as unknown as CountingTransaction).counting).toBeUndefined()
		})
	})

	it('a view extended again → the modules of both calls bound', async () => {
		const { document } = await open()

		const view = document.extend(COUNTING_MODULES).extend(SECOND_MODULES)

		const query = view.query
		expect(typeof query.counting.countChildren).toBe('function')
		expect(typeof query.second.noop).toBe('function')
	})

	it('a module of an existing key with a new method → merged', async () => {
		const { document } = await open()

		const view = document.extend(PROBE_NEW_METHOD_MODULES)

		const probe = view.query.probe
		expect(typeof probe.readTwice).toBe('function')
		expect(typeof probe.countChildren).toBe('function')
	})

	it('a module of an existing key with a same-named method → EXTENSION_METHOD_COLLISION, no view made', async () => {
		const { document } = await open()
		let view: unknown

		const thrown = await settle(async () => {
			view = document.extend(PROBE_SAME_METHOD_MODULES)
		})

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_METHOD_COLLISION')
		expect(view).toBeUndefined()
	})
})

// A module key naming a member of a query or transaction is refused by `extend`, and no view is made.
describe('a Document extended with a module keyed as a member', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		const log: VersionedReadLog = []
		const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
		const opened = await openScopedProject({ store, log, sourceXml: EXTEND_SOURCE_XML })
		projects.push(opened.project)
		return opened
	}

	it('a module keyed getRecord handed to extend → EXTENSION_NAME_RESERVED, no view made', async () => {
		const { document } = await open()
		const keysBefore = Object.keys(document.query)
		let view: unknown

		const thrown = thrownBy(function extendWithGetRecord() {
			view = document.extend(modulesKeyed('getRecord'))
		})

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
		expect(view).toBeUndefined()
		expect(Object.keys(document.query)).toEqual(keysBefore)
		expect(Object.hasOwn(document.query, 'getRecord')).toBe(false)
	})

	it('a module keyed store (an instance field) → EXTENSION_NAME_RESERVED', async () => {
		const { document } = await open()

		const thrown = thrownBy(() => document.extend(modulesKeyed('store')))

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})

	it('a module keyed kind → EXTENSION_NAME_RESERVED', async () => {
		const { document } = await open()

		const thrown = thrownBy(() => document.extend(modulesKeyed('kind')))

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})

	it('a module keyed toString → EXTENSION_NAME_RESERVED', async () => {
		const { document } = await open()

		const thrown = thrownBy(() => document.extend(modulesKeyed('toString')))

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})

	it('a module keyed labels next to a base module keyed probe → still merged', async () => {
		const { document } = await open()

		const view = document.extend(modulesKeyed('labels'))

		const query = view.query as unknown as {
			labels: { noop: unknown }
			probe: { readTwice: unknown }
		}
		expect(typeof query.labels.noop).toBe('function')
		expect(typeof query.probe.readTwice).toBe('function')
	})
})
