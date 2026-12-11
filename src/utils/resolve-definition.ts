import { XSD_BUILTIN_BASES } from './xsd-builtins.constants'
import { resolveXsiType } from './xsi-type'

import { XSD_NAMESPACE_URI } from '@/helpers/constant'

import type { DefinitionConfig, ResolvableRecord } from './resolve-definition.types'
import type {
	ContentDefinition,
	DeclarationDefinition,
	ElementDefinition,
	Namespace,
	ResolvedDefinition,
} from '@/types'

export type { DefinitionConfig, ResolvableRecord } from './resolve-definition.types'

/**
 * The definition that applies to a record - the one rule every reader of the definition follows.
 * A record is its tag's element only in a namespace the definition declares that tag in (`isDeclaredIn`): a record
 * whose namespace is given and is none of them - a vendor or dialecte-namespace homonym, an `xmlns=""` element - has
 * no definition, as a tag the definition does not know; a record with no namespace yet (a child being created)
 * resolves by its tag. A tag declared one way is its tag level. A tag declared several ways takes the declaration its
 * parent holds in the record's namespace (the only namespace held there, for a record that has none
 * yet); a parent whose wildcard admits it, or no parent, gives the global declaration of that
 * namespace; a parent leaving it to the particle the record matches gives the tag level, the union,
 * lenient where the declarations differ. The parent is read at its tag level unless the caller gives
 * its resolved definition (`parentDefinition`, a top-down walk does, and it wins), or its record
 * (`parentRecord`): a parent record that is not its tag's element holds wildcard content, so the record
 * takes the global declaration of its namespace. Then the record's `xsi:type`,
 * when its declaration admits the type, gives what the type lets it hold.
 * It takes a record, whose `parent` is always known (`null` for the root); a ref carries no parent,
 * so a caller holding one uses `query.getDefinition(ref)`, which fetches the record first.
 *
 * @intent read the definition of a record you hold without a query, know what an element may hold under its parent, walk definitions top-down
 */
export function resolveDefinition(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
	parentDefinition?: DeclarationDefinition
	/** The parent record, when the caller holds it: a parent that is not its tag's element holds wildcard content. */
	parentRecord?: ResolvableRecord
}): ResolvedDefinition | undefined {
	const { dialecteConfig, record, parentDefinition, parentRecord } = params
	const tagLevel = declaredTagLevel({ dialecteConfig, record })
	if (tagLevel === undefined) return undefined

	const declaration = declarationOf({
		dialecteConfig,
		record,
		tagLevel,
		parentDefinition,
		parentRecord,
	})
	const typeName = xsiTypeOf({ dialecteConfig, record })
	// the lenient tag level, where the parent leaves the declaration open: a type one of its declarations admits
	const admitting =
		declaration === tagLevel
			? Object.values(tagLevel.declarations ?? {}).concat(tagLevel)
			: [declaration]
	const type =
		typeName !== undefined && admitting.some((candidate) => candidate.variants?.includes(typeName))
			? dialecteConfig.types[typeName]
			: undefined
	// a tag declared one way, read as declared: the tag level itself
	if (declaration === tagLevel && type === undefined && tagLevel.declarations === undefined)
		return tagLevel
	return resolved({ tagLevel, declaration, type })
}

/**
 * The namespaces a tag is declared in: its tag level's and each of its declarations', each once (by URI); none for a tag
 * the definition does not know. An element of the tag in any other namespace is not the dialecte's element: it
 * resolves to no definition (`resolveDefinition`). `isDeclaredIn` is its non-allocating twin for one namespace.
 *
 * @intent list the namespaces an element is declared in, tell a dialecte element from a same-name foreign one
 */
export function declaredNamespaces(params: {
	dialecteConfig: Pick<DefinitionConfig, 'definition'>
	tagName: string
}): readonly Namespace[] {
	const { dialecteConfig, tagName } = params
	const tagLevel = dialecteConfig.definition[tagName]
	if (tagLevel === undefined) return []
	const byUri = new Map<string, Namespace>()
	for (const declaration of [tagLevel, ...Object.values(tagLevel.declarations ?? {})]) {
		if (!byUri.has(declaration.namespace.uri))
			byUri.set(declaration.namespace.uri, declaration.namespace)
	}
	return [...byUri.values()]
}

/**
 * Whether the definition declares the tag several ways (its tag level lists `declarations`): only then does the
 * parent decide which declaration applies (`resolveDefinition`).
 *
 * @internal
 */
export function isDeclaredSeveralWays(params: {
	dialecteConfig: Pick<DefinitionConfig, 'definition'>
	tagName: string
}): boolean {
	const { dialecteConfig, tagName } = params
	return (
		Object.hasOwn(dialecteConfig.definition, tagName) &&
		dialecteConfig.definition[tagName].declarations !== undefined
	)
}

