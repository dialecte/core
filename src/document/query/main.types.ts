import type { Query } from './main'
import type { ReadScope } from './read-scope/read-scope.types'
import type { Perf } from '@/perf'
import type { Store } from '@/store'
import type { AnyDialecteConfig } from '@/types'

/**
 * How a Query gets the read scope its verbs run in:
 * - `none`: a Query no Document built, a store without versioned reads, a Transaction;
 * - `opens`: top level, each scoped verb asks the Document for a scoped query;
 * - `scoped`: inside one call, under the scope the Document opened.
 */
export type QueryReads<GenericConfig extends AnyDialecteConfig> =
	| { kind: 'none' }
	| { kind: 'opens'; open: () => Query<GenericConfig> }
	| { kind: 'scoped'; scope: ReadScope; open: () => Query<GenericConfig> }

/** What a Query is made from. */
export type QueryParams<GenericConfig extends AnyDialecteConfig> = {
	store: Store
	dialecteConfig: GenericConfig
	documentId: string
	perf?: Perf
	/** How its verbs get a read scope; none when omitted. */
	reads?: QueryReads<GenericConfig>
}
