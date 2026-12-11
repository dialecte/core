import { expectTypeOf } from 'vitest'

import type { LocalTransaction } from './extend.types.test-modules.types'

/** A local transaction verb's `tx` sees the query and transaction groups of every module. */
export async function probe(tx: LocalTransaction) {
	const described = await tx.labels.describe({ ref: { tagName: 'A', id: 'one' } })
	expectTypeOf(described).toBeString()
	const all = await tx.ports.describeAll({ refs: [] })
	expectTypeOf(all).toEqualTypeOf<{ lines: string[]; root: string }>()
	await tx.history.rename({ ref: { tagName: 'A', id: 'one' } })
	const relabelled = await tx.labels.relabel({ refs: [] })
	expectTypeOf(relabelled).toBeNumber()
}
