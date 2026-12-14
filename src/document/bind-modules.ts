import { readScopedOf } from './query/read-scope/read-scoped'

import type { BoundModuleGroup } from './bind-modules.types'
import type { Query } from './query'
import type { ReadScoped } from './query/read-scope/read-scope.types'
import type { AnyDialecteConfig } from '@/types'

/**
 * One group of a registry (its query or its transaction functions) bound to `target`: same shape, each function called
 * with the query `target`'s read scope gives as its first argument. On a query a Document built to open scopes, a
 * call outside a scope runs on a new scoped query of that Document, which every call nested in it shares; elsewhere
 * (in an open scope, a transaction, a query that opens none) it runs on `target` itself.
 *
 * Groups nest to any depth: a value is a function (a leaf) or a nested group.
 *
 * @internal core's module binder, used by the Document; exported from no entry
 */
export function bindModules<GenericConfig extends AnyDialecteConfig>(params: {
	modules: Record<string, unknown> | undefined
	target: Query<GenericConfig>
}): BoundModuleGroup {
	const { modules, target } = params
	if (!modules) return {}
	const readScoped = readScopedOf({ query: target })
	return bindGroup({ group: modules, readScoped })
}

function bindGroup<GenericConfig extends AnyDialecteConfig>(params: {
	group: Record<string, unknown>
	readScoped: ReadScoped<GenericConfig>
}): BoundModuleGroup {
	const { group, readScoped } = params
	const bound: BoundModuleGroup = {}

	for (const key of Object.keys(group)) {
		const value = group[key]
		if (typeof value === 'function') {
			const fn = value as (...args: unknown[]) => unknown
			bound[key] = function boundLeaf(...args: unknown[]) {
				return readScoped((query) => fn(query, ...args))
			}
		} else {
			bound[key] = bindGroup({ group: value as Record<string, unknown>, readScoped })
		}
	}

	return bound
}
