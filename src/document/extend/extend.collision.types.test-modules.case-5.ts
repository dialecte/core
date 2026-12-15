import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { Query } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

/** The first call is accepted; the second, keyed like a member, is refused. */
export function refused() {
	const first = handed.extend({ labels: { query: { verb } } })
	// @ts-expect-error the chained call is checked as the first one is
	first.extend({ getRecord: { query: { verb } } })
}
