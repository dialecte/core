import { sha256OfStream } from './content-hash'

import { describe, expect, it } from 'vitest'

/** A stream that yields `chunks` one by one, in order, then closes. */
function streamOf(params: { chunks: readonly Uint8Array[] }): ReadableStream<Uint8Array> {
	const { chunks } = params
	let next = 0
	return new ReadableStream<Uint8Array>({
		pull(controller) {
			if (next >= chunks.length) {
				controller.close()
				return
			}
			controller.enqueue(chunks[next])
			next += 1
		},
	})
}

/** The bytes of `text` in UTF-8. */
function bytesOf(params: { text: string }): Uint8Array {
	return new TextEncoder().encode(params.text)
}

/** `count` bytes, each its index modulo 251: no two neighbouring blocks alike. */
function bytesOfLength(params: { count: number }): Uint8Array {
	return Uint8Array.from({ length: params.count }, (_, index) => index % 251)
}

/** The SHA-256 of `bytes` read whole, by the platform, as lowercase hex: what a chunked read must equal. */
async function wholeDigestOf(params: { bytes: Uint8Array }): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(params.bytes))
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** `bytes` cut at `at`: the two chunks a stream yields. */
function splitAt(params: { bytes: Uint8Array; at: number }): Uint8Array[] {
	const { bytes, at } = params
	return [bytes.subarray(0, at), bytes.subarray(at)]
}

/** `bytes` in chunks of `size` bytes (the last one shorter). */
function chunksOf(params: { bytes: Uint8Array; size: number }): Uint8Array[] {
	const { bytes, size } = params
	const chunks: Uint8Array[] = []
	for (let start = 0; start < bytes.length; start += size)
		chunks.push(bytes.subarray(start, start + size))
	return chunks
}

describe('sha256OfStream', () => {
	describe('the published digests', () => {
		const cases = [
			{
				desc: 'the empty input',
				text: '',
				expected: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
			},
			{
				desc: '"abc"',
				text: 'abc',
				expected: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
			},
			{
				desc: 'one million "a"',
				text: 'a'.repeat(1_000_000),
				expected: 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
			},
		]
		for (const { desc, text, expected } of cases) {
			it(`${desc} -> its published digest, lowercase hex`, async () => {
				await expect(
					sha256OfStream({ stream: streamOf({ chunks: [bytesOf({ text })] }) }),
				).resolves.toBe(expected)
			})
		}

		it('one million "a" in chunks of 1000 bytes -> its published digest', async () => {
			const chunks = chunksOf({ bytes: bytesOf({ text: 'a'.repeat(1_000_000) }), size: 1000 })
			await expect(sha256OfStream({ stream: streamOf({ chunks }) })).resolves.toBe(
				'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
			)
		})

		it('a stream that closes without a chunk -> the digest of the empty input', async () => {
			await expect(sha256OfStream({ stream: streamOf({ chunks: [] }) })).resolves.toBe(
				'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
			)
		})
	})

	describe('the padding at every length around a block', () => {
		// 55 bytes: the length field still fits the last block; 56: it takes another block; 63, 64, 65: the block edge
		for (const count of [1, 55, 56, 57, 63, 64, 65, 119, 120, 128]) {
			it(`an input of ${count} bytes -> the platform's digest of it`, async () => {
				const bytes = bytesOfLength({ count })
				const expected = await wholeDigestOf({ bytes })
				await expect(sha256OfStream({ stream: streamOf({ chunks: [bytes] }) })).resolves.toBe(
					expected,
				)
			})
		}
	})

	describe('chunk boundaries do not change the digest', () => {
		const bytes = bytesOfLength({ count: 130 })
		for (const at of [1, 54, 55, 56, 57, 63, 64, 65, 128, 129]) {
			it(`the input cut at byte ${at} -> the digest of the whole`, async () => {
				const expected = await wholeDigestOf({ bytes })
				await expect(
					sha256OfStream({ stream: streamOf({ chunks: splitAt({ bytes, at }) }) }),
				).resolves.toBe(expected)
			})
		}

		it('the input one byte per chunk -> the digest of the whole', async () => {
			const expected = await wholeDigestOf({ bytes })
			await expect(
				sha256OfStream({ stream: streamOf({ chunks: chunksOf({ bytes, size: 1 }) }) }),
			).resolves.toBe(expected)
		})

		it('empty chunks around full ones -> the digest of the whole', async () => {
			const chunks = [new Uint8Array(0), ...splitAt({ bytes, at: 64 }), new Uint8Array(0)]
			const expected = await wholeDigestOf({ bytes })
			await expect(sha256OfStream({ stream: streamOf({ chunks }) })).resolves.toBe(expected)
		})

		it('a multi-byte character split across two chunks -> the digest of its bytes', async () => {
			const utf8 = bytesOf({ text: 'Aé€😀Z' })
			// "€" takes bytes 3 to 5 (A = 1 byte, é = 2): cut inside it
			const expected = await wholeDigestOf({ bytes: utf8 })
			await expect(
				sha256OfStream({ stream: streamOf({ chunks: splitAt({ bytes: utf8, at: 4 }) }) }),
			).resolves.toBe(expected)
		})
	})

	describe('an abort', () => {
		/** A finite stream of three chunks, noting how many it gave and whether it was cancelled. */
		function watchedStream(params: { onPull?: (pulled: number) => void }): {
			stream: ReadableStream<Uint8Array>
			cancelled: () => boolean
		} {
			let pulled = 0
			let wasCancelled = false
			const stream = new ReadableStream<Uint8Array>({
				pull(controller) {
					if (pulled >= 3) {
						controller.close()
						return
					}
					pulled += 1
					controller.enqueue(bytesOf({ text: 'abc' }))
					params.onPull?.(pulled)
				},
				cancel() {
					wasCancelled = true
				},
			})
			return { stream, cancelled: () => wasCancelled }
		}

		it('a signal aborted before the read -> rejects with its reason, the stream cancelled', async () => {
			const { stream, cancelled } = watchedStream({})
			const controller = new AbortController()
			const reason = new Error('stopped by the caller')
			controller.abort(reason)
			await expect(sha256OfStream({ stream, signal: controller.signal })).rejects.toBe(reason)
			expect(cancelled()).toBe(true)
		})

		it('a signal aborted after the first chunk -> rejects with its reason, the stream cancelled', async () => {
			const controller = new AbortController()
			const reason = new Error('stopped while reading')
			const { stream, cancelled } = watchedStream({
				onPull: function abortAfterFirst(pulled) {
					if (pulled === 1) controller.abort(reason)
				},
			})
			await expect(sha256OfStream({ stream, signal: controller.signal })).rejects.toBe(reason)
			expect(cancelled()).toBe(true)
		})
	})
})
