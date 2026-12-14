import {
	inMemoryTestStore,
	openScopedProject,
	versionedStore,
} from './query/read-scope/read-scope.fixtures'

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import * as copyA from '@/index'
import { XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE } from '@/test'

import type * as ModulesFile from './kind.test-modules.constants'
import type { VersionedReadLog } from './query/read-scope/read-scope.fixtures'

const XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

// A query and a transaction each tell their kind, whichever copy of core the code asking is loaded from.
describe('the kind of a query and of a transaction', () => {
	let copyB: typeof copyA
	let modules: typeof ModulesFile
	const projects: Array<{ destroy: () => Promise<void> }> = []

	beforeAll(async () => {
		vi.resetModules()
		copyB = await import('@/index')
		modules = await import('./kind.test-modules.constants')
	})

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	async function open(params: { log: VersionedReadLog }) {
		const store = versionedStore({
			store: inMemoryTestStore({ name: crypto.randomUUID() }),
			log: params.log,
		})
		const opened = await openScopedProject({ store, log: params.log, sourceXml: XML })
		projects.push(opened.project)
		return opened
	}

	it("doc.query → kind 'query'", async () => {
		const { document } = await open({ log: [] })

		expect(document.query.kind).toBe('query')
	})

	it("a transaction → kind 'transaction'", async () => {
		const { document } = await open({ log: [] })
		const kinds: unknown[] = []

		await document.transaction(async function readKind(tx) {
			kinds.push(tx.kind)
		})

		expect(kinds).toEqual(['transaction'])
	})

	it("prepared.query → kind 'transaction'", async () => {
		const { document } = await open({ log: [] })

		const prepared = await document.prepare(async function stageNothing() {})

		expect(prepared.query.kind).toBe('transaction')
		prepared.discard()
	})

	it("a module of a second copy of core testing query.kind inside a transaction → 'transaction'", async () => {
		const { document } = await open({ log: [] })
		expect(copyB.Transaction).not.toBe(copyA.Transaction)
		const seen: unknown[] = []

		const view = document.extend(modules.KIND_MODULES)
		await view.transaction(async function callModule(tx) {
			seen.push(tx.seen.seeKind())
		})

		// the control: the class test of the second copy fails on this copy's transaction, the kind does not
		expect(seen).toEqual([{ kind: 'transaction', byClass: false }])
	})

	it("a module verb run through doc.extend on doc.query over a versioned store → its query argument has kind 'query'", async () => {
		const { document } = await open({ log: [] })
		const received: unknown[] = []
		const view = document.extend({
			seen: {
				query: {
					keep: async function keep(query: unknown) {
						received.push(query)
					},
				},
			},
		})
		const topQuery = view.query

		await topQuery.seen.keep()

		const [argument] = received
		expect({
			kind: (argument as { kind?: unknown }).kind,
			scopedChild: Object.getPrototypeOf(argument) === topQuery,
		}).toEqual({ kind: 'query', scopedChild: false })
	})
})
