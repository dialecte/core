import { isNamespaceAllowedByWildcard } from './namespaces'
import { declaredNamespaces } from './resolve-definition'

import type { AdmittingConfig, AdmittingDefinition } from './is-child-admitted.types'
import type { Particle, Wildcard } from '@/types'

/**
 * Whether a parent's definition admits a child: its children list holds the tag, or a wildcard of its content model
 * admits the child's namespace (`##other` admits no namespace of the parent's own, anyType admits all).
 *
 * @internal one admission rule for move, validate.value and the test schema assertions
 */
export function isChildAdmitted(params: {
	definition: AdmittingDefinition
	tagName: string
	namespaceUri: string
}): boolean {
	const { definition, tagName, namespaceUri } = params
	if (definition.children.sequence.includes(tagName)) return true
	return wildcardsOf({ particle: definition.contentModel }).some((wildcard) =>
		isNamespaceAllowedByWildcard({ wildcard, namespaceUri }),
	)
}

/**
 * The same rule where only a tag name is known: a tag declared in several namespaces is admitted when any of them is
 * admitted; a tag the config does not declare (a vendor element) when a wildcard admits some namespace outside the
 * dialecte's own.
 *
 * @internal
 */
export function isChildAdmittedByName(params: {
	definition: AdmittingDefinition
	tagName: string
	dialecteConfig: AdmittingConfig
}): boolean {
	const { definition, tagName, dialecteConfig } = params
	if (definition.children.sequence.includes(tagName)) return true
	const wildcards = wildcardsOf({ particle: definition.contentModel })
	const declared = declaredNamespaces({ dialecteConfig, tagName })
	if (declared.length === 0) {
		const own = new Set(Object.values(dialecteConfig.namespaces).map((namespace) => namespace.uri))
		return wildcards.some((wildcard) => admitsForeignNamespace({ wildcard, own }))
	}
	return declared.some(({ uri: namespaceUri }) =>
		isChildAdmitted({ definition, tagName, namespaceUri }),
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
