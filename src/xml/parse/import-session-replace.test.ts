import { parseXmlFile } from './parse-xml-document'

import { describe, expect, it, vi } from 'vitest'

import { DIALECTE_TEST_NAMESPACES, TEST_DIALECTE_CONFIG } from '@/test'

import type { ParseTarget } from './parse-xml-document.types'
import type { AnyRawRecord, BeforeImportRecordParams, ImportSession } from '@/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

const NS = DIALECTE_TEST_NAMESPACES

/** A whole document of the test dialecte: a Root holding an A with an AA_1, and a B with `aB` holding a BB_1. */
const DOCUMENT = `<Root xmlns="${NS.default.uri}"><A aA="1"><AA_1 aAA_1="x"/></A><B aB="given"><BB_1/></B></Root>`

/** A parse target keeping the records the file stored. */
function keepingStore(): ParseTarget & { stored: () => AnyRawRecord[] } {
	const records: AnyRawRecord[] = []
	return {
		stored: () => records,
		bulkWrite: vi.fn(async (_documentId: string, writes: { creates?: AnyRawRecord[] }) => {
			records.push(...(writes.creates ?? []))
		}) as unknown as ParseTarget['bulkWrite'],
		writeSession: vi.fn(async () => {}),
	}
}

/** Parse the document with a session replacing records as `replace` says; the store it wrote to. */
async function parseReplacing(params: {
	replace: (params: BeforeImportRecordParams) => AnyRawRecord | void
}): Promise<AnyRawRecord[]> {
	const { replace } = params
	const store = keepingStore()
	const session: ImportSession = { beforeImportRecord: replace }
	await parseXmlFile({
		file: new File([DOCUMENT], 'plant.xml', { type: 'application/xml' }),
		documentId: 'doc-1',
		configKey: 'cfg',
		store,
		config: TEST_DIALECTE_CONFIG,
		hooks: { createImportSession: () => session },
	})
	return store.stored()
}

/** The tag, attributes and value of each record stored, in storing order. */
function contentOf(params: { records: AnyRawRecord[] }): {
	tagName: string
	attributes: { name: string; value: string }[]
	value: string
}[] {
	return params.records.map((record) => ({
		tagName: record.tagName,
		attributes: record.attributes.map((attribute) => ({
			name: attribute.name,
			value: attribute.value,
		})),
		value: record.value,
	}))
}

/** The handed record of `tagName` with its attributes swapped for `attributes`; any other record handed back as is. */
function withAttributesOn(params: {
	tagName: string
	attributes: { name: string; value: string }[]
}): (recordParams: BeforeImportRecordParams) => AnyRawRecord | void {
	const { tagName, attributes } = params
	return function replaceAttributes({ record }) {
		if (record.tagName !== tagName) return
		return { ...record, attributes }
	}
}

/** A change to the handed B that touches what core keeps: the field it changes and the replacement. */
type IdentityChange = {
	field: string
	change: (params: { record: AnyRawRecord }) => AnyRawRecord
}

