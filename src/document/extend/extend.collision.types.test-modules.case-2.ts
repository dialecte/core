import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

/** A module keyed like a member that is not a verb (`kind`, `any`) is refused. */
export function refused() {
	// @ts-expect-error `kind` is a member of the query
	handed.extend({ kind: { query: { verb } } })
	// @ts-expect-error `any` is a member of the query
	handed.extend({ any: { query: { verb } } })
}
