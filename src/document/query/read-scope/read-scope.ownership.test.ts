import { SCOPED_QUERY_METHODS } from './read-scope.constants'
import { inMemoryTestStore, openScopedProject, versionedStore } from './read-scope.fixtures'
import {
	OWNERSHIP_PROBE_EXTENSIONS,
	REMOVED_ENTRY_NAMES,
	SCOPED_VERB_ARGUMENTS,
	touchRecordingStore,
	UNSCOPED_QUERY_MEMBERS,
} from './read-scope.ownership.test-modules.constants'

import { afterEach, describe, expect, it } from 'vitest'

import { Query } from '@/document'
import * as helpersEntry from '@/helpers'
import * as indexEntry from '@/index'
import * as sqliteEntry from '@/sqlite'
import * as testEntry from '@/test'
import { TEST_DIALECTE_CONFIG, XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE } from '@/test'
import * as utilsEntry from '@/utils'

import type { VersionedReadLog } from './read-scope.fixtures'
import type { OwnershipProbeQuery, ScopedName } from './read-scope.ownership.test-modules.types'

const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}`
const XML = /* xml */ `<Root ${ns}><A aA="one"/><A aA="two"/></Root>`

// The Document owns the read scope: a query carries no hidden key, a scoped call runs on a query of its own, and
// the scope ends with its call.
describe('read scope, owned by the Document', () => {
	const projects: Array<{ destroy: () => Promise<void> }> = []
	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open() {
		const log: VersionedReadLog = []
		const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
		const opened = await openScopedProject({ store, log, sourceXml: XML })
		projects.push(opened.project)
		return { ...opened, log }
	}

	it('a query of a Document → no own Symbol-keyed property', async () => {
		const { document } = await open()

		expect(Object.getOwnPropertySymbols(document.query)).toEqual([])
	})

	it('a scoped query inside a call → no Symbol-keyed property', async () => {
		const { document } = await open()

		const scoped = document.query.probe.keepQuery()

		expect(Object.getOwnPropertySymbols(scoped)).toEqual([])
	})

	it('the public entries → export none of the removed names', () => {
		const entries = [indexEntry, testEntry, utilsEntry, helpersEntry, sqliteEntry]
		const exported = entries.flatMap(function namesOf(entry) {
			return Object.keys(entry)
		})
		// @ts-expect-error the type is no longer exported from the entry
		const removedType: import('@/index').ReadScopeWiring | undefined = undefined

		expect({
			runtime: exported.filter(function isRemoved(name) {
				return (REMOVED_ENTRY_NAMES as readonly string[]).includes(name)
			}),
			type: removedType,
		}).toEqual({ runtime: [], type: undefined })
	})

	it('Query.prototype → no scoped method is patched', () => {
		const patched = SCOPED_QUERY_METHODS.filter(function isPatched(name) {
			return Reflect.get(Query.prototype, name).name === 'scopedMethod'
		})

		expect(patched).toEqual([])
	})

	it.each(SCOPED_QUERY_METHODS)(
		'a verb of SCOPED_QUERY_METHODS called on a Query with opens reads → asks the Document for a scoped query once: %s',
		async function askedOnce(name: ScopedName) {
			let opened = 0
			const store = inMemoryTestStore({ name: crypto.randomUUID() })
			function openScoped(): Query<typeof TEST_DIALECTE_CONFIG> {
				opened += 1
				return new Query({
					store,
					dialecteConfig: TEST_DIALECTE_CONFIG,
					documentId: 'doc',
					reads: { kind: 'none' },
				})
			}
			const touched: string[] = []
			const query = new Query({
				store: touchRecordingStore({ store, touched }),
				dialecteConfig: TEST_DIALECTE_CONFIG,
				documentId: 'doc',
				reads: { kind: 'opens', open: openScoped },
			})
			const verb = Reflect.get(query, name) as (...args: unknown[]) => Promise<unknown>

			// what the verb answers is not the case: its arguments only name a record the store may not hold
			await verb.apply(query, SCOPED_VERB_ARGUMENTS[name]).catch(function ignoreAnswer() {})

			expect({ opened, topLevelStoreTouched: touched.length > 0 }).toEqual({
				opened: 1,
				topLevelStoreTouched: false,
			})
		},
	)

	it('a public method of Query that reads the store → is listed in SCOPED_QUERY_METHODS', () => {
		const listed: readonly string[] = SCOPED_QUERY_METHODS
		const unlisted = Object.getOwnPropertyNames(Query.prototype).filter(function isUnlisted(name) {
			if (name === 'constructor') return false
			const descriptor = Object.getOwnPropertyDescriptor(Query.prototype, name)
			if (typeof descriptor?.value !== 'function') return false
			return !listed.includes(name) && !(name in UNSCOPED_QUERY_MEMBERS)
		})

		expect(unlisted).toEqual([])
	})

	it('a scoped call settling by resolve → its scope is closed afterwards', async () => {
		const { document, first, log } = await open()
		const kept = await document
			.extend(OWNERSHIP_PROBE_EXTENSIONS)
			.query.ownership.keepQueryAfterAnswer()

		await kept.getRecord(first)
		await kept.getRecord(first)

		expect(log).toEqual([
			{ member: 'get', first: first.id },
			{ member: 'get', first: first.id },
		])
	})

	it('a scoped call settling by rejection → its scope is closed afterwards', async () => {
		const { document, first, log } = await open()
		const kept: OwnershipProbeQuery[] = []
		function keep(query: OwnershipProbeQuery) {
			kept.push(query)
		}

		await document
			.extend(OWNERSHIP_PROBE_EXTENSIONS)
			.query.ownership.keepQueryThenReject({ keep })
			.catch(function ignoreRefusal() {})
		await kept[0]?.getRecord(first)
		await kept[0]?.getRecord(first)

		expect({ kept: kept.length, reads: log }).toEqual({
			kept: 1,
			reads: [
				{ member: 'get', first: first.id },
				{ member: 'get', first: first.id },
			],
		})
	})

	it('a scoped query inside a call → a new Query of the Document, not a child of doc.query', async () => {
		const { document } = await open()
		const query = document.query

		const scoped = query.probe.keepQuery()

		expect({
			prototypeIsQuery: Object.getPrototypeOf(scoped) === Query.prototype,
			prototypeIsTopLevel: Object.getPrototypeOf(scoped) === query,
		}).toEqual({ prototypeIsQuery: true, prototypeIsTopLevel: false })
	})

	it('validate.* inside a call → reads through the call’s scope', async () => {
		const { document, log } = await open()
		const root = await document.query.getRoot()
		log.length = 0

		await document
			.extend(OWNERSHIP_PROBE_EXTENSIONS)
			.query.ownership.readThenValidate({ tagName: 'Root', id: root.id })

		expect(log).toEqual([{ member: 'get', first: root.id }])
	})
})
