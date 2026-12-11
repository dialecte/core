import { LOCAL_MODULES } from './extend.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { HandedDocument, LocalDocument, LocalQuery } from './extend.types.test-modules.types'

declare const handed: HandedDocument

/** A module added later, typed with the local query. */
async function one(query: LocalQuery): Promise<number> {
	return (await query.getRoot()).id.length
}
const MORE_MODULES = { more: { query: { one } } }

/** `extend` chained twice: assignable to the local document with no cast, the later module typed. */
export async function chained() {
	const first: LocalDocument = handed.extend(LOCAL_MODULES)
	const again = first.extend(MORE_MODULES)
	const back: LocalDocument = again
	const count = await again.query.more.one()
	expectTypeOf(count).toBeNumber()
	const answer = await again.query.ports.describeAll({ refs: [] })
	expectTypeOf(answer.root).toBeString()
	return back
}
