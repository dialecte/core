import type { SCOPED_QUERY_METHODS } from './read-scope.constants'
import type { OwnershipProbeQuery } from './read-scope.ownership.test-modules.types'
import type { Store } from '@/store'

/** Public prototype members of `Query` that are not store reads of the document, each with why it opens no scope. */
export const UNSCOPED_QUERY_MEMBERS: Record<string, string> = {
	getDocumentInfo: 'reads the registry, not the records of the document',
	getOperations:
		'the override point a transaction uses to hand over its staged operations; reads nothing',
	readScoped:
		'the private helper every scoped verb calls to get its scope; it is not a read itself',
}

/** The runtime names a read scope once needed and that no public entry exports. */
export const REMOVED_ENTRY_NAMES = [
	'attachReadScopeWiring',
	'scopeReadMethods',
	'runInReadScope',
	'openReadScopeOf',
	'wireReadEpoch',
	'readEpochOf',
	'readScopedOf',
	'bindModules',
] as const

/** The arguments each scoped verb is called with in the ownership cases: the smallest that name a record of the document. */
export const SCOPED_VERB_ARGUMENTS = {
	getRoot: [],
	getRecord: [{ tagName: 'A', id: 'a' }],
	getDefinition: [{ tagName: 'A', id: 'a' }],
	getRecords: [[{ tagName: 'A', id: 'a' }]],
	getChild: [{ tagName: 'A', id: 'a' }, 'AA_1'],
	getChildren: [{ tagName: 'A', id: 'a' }, 'AA_1'],
	getChildrenOfEach: [[{ tagName: 'A', id: 'a' }], { tagName: 'AA_1' }],
	getRecordsByTagName: ['A'],
	findDescendants: [{ tagName: 'A', id: 'a' }],
	findDescendantsOfEach: [[{ tagName: 'A', id: 'a' }], { collect: ['AA_1'] }],
	findAncestors: [{ tagName: 'A', id: 'a' }],
	findAncestorsOfEach: [[{ tagName: 'A', id: 'a' }]],
	getTree: [{ tagName: 'A', id: 'a' }],
	getSnapshot: [],
	getAttribute: [{ tagName: 'A', id: 'a' }, { name: 'aA' }],
	getAttributes: [{ tagName: 'A', id: 'a' }],
	findByAttributes: [{ tagName: 'A', attributes: [] }],
} satisfies Record<(typeof SCOPED_QUERY_METHODS)[number], readonly unknown[]>

/** Query verbs of the ownership cases, added to a Document with `extend`: they keep or reuse the query they are given. */
export const OWNERSHIP_PROBE_EXTENSIONS = {
	ownership: {
		query: {
			keepQueryAfterAnswer: async function keepQueryAfterAnswer(query: OwnershipProbeQuery) {
				await Promise.resolve()
				return query
			},
			keepQueryThenReject: async function keepQueryThenReject(
				query: OwnershipProbeQuery,
				params: { keep: (query: OwnershipProbeQuery) => void },
			) {
				params.keep(query)
				await Promise.resolve()
				throw new Error('probe refusal')
			},
			readThenValidate: async function readThenValidate(
				query: OwnershipProbeQuery,
				parent: unknown,
			) {
				const params = { parent, tagName: 'A', attribute: 'aA', value: 'abc' }
				await query.validate.value(params)
				return query.validate.value(params)
			},
		},
	},
}

/** `store` with the name of each function member asked of it pushed on `touched`. */
export function touchRecordingStore(params: { store: Store; touched: string[] }): Store {
	const { store, touched } = params
	return new Proxy(store, {
		get: function memberOfStore(target, property) {
			const member: unknown = Reflect.get(target, property, target)
			if (typeof member !== 'function') return member
			touched.push(String(property))
			return member.bind(target)
		},
	})
}
