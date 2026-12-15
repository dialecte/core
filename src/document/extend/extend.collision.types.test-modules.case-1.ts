import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

const REFUSED = { getRecord: { query: { verb } } }

/** A module keyed like a query verb is refused, written as a literal and as a spread of a literal. */
export function refused() {
	// @ts-expect-error a module keyed like a query verb is refused
	handed.extend({ getRecord: { query: { verb } } })
	// @ts-expect-error a spread of a literal keeps its keys
	handed.extend({ ...REFUSED })
}