/**
 * The types the record may name with xsi:type (Clark names): its declared type when named and not abstract, and its
 * variants; where its parent leaves the declaration open, those any declaration of the tag admits. The record's own
 * xsi:type is not read.
 *
 * @intent list the xsi:type values an element may take, offer type choices for an element
 */
export function admittedXsiTypes(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
	parentDefinition?: DeclarationDefinition
	/** The parent record, when the caller holds it (`resolveDefinition`). */
	parentRecord?: ResolvableRecord
}): readonly string[] {
	const admitted = declarationCandidates(params).flatMap((candidate) => [
		...(candidate.type === undefined || candidate.abstractType ? [] : [candidate.type]),
		...(candidate.variants ?? []),
	])
	return [...new Set(admitted)]
}

/**
 * Whether the record may name a type (Clark name) with xsi:type: one `admittedXsiTypes` lists, or an XSD built-in
 * derived from the declared type when that is a built-in itself (`anyType` takes every built-in). A built-in on a
 * declaration of a complex type is not admitted. The one rule the write path and the value guard judge xsi:type by.
 *
 * @intent check an xsi:type value before writing it, judge a type choice the way a write does
 */
export function isXsiTypeAdmitted(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
	parentDefinition?: DeclarationDefinition
	/** The parent record, when the caller holds it (`resolveDefinition`). */
	parentRecord?: ResolvableRecord
	typeName: string
}): boolean {
	const { typeName } = params
	if (admittedXsiTypes(params).includes(typeName)) return true
	return declarationCandidates(params).some(
		(candidate) =>
			candidate.type !== undefined && isBuiltinDerivedFrom({ typeName, base: candidate.type }),
	)
}

/** Whether a type is an XSD built-in derived (in any number of steps, or itself) from another XSD built-in. */
function isBuiltinDerivedFrom(params: { typeName: string; base: string }): boolean {
	const prefix = `{${XSD_NAMESPACE_URI}}`
	const { typeName, base } = params
	if (!typeName.startsWith(prefix) || !base.startsWith(prefix)) return false
	return derivesFrom({ local: typeName.slice(prefix.length), base: base.slice(prefix.length) })
}

/** Whether a built-in (local name) is the base or derives from it along `XSD_BUILTIN_BASES`; an unknown name derives from nothing. */
function derivesFrom(params: { local: string; base: string }): boolean {
	const { local, base } = params
	if (local === base) return local === 'anyType' || XSD_BUILTIN_BASES[local] !== undefined
	const parent = XSD_BUILTIN_BASES[local]
	return parent !== undefined && derivesFrom({ local: parent, base })
}

/** The declarations whose admitted types count: the one under the parent, or every one where it is left open. */
function declarationCandidates(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
	parentDefinition?: DeclarationDefinition
	parentRecord?: ResolvableRecord
}): readonly DeclarationDefinition[] {
	const { dialecteConfig, record, parentDefinition, parentRecord } = params
	const tagLevel = declaredTagLevel({ dialecteConfig, record })
	if (tagLevel === undefined) return []
	const declaration = declarationOf({
		dialecteConfig,
		record,
		tagLevel,
		parentDefinition,
		parentRecord,
	})
	return declaration === tagLevel
		? [tagLevel, ...Object.values(tagLevel.declarations ?? {})]
		: [declaration]
}

/**
 * Whether the definition declares the tag in a namespace (by URI): its tag level's or one of its declarations'. The one
 * "declared in" rule of placement, standardizing, attribute rules and resolving; `declaredNamespaces` lists the same.
 *
 * @internal
 */
export function isDeclaredIn(params: {
	dialecteConfig: Pick<DefinitionConfig, 'definition'>
	tagName: string
	namespaceUri: string
}): boolean {
	const { dialecteConfig, tagName, namespaceUri } = params
	if (!Object.hasOwn(dialecteConfig.definition, tagName)) return false
	const tagLevel = dialecteConfig.definition[tagName]
	if (tagLevel.namespace.uri === namespaceUri) return true
	const declarations = tagLevel.declarations ?? {}
	for (const key in declarations) {
		if (declarations[key].namespace.uri === namespaceUri) return true
	}
	return false
}

/**
 * The record's tag level, when the record is that tag's element: no namespace yet, or one the tag is declared in.
 * The one non-allocating read of what a record's tag may hold, for hot loops that need no declaration.
 *
 * @internal
 */
export function declaredTagLevel(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
}): ElementDefinition | undefined {
	const { dialecteConfig, record } = params
	const tagLevel = dialecteConfig.definition[record.tagName]
	if (tagLevel === undefined) return undefined
	const namespaceUri = record.namespace?.uri
	if (namespaceUri === undefined) return tagLevel
	return isDeclaredIn({ dialecteConfig, tagName: record.tagName, namespaceUri })
		? tagLevel
		: undefined
}

