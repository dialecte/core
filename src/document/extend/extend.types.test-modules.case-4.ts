import { expectTypeOf } from 'vitest'

import type { LocalDocument } from './extend.types.test-modules.types'

/** A function typed with the local document, which `compare` (a module verb) also takes: the self-reference. */
export async function useDocument(doc: LocalDocument) {
	const answer = await doc.query.ports.describeAll({ refs: [] })
	expectTypeOf(answer.lines).toEqualTypeOf<string[]>()
	const compared = await doc.query.cmp.compare({ other: doc, ref: { tagName: 'A', id: 'one' } })
	expectTypeOf(compared).toBeString()
	await doc.transaction(async (tx) => {
		const described = await tx.labels.describe({ ref: { tagName: 'A', id: 'one' } })
		expectTypeOf(described).toBeString()
	})
}
