import type { AnyDefinition, AnyTypes } from './definition'
import type { ReportToCaller } from './hook-reports'
import type { ImportOptions, ExportOptions, IOHooks } from './io'
import type { Operation } from './operations'
import type { Namespace, RawRecord, TreeRecord } from './records'
import type { Query } from '@/document'
import type { RecordSchema } from '@/store'

/**
 * The attribute skeletons a dialecte generates: one key per attribute name, typed for the aliases
 * below; what an attribute is (required, fixed, facets) lives in `definition`. `byTag` is the shape
 * of an element wherever it appears; `byParent` its shape AS DECLARED UNDER each parent - the same
 * where the schema declares the tag once, its own where a homonym differs.
 */
export type AttributeTables = {
	byTag: Record<string, any>
	byParent: Record<string, Record<string, any>>
}

/** A parent that holds, through its wildcard, the known elements of one namespace outside their listed parents. */
export type WildcardHolder<GenericElement extends string = string> = {
	/** The holding parent's tag, in a namespace the definition declares it in. */
	readonly tagName: GenericElement
	/** The namespace whose known elements it holds, as the config's `namespaces` give it (matched by URI). */
	readonly namespace: Namespace
	/**
	 * Only while the holder carries this attribute with this value. The attribute is named as the definition keys it
	 * (bare, or `prefix:local` under the config's prefix for a qualified one); its value is read as stored: a schema
	 * default does not count.
	 */
	readonly when?: { readonly attribute: string; readonly value: string }
}

export type RawDialecteConfig<
	GenericElementNames extends readonly string[],
	GenericRootElement extends GenericElementNames[number],
	GenericAttributes extends AttributeTables,
	GenericChildren extends Record<string, readonly string[]>,
	GenericParents extends Record<string, readonly string[]>,
	GenericDescendants extends Record<string, readonly string[]>,
	GenericAncestors extends Record<string, readonly string[]>,
> = {
	rootElementName: GenericRootElement
	singletonElements?: readonly GenericElementNames[number][]
	transparentElements?: readonly GenericElementNames[number][]
	/**
	 * Parents that hold, through their wildcard, elements of a namespace the definition declares under other parents:
	 * there such an element is admitted although the definition does not list the holder among its parents. None by
	 * default: a known element sits only under the parents its definition lists.
	 */
	wildcardHolders?: readonly WildcardHolder<GenericElementNames[number]>[]
	namespaces: Record<'default', Namespace> & Record<string, Namespace>
	elements: GenericElementNames
	attributes: GenericAttributes
	children: GenericChildren
	parents: GenericParents
	descendants: GenericDescendants
	ancestors: GenericAncestors
	database: DatabaseConfig
	io: IOConfig
	definition: AnyDefinition
	/** The types elements may take with xsi:type: the `TYPES` the generator writes beside `DEFINITION`. */
	types: AnyTypes
}

/**
 * All lifecycle hooks a dialecte can provide, applied to every Document opened
 * from a Project. One flat object spanning both lifecycles: IO hooks (import
 * pipeline) and record hooks (standardization + create/clone/update/delete).
 */
export type DialecteHooks<GenericConfig extends AnyDialecteConfig> = IOHooks &
	TransactionHooks<GenericConfig>

export type IOConfig = {
	/**
	 * The file extensions the dialecte reads, with their dot (`['.scd', '.ssd']`). `.xml` is always read besides them,
	 * listed or not (a dialecte's own extension is still XML): an import's file name, an import's `path` and a new
	 * document's `path`, compared lower-cased. The first entry (`.xml` for an empty list) is the extension core gives a
	 * new document without a path.
	 */
	supportedFileExtensions: readonly string[]
	importOptions?: Partial<ImportOptions>
	exportOptions?: Partial<ExportOptions>
}

