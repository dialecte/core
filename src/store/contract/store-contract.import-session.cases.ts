import {
	CONTRACT_SESSION_REPLACE_ID_VALUE,
	CONTRACT_SESSION_REPLACE_VALUE,
	CONTRACT_SESSION_REPLACED_AB,
	CONTRACT_SESSION_TAG,
	CONTRACT_SESSION_TELL_HASH_VALUE,
	CONTRACT_SESSION_TELL_PARSED_VALUE,
} from './store-contract.constants'
import { contractFile, expectRejectsWith, makeDocument } from './store-contract.fixtures'

import { expect } from 'vitest'

import type { StoreContractCases } from './store-contract.types'

/** The SHA-256 of `file`'s bytes, as lowercase hex, taken whole by the platform. */
async function sha256Of(params: { file: File }): Promise<string> {
	const bytes = await params.file.arrayBuffer()
	const digest = await crypto.subtle.digest('SHA-256', bytes)
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A file of A, AA_1 and a B asking the session to tell its content hash. */
function hashTellingFile(params: { aA: string; name?: string }): File {
	const { aA, name } = params
	return contractFile({
		body: `<A aA="${aA}"><AA_1 aAA_1="x"/></A><B aB="b" bB="${CONTRACT_SESSION_TELL_HASH_VALUE}"/>`,
		name,
	})
}

/** The content hashes an import's session told, one per B asking for it. */
function toldHashesOf(params: {
	diagnostics: readonly { code: string; meta?: unknown }[]
}): unknown[] {
	return params.diagnostics
		.filter((diagnostic) => diagnostic.code === 'seen')
		.map((diagnostic) => (diagnostic.meta as { contentHash?: unknown } | undefined)?.contentHash)
}

/** The attributes as parsed each record told, in handing order (undefined for one that did not ask). */
function toldParsedOf(params: {
	diagnostics: readonly { code: string; meta?: unknown }[]
}): unknown[] {
	return params.diagnostics
		.filter((diagnostic) => diagnostic.code === 'seen')
		.map(
			(diagnostic) =>
				(diagnostic.meta as { parsedAttributes?: unknown } | undefined)?.parsedAttributes,
		)
}

// An abort during the hash pre-pass is proven on the parse (import-session-contract.test.ts): a held stream cannot
// be handed to a store served from a worker.
const contentHash: StoreContractCases = {
	'a dialecte asking for the content hash -> its session is told the SHA-256 of the file bytes': {
		needs: ['import'],
		act: async ({ store }) => {
			const file = hashTellingFile({ aA: '1' })
			const expected = await sha256Of({ file })
			const imported = store.importFile({ file }).then(toldHashesOf)
			await expect(imported).resolves.toEqual([expected])
		},
	},
	'the same bytes imported twice under two names -> the same content hash; one byte more -> another':
		{
			needs: ['import'],
			act: async ({ store }) => {
				const same = await sha256Of({ file: hashTellingFile({ aA: '1' }) })
				const other = await sha256Of({ file: hashTellingFile({ aA: '12' }) })
				const first = store.importFile({ file: hashTellingFile({ aA: '1', name: 'plant.xml' }) })
				await expect(first.then(toldHashesOf)).resolves.toEqual([same])
				const second = store.importFile({ file: hashTellingFile({ aA: '1', name: 'copy.xml' }) })
				await expect(second.then(toldHashesOf)).resolves.toEqual([same])
				const third = store.importFile({ file: hashTellingFile({ aA: '12', name: 'other.xml' }) })
				await expect(third.then(toldHashesOf)).resolves.toEqual([other])
			},
		},
}

const parsedAttributes: StoreContractCases = {
	'a B handed to the session -> its attributes as parsed, in the order the file gives them, not the schema order':
		{
			needs: ['import'],
			act: async ({ store }) => {
				const file = contractFile({
					body: `<A aA="1"/><B bB="${CONTRACT_SESSION_TELL_PARSED_VALUE}" aB="given"/>`,
				})
				const told = store
					.importFile({ file })
					.then(({ diagnostics }) => toldParsedOf({ diagnostics }))
				await expect(told).resolves.toEqual([
					[`bB=${CONTRACT_SESSION_TELL_PARSED_VALUE}`, 'aB=given'],
				])
			},
		},
}

const replacement: StoreContractCases = {
	'a B the session hands back with another aB -> that B stored, the other B as handed': {
		needs: ['import'],
		act: async ({ store }) => {
			const file = contractFile({
				body: `<B aB="given" bB="${CONTRACT_SESSION_REPLACE_VALUE}"/><B aB="kept"/>`,
			})
			const stored = store
				.importFile({ file })
				.then(({ record }) => store.getByTagNameInDocument(CONTRACT_SESSION_TAG, record.id))
				.then((records) =>
					records.map(
						(record) => record.attributes.find((attribute) => attribute.name === 'aB')?.value,
					),
				)
			// in no order: a store gives a tag's records in the order it keeps them
			await expect(stored).resolves.toEqual(
				expect.arrayContaining([CONTRACT_SESSION_REPLACED_AB, 'kept']),
			)
			await expect(stored).resolves.toHaveLength(2)
		},
	},
	'a B the session hands back under another id -> IMPORT_FAILED, nothing of the file kept': {
		needs: ['import'],
		act: async ({ store }) => {
			await store.registerDocument(makeDocument({ id: 'kept' }))
			const file = contractFile({
				body: `<B aB="given" bB="${CONTRACT_SESSION_REPLACE_ID_VALUE}"/>`,
			})
			await expectRejectsWith({
				action: store.importFile({ file }),
				key: 'IMPORT_FAILED',
				meta: { reason: 'session-replacement-changes-record', field: 'id' },
			})
			const documents = store.getDocuments().then((all) => all.map((document) => document.id))
			await expect(documents).resolves.toEqual(['kept'])
		},
	},
}

/** What an import session is told about its file and each record, and what it may store instead. */
export const STORE_IMPORT_SESSION_CONTRACT: Record<string, StoreContractCases> = {
	'import session: content hash': contentHash,
	'import session: attributes as parsed': parsedAttributes,
	'import session: a record handed back': replacement,
}
