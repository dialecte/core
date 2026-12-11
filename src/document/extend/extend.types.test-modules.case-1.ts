import { expectTypeOf } from 'vitest'

import type { ElementInfo, LocalQuery } from './extend.types.test-modules.types'

/** A local verb's query holds core verbs, the base group (generic and nested) and both local modules, typed. */
export async function probe(query: LocalQuery) {
	const root = await query.getRoot()
	expectTypeOf(root.id).toBeString()

	// the bound group type erases the verb's tag literal, as the hydrated path does
	const info = await query.info.of({ tagName: 'A', id: 'one' })
	expectTypeOf(info).toEqualTypeOf<ElementInfo<string>>()
	const deep = await query.info.nested.deep.of({ tagName: 'A', id: 'one' })
	expectTypeOf(deep).toEqualTypeOf<ElementInfo<string>>()

	const described = await query.labels.describe({ ref: { tagName: 'A', id: 'one' } })
	expectTypeOf(described).toBeString()
	const all = await query.ports.describeAll({ refs: [] })
	expectTypeOf(all).toEqualTypeOf<{ lines: string[]; root: string }>()
}
