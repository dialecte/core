import { withoutVersionedReads } from '../query/read-scope/read-scope.fixtures'

import type { VersionedReadLog } from '../query/read-scope/read-scope.fixtures'
import type { Store } from '@/store'

/**
 * `store` with each `readVersioned` ask logged (its member and first argument) and forwarded to the store's own
 * `readVersioned`: the log counts the reads the store itself answers.
 */
export function loggingVersionedReads(params: { store: Store; log: VersionedReadLog }): Store {
	const { store, log } = params
	return new Proxy(store, {
		get: function memberOfStore(target, property) {
			if (property === 'readVersioned') {
				return function readVersioned(asked: { read: { member: string; args: unknown[] } }) {
					log.push({ member: asked.read.member, first: asked.read.args[0] })
					return (target.readVersioned as (asked: unknown) => Promise<unknown>).call(target, asked)
				}
			}
			const member: unknown = Reflect.get(target, property, target)
			return typeof member === 'function' ? member.bind(target) : member
		},
	})
}

/** `store` without versioned reads, and a count of the plain `get` calls it answers (`reset` starts it again). */
export function countedGets(params: { store: Store }) {
	let count = 0
	const plain = withoutVersionedReads({ store: params.store })
	const store = new Proxy(plain, {
		get: function memberOfStore(target, property) {
			const member: unknown = Reflect.get(target, property, target)
			if (typeof member !== 'function') return member
			if (property !== 'get') return member.bind(target)
			return function counted(...args: unknown[]) {
				count++
				return (member as (...args: unknown[]) => unknown).apply(target, args)
			}
		},
	})
	function currentCount(): number {
		return count
	}
	function resetCount(): void {
		count = 0
	}
	return { store, count: currentCount, reset: resetCount }
}