const IDENTITY_CHANGES: Record<string, IdentityChange> = {
	'another id': {
		field: 'id',
		change: ({ record }) => ({ ...record, id: `${record.id}-other` }),
	},
	'another tag name': {
		field: 'tagName',
		change: ({ record }) => ({ ...record, tagName: 'A' }),
	},
	'another namespace': {
		field: 'namespace',
		change: ({ record }) => ({ ...record, namespace: NS.ext }),
	},
	'another parent': {
		field: 'parent',
		change: ({ record }) => ({ ...record, parent: { id: 'elsewhere', tagName: 'Root' } }),
	},
	'a child under another tag name': {
		field: 'children',
		change: ({ record }) => ({
			...record,
			children: record.children.map((child) => ({ ...child, tagName: 'AA_1' })),
		}),
	},
	'a child added': {
		field: 'children',
		change: ({ record }) => ({ ...record, children: [{ id: 'stray', tagName: 'BB_1' }] }),
	},
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('a record the import session hands back', () => {
	it('the session hands back another B -> that B stored in place of the one handed', async () => {
		const stored = parseReplacing({
			replace: withAttributesOn({ tagName: 'B', attributes: [{ name: 'aB', value: 'replaced' }] }),
		}).then((records) => contentOf({ records }).filter((record) => record.tagName === 'B'))
		await expect(stored).resolves.toEqual([
			{ tagName: 'B', attributes: [{ name: 'aB', value: 'replaced' }], value: '' },
		])
	})

	it('the session hands back nothing -> the record handed stored', async () => {
		const stored = parseReplacing({ replace: () => undefined }).then((records) =>
			contentOf({ records }).filter((record) => record.tagName === 'B'),
		)
		await expect(stored).resolves.toEqual([
			{ tagName: 'B', attributes: [{ name: 'aB', value: 'given' }], value: '' },
		])
	})

	it('the session hands back what is no record (an arrow giving what it pushed) -> the record handed stored', async () => {
		const pushed: string[] = []
		const stored = parseReplacing({
			replace: ({ record }) => pushed.push(record.id) as unknown as AnyRawRecord,
		}).then((records) => contentOf({ records }).filter((record) => record.tagName === 'B'))
		await expect(stored).resolves.toEqual([
			{ tagName: 'B', attributes: [{ name: 'aB', value: 'given' }], value: '' },
		])
	})

	it('the session hands back another Root -> that Root stored', async () => {
		const stored = parseReplacing({
			replace: withAttributesOn({ tagName: 'Root', attributes: [{ name: 'note', value: 'r' }] }),
		}).then((records) => records.filter((record) => record.tagName === 'Root'))
		await expect(stored.then((records) => contentOf({ records }))).resolves.toEqual([
			{ tagName: 'Root', attributes: [{ name: 'note', value: 'r' }], value: '' },
		])
		await expect(
			stored.then((records) =>
				records.flatMap((record) => record.children.map((child) => child.tagName)),
			),
		).resolves.toEqual(['A', 'B'])
	})

	it('the session hands back null -> the record handed stored', async () => {
		const stored = parseReplacing({
			replace: () => null as unknown as AnyRawRecord,
		}).then((records) => contentOf({ records }).filter((record) => record.tagName === 'B'))
		await expect(stored).resolves.toEqual([
			{ tagName: 'B', attributes: [{ name: 'aB', value: 'given' }], value: '' },
		])
	})

	describe('a B handed back changing what core keeps -> the import refused, IMPORT_FAILED naming the field (nothing kept: the store contract)', () => {
		it.each(Object.entries(IDENTITY_CHANGES))('%s', async (_name, identityChange) => {
			const parsing = parseReplacing({
				replace: function changeB({ record }) {
					if (record.tagName !== 'B') return
					return identityChange.change({ record })
				},
			})
			await expect(parsing).rejects.toMatchObject({
				cause: {
					key: 'IMPORT_FAILED',
					meta: { reason: 'session-replacement-changes-record', field: identityChange.field },
				},
			})
		})
	})

	describe('a B changed in place where core keeps it -> the import refused, IMPORT_FAILED naming the field', () => {
		it('its id changed, nothing handed back', async () => {
			const parsing = parseReplacing({
				replace: function renameInPlace({ record }) {
					if (record.tagName !== 'B') return
					Object.assign(record, { id: `${record.id}-other` })
				},
			})
			await expect(parsing).rejects.toMatchObject({
				cause: {
					key: 'IMPORT_FAILED',
					meta: { reason: 'session-replacement-changes-record', field: 'id' },
				},
			})
		})

		it('a child added to its children, the record handed back', async () => {
			const parsing = parseReplacing({
				replace: function addChildInPlace({ record }) {
					if (record.tagName !== 'B') return
					record.children.push({ id: 'stray', tagName: 'BB_1' })
					return record
				},
			})
			await expect(parsing).rejects.toMatchObject({
				cause: {
					key: 'IMPORT_FAILED',
					meta: { reason: 'session-replacement-changes-record', field: 'children' },
				},
			})
		})
	})

	it('a B handed back holding a character XML does not allow -> PARSE_ERROR naming it', async () => {
		const parsing = parseReplacing({
			replace: withAttributesOn({ tagName: 'B', attributes: [{ name: 'aB', value: 'bad\u000B' }] }),
		})
		await expect(parsing).rejects.toMatchObject({
			cause: { key: 'PARSE_ERROR', meta: { reason: 'not-xml-character' } },
		})
	})
})