/** The declaration of the tag that applies under the record's parent; the tag level when none is decided. */
function declarationOf(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
	tagLevel: ElementDefinition
	parentDefinition?: DeclarationDefinition
	parentRecord?: ResolvableRecord
}): DeclarationDefinition {
	const { dialecteConfig, record, tagLevel, parentDefinition, parentRecord } = params
	const declarations = tagLevel.declarations
	if (declarations === undefined) return tagLevel

	// a parent record that is not its tag's element holds wildcard content: its namespace's global declaration
	const vendorParent =
		parentDefinition === undefined &&
		parentRecord !== undefined &&
		declaredTagLevel({ dialecteConfig, record: parentRecord }) === undefined
	const parent = vendorParent
		? undefined
		: (parentDefinition ??
			(record.parent ? dialecteConfig.definition[record.parent.tagName] : undefined))
	const held = parent?.children.details[record.tagName]?.declarations
	if (held !== undefined) {
		const namespaces = Object.keys(held)
		const uri = record.namespace?.uri ?? (namespaces.length === 1 ? namespaces[0] : undefined)
		const ids = uri === undefined ? undefined : held[uri]
		if (ids !== undefined) return ids.length === 1 ? (declarations[ids[0]] ?? tagLevel) : tagLevel
	}
	// no particle of the parent names it: admitted by a wildcard, or a root - its namespace's global declaration
	const isRootOrWildcard = parent === undefined || parent.children.any === true
	const uri = record.namespace?.uri
	if (!isRootOrWildcard || uri === undefined) return tagLevel
	return (
		Object.values(declarations).find(
			(declaration) => declaration.global && declaration.namespace.uri === uri,
		) ?? tagLevel
	)
}

/** The Clark name of the type the record names with xsi:type, read as a stored value is (`storedNamespaceLookup`). */
function xsiTypeOf(params: {
	dialecteConfig: DefinitionConfig
	record: ResolvableRecord
}): string | undefined {
	return resolveXsiType(params)?.clark
}

/**
 * The tag with one declaration, and what a type it names lets it hold: its attributes (the element's identity
 * fields kept), children, content model and text. Definitions are immutable: built once per pair.
 */
function resolved(params: {
	tagLevel: ElementDefinition
	declaration: DeclarationDefinition
	type: ContentDefinition | undefined
}): ResolvedDefinition {
	const { tagLevel, declaration, type } = params
	const byType =
		resolvedByDeclaration.get(declaration) ??
		new Map<ContentDefinition | undefined, ResolvedDefinition>()
	resolvedByDeclaration.set(declaration, byType)
	const cached = byType.get(type)
	if (cached?.tag === tagLevel.tag && cached.parents === tagLevel.parents) return cached

	// the declaration's own fields only, never a mix with the union: the tag level gives the tag and its parents
	const {
		declarations: _declarations,
		abstractType: _abstractType,
		...ofDeclaration
	} = declaration as ElementDefinition
	const own = { ...ofDeclaration, tag: tagLevel.tag, parents: tagLevel.parents }
	const definition: ResolvedDefinition =
		type === undefined
			? { ...own, ...(declaration.abstractType ? { abstractType: true } : {}) }
			: {
					...own,
					attributes:
						declaration.attributes.identityFields === undefined
							? type.attributes
							: { ...type.attributes, identityFields: declaration.attributes.identityFields },
					children: type.children,
					contentModel: type.contentModel,
					textContent: type.textContent,
				}
	if (definition.contentModel === undefined)
		delete (definition as { contentModel?: unknown }).contentModel
	if (definition.textContent === undefined)
		delete (definition as { textContent?: unknown }).textContent
	byType.set(type, definition)
	return definition
}

const resolvedByDeclaration = new WeakMap<
	DeclarationDefinition,
	Map<ContentDefinition | undefined, ResolvedDefinition>
>()

/**
 * The namespace a known tag's element takes: the one given, with the definition's prefix, when the tag is declared
 * in it; with none given, the namespace of the declaration that applies under its parent (`definition`, as
 * `resolveDefinition` gives it), else the tag level's. The same local name may be declared in different namespaces
 * under different parents: the declaration that applies decides. `undefined` for a tag the definition does not know.
 *
 * @internal the one namespace decision of standardizing and ensureChild
 */
export function childNamespaceOf(params: {
	dialecteConfig: Pick<DefinitionConfig, 'definition'>
	tagName: string
	namespace: Namespace | undefined
	definition: ResolvedDefinition | undefined
}): Namespace | undefined {
	const { dialecteConfig, tagName, namespace, definition } = params
	if (!Object.hasOwn(dialecteConfig.definition, tagName)) return namespace
	const tagLevel = dialecteConfig.definition[tagName]
	const declared = [
		definition?.namespace ?? tagLevel.namespace,
		...Object.values(tagLevel.declarations ?? {}).map((declaration) => declaration.namespace),
	]
	return declared.find((candidate) => candidate.uri === namespace?.uri) ?? namespace ?? declared[0]
}
