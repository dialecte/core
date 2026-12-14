export { Document } from './document'
export { createStagedOperations } from './staged-operations'
export * from './query'
export * from './transaction'

export type { ProgressReporter, DocumentProgress } from './progress'

export type {
	ExtendedDocument,
	ExtendedQuery,
	ExtendedTransaction,
	Context,
	QueryContext,
	CachedContext,
	StagedOperations,
	PreparedTransaction,
	DocumentState,
	DocumentParams,
	ProjectWiring,
	TransactionEntry,
} from './types'

export type * from './types.extensions'
export type * from './types.ref'
