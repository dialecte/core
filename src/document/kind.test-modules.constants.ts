import { Transaction } from '@/index'

/** Reads `kind` of the query it is given, and tests the same query against the `Transaction` class of the core it was loaded with. */
export function seeKind(query: object): { kind: unknown; byClass: boolean } {
	return {
		kind: (query as { kind?: unknown }).kind,
		byClass: query instanceof Transaction,
	}
}

/** A module with one query verb, loaded after a second copy of core is made. */
export const KIND_MODULES = { seen: { query: { seeKind } } }
