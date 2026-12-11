import type { DocumentState } from '../types'
import type { Perf } from '@/perf'
import type { Store } from '@/store'
import type { AnyDialecteConfig, TransactionHooks } from '@/types'

/** What a Transaction is made from. */
export type TransactionParams<GenericConfig extends AnyDialecteConfig> = {
	store: Store
	dialecteConfig: GenericConfig
	documentId: string
	documentActivity: DocumentState
	hooks?: TransactionHooks<GenericConfig>
	perf?: Perf
	signalStateChange?: (terminal: boolean) => void
	/** The epoch the transaction's read cache follows: a moved epoch empties the cache. */
	readEpoch?: () => number
}
