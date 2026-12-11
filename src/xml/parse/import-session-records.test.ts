import { parseXmlFile } from './parse-xml-document'

import { describe, expect, it, vi } from 'vitest'

import { DIALECTE_TEST_NAMESPACES, TEST_DIALECTE_CONFIG } from '@/test'

import type { ParseTarget } from './parse-xml-document.types'
import type {
	AnyAttribute,
	AnyDialecteConfig,
	BeforeImportRecordParams,
	DialecteHooks,
	ImportSession,
} from '@/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

const NS = DIALECTE_TEST_NAMESPACES

/**
 * A whole document of the test dialecte: a Root holding an attribute in a namespace of its own, an A with an AA_1, a B
 * whose attributes the file gives out of schema order, a B with `aB` only, and a bare B.
 */
const DOCUMENT =
	`<Root xmlns="${NS.default.uri}" xmlns:${NS.ext.prefix}="${NS.ext.uri}" ${NS.ext.prefix}:note="r">` +
	`<A aA="1"><AA_1 aAA_1="x"/></A><B bB="given" aB="given"/><B aB="given"/><B/></Root>`

/** What one record was handed: its tag, the attributes of the standardized record and those as parsed. */
type Handed = {
	tagName: string
	standardized: { name: string; value: string }[]
	parsed: { name: string; value: string }[]
}

/** What one record was handed, the arrays themselves: read once the parse is over, a reused array shows. */
type HandedAsGiven = {
	tagName: string
	standardized: readonly AnyAttribute[]
	parsed: readonly AnyAttribute[]
}

/** The name and value of each attribute, in order. */
function namesAndValues(params: {
	attributes: readonly AnyAttribute[]
}): { name: string; value: string }[] {
	return params.attributes.map((attribute) => ({ name: attribute.name, value: attribute.value }))
}

/** A parse target taking the records the file gives and keeping none. */
function quietStore(): ParseTarget {
	return {
		bulkWrite: vi.fn(async () => {}) as unknown as ParseTarget['bulkWrite'],
		writeSession: vi.fn(async () => {}),
	}
}

/** Parse the document with `hooks` and a session made by `session`; what each record was handed, read after the parse. */
async function parseWith(params: {
	session: (params: { handed: HandedAsGiven[] }) => ImportSession
	hooks?: Omit<DialecteHooks<AnyDialecteConfig>, 'createImportSession'>
}): Promise<Handed[]> {
	const { session, hooks } = params
	const handed: HandedAsGiven[] = []
	await parseXmlFile({
		file: new File([DOCUMENT], 'plant.xml', { type: 'application/xml' }),
		documentId: 'doc-1',
		configKey: 'cfg',
		store: quietStore(),
		config: TEST_DIALECTE_CONFIG,
		hooks: { ...hooks, createImportSession: () => session({ handed }) },
	})
	return handed.map((entry) => ({
		tagName: entry.tagName,
		standardized: namesAndValues({ attributes: entry.standardized }),
		parsed: namesAndValues({ attributes: entry.parsed }),
	}))
}

/** A session keeping what each record it is handed holds: the standardized attributes and those as parsed. */
function notingSession(params: {
	handed: HandedAsGiven[]
	recordTagNames?: readonly string[]
}): ImportSession {
	const { handed, recordTagNames } = params
	return {
		...(recordTagNames && { recordTagNames }),
		beforeImportRecord: function note(recordParams: BeforeImportRecordParams) {
			handed.push({
				tagName: recordParams.record.tagName,
				standardized: recordParams.record.attributes,
				parsed: recordParams.parsedAttributes,
			})
		},
	}
}

/** A hook that fills `bB` on every B the file gives without one. */
const FILLING_HOOKS: Pick<DialecteHooks<AnyDialecteConfig>, 'afterStandardizedRecord'> = {
	afterStandardizedRecord: function fillBB({ record }) {
		if (record.tagName !== 'B' || record.attributes.some((attribute) => attribute.name === 'bB'))
			return record
		return { ...record, attributes: [...record.attributes, { name: 'bB', value: 'filled' }] }
	},
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('the import session handed each record attributes as parsed', () => {
	it('a B with aB given and a hook filling bB -> parsedAttributes holds aB only, the record both', async () => {
		const parsed = parseWith({ session: notingSession, hooks: FILLING_HOOKS }).then((handed) =>
			handed.filter((entry) => entry.tagName === 'B').at(1),
		)
		await expect(parsed).resolves.toEqual({
			tagName: 'B',
			standardized: [
				{ name: 'aB', value: 'given' },
				{ name: 'bB', value: 'filled' },
			],
			parsed: [{ name: 'aB', value: 'given' }],
		})
	})

	it('a B whose attributes the file gives out of schema order -> parsedAttributes in the file order', async () => {
		const parsed = parseWith({ session: notingSession }).then(
			(handed) => handed.find((entry) => entry.tagName === 'B')?.parsed,
		)
		await expect(parsed).resolves.toEqual([
			{ name: 'bB', value: 'given' },
			{ name: 'aB', value: 'given' },
		])
	})

	it('every record handed, the root and those left unchanged included -> each gets its own parsedAttributes', async () => {
		const handed = parseWith({ session: notingSession }).then((handed) =>
			handed.map((entry) => ({ tagName: entry.tagName, parsed: entry.parsed })),
		)
		await expect(handed).resolves.toEqual([
			{ tagName: 'AA_1', parsed: [{ name: 'aAA_1', value: 'x' }] },
			{ tagName: 'A', parsed: [{ name: 'aA', value: '1' }] },
			{
				tagName: 'B',
				parsed: [
					{ name: 'bB', value: 'given' },
					{ name: 'aB', value: 'given' },
				],
			},
			{ tagName: 'B', parsed: [{ name: 'aB', value: 'given' }] },
			{ tagName: 'B', parsed: [] },
			{ tagName: 'Root', parsed: [{ name: 'note', value: 'r' }] },
		])
	})

	it('a session with recordTagNames -> only those records handed, each with its parsedAttributes', async () => {
		const handed = parseWith({
			session: ({ handed }) => notingSession({ handed, recordTagNames: ['B'] }),
		}).then((handed) => handed.map((entry) => ({ tagName: entry.tagName, parsed: entry.parsed })))
		await expect(handed).resolves.toEqual([
			{
				tagName: 'B',
				parsed: [
					{ name: 'bB', value: 'given' },
					{ name: 'aB', value: 'given' },
				],
			},
			{ tagName: 'B', parsed: [{ name: 'aB', value: 'given' }] },
			{ tagName: 'B', parsed: [] },
		])
	})
})
