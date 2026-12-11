import {
	inMemoryTestStore,
	openScopedProject,
	PROBE_EXTENSIONS,
} from '../query/read-scope/read-scope.fixtures'
import { reservedModuleKeys } from './reserved-keys'

import { afterEach, describe, expect, it } from 'vitest'

import { XMLNS_DEFAULT_NAMESPACE } from '@/test'

/** A document of one `A` element. */
const RESERVED_SOURCE_XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

/** The names an object holds on its prototype chain, up to and including `Object.prototype`. */
function chainNames(target: object): string[] {
	const names: string[] = []
	let current: object | null = Object.getPrototypeOf(target)
	while (current) {
		names.push(...Object.getOwnPropertyNames(current))
		current = Object.getPrototypeOf(current)
	}
	return names
}

// The reserved set is computed from a built query and a built transaction, never written by hand.
describe('reservedModuleKeys', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		const store = inMemoryTestStore({ name: crypto.randomUUID() })
		const opened = await openScopedProject({ store, log: [], sourceXml: RESERVED_SOURCE_XML })
		projects.push(opened.project)
		return opened
	}

	it('the reserved set of a built query and of a built transaction → holds every own key and every verb of both', async () => {
		const { document } = await open()
		const query = document.query
		const names = new Set([...Object.keys(query), ...chainNames(query)])
		await document.transaction(async function readTransactionNames(tx) {
			for (const name of [...Object.keys(tx), ...chainNames(tx)]) names.add(name)
		})

		// The module keys the registry binds are not members of the base objects: left out, computed from the registry.
		const moduleKeys = new Set(Object.keys(PROBE_EXTENSIONS))

		expect(
			[...names].filter((name) => !moduleKeys.has(name) && !reservedModuleKeys().has(name)),
		).toEqual([])
		expect(reservedModuleKeys().has('getRecord')).toBe(true)
	})

	it('a lazily set member (_any, _validate, _anyTx) → in the set', () => {
		expect(
			['_any', '_validate', '_anyTx'].filter((name) => reservedModuleKeys().has(name)),
		).toEqual(['_any', '_validate', '_anyTx'])
	})
})
