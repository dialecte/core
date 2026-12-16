import { CONTRACT_LONE_SURROGATE_TEXT, CONTRACT_REPLACED_TEXT } from './store-contract.constants'
import {
	commit,
	deletedRef,
	expectRejectsWith,
	makeDocument,
	makeRecord,
} from './store-contract.fixtures'

import { expect } from 'vitest'

import type { Store } from '../store.types'
import type { KeyedCall, StoreContractCases } from './store-contract.types'
import type { BlobRecord } from '@/types'

const LONE = CONTRACT_LONE_SURROGATE_TEXT
const TWIN = CONTRACT_REPLACED_TEXT
/** The twin's blob: attached to the twin's record of the twin's document. */
const TWIN_BLOB: BlobRecord = {
	id: TWIN,
	documentId: TWIN,
	name: 'file.bin',
	createdAt: 0,
	attachedTo: [{ documentId: TWIN, recordRef: TWIN }],
}
/** A document, a record (also its tag), a commit and a blob, each keyed by the twin of `LONE`. */
async function seedTwin(store: Store): Promise<void> {
	await store.registerDocument(makeDocument({ id: TWIN }))
	await commit({
		store,
		documentId: TWIN,
		writeId: TWIN,
		creates: [makeRecord({ id: TWIN, tagName: TWIN }), makeRecord({ id: 'r2' })],
	})
	await store.addBlob(TWIN_BLOB, new Blob(['twin']))
}
/**
 * What the store holds of the twin: its documents, records, blobs, and the records its history touched (a
 * commit touching nothing still adds an entry).
 */
