import {
	inMemoryTestStore,
	openScopedProject,
	READ_SCOPE_DIALECTE,
	versionedStore,
} from '../query/read-scope/read-scope.fixtures'
import { countedGets, loggingVersionedReads } from './extend.copies.fixtures'

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { toRef } from '@/helpers'
import * as copyA from '@/index'
import { withSqliteStorage } from '@/store/sqlite/sqlite-storage.fixtures'
import { XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE } from '@/test'
import { testStoreFor } from '@/test/test-storage'

import type { VersionedReadLog } from '../query/read-scope/read-scope.fixtures'
import type * as ModulesFile from './extend.copies.modules.constants'
import type { KeptQuery, ModuleQuery } from './extend.copies.modules.types'
import type { Store } from '@/store'
import type { AnyRawRecord } from '@/types'

const XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

// A Document of this copy of core, extended with modules whose code is loaded from a second copy of core, runs each call
// in one read scope: the records a call reads twice are read once from the store. The reads are counted at the store.
describe('a Document extended with modules, whichever copy of core their code comes from', () => {
	let copyB: typeof copyA
	let modules: typeof ModulesFile
	const projects: Array<{ destroy: () => Promise<void> }> = []

	beforeAll(async () => {
		vi.resetModules()
		copyB = await import('@/index')
		modules = await import('./extend.copies.modules.constants')
	})

	afterEach(async () => {
		await Promise.all(projects.map((project) => project.destroy()))
		projects.length = 0
	})

	/** A Project of this copy of core over `store` (its reads logged in `log`): the base Document and a ref. */
	async function open(params: { store: Store; log: VersionedReadLog }) {
		const opened = await openScopedProject({ ...params, sourceXml: XML })
		projects.push(opened.project)
		expect(Object.getPrototypeOf(opened.document)).toBe(copyA.Document.prototype)
		expect(copyB.Query).not.toBe(copyA.Query)
		expect(modules.moduleCore.toRef).not.toBe(toRef)
		return opened
	}

	async function openOnMemory() {
		const log: VersionedReadLog = []
		const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
		return { ...(await open({ store, log })), log }
	}

	function idsOf(answers: (AnyRawRecord | undefined)[]) {
		return answers.map((record) => record?.id)
	}

	it('a SQLite-backed Document extended with modules whose code imports a second copy of core → one store read per record read twice in one call', async () => {
		withSqliteStorage()
		const sqlite = await testStoreFor({
			storage: { type: 'sqlite' },
			name: crypto.randomUUID(),
			dialecte: READ_SCOPE_DIALECTE,
		})
		if (sqlite.type !== 'custom') throw new Error('the sqlite test storage is a custom store')
		const log: VersionedReadLog = []
		const { document, first } = await open({
			store: loggingVersionedReads({ store: sqlite.store, log }),
			log,
		})

		// the control: the module's plain verb on this copy's query finds no scope to join, one scope per read
		await modules.LOCAL_MODULES.labels.query.readTwice(
			document.query as unknown as ModuleQuery,
			first,
		)
		expect(log).toEqual([
			{ member: 'get', first: first.id },
			{ member: 'get', first: first.id },
		])
		log.length = 0

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.readTwice(first)
				return { ids: idsOf(answers), reads: log }
			})(),
		).resolves.toEqual({
			ids: [first.id, first.id],
			reads: [{ member: 'get', first: first.id }],
		})
		expect((document.query as unknown as Record<string, unknown>).labels).toBeUndefined()
	})

	it('the same call on the versioned in-memory store → one store read', async () => {
		const { document, first, log } = await openOnMemory()

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.readTwice(first)
				return { ids: idsOf(answers), reads: log }
			})(),
		).resolves.toEqual({
			ids: [first.id, first.id],
			reads: [{ member: 'get', first: first.id }],
		})
	})

	it('a local verb calling another local verb through query.<module> on the extended view → one scope for both', async () => {
		const { document, first, log } = await openOnMemory()

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.readViaLocal(first)
				return { ids: idsOf(answers), reads: log }
			})(),
		).resolves.toEqual({
			ids: [first.id, first.id],
			reads: [{ member: 'get', first: first.id }],
		})
	})

	it('a local verb calling a dialecte verb through query.<module> → one scope for both', async () => {
		const { document, first, log } = await openOnMemory()

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.readViaDialecte(first)
				return { ids: idsOf(answers), reads: log }
			})(),
		).resolves.toEqual({
			ids: [first.id, first.id],
			reads: [{ member: 'get', first: first.id }],
		})
	})

	it('an extended view on a store without versioned reads → modules bound, no scope, the same answers', async () => {
		const log: VersionedReadLog = []
		const counted = countedGets({ store: inMemoryTestStore({ name: crypto.randomUUID() }) })
		const { document, first } = await open({ store: counted.store, log })
		counted.reset()

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.readTwice(first)
				return {
					values: answers.map((record) => record?.attributes[0]?.value),
					gets: counted.count(),
				}
			})(),
		).resolves.toEqual({ values: ['one', 'one'], gets: 2 })
	})

	it('a module verb throwing synchronously → its scope closed; the next call opens a fresh one', async () => {
		const { document, first, log } = await openOnMemory()
		const error = new Error('thrown by the verb')

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				let kept: KeptQuery | undefined
				let thrown: unknown
				try {
					view.query.labels.throwAfterRead({
						ref: first,
						error,
						keep: (value) => {
							kept = value
						},
					})
				} catch (caught) {
					thrown = caught
				}
				await kept?.started
				const afterStarted = log.length
				await kept?.query.getRecord(first)
				const afterKept = log.length
				await view.query.labels.readTwice(first)
				return {
					thrownIsTheError: thrown === error,
					afterStarted,
					afterKept,
					afterNext: log.length,
				}
			})(),
		).resolves.toEqual({
			thrownIsTheError: true,
			afterStarted: 1,
			afterKept: 2,
			afterNext: 3,
		})
	})

	it("a module with nested groups on the view → each leaf bound and in the call's scope", async () => {
		const { document, first, log } = await openOnMemory()

		await expect(
			(async () => {
				const view = document.extend(modules.LOCAL_MODULES)
				const answers = await view.query.labels.nested.deep.readTwice(first)
				return {
					bound: typeof view.query.labels.nested.deep.readTwice,
					ids: idsOf(answers),
					reads: log,
				}
			})(),
		).resolves.toEqual({
			bound: 'function',
			ids: [first.id, first.id],
			reads: [{ member: 'get', first: first.id }],
		})
	})

	it('an error thrown by copy A inside a copy B module → toDialecteError of copy B reads its key', async () => {
		const { document, first } = await openOnMemory()
		const error = copyA.createDialecteError('ELEMENT_NOT_FOUND', { detail: 'built by copy A' })
		let kept: KeptQuery | undefined
		let thrown: unknown

		try {
			document.extend(modules.LOCAL_MODULES).query.labels.throwAfterRead({
				ref: first,
				error,
				keep: (value) => {
					kept = value
				},
			})
		} catch (caught) {
			thrown = caught
		}
		await kept?.started

		expect(thrown).toBe(error)
		expect(copyB.toDialecteError(thrown)?.key).toBe('ELEMENT_NOT_FOUND')
	})
})
