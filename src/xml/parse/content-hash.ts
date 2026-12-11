import {
	SHA256_BLOCK_BYTES,
	SHA256_INITIAL_HASH,
	SHA256_LAST_BLOCK_DATA_BYTES,
	SHA256_ROUND_CONSTANTS,
} from './content-hash.constants'

/**
 * The SHA-256 of the bytes a stream yields, as lowercase hex: read chunk by chunk, never held whole (one block of
 * 64 bytes is carried between chunks). An abort of `signal` cancels the stream between two chunks and throws the
 * signal's reason.
 *
 * @internal the import's content hash (`IOHooks.hashImportedFile`)
 */
export async function sha256OfStream(params: {
	stream: ReadableStream<Uint8Array>
	signal?: AbortSignal
}): Promise<string> {
	const { stream, signal } = params
	const hasher = createBlockHasher()
	// the bytes of the block being filled, carried from one chunk to the next
	const pending = new Uint8Array(SHA256_BLOCK_BYTES)
	let pendingLength = 0
	let totalBytes = 0

	const reader = stream.getReader()
	try {
		for (;;) {
			if (signal?.aborted) throw signal.reason
			const { done, value } = await reader.read()
			if (done) break
			totalBytes += value.length
			let offset = 0
			if (pendingLength > 0) {
				const taken = Math.min(SHA256_BLOCK_BYTES - pendingLength, value.length)
				pending.set(value.subarray(0, taken), pendingLength)
				pendingLength += taken
				offset = taken
				if (pendingLength < SHA256_BLOCK_BYTES) continue
				hasher.compress({ block: pending, at: 0 })
				pendingLength = 0
			}
			for (; offset + SHA256_BLOCK_BYTES <= value.length; offset += SHA256_BLOCK_BYTES) {
				hasher.compress({ block: value, at: offset })
			}
			pending.set(value.subarray(offset), 0)
			pendingLength = value.length - offset
		}
	} catch (thrown) {
		// the stream is no longer read: cancelled, whatever stopped the read; a cancel that fails hides nothing
		await reader.cancel(thrown).catch(() => undefined)
		throw thrown
	} finally {
		reader.releaseLock()
	}

	for (const block of finalBlocksOf({ pending: pending.subarray(0, pendingLength), totalBytes })) {
		hasher.compress({ block, at: 0 })
	}
	return Array.from(hasher.state, (word) => (word >>> 0).toString(16).padStart(8, '0')).join('')
}

/**
 * The last one or two blocks: the bytes left, the 0x80 marker, zeros, then the message length in bits as a 64-bit
 * big-endian number.
 */
function finalBlocksOf(params: { pending: Uint8Array; totalBytes: number }): Uint8Array[] {
	const { pending, totalBytes } = params
	const blockCount = pending.length < SHA256_LAST_BLOCK_DATA_BYTES ? 1 : 2
	const tail = new Uint8Array(blockCount * SHA256_BLOCK_BYTES)
	tail.set(pending, 0)
	tail[pending.length] = 0x80
	const view = new DataView(tail.buffer)
	// bits = bytes * 8, split in two 32-bit words so lengths past 2^32 bits stay exact
	const highBits = Math.floor(totalBytes / 0x20000000)
	const lowBits = (totalBytes * 8) >>> 0
	view.setUint32(tail.length - 8, highBits, false)
	view.setUint32(tail.length - 4, lowBits, false)
	return blockCount === 1
		? [tail]
		: [tail.subarray(0, SHA256_BLOCK_BYTES), tail.subarray(SHA256_BLOCK_BYTES)]
}

/**
 * The SHA-256 state of one stream and the step that folds a block of 64 bytes into it. The state and the message
 * schedule are this hasher's own, written in place: no array allocated per block.
 */
function createBlockHasher(): {
	state: Int32Array
	compress: (params: { block: Uint8Array; at: number }) => void
} {
	// signed 32-bit words: the arithmetic stays on small integers; read unsigned only for the hex
	const state = Int32Array.from(SHA256_INITIAL_HASH)
	const schedule = new Int32Array(64)
	return {
		state,
		compress: function compressBlock({ block, at }) {
			for (let index = 0; index < 16; index++) {
				const byte = at + index * 4
				schedule[index] =
					(block[byte]! << 24) |
					(block[byte + 1]! << 16) |
					(block[byte + 2]! << 8) |
					block[byte + 3]!
			}
			for (let index = 16; index < 64; index++) {
				const before15 = schedule[index - 15]!
				const before2 = schedule[index - 2]!
				const sigma0 = rotateRight(before15, 7) ^ rotateRight(before15, 18) ^ (before15 >>> 3)
				const sigma1 = rotateRight(before2, 17) ^ rotateRight(before2, 19) ^ (before2 >>> 10)
				schedule[index] = (schedule[index - 16]! + sigma0 + schedule[index - 7]! + sigma1) | 0
			}

			// the eight working words, named by their place in the round; plain numbers, added modulo 2^32 (`| 0`)
			let first = state[0]!
			let second = state[1]!
			let third = state[2]!
			let fourth = state[3]!
			let fifth = state[4]!
			let sixth = state[5]!
			let seventh = state[6]!
			let eighth = state[7]!
			for (let index = 0; index < 64; index++) {
				const sum1 = rotateRight(fifth, 6) ^ rotateRight(fifth, 11) ^ rotateRight(fifth, 25)
				const choose = (fifth & sixth) ^ (~fifth & seventh)
				const mixed =
					(eighth + sum1 + choose + SHA256_ROUND_CONSTANTS[index]! + schedule[index]!) | 0
				const sum0 = rotateRight(first, 2) ^ rotateRight(first, 13) ^ rotateRight(first, 22)
				const majority = (first & second) ^ (first & third) ^ (second & third)
				eighth = seventh
				seventh = sixth
				sixth = fifth
				fifth = (fourth + mixed) | 0
				fourth = third
				third = second
				second = first
				first = (mixed + sum0 + majority) | 0
			}
			state[0] = (state[0]! + first) | 0
			state[1] = (state[1]! + second) | 0
			state[2] = (state[2]! + third) | 0
			state[3] = (state[3]! + fourth) | 0
			state[4] = (state[4]! + fifth) | 0
			state[5] = (state[5]! + sixth) | 0
			state[6] = (state[6]! + seventh) | 0
			state[7] = (state[7]! + eighth) | 0
		},
	}
}

/** `word` rotated right by `bits`, as a 32-bit number (its sign is no matter: the words are added modulo 2^32). */
function rotateRight(word: number, bits: number): number {
	return (word >>> bits) | (word << (32 - bits))
}
