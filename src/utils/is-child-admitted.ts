import { isNamespaceAllowedByWildcard } from './namespaces'
import { declaredNamespaces } from './resolve-definition'

import type {
	AdmittingConfig,
	AdmittingDefinition,
	AdmittingParent,
} from './is-child-admitted.types'
import type { Particle, Wildcard } from '@/types'

/**
 * Whether a parent's definition admits a child. A tag the parent declares is admitted in a namespace the parent holds
 * it in. A tag the definition knows in the child's namespace (its tag level or one of its declarations) is admitted
 * nowhere else, whatever a wildcard admits, unless the parent is a wildcard holder of that namespace
 * (`wildcardHolders`) and its wildcard admits it. Content the definition does not know is admitted when a wildcard of
 * the parent's content model admits its namespace (`##other` admits no namespace of the parent's own; anyType and
 * `##any` admit all).
 *
 * @internal one admission rule for move, validate.value and the test schema assertions
 */
export function isChildAdmitted(params: {
	dialecteConfig: AdmittingConfig
	definition: AdmittingDefinition
	parent: AdmittingParent
	tagName: string
	namespaceUri: string
}): boolean {
	const { dialecteConfig, definition, parent, tagName, namespaceUri } = params
	if (isDeclaredChild({ dialecteConfig, definition, tagName, namespaceUri })) return true
	const admittedByWildcard = wildcardsOf({ particle: definition.contentModel }).some((wildcard) =>
		isNamespaceAllowedByWildcard({ wildcard, namespaceUri }),
	)
	if (!admittedByWildcard) return false
	if (!isDeclaredIn({ dialecteConfig, tagName, namespaceUri })) return true
	return isHeldByHolder({ dialecteConfig, parent, namespaceUri })
}

/**
 * The same rule where only a tag name is known: a tag the parent declares is admitted; a tag the config declares is
 * known in each namespace it is declared in, so admitted elsewhere only under a wildcard holder of one of them; a tag
 * the config does not declare (a vendor element) when a wildcard admits some namespace outside the dialecte's own.
 *
 * @internal
 */
export function isChildAdmittedByName(params: {
	definition: AdmittingDefinition
	parent: AdmittingParent
	tagName: string
	dialecteConfig: AdmittingConfig
}): boolean {
	const { definition, parent, tagName, dialecteConfig } = params
	if (definition.children.sequence.includes(tagName)) return true
	const wildcards = wildcardsOf({ particle: definition.contentModel })
	const declared = declaredNamespaces({ dialecteConfig, tagName })
	if (declared.length === 0) {
		const own = new Set(Object.values(dialecteConfig.namespaces).map((namespace) => namespace.uri))
		return wildcards.some((wildcard) => admitsForeignNamespace({ wildcard, own }))
	}
	return declared.some(({ uri: namespaceUri }) =>
		isChildAdmitted({ dialecteConfig, definition, parent, tagName, namespaceUri }),
	)
}

/**
 * Whether the parent declares the tag in the child's namespace: among the namespaces it holds the tag in when it
 * declares the tag several ways, else among the tag's own. Such a child is the parent's declared child; every other
 * child it admits is wildcard content.
 *
 * @internal one declared-child rule for placement and the occurrence cap
 */
export function isDeclaredChild(params: {
	dialecteConfig: AdmittingConfig
	definition: AdmittingDefinition
	tagName: string
	namespaceUri: string
}): boolean {
	const { dialecteConfig, definition, tagName, namespaceUri } = params
	if (!definition.children.sequence.includes(tagName)) return false
	const held = Object.hasOwn(definition.children.details, tagName)
		? definition.children.details[tagName].declarations
		: undefined
	if (held !== undefined) return Object.hasOwn(held, namespaceUri)
	return isDeclaredIn({ dialecteConfig, tagName, namespaceUri })
}

/**
 * Whether the definition declares the tag in a namespace: its tag level or one of its declarations. The
 * non-allocating twin of `declaredNamespaces`, for one namespace.
 */
function isDeclaredIn(params: {
	dialecteConfig: AdmittingConfig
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
 * Whether a wildcard holder of the child's namespace names the parent: its tag, in a namespace the definition
 * declares that tag in (a parent with no namespace given is the dialecte's own), carrying the holder's attribute value
 * as stored when the holder names one.
 */
function isHeldByHolder(params: {
	dialecteConfig: AdmittingConfig
	parent: AdmittingParent
	namespaceUri: string
}): boolean {
	const { dialecteConfig, parent, namespaceUri } = params
	const holders = dialecteConfig.wildcardHolders ?? []
	return holders.some(
		(holder) =>
			holder.tagName === parent.tagName &&
			holder.namespace.uri === namespaceUri &&
			(parent.namespace === undefined ||
				isDeclaredIn({
					dialecteConfig,
					tagName: parent.tagName,
					namespaceUri: parent.namespace.uri,
				})) &&
			(holder.when === undefined ||
				parent.attributes.some(
					(attribute) =>
						attribute.name === holder.when?.attribute && attribute.value === holder.when.value,
				)),
	)
}

/** Every wildcard of a content model, wherever it sits in its groups. */
function wildcardsOf(params: { particle: Particle | undefined }): Wildcard[] {
	const { particle } = params
	if (particle === undefined || particle.kind === 'element') return []
	if (particle.kind === 'any') return [particle]
	return particle.particles.flatMap((inner) => wildcardsOf({ particle: inner }))
}

/** Whether a wildcard admits a namespace none of the dialecte's own: an exclusion list always leaves one. */
function admitsForeignNamespace(params: { wildcard: Wildcard; own: ReadonlySet<string> }): boolean {
	const { wildcard, own } = params
	if (wildcard.namespace === undefined) return true
	return wildcard.namespace.some((namespaceUri) => !own.has(namespaceUri))
}
