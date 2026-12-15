import { expectTypeOf } from 'vitest'

import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

/** What `extend` asks of a module record whose only key is `getRecord`: the key's own slot. */
type RefusedSlot = Parameters<
	typeof handed.extend<{ getRecord: { query: { verb: typeof verb } } }>
>[0]
/** The same for a key that is not refused. */
type AcceptedSlot = Parameters<
	typeof handed.extend<{ labels: { query: { verb: typeof verb } } }>
>[0]

/** The refusal names the key; a key that is not refused is not turned into a message, so the probe is not vacuous. */
export function probe() {
	expectTypeOf<RefusedSlot['getRecord']>().toExtend<`${string}getRecord${string}`>()
	expectTypeOf<AcceptedSlot['labels']>().not.toExtend<`${string}labels${string}`>()
}
