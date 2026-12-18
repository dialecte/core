import {
	CONTRACT_BYTE_ORDER_MARK,
	CONTRACT_NOT_XML_CHARACTER,
	CONTRACT_NOT_XML_WHITESPACE_ATTRIBUTE,
	CONTRACT_NOT_XML_WHITESPACE_TEXT,
	CONTRACT_XML_WHITESPACE_TEXT,
	KEPT_TEXTS,
} from './store-contract.constants'
import {
	commit,
	contractFile,
	expectRejectsWith,
	makeDocument,
	makeRecord,
} from './store-contract.fixtures'

import { expect } from 'vitest'

import { XML_DECLARATION } from '@/xml/build/xml-writer.constants'

import type { Store } from '../store.types'
import type { ImportedTextValue, KeptTextWrite, StoreContractCases } from './store-contract.types'

/**
 * A document (no path: a path refuses some of these characters), a record and a blob: `text` as the whole of
 * each value (a record's, an attribute's, a metadata field's) and at the start of every other text (ids,
 * names and keys stay apart and non-empty).
 */
function keptTextWrite(params: { text: string }): KeptTextWrite {
	const { text } = params
	const documentId = `${text}document`
	const record = makeRecord({
		id: `${text}record`,
		tagName: `${text}Tag`,
		namespace: { prefix: `${text}prefix`, uri: `${text}uri` },
		attributes: [{ name: `${text}name`, value: text }],
		value: text,
		parent: { id: `${text}parent`, tagName: `${text}ParentTag` },
		children: [{ id: `${text}child`, tagName: `${text}ChildTag` }],
	})
	return {
		document: makeDocument({
			id: documentId,
			name: `${text}name`,
			extension: `${text}.xml`,
			configKey: `${text}config`,
			writeId: `${text}import`,
			metadata: { [`${text}key`]: text },
		}),
		record,
		blob: {
			id: `${text}blob`,
			documentId,
			name: `${text}file`,
			mimeType: `${text}type`,
			createdAt: 0,
			attachedTo: [{ documentId, recordRef: record.id, attribute: `${text}name` }],
		},
		writeId: `${text}commit`,
	}
}
/** Every read of what `written` wrote answers it exactly as written. */
async function expectKeptAsWritten(params: {
	store: Store
	written: KeptTextWrite
}): Promise<void> {
	const { store, written } = params
	const { document, record, blob, writeId } = written
	const foundDocument = await store.getDocument(document.id)
	expect(foundDocument).toStrictEqual(document)
	const foundDocuments = await store.getDocuments()
	expect(foundDocuments).toStrictEqual([document])
	const foundRecord = await store.get(record.id, document.id)
	expect(foundRecord).toStrictEqual(record)
	const foundRecords = await store.getMany([record.id], document.id)
	expect(foundRecords).toStrictEqual([record])
	const recordsByDocument = await store.getByDocumentId(document.id)
	expect(recordsByDocument).toStrictEqual([record])
	const recordsByTag = await store.getByTagNameInDocument(record.tagName, document.id)
	expect(recordsByTag).toStrictEqual([record])
	const [entry] = await store.getChangeLog(document.id)
	expect(entry?.writeId).toBe(writeId)
	expect(entry?.operations.creates).toStrictEqual([record])
	const foundBlob = await store.getBlob(blob.id)
	expect(foundBlob?.entry).toStrictEqual(blob)
	const blobsByDocument = await store.getBlobsByDocument(document.id)
	expect(blobsByDocument).toStrictEqual([blob])
	const blobsByRecord = await store.getBlobsByRecord(document.id, record.id)
	expect(blobsByRecord).toStrictEqual([blob])
}
const keptTexts: StoreContractCases = Object.fromEntries(
	Object.entries(KEPT_TEXTS).map(([kind, text]) => [
		`${kind} as every value and at the start of every other text a store keeps → read back as written, after a reopen, an undo and a redo`,
		{
			needs: ['history', 'blobs'],
			act: async ({ store, reopen }) => {
				const written = keptTextWrite({ text })
				const { document, record, blob, writeId } = written
				await store.registerDocument(document)
				await commit({ store, documentId: document.id, writeId, creates: [record] })
				await store.addBlob(blob, new Blob(['kept']))
				await expectKeptAsWritten({ store, written })
				const reopened = await reopen()
				await expectKeptAsWritten({ store: reopened, written })
				await reopened.undo({ documentId: document.id, changeId: 'undo-1' })
				const recordAfterUndo = await reopened.get(record.id, document.id)
				expect(recordAfterUndo).toBeUndefined()
				await reopened.redo({ documentId: document.id, changeId: 'redo-1' })
				const recordAfterRedo = await reopened.get(record.id, document.id)
				expect(recordAfterRedo).toStrictEqual(record)
			},
		},
	]),
)
const keptTextOrder: StoreContractCases = {
	'ids that differ past U+FFFF → listed in UTF-16 order (a surrogate pair before U+FFFD)': {
		act: async ({ store }) => {
			const astral = '\u{1D11E}'
			const replacement = '\u{FFFD}'
			await store.registerDocument(makeDocument({ id: replacement }))
			await store.registerDocument(makeDocument({ id: astral }))
			await store.bulkWrite(astral, {
				creates: [makeRecord({ id: replacement }), makeRecord({ id: astral })],
			})
			const documents = await store.getDocuments()
			const documentIds = documents.map((held) => held.id)
			expect(documentIds).toEqual([astral, replacement])
			const records = await store.getByDocumentId(astral)
			const recordIds = records.map((held) => held.id)
			expect(recordIds).toEqual([astral, replacement])
		},
	},
}
/** `body` imported: the value `store` holds for its `AA_1` and, exported compact, the file's text. */
async function importedTextValue(params: {
	store: Store
	body: string
}): Promise<ImportedTextValue> {
	const { store, body } = params
	const { record } = await store.importFile({ file: contractFile({ body }) })
	const [held] = await store.getByTagNameInDocument('AA_1', record.id)
	const { file } = await store.exportFile({ documentId: record.id, options: { indent: false } })
	const exported = await file.text()
	return { value: held?.value, exported }
}
/**
 * Kept texts through an import and an export: the XML reader trims and collapses XML whitespace only (space, tab,
 * carriage return, line feed), in a text value; an attribute value is read as written.
 */
