import type { StoreReadMember } from '../get/record/count-records-moved.types'
import type { VersionedReadMember } from '@/store'

/** The dev perf tally of each store read member: `core::store::<tally>` and `core::store::records.<tally>`. */
export const STORE_READ_TALLY: Record<VersionedReadMember, StoreReadMember> = {
	get: 'get',
	getMany: 'getMany',
	getByTagNameInDocument: 'getByTagName',
	getByAttributes: 'getByAttributes',
	getByDocumentId: 'getByDocumentId',
}

/**
 * The public read methods of `Query` that run through its `readScoped`, so a call on a query that has no open scope
 * asks its Document for one: every method whose reads go through the store. `getDocumentInfo` reads the registry,
 * not the document's records.
 */
export const SCOPED_QUERY_METHODS = [
	'getRoot',
	'getRecord',
	'getDefinition',
	'getRecords',
	'getChild',
	'getChildren',
	'getChildrenOfEach',
	'getRecordsByTagName',
	'findDescendants',
	'findDescendantsOfEach',
	'findAncestors',
	'findAncestorsOfEach',
	'getTree',
	'getSnapshot',
	'getAttribute',
	'getAttributes',
	'findByAttributes',
] as const

/** The changes another realm tells of a document's records: each one empties every read scope of the document. */
export const READ_SCOPE_VOIDING_MESSAGES: ReadonlySet<string> = new Set([
	'commit',
	'init-empty-document',
	'document-removed',
	'document-imported',
])
