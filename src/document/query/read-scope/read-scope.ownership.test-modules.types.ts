import type { SCOPED_QUERY_METHODS } from './read-scope.constants'
import type { AnyRawRecord } from '@/types'

/** The query an ownership probe verb is given: the reads it calls, untyped. */
export type OwnershipProbeQuery = {
	getRecord: (ref: unknown) => Promise<AnyRawRecord | undefined>
	validate: {
		value: (params: {
			parent: unknown
			tagName: string
			attribute: string
			value: string
		}) => Promise<unknown>
	}
}

/** The name of one verb of `SCOPED_QUERY_METHODS`. */
export type ScopedName = (typeof SCOPED_QUERY_METHODS)[number]
