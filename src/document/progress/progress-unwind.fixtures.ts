import { STORE_RUNTIME } from './progress-unwind.fixtures.constants'

import { InMemoryStore } from '@/store'

import type { DocumentProgress } from './progress.types'
import type { Store } from '@/store'

/** A real in-memory store whose every commit reports its first of two writes, then is refused with `failure`. */
export function storeRefusingCommits(params: { failure: Error }): Store {
	const store = new InMemoryStore(`refusing-commits-${crypto.randomUUID()}`, {
		runtime: STORE_RUNTIME,
	})
	store.commit = async function refuseHalfway({ onProgress }) {
		onProgress(1, 2)
		throw params.failure
	}
	return store
}

export function copyOf(progress: DocumentProgress): DocumentProgress {
	return progress && { ...progress, step: progress.step && { ...progress.step } }
}
