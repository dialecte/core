import { parseXmlFile } from './parse-xml-document'

import { describe, expect, it, vi } from 'vitest'

import { toDialecteError } from '@/errors'
import { DIALECTE_TEST_NAMESPACES, TEST_DIALECTE_CONFIG } from '@/test'

import type { ParseTarget } from './parse-xml-document.types'
import type { AnyDialecteConfig, DialecteHooks, ImportSessionParams } from '@/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

const NS = DIALECTE_TEST_NAMESPACES

/** A whole document of the test dialecte: a Root holding an A with an AA_1, and a B. */
const DOCUMENT = `<Root xmlns="${NS.default.uri}"><A aA="1"><AA_1 aAA_1="x"/></A><B aB="b"/></Root>`

/** A parse target that keeps nothing. */
function quietStore(): ParseTarget & { bulkWrite: ReturnType<typeof vi.fn> } {
	return { bulkWrite: vi.fn(async () => {}), writeSession: vi.fn(async () => {}) }
}

/** A file of `text`, counting how many times its bytes are read. */
function countedFile(params: { text: string; name?: string }): { file: File; reads: () => number } {
	const { text, name = 'plant.xml' } = params
	let reads = 0
	const file = new File([text], name, { type: 'application/xml' })
	const stream = file.stream.bind(file)
	file.stream = function countedStream() {
		reads += 1
		return stream()
	}
	return { file, reads: () => reads }
}

/** The SHA-256 of the UTF-8 bytes of `text`, as lowercase hex, taken whole by the platform. */
async function sha256Of(params: { text: string }): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.text))
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Parse `file` with `hooks` and the test dialecte; the params each session was created with, in order. */
async function sessionParamsOf(params: {
	file: File
	hooks?: Omit<DialecteHooks<AnyDialecteConfig>, 'createImportSession'>
	signal?: AbortSignal
}): Promise<ImportSessionParams[]> {
	const { file, hooks, signal } = params
	const created: ImportSessionParams[] = []
	await parseXmlFile(
		{
			file,
			documentId: 'doc-1',
			configKey: 'cfg',
			store: quietStore(),
			config: TEST_DIALECTE_CONFIG,
			hooks: {
				...hooks,
				createImportSession: function noteParams(sessionParams) {
					created.push(sessionParams)
					return {}
				},
			},
		},
		{ signal },
	)
	return created
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('the import session told the content hash of its file', () => {
	it('hashImportedFile set -> createImportSession gets the SHA-256 of the file bytes as contentHash', async () => {
		const contentHash = await sha256Of({ text: DOCUMENT })
		const { file } = countedFile({ text: DOCUMENT })
		await expect(
			sessionParamsOf({ file, hooks: { hashImportedFile: true } }),
		).resolves.toStrictEqual([{ documentId: 'doc-1', configKey: 'cfg', contentHash }])
	})

	it('the same bytes imported twice under two file names -> the same contentHash', async () => {
		const contentHash = await sha256Of({ text: DOCUMENT })
		function hashOf(params: { name: string }): Promise<(string | undefined)[]> {
			return sessionParamsOf({
				file: countedFile({ text: DOCUMENT, name: params.name }).file,
				hooks: { hashImportedFile: true },
			}).then((created) => created.map((sessionParams) => sessionParams.contentHash))
		}
		await expect(hashOf({ name: 'plant.xml' })).resolves.toEqual([contentHash])
		await expect(hashOf({ name: 'copy of plant.xml' })).resolves.toEqual([contentHash])
	})

	it('two files differing by one byte -> two different contentHash values', async () => {
		const other = DOCUMENT.replace('aA="1"', 'aA="2"')
		const otherHash = await sha256Of({ text: other })
		const documentHash = await sha256Of({ text: DOCUMENT })
		expect(otherHash).not.toBe(documentHash)
		await expect(
			sessionParamsOf({
				file: countedFile({ text: other }).file,
				hooks: { hashImportedFile: true },
			}),
		).resolves.toStrictEqual([{ documentId: 'doc-1', configKey: 'cfg', contentHash: otherHash }])
	})

	it('hashImportedFile unset -> no contentHash given, the file read once', async () => {
		const { file, reads } = countedFile({ text: DOCUMENT })
		await expect(sessionParamsOf({ file })).resolves.toStrictEqual([
			{ documentId: 'doc-1', configKey: 'cfg' },
		])
		expect(reads()).toBe(1)
	})

	it('a file opening with a byte order mark -> contentHash is the hash of its bytes, the mark included', async () => {
		const withMark = Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(DOCUMENT)])
		const digest = await crypto.subtle.digest('SHA-256', withMark)
		const contentHash = Array.from(new Uint8Array(digest), (byte) =>
			byte.toString(16).padStart(2, '0'),
		).join('')
		const file = new File([withMark], 'plant.xml', { type: 'application/xml' })
		await expect(
			sessionParamsOf({ file, hooks: { hashImportedFile: true } }),
		).resolves.toStrictEqual([{ documentId: 'doc-1', configKey: 'cfg', contentHash }])
	})

	it('a beforeImport that rewrites the text -> contentHash is the hash of the bytes as given', async () => {
		const contentHash = await sha256Of({ text: DOCUMENT })
		const { file } = countedFile({ text: DOCUMENT })
		await expect(
			sessionParamsOf({
				file,
				hooks: {
					hashImportedFile: true,
					beforeImport: function rewrite(xml) {
						return xml.replace('aB="b"', 'aB="rewritten"')
					},
				},
			}),
		).resolves.toStrictEqual([{ documentId: 'doc-1', configKey: 'cfg', contentHash }])
	})

	it("an import aborted during the hash pre-pass -> IMPORT_ABORTED, no session made, nothing stored (seen once the read ends; the check between chunks is the helper's own case)", async () => {
		const controller = new AbortController()
		const store = quietStore()
		const createImportSession = vi.fn(() => ({}))
		// a file whose bytes come in two pulls: the abort lands while the hash reads them
		const file = new File([DOCUMENT], 'plant.xml', { type: 'application/xml' })
		file.stream = function slowStream() {
			let sent = false
			return new ReadableStream<Uint8Array<ArrayBuffer>>({
				async pull(streamController) {
					if (sent) {
						controller.abort()
						await new Promise((resolve) => setTimeout(resolve, 5))
						streamController.close()
						return
					}
					sent = true
					streamController.enqueue(new TextEncoder().encode(DOCUMENT.slice(0, 10)))
				},
			})
		}
		const parsed = parseXmlFile(
			{
				file,
				documentId: 'doc-1',
				configKey: 'cfg',
				store,
				config: TEST_DIALECTE_CONFIG,
				hooks: { hashImportedFile: true, createImportSession },
			},
			{ signal: controller.signal },
		)
		await expect(parsed.catch((error: unknown) => toDialecteError(error)?.key)).resolves.toBe(
			'IMPORT_ABORTED',
		)
		expect(createImportSession).not.toHaveBeenCalled()
		expect(store.bulkWrite).not.toHaveBeenCalled()
	})
})