export type TransactionHooks<GenericConfig extends AnyDialecteConfig> = {
	/**
	 * Called before cloning a record.
	 * Return modified attributes for the clone.
	 */
	beforeClone?: <GenericElement extends ElementsOf<GenericConfig>>(params: {
		record: TreeRecord<GenericConfig, GenericElement>
	}) => { shouldBeCloned: boolean; transformedRecord: TreeRecord<GenericConfig, GenericElement> }

	/**
	 * Called after core standardizes element from definition.
	 * Use to enrich record (e.g., auto-generate UUIDs).
	 */
	afterStandardizedRecord?: <GenericElement extends ElementsOf<GenericConfig>>(params: {
		record: RawRecord<GenericConfig, GenericElement>
	}) => RawRecord<GenericConfig, GenericElement>

	/**
	 * Called after record created but before staging.
	 * Return additional operations (e.g., wrapper elements).
	 */
	afterCreated?: <
		GenericElement extends ElementsOf<GenericConfig>,
		GenericParentElement extends ParentsOf<GenericConfig, GenericElement>,
	>(params: {
		childRecord: RawRecord<GenericConfig, GenericElement>
		parentRecord: RawRecord<GenericConfig, GenericParentElement>
		query: Query<GenericConfig>
	}) => Promise<Operation<GenericConfig>[]>

	/**
	 * Called after a record is updated (attributes or value changed).
	 * Return additional operations to stage (e.g., update path attrs on dependent refs).
	 */
	afterUpdated?: <GenericElement extends ElementsOf<GenericConfig>>(params: {
		oldRecord: RawRecord<GenericConfig, GenericElement>
		newRecord: RawRecord<GenericConfig, GenericElement>
		query: Query<GenericConfig>
	}) => Promise<Operation<GenericConfig>[]>

	/**
	 * Called before a record and its subtree are staged for deletion.
	 * Root and all descendants are still live in context at this point.
	 *
	 * Return additional operations to stage (e.g., clear or delete ref elements
	 * pointing to this record or any of its descendants).
	 */
	beforeDelete?: <GenericElement extends ElementsOf<GenericConfig>>(params: {
		record: RawRecord<GenericConfig, GenericElement>
		query: Query<GenericConfig>
	}) => Promise<Operation<GenericConfig>[]>

	/**
	 * Called once a record and its subtree are staged for deletion.
	 * The subtree is no longer visible through `query`; `parentRecord` is the
	 * parent as staged, without the deleted child.
	 *
	 * Return additional operations to stage (e.g., remove a container left empty).
	 */
	afterDelete?: <
		GenericElement extends ElementsOf<GenericConfig>,
		GenericParentElement extends ParentsOf<GenericConfig, GenericElement>,
	>(params: {
		record: RawRecord<GenericConfig, GenericElement>
		parentRecord: RawRecord<GenericConfig, GenericParentElement>
		query: Query<GenericConfig>
	}) => Promise<Operation<GenericConfig>[]>

	/**
	 * Called once per transaction, when its work is done: after the callback of
	 * `document.transaction`, or of `document.prepare` (so a preview shows what it adds).
	 * `operations` are every operation staged so far; `query` reads the document with them.
	 *
	 * Return additional operations to stage (e.g., complete what the transaction
	 * created, now that every record it adds is known). They do not call the hooks again.
	 *
	 * `reportToCaller` is there only when the caller reads what the hook reports (`prepare(fn, { reports: true })`):
	 * hand it what the hook computed that a preview shows (each under its own key, once); without it, build none.
	 */
	beforeCommit?: (params: {
		operations: ReadonlyArray<Operation<GenericConfig>>
		query: Query<GenericConfig>
		reportToCaller?: ReportToCaller
	}) => Promise<Operation<GenericConfig>[]>
}

export type DatabaseConfig = Readonly<{
	/** Backend-agnostic index schema for per-file record tables */
	recordSchema: RecordSchema
	/**
	 * @deprecated Legacy table config. Removed in Project-driven rewrite (Phase 5).
	 * Only kept for backward compat with old io/ pipeline until it's replaced.
	 */
	tables?: {
		xmlElements: { name: string; schema: string }
		additionalTables?: Record<string, { schema: string }>
	}
}>

/**
 * Generic FlavorConfig type for contexts where specific flavor is not known.
 * Use this instead of FlavorConfig<any, any, any, any, any>
 */
export type AnyDialecteConfig = RawDialecteConfig<
	readonly string[],
	string,
	AttributeTables,
	Record<string, readonly string[]>,
	Record<string, readonly string[]>,
	Record<string, readonly string[]>,
	Record<string, readonly string[]>
>

/**
 * Extract the element union type from a dialecte config
 */
export type ElementsOf<GenericConfig extends AnyDialecteConfig> = GenericConfig['elements'][number]
export type AnyElement = string

/**
 * Get valid children elements for a specific element from dialecte config
 */
export type ChildrenOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = GenericConfig['children'][GenericElement][number]
export type AnyChildren = ChildrenOf<AnyDialecteConfig, AnyElement>

/**
 * Get valid parent elements for a specific element from dialecte config
 */
export type ParentsOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = GenericConfig['parents'][GenericElement][number]
export type AnyParent = ParentsOf<AnyDialecteConfig, AnyElement>

/**
 * Get descendants elements for a specific element from dialecte config
 */
export type DescendantsOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = GenericConfig['descendants'][GenericElement][number]
export type AnyDescendant = DescendantsOf<AnyDialecteConfig, AnyElement>
/**
 * Get ancestors elements for a specific element from dialecte config
 */
export type AncestorsOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = GenericConfig['ancestors'][GenericElement][number]
export type AnyAncestors = AncestorsOf<AnyDialecteConfig, AnyElement>

/**
 * Get the root element type from a dialecte config
 */
export type RootElementOf<GenericConfig extends AnyDialecteConfig> =
	GenericConfig['rootElementName']

/**
 * Get singleton elements from dialecte config.
 * Always includes the root element — a root is by definition a singleton.
 */