const keptTextExport: StoreContractCases = {
	'an attribute value beginning with a byte order mark, imported then exported compact → the file holds it as written':
		{
			needs: ['export'],
			act: async ({ store }) => {
				const bom = CONTRACT_BYTE_ORDER_MARK
				const body = `<A aA="${bom}1"><AA_1 aAA_1="${bom}x">text value</AA_1></A>`
				const { record } = await store.importFile({ file: contractFile({ body }) })
				const { file } = await store.exportFile({
					documentId: record.id,
					options: { indent: false },
				})
				const source = await contractFile({ body }).text()
				const exported = await file.text()
				expect(exported).toBe(`${XML_DECLARATION}${source}`)
			},
		},
	'an attribute value holding a no-break space and a line separator → stored and exported compact as written':
		{
			needs: ['export'],
			async act({ store }) {
				const value = CONTRACT_NOT_XML_WHITESPACE_ATTRIBUTE
				const body = `<A aA="1"><AA_1 aAA_1="${value}">x</AA_1></A>`
				const { record } = await store.importFile({ file: contractFile({ body }) })
				const [held] = await store.getByTagNameInDocument('AA_1', record.id)
				expect(held?.attributes).toStrictEqual([{ name: 'aAA_1', value }])
				const { file } = await store.exportFile({
					documentId: record.id,
					options: { indent: false },
				})
				const source = await contractFile({ body }).text()
				const exported = await file.text()
				expect(exported).toBe(`${XML_DECLARATION}${source}`)
			},
		},
	'a text value beginning with a byte order mark, holding a no-break space, ending with a line separator → stored and exported compact as written':
		{
			needs: ['export'],
			async act({ store }) {
				const text = CONTRACT_NOT_XML_WHITESPACE_TEXT
				const body = `<A aA="1"><AA_1 aAA_1="x">${text}</AA_1></A>`
				const { value, exported } = await importedTextValue({ store, body })
				expect(value).toBe(text)
				const source = await contractFile({ body }).text()
				expect(exported).toBe(`${XML_DECLARATION}${source}`)
			},
		},
	'a text value padded and split by XML whitespace → stored and exported trimmed, the inner run one space':
		{
			needs: ['export'],
			async act({ store }) {
				const { written, read } = CONTRACT_XML_WHITESPACE_TEXT
				const writtenBody = `<A aA="1"><AA_1 aAA_1="x">${written}</AA_1></A>`
				const readBody = `<A aA="1"><AA_1 aAA_1="x">${read}</AA_1></A>`
				const { value, exported } = await importedTextValue({
					store,
					body: writtenBody,
				})
				expect(value).toBe(read)
				const source = await contractFile({ body: readBody }).text()
				expect(exported).toBe(`${XML_DECLARATION}${source}`)
			},
		},
}
/** A character XML does not allow: no file is imported or exported holding it, on every store. */
const notXmlCharacters: StoreContractCases = {
	'a file holding a reference to a vertical tab in a text value → PARSE_ERROR, nothing kept': {
		async act({ store }) {
			const { reference, name } = CONTRACT_NOT_XML_CHARACTER
			const body = `<A aA="1"><AA_1 aAA_1="x">x${reference}</AA_1></A>`
			const file = contractFile({ body })
			await expectRejectsWith({
				action: store.importFile({ file }),
				key: 'PARSE_ERROR',
				meta: { reason: 'not-xml-character', character: name },
			})
			const documents = await store.getDocuments()
			expect(documents).toStrictEqual([])
		},
	},
	'a record a write gave a vertical tab → its export refused with XML_CHARACTER_NOT_ALLOWED, no file':
		{
			needs: ['export'],
			async act({ store }) {
				const { text, name } = CONTRACT_NOT_XML_CHARACTER
				const { record } = await store.importFile({
					file: contractFile({ body: '<A aA="1"><AA_1 aAA_1="x">x</AA_1></A>' }),
				})
				const [held] = await store.getByTagNameInDocument('AA_1', record.id)
				await store.bulkWrite(record.id, { updates: [{ recordId: held!.id, value: text }] })
				await expectRejectsWith({
					action: store.exportFile({ documentId: record.id }),
					key: 'XML_CHARACTER_NOT_ALLOWED',
					meta: { recordId: held!.id, tagName: 'AA_1', part: 'value', character: name },
				})
			},
		},
}

export const STORE_TEXT_KEPT_CASES: StoreContractCases = {
	...keptTexts,
	...keptTextOrder,
	...keptTextExport,
}

export const STORE_TEXT_INVALID_XML_CASES: StoreContractCases = notXmlCharacters
