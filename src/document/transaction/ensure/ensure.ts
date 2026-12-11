import { stageAddChild } from '../create/create'

import { getChildren, getRecord, matchesAttributeFilter } from '@/document'
import { invariant, resolveDefinition } from '@/utils'
import { childNamespaceOf } from '@/utils/resolve-definition'

import type { AddChildParams, ChildAttributesOf } from '../create/create.types'
import type { Context, FilterAttributes, Query, Ref } from '@/document'
import type {
	AnyDialecteConfig,
	ElementsOf,
	ChildrenOf,
	RawRecord,
	TrackedRecord,
	TransactionHooks,
} from '@/types'

/**
 * Get an existing child record or create it under the given parent.
 *
 * Lookup is always scoped to the direct children of `parentRef` (never document-wide), and to siblings in the
 * namespace the new child would take (`childNamespaceOf`: the one given, else the one its parent declares it in; a
 * same-name sibling of another namespace is another element), in this order:
 * 1. Non-empty attributes → first sibling matching the attribute filter.
 * 2. No attributes, id present → the sibling with that id; one of another namespace is refused
 *    (`INVALID_PARENT_CHILD`), never returned nor created twice.
 * 3. No attributes, no id (singleton) → first existing sibling with that tag name.
 * 4. No match → creates.
 *
 * @example
 * // singleton
 * const a = await stageEnsureChild({ ..., params: { tagName: 'A', attributes: {} } })
 * // by attributes
 * const aa1 = await stageEnsureChild({ ..., params: { tagName: 'AA_1', attributes: { aAA_1: 'foo' } } })
 */
export async function stageEnsureChild<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
	GenericChildElement extends ChildrenOf<GenericConfig, GenericElement>,
>(params: {
	dialecteConfig: GenericConfig
	hooks?: TransactionHooks<GenericConfig>
	context: Context<GenericConfig>
	query: Query<GenericConfig>
	parentRef: Ref<GenericConfig, GenericElement>
	params: AddChildParams<GenericConfig, GenericElement, GenericChildElement>
}): Promise<
	TrackedRecord<GenericConfig, GenericChildElement> | RawRecord<GenericConfig, GenericChildElement>
> {
	const { dialecteConfig, hooks, context, query, parentRef, params: childParams } = params

	const filter = toFilterAttributes<GenericConfig, GenericChildElement>(childParams.attributes)

	const sameName = await getChildren({
		context,
		ref: parentRef,
		tagName: childParams.tagName,
	})
	// no same-name child: nothing to match, the namespace is the new child's affair
	if (sameName.length === 0)
		return stageAddChild({ dialecteConfig, hooks, context, query, parentRef, params: childParams })

	const namespaceUri = await newChildNamespaceUri({
		dialecteConfig,
		context,
		parentRef,
		childParams,
	})

	if (filter === undefined && childParams.id !== undefined) {
		const byId = sameName.find((sibling) => sibling.id === childParams.id)
		invariant(
			byId === undefined || namespaceUri === undefined || byId.namespace.uri === namespaceUri,
			{
				detail: `${childParams.tagName} '${childParams.id}' is held in ${byId?.namespace.uri}, not ${namespaceUri}`,
				key: 'INVALID_PARENT_CHILD',
				ref: parentRef,
			},
		)
		if (byId) return byId
	}

	const siblings =
		namespaceUri === undefined
			? sameName
			: sameName.filter((sibling) => sibling.namespace.uri === namespaceUri)
	const existing = filter
		? siblings.find((sibling) =>
				matchesAttributeFilter({ dialecteConfig, record: sibling, attributeFilter: filter }),
			)
		: childParams.id !== undefined
			? undefined
			: siblings[0]

	if (existing) return existing

	return stageAddChild({
		dialecteConfig,
		hooks,
		context,
		query,
		parentRef,
		params: childParams,
	})
}

/**
 * Converts AddChildParams attributes (value object or full-object array) to a FilterAttributes map.
 * Returns undefined when the result is empty, signalling a singleton lookup instead.
 */
function toFilterAttributes<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
>(
	attributes: ChildAttributesOf<GenericConfig, GenericElement> | undefined,
): FilterAttributes<GenericConfig, GenericElement> | undefined {
	if (!attributes) return undefined

	const valueObject = Array.isArray(attributes)
		? Object.fromEntries(attributes.map((attribute) => [attribute.name, attribute.value]))
		: attributes

	const hasValues = Object.values(valueObject).some((value) => value !== undefined && value !== '')
	return hasValues ? (valueObject as FilterAttributes<GenericConfig, GenericElement>) : undefined
}

/**
 * The namespace URI the child ensureChild would create takes (`childNamespaceOf`, as standardizing decides it under
 * its parent); `undefined` for a tag the definition does not know, given no namespace.
 */
async function newChildNamespaceUri<GenericConfig extends AnyDialecteConfig>(params: {
	dialecteConfig: GenericConfig
	context: Context<GenericConfig>
	parentRef: Ref<GenericConfig, ElementsOf<GenericConfig>>
	childParams: { tagName: string; namespace?: { prefix: string; uri: string } }
}): Promise<string | undefined> {
	const { dialecteConfig, context, parentRef, childParams } = params
	const { tagName, namespace } = childParams
	if (!Object.hasOwn(dialecteConfig.definition, tagName)) return namespace?.uri
	const parent = await getRecord({ context, ref: parentRef })
	const definition =
		parent === undefined
			? undefined
			: resolveDefinition({
					dialecteConfig,
					record: { tagName, parent: { id: parent.id, tagName: parent.tagName }, attributes: [] },
				})
	return childNamespaceOf({ dialecteConfig, tagName, namespace, definition })?.uri
}