export type SingletonElementsOf<GenericConfig extends AnyDialecteConfig> =
	| GenericConfig['rootElementName']
	| (GenericConfig['singletonElements'] extends readonly (infer E)[] ? E : never)

/**
 * Get attributes type for a specific element from dialecte config
 */
/**
 * The attribute value object of an element: by tag, or - when a parent is named - as declared
 * under that parent (`attributes.byParent`). Without a parent this is exactly the tag-level type,
 * so nothing changes for a caller that names none; the conditional tests the parent only.
 */
export type AttributesValueObjectOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericParent extends ElementsOf<GenericConfig> = never,
> = [GenericParent] extends [never]
	? GenericConfig['attributes']['byTag'][GenericElement]
	: GenericConfig['attributes']['byParent'][GenericParent][GenericElement]
export type AnyAttributesValueObject = Record<string, string>

/**
 * Get attribute name union for a specific element from dialecte config
 */
export type AttributesOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericParent extends ElementsOf<GenericConfig> = never,
> = keyof AttributesValueObjectOf<GenericConfig, GenericElement, GenericParent> & string
export type AnyAttributeName = string

/**
 * Get attribute object type for a specific element from dialecte config
 */
export type FullAttributeObjectOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = {
	[K in AttributesOf<GenericConfig, GenericElement>]: {
		name: K
		value: AttributesValueObjectOf<GenericConfig, GenericElement>[K]
		namespace?: Namespace
	}
}[AttributesOf<GenericConfig, GenericElement>]

//== Namespace-scoped attribute helpers

/**
 * A loose attribute shape accepted when authoring or converting attributes: a
 * local (or canonical) `name`, a string `value`, and an optional namespace given
 * either as a full `{ prefix, uri }` object (for custom namespaces) or a registered
 * namespace *scope* string — a `config.namespaces` key such as `'ext'`. The stored
 * name is derived from the resolved namespace.
 */
export type AttributeInputOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = {
	name: AttributesOf<GenericConfig, GenericElement> | (string & {})
	value: string
	namespace?: Namespace | string
}

/**
 * The namespace map keys an author can scope by, excluding the implicit `default`
 * namespace (which is the unscoped case). For the test dialecte this is e.g.
 * `'dev' | 'ext'`.
 */
export type NamespaceKeysOf<GenericConfig extends AnyDialecteConfig> = Exclude<
	keyof GenericConfig['namespaces'],
	'default'
> &
	string

/** The XML prefix declared for a namespace key (the `prefix` on `config.namespaces[key]`). */
export type PrefixOfNamespaceKey<
	GenericConfig extends AnyDialecteConfig,
	GenericNamespaceKey extends keyof GenericConfig['namespaces'],
> = GenericConfig['namespaces'][GenericNamespaceKey] extends { prefix: infer GenericPrefix }
	? GenericPrefix & string
	: never

/** The set of prefixes actually used by an element's namespaced attributes. */
type PrefixesUsedByElement<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = {
	[K in AttributesOf<GenericConfig, GenericElement>]: K extends `${infer GenericPrefix}:${string}`
		? GenericPrefix
		: never
}[AttributesOf<GenericConfig, GenericElement>]

/**
 * The namespace keys an element actually carries attributes for, so a scoping
 * option only suggests namespaces that make sense for that element. A raw string
 * is still accepted (via `(string & {})` at the call site) for custom namespaces.
 */
export type NamespaceKeysUsedByElement<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = {
	[K in NamespaceKeysOf<GenericConfig>]: PrefixOfNamespaceKey<
		GenericConfig,
		K
	> extends PrefixesUsedByElement<GenericConfig, GenericElement>
		? K
		: never
}[NamespaceKeysOf<GenericConfig>]

/**
 * Value object of an element's attributes within a given namespace key, re-keyed
 * by **local** name (the prefix is stripped since the scope already fixes it).
 */
export type NamespacedAttributesValueObjectOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericNamespaceKey extends NamespaceKeysOf<GenericConfig>,
> = {
	[
		K in keyof AttributesValueObjectOf<
			GenericConfig,
			GenericElement
		> as K extends `${PrefixOfNamespaceKey<GenericConfig, GenericNamespaceKey>}:${infer GenericLocal}`
			? GenericLocal
			: never
	]: AttributesValueObjectOf<GenericConfig, GenericElement>[K]
}

/** Local attribute names available under a namespace key for an element. */
export type LocalAttributeNamesInNamespace<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericNamespaceKey extends NamespaceKeysOf<GenericConfig>,
> = keyof NamespacedAttributesValueObjectOf<GenericConfig, GenericElement, GenericNamespaceKey> &
	string

/**
 * Default-namespace (unprefixed) attribute names for an element - what the array form of a write names without a
 * namespace; `xsi:type` and every other prefixed name are not.
 */
export type DefaultAttributeNamesOf<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericParent extends ElementsOf<GenericConfig> = never,
> = Exclude<AttributesOf<GenericConfig, GenericElement, GenericParent>, `${string}:${string}`>
