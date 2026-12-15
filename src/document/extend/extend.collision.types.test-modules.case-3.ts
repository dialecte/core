import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

/** A module keyed like a name of the object prototype is refused. */
export function refused() {
	// @ts-expect-error `toString` is a name every object carries
	handed.extend({ toString: { query: { verb } } })
}
