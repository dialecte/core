import type { BoundModuleGroup } from './bind-modules.types'
import type {
	BoundExtensionMap,
	ExtensionMap,
	QueryExtensionFn,
	TransactionExtensionFn,
} from './types.extensions'

/**
 * The extension map bound to an instance (a Query or a Transaction): same shape, each function called with the
 * instance as its first argument, so the public API signature has that argument stripped.
 *
 * Groups may be nested to arbitrary depth: a value is either an extension
 * function (a leaf, bound to the instance) or a nested group (recursed into).
 * So `{ a: { aa: { getItems } } }` yields `instance.a.aa.getItems`.
 *
 * It opens no read scope: on a query of a Document, each read a bound function makes runs in its own scope. A
 * Document binds its modules itself, each call sharing one scope; this function is not what it uses.
 *
 * Returns an object mirroring the map's shape with each function bound.
 *
 * @intent attach an extension map to a query or a transaction, call extension functions as methods of an instance
 */
export function bindExtensions<
	GenericExtensionsMap extends ExtensionMap<QueryExtensionFn | TransactionExtensionFn>,
>(
	extensionMap: GenericExtensionsMap | undefined,
	instance: unknown,
): BoundExtensionMap<GenericExtensionsMap> {
	if (!extensionMap) return {} as BoundExtensionMap<GenericExtensionsMap>

	return bindGroup(extensionMap, instance) as BoundExtensionMap<GenericExtensionsMap>
}

function bindGroup(group: Record<string, unknown>, instance: unknown): BoundModuleGroup {
	const bound: BoundModuleGroup = {}

	for (const key of Object.keys(group)) {
		const value = group[key]
		bound[key] =
			typeof value === 'function'
				? (...args: unknown[]) => (value as (...a: unknown[]) => unknown)(instance, ...args)
				: bindGroup(value as Record<string, unknown>, instance)
	}

	return bound
}
