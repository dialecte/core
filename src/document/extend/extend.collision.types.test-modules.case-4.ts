import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

/** A module keyed like a transaction verb is refused, even with only a query group. */
export function refused() {
	// @ts-expect-error `addChild` is a verb of the transaction
	handed.extend({ addChild: { query: { verb } } })
}
