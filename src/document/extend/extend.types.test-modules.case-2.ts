import { LOCAL_MODULES } from './extend.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Ref } from '@/document'

declare const handed: HandedDocument

/** `describeAll` through `doc.extend(LOCAL_MODULES)`: its params and its inferred answer, not any. */
export async function callSite() {
	const doc = handed.extend(LOCAL_MODULES)
	const answer = await doc.query.ports.describeAll({ refs: [{ tagName: 'A', id: 'one' }] })
	expectTypeOf(answer).not.toBeAny()
	expectTypeOf(answer).toEqualTypeOf<{ lines: string[]; root: string }>()
	expectTypeOf(doc.query.ports.describeAll)
		.parameter(0)
		.toEqualTypeOf<{ refs: Ref<Config, 'A'>[] }>()
}
