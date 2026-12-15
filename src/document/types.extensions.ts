import type { Query } from './query'
import type { Transaction } from './transaction'
import type { AnyDialecteConfig } from '@/types'

//== Extension function signatures ================================

/**
 * A query extension: a function whose first argument is the Query instance.
 * The remaining arguments become the public signature after binding.
 *
 * The first arg defaults to `any` because of TypeScript parameter
 * contravariance: extension authors typically write
 * `(q: **.Query, ...) => ...` where `**.Query` is narrower than
 * `Query<Config>`. A function requiring a narrower param cannot be
 * assigned to one requiring a wider one, so the registration slot must
 * stay wide. Authors annotate the concrete query type themselves; type
 * safety at the call boundary is recovered via `BoundExtensionMap`.
 */
// oxlint-disable-next-line - any required for variance
export type QueryExtensionFn<GenericQuery = any> = (query: GenericQuery, ...args: any[]) => any

/**
 * A transaction extension: a function whose first argument is the Transaction instance.
 * Same variance considerations as `QueryExtensionFn`.
 */
// oxlint-disable-next-line - any required for variance
export type TransactionExtensionFn<GenericTransaction = any> = (
	tx: GenericTransaction,
	...args: any[]
) => any

//== Extension groups =============================================

/**
 * A group of extension methods keyed by name. A value is either an extension
 * function (a leaf) or a **nested group** (arbitrary depth), so an author can
 * structure a module's API however they like, e.g. a module `a` exposing
 * `{ aa: { getItems }, aaa: { getItems } }` -> `query.a.aa.getItems`.
 */
export type ExtensionGroup<Fn> = { [key: string]: Fn | ExtensionGroup<Fn> }

/** A map of group names -> extension groups (the per-side registry). */
export type ExtensionMap<Fn> = Record<string, ExtensionGroup<Fn>>

//== Extension module (per-element shape) =========================

/**
 * A single named extension module, grouping its query and transaction methods.
 * Use this as the shape for each element's extension file (e.g. History/index.ts).
 */
export type ExtensionModule = {
	query?: ExtensionGroup<QueryExtensionFn>
	transaction?: ExtensionGroup<TransactionExtensionFn>
}

//== Extensions config ============================================

/**
 * Extensions configuration for a dialecte.
 * A record of named extension modules (e.g. { History: { query: ... } }).
 * Produced by mergeExtensions().
 */
export type ExtensionsRegistry = {
	query?: Record<string, NonNullable<ExtensionModule['query']>>
	transaction?: Record<string, NonNullable<ExtensionModule['transaction']>>
}

//== Collision guard ==============================================

/**
 * The names a module key may not take, read from the types: every public member of a query and of a transaction, and
 * the names every object carries. A module keyed with one of them is a type error where core types modules
 * (`Document.extend`, the project factory, `defineDialecte`). Every flagged name is also refused at runtime; the
 * non-public members of a query and a transaction, and the legacy names of the object prototype (`__proto__`,
 * `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`, `__lookupSetter__`), are refused at runtime only,
 * because a type cannot list them.
 *
 * @intent know which module keys a dialecte or an app may not use, write a function generic over modules that forwards them to extend
 */
export type ReservedModuleKey<GenericConfig extends AnyDialecteConfig> =
	| keyof Query<GenericConfig>
	| keyof Transaction<GenericConfig>
	// oxlint-disable-next-line typescript/no-wrapper-object-types -- the names every object carries are the keys of `Object`; `keyof object` is never
	| keyof Object

/**
 * Compile-time guard: rejects a module key that is a reserved name
 * (`ReservedModuleKey`: a public query or transaction member, or a name every object carries).
 */
export type AssertNoCollision<
	Extensions extends Record<string, unknown>,
	Reserved extends string,
> = {
	[K in keyof Extensions]: K extends Reserved
		? `Extension group "${K & string}" collides with a core method`
		: Extensions[K]
}

//== Bound extensions (strips first arg from each function) ======

/** Strips the first argument from a function signature. */
// oxlint-disable-next-line - any required for variance
export type OmitFirstArg<GenericFn extends (...args: any[]) => any> = GenericFn extends (
	first: any,
	...rest: infer Rest
) => infer Return
	? (...args: Rest) => Return
	: never

/** Any extension function shape (leaf of an extension group). */
// oxlint-disable-next-line - any required for variance
type AnyExtensionFn = (...args: any[]) => any

/**
 * Recursively strips the first argument (query/tx) from every function in a
 * (possibly nested) extension group, preserving the nesting shape.
 */
export type BoundGroup<GenericGroup> = {
	[Key in keyof GenericGroup]: GenericGroup[Key] extends AnyExtensionFn
		? OmitFirstArg<GenericGroup[Key]>
		: GenericGroup[Key] extends ExtensionGroup<QueryExtensionFn | TransactionExtensionFn>
			? BoundGroup<GenericGroup[Key]>
			: never
}

/**
 * Given a map of extension groups, produces the same structure with the first
 * argument stripped from each (possibly nested) function.
 */
export type BoundExtensionMap<
	GenericExtensionsMap extends ExtensionMap<QueryExtensionFn | TransactionExtensionFn>,
> = {
	[GroupName in keyof GenericExtensionsMap]: BoundGroup<GenericExtensionsMap[GroupName]>
}

//== Extension accessor type ======================================

export type QueryExtensions<Ext extends ExtensionsRegistry> = Ext extends {
	query: infer Q extends ExtensionMap<QueryExtensionFn>
}
	? BoundExtensionMap<Q>
	: {}

export type AllExtensions<Ext extends ExtensionsRegistry> = QueryExtensions<Ext> &
	(Ext extends { transaction: infer M extends ExtensionMap<TransactionExtensionFn> }
		? BoundExtensionMap<M>
		: {})

/**
 * A record of named extension modules (keys are element names, e.g. 'History').
 */
export type ExtensionModules = Record<string, ExtensionModule>

/**
 * Derives the merged ExtensionsRegistry type from a record of ExtensionModules.
 * mergeExtensions({ History }) → { query: { History: ... }, transaction: {} }
 * Modules without query/transaction are filtered out.
 */
export type MergedExtensions<Modules extends ExtensionModules> = {
	query: {
		[
			K in keyof Modules as Modules[K]['query'] extends ExtensionGroup<QueryExtensionFn> ? K : never
		]: Modules[K]['query'] extends ExtensionGroup<QueryExtensionFn> ? Modules[K]['query'] : never
	}
	transaction: {
		[
			K in keyof Modules as Modules[K]['transaction'] extends ExtensionGroup<TransactionExtensionFn>
				? K
				: never
		]: Modules[K]['transaction'] extends ExtensionGroup<TransactionExtensionFn>
			? Modules[K]['transaction']
			: never
	}
}

/**
 * Two registries merged per module key: what `Document.extend` answers as the registry of the view it makes (the base's
 * modules and the added ones).
 */
export type MergeRegistry<A extends ExtensionsRegistry, B extends ExtensionsRegistry> = {
	query: NonNullable<A['query']> & NonNullable<B['query']>
	transaction: NonNullable<A['transaction']> & NonNullable<B['transaction']>
}
