// The same source is held inline by the test, where the lot base reads it; this copy lets `npm run check` compile it on tsc 7.
import { LOCAL_MODULES } from './extend.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { HandedDocument } from './extend.types.test-modules.types'

declare const handed: HandedDocument

/** Modules keyed labels and ports are typed as before: no diagnostic, the answer inferred. */
export async function accepted() {
	const doc = handed.extend(LOCAL_MODULES)
	const answer = await doc.query.ports.describeAll({ refs: [] })
	expectTypeOf(answer).toEqualTypeOf<{ lines: string[]; root: string }>()
	expectTypeOf(doc.query.labels.describe).toBeFunction()
}