async function twinState(store: Store): Promise<unknown> {
	const history = await store.getChangeLog(TWIN)
	return {
		documents: await store.getDocuments(),
		records: await store.getByDocumentId(TWIN),
		blobs: await store.getBlobsByDocument(TWIN),
		touched: history.flatMap(({ operations }) => [
			...operations.creates,
			...operations.updates.flatMap(({ before, after }) => [before, after]),
			...operations.deletes,
		]),
	}
}
/** Each store member taking a key, called with `LONE` at one key place (never a value the store keeps). */
const KEYED_CALLS: Record<string, KeyedCall> = {
	getDocument: { call: (store) => store.getDocument(LONE), answers: undefined },
	isDocumentReadable: { call: (store) => store.isDocumentReadable(LONE), answers: false },
	'get, by its id': { call: (store) => store.get(LONE, TWIN), answers: undefined },
	'get, by its document': { call: (store) => store.get(TWIN, LONE), answers: undefined },
	getMany: { call: (store) => store.getMany([LONE], TWIN), answers: [undefined] },
	getByDocumentId: { call: (store) => store.getByDocumentId(LONE), answers: [] },
	count: { call: (store) => store.count(LONE), answers: 0 },
	'getByTagNameInDocument, by its tag': {
		call: (store) => store.getByTagNameInDocument(LONE, TWIN),
		answers: [],
	},
	'getByTagNameInDocument, by its document': {
		call: (store) => store.getByTagNameInDocument(TWIN, LONE),
		answers: [],
	},
	getWriteOutcome: {
		call: (store) => store.getWriteOutcome({ writeId: LONE }),
		answers: 'not-applied',
	},
	getHistoryStatus: {
		call: async (store) => {
			const { canUndo, canRedo } = await store.getHistoryStatus(LONE)
			return { canUndo, canRedo }
		},
		answers: { canUndo: false, canRedo: false },
	},
	getChangeLog: { call: (store) => store.getChangeLog(LONE), answers: [] },
	undo: { call: (store) => store.undo({ documentId: LONE, changeId: 'undo-1' }), answers: false },
	redo: { call: (store) => store.redo({ documentId: LONE, changeId: 'redo-1' }), answers: false },
	getBlob: { call: (store) => store.getBlob(LONE), answers: undefined },
	getBlobsByDocument: { call: (store) => store.getBlobsByDocument(LONE), answers: [] },
	'getBlobsByRecord, by its document': {
		call: (store) => store.getBlobsByRecord(LONE, TWIN),
		answers: [],
	},
	'getBlobsByRecord, by its record': {
		call: (store) => store.getBlobsByRecord(TWIN, LONE),
		answers: [],
	},
	exportFile: {
		needs: ['export'],
		call: (store) => store.exportFile({ documentId: LONE }),
		refused: 'DOCUMENT_NOT_REGISTERED',
	},
	updateDocument: {
		call: (store) => store.updateDocument(LONE, { name: 'renamed' }),
		answers: undefined,
	},
	removeDocument: { call: (store) => store.removeDocument(LONE), answers: undefined },
	'bulkWrite, by its document': {
		call: (store) => store.bulkWrite(LONE, { creates: [makeRecord({ id: 'r9' })] }),
		refused: 'DOCUMENT_NOT_REGISTERED',
	},
	"bulkWrite, a patch's record": {
		call: (store) => store.bulkWrite(TWIN, { updates: [{ recordId: LONE, value: 'patched' }] }),
		answers: undefined,
	},
	'bulkWrite, a delete': {
		call: (store) => store.bulkWrite(TWIN, { deletes: [LONE] }),
		answers: undefined,
	},
	'commit, by its document': {
		call: (store) => commit({ store, documentId: LONE, creates: [makeRecord({ id: 'r9' })] }),
		refused: 'DOCUMENT_NOT_REGISTERED',
	},
	"commit, an update's record": {
		call: (store) => commit({ store, documentId: TWIN, updates: [makeRecord({ id: LONE })] }),
		refused: 'STORE_RECORD_NOT_FOUND',
		meta: { documentId: TWIN, recordId: LONE },
	},
	'commit, a delete': {
		call: (store) => commit({ store, documentId: TWIN, deletes: [deletedRef(LONE)] }),
		answers: undefined,
	},
	'addBlob, its owner': {
		call: (store) =>
			store.addBlob({ ...TWIN_BLOB, id: 'b9', documentId: LONE, attachedTo: [] }, new Blob(['x'])),
		refused: 'DOCUMENT_NOT_REGISTERED',
	},
	'attachBlob, its blob': {
		call: (store) => store.attachBlob(LONE, { documentId: TWIN, recordRef: 'r2' }),
		refused: 'STORE_BLOB_NOT_FOUND',
	},
	'detachBlob, its blob': {
		call: (store) => store.detachBlob(LONE, { documentId: TWIN, recordRef: TWIN }),
		refused: 'STORE_BLOB_NOT_FOUND',
	},
	"detachBlob, its reference's document": {
		call: (store) => store.detachBlob(TWIN, { documentId: LONE, recordRef: TWIN }),
		answers: undefined,
	},
	"detachBlob, its reference's record": {
		call: (store) => store.detachBlob(TWIN, { documentId: TWIN, recordRef: LONE }),
		answers: undefined,
	},
	removeBlob: { call: (store) => store.removeBlob(LONE), answers: undefined },
	reconcile: { call: (store) => store.reconcile(LONE), answers: undefined },
}
const keysNamingNothing: StoreContractCases = Object.fromEntries(
	Object.entries(KEYED_CALLS).map(([member, keyedCall]) => [
		`${member} with a key holding a lone surrogate, its twin holding U+FFFD held → the answer for a key not held, the twin as it was`,
		{
			needs: ['history', 'blobs', ...(keyedCall.needs ?? [])],
			act: async ({ store }) => {
				await seedTwin(store)
				const before = await twinState(store)
				if ('refused' in keyedCall) {
					await expectRejectsWith({
						action: keyedCall.call(store),
						key: keyedCall.refused,
						meta: keyedCall.meta,
					})
				} else {
					const callAnswer = await keyedCall.call(store)
					expect(callAnswer).toStrictEqual(keyedCall.answers)
				}
				const stateAfterCall = await twinState(store)
				expect(stateAfterCall).toStrictEqual(before)
			},
		},
	]),
)

export const STORE_TEXT_KEY_CASES: StoreContractCases = keysNamingNothing
