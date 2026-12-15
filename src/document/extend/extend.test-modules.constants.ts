import type { ElementRef, ModuleQuery, ModuleTransaction } from './extend.test-modules.types'

/** Counts the `AA_1` elements of the document. */
export async function countChildren(query: ModuleQuery): Promise<number> {
	return (await query.getRecordsByTagName('AA_1')).length
}

/** Adds an `AA_1` holding `value` under `ref`. */
export async function addChild(
	tx: ModuleTransaction,
	params: { ref: ElementRef; value: string },
): Promise<unknown> {
	return tx.addChild(params.ref, { tagName: 'AA_1', attributes: { aAA_1: params.value } })
}

/** A new module key with a query verb and a transaction verb. */
export const COUNTING_MODULES = {
	counting: { query: { countChildren }, transaction: { addChild } },
}

/** A second new module key, for a view extended again. */
export const SECOND_MODULES = {
	second: {
		query: {
			noop: async function noop(): Promise<void> {},
		},
	},
}

/** The key `probe` of the probe registry, given a method it does not hold yet. */
export const PROBE_NEW_METHOD_MODULES = {
	probe: { query: { countChildren } },
}

/** The key `probe` of the probe registry, given a method it already holds. */
export const PROBE_SAME_METHOD_MODULES = {
	probe: { query: { readTwice: countChildren } },
}

/** The error a nested group of `BROKEN_NESTED_MODULES` throws when it is bound. */
export const BUILD_ERROR = new Error('a nested group that cannot be bound')

/**
 * A module `extend` accepts, since it copies only the top level of a group, whose nested group has a getter that
 * throws: binding it, as a new transaction does, throws.
 */
export const BROKEN_NESTED_MODULES = {
	broken: {
		query: {
			nested: {
				get verb(): never {
					throw BUILD_ERROR
				},
			},
		},
	},
}
