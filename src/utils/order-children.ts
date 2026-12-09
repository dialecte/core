import { isDeclaredChild } from './is-child-admitted'
import { isNamespaceAllowedByWildcard } from './namespaces'
import { isDeclaredIn } from './resolve-definition'

import type { WildcardSlot } from './order-children.types'
import type { AnyDefinition, Particle } from '@/types'

/**
 * Order a parent's child nodes by the config-declared child sequence.
 *
 * Generic over node type (anything with a `tagName`, and the `namespace` of a node a record holds) so the same logic
 * serves record-level XML building, the streaming export and TreeRecord post-processing — a single source of truth
 * for "config order". A parent that is not its tag's element (`parentNamespaceUri` one the definition does not declare
 * its tag in) keeps its children's input order: no sequence applies to vendor content. A parent with no declared
 * sequence keeps it too.
 *
 * A parent whose content model holds no wildcard orders its children by tag, namespaces ignored: refs and records
 * give one order. Under a parent with a wildcard (and the dialecte's `definition`), a child is its declared child -
 * bucketed in the sequence - when it carries no namespace or one the parent holds its tag in (`isDeclaredChild`).
 * Every other child is undeclared content (an unknown tag, a homonym in another namespace, an `xmlns=""` element):
 * it takes the slot of the first wildcard, in document order, that admits its own namespace (the declared tag's for a
 * node without one) and has room left (its maxOccurs, times those of the groups holding it). Content no wildcard
 * admits goes last. Input order is kept within each slot and within the last group. `processContents` plays no part
 * in placement. The parent's content model is its tag level's; a wildcard before a child declared again further on
 * (`A, any, A`) sits after that child's group, as a declared tag has one place; a wildcard in a choice or a repeated
 * group is placed by the same slots, an approximation.
 *
 * Pure function — no side effects.
 *
 * @intent sort children in schema order, order nodes the way the export writes them
 */
export function orderByConfigSequence<
	GenericNode extends { tagName: string; namespace?: { uri: string } },
>(params: {
	parentTagName: string
	/** The parent's namespace URI; a parent that is not its tag's element keeps its children's input order. */
	parentNamespaceUri?: string
	children: GenericNode[]
	childrenConfig: Record<string, readonly string[]>
	definition?: AnyDefinition
}): GenericNode[] {
	const { parentTagName, parentNamespaceUri, children, childrenConfig, definition } = params

	const sequence = childrenConfig[parentTagName]
	if (!sequence || sequence.length === 0) return children
	if (
		definition !== undefined &&
		parentNamespaceUri !== undefined &&
		!isDeclaredIn({
			dialecteConfig: { definition },
			tagName: parentTagName,
			namespaceUri: parentNamespaceUri,
		})
	)
		return children

	const order = new Set<string>(sequence)
	const byTagName = new Map<string, GenericNode[]>()
	for (const tagName of order) byTagName.set(tagName, [])

	const parentDefinition = definition?.[parentTagName]
	const hasWildcard = definition !== undefined && parentDefinition?.children.any === true
	const unknowns: GenericNode[] = []
	for (const child of children) {
		const bucket = byTagName.get(child.tagName)
		const declared =
			bucket !== undefined &&
			(!hasWildcard ||
				child.namespace === undefined ||
				isDeclaredChild({
					dialecteConfig: { definition: definition! },
					definition: parentDefinition!,
					tagName: child.tagName,
					namespaceUri: child.namespace.uri,
				}))
		if (declared) bucket!.push(child)
		else unknowns.push(child)
	}

	const slots =
		hasWildcard && unknowns.length > 0
			? wildcardSlotsOf({ contentModel: parentDefinition!.contentModel, order })
			: []
	const admitted = slots.map((): GenericNode[] => [])
	const unmatched: GenericNode[] = slots.length > 0 ? [] : unknowns
	if (slots.length > 0) {
		for (const child of unknowns) {
			const namespaceUri = child.namespace?.uri ?? definition![child.tagName]?.namespace.uri
			const index = admittingSlotOf({ slots, admitted, namespaceUri })
			if (index === -1) unmatched.push(child)
			else admitted[index].push(child)
		}
	}

	const ordered: GenericNode[] = []
	for (const tagName of order) {
		if (slots.length > 0) pushAdmittedBefore({ ordered, slots, admitted, before: tagName })
		const bucket = byTagName.get(tagName)
		if (bucket && bucket.length) ordered.push(...bucket)
	}
	if (slots.length > 0) pushAdmittedBefore({ ordered, slots, admitted, before: undefined })
	ordered.push(...unmatched)
	return ordered
}

/**
 * The wildcards of a content model in document order, each with the next declared child after it that the model
 * does not hold before it, and its capacity.
 */
function wildcardSlotsOf(params: {
	contentModel: Particle | undefined
	order: ReadonlySet<string>
}): WildcardSlot[] {
	const { contentModel, order } = params
	const slots: WildcardSlot[] = []
	const seen = new Set<string>()
	let pending: Omit<WildcardSlot, 'before'>[] = []

	function walk(particle: Particle, groupCapacity: number): void {
		const capacity = groupCapacity * (particle.maxOccurs ?? Number.POSITIVE_INFINITY)
		if (particle.kind === 'any') {
			pending.push({ wildcard: particle, capacity })
			return
		}
		if (particle.kind === 'element') {
			if (!order.has(particle.name) || seen.has(particle.name)) return
			seen.add(particle.name)
			for (const slot of pending) slots.push({ ...slot, before: particle.name })
			pending = []
			return
		}
		for (const inner of particle.particles) walk(inner, capacity)
	}

	if (contentModel) walk(contentModel, 1)
	for (const slot of pending) slots.push({ ...slot, before: undefined })
	return slots
}

/** The first slot admitting the namespace with room left, `-1` for none (or no namespace known). */
function admittingSlotOf(params: {
	slots: readonly WildcardSlot[]
	admitted: readonly unknown[][]
	namespaceUri: string | undefined
}): number {
	const { slots, admitted, namespaceUri } = params
	if (namespaceUri === undefined) return -1
	return slots.findIndex(
		(slot, index) =>
			admitted[index].length < slot.capacity &&
			isNamespaceAllowedByWildcard({ wildcard: slot.wildcard, namespaceUri }),
	)
}

/** Append, in slot order, the children admitted by the wildcards sitting before `before`. */
function pushAdmittedBefore<GenericNode>(params: {
	ordered: GenericNode[]
	slots: readonly WildcardSlot[]
	admitted: readonly GenericNode[][]
	before: string | undefined
}): void {
	const { ordered, slots, admitted, before } = params
	slots.forEach((slot, index) => {
		if (slot.before === before) ordered.push(...admitted[index])
	})
}
