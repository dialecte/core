import { declaredTagLevel, isDeclaredIn } from '@/utils/resolve-definition'

import type { AnyDialecteConfig, AnyRawRecord } from '@/types'

/**
 * Whether a record is its tag's element: its tag in a namespace the definition declares that tag in. A homonym in
 * another namespace (vendor content, an `xmlns=""` element) is not, nor is a record of a tag the definition does not
 * know.
 *
 * @internal
 */
export function isElementOfItsTag(params: {
	dialecteConfig: Pick<AnyDialecteConfig, 'definition'>
	record: { tagName: string; namespace: { uri: string } }
}): boolean {
	const { dialecteConfig, record } = params
	return isDeclaredIn({
		dialecteConfig,
		tagName: record.tagName,
		namespaceUri: record.namespace.uri,
	})
}

/**
 * Which child refs the walk reads under a parent whose content is open to them, whatever their tag may hold: every
 * tag the definition knows when the parent is not its tag's element (its content is no dialecte content model); a
 * known tag that is not one of its declared children when the parent's tag holds a wildcard (the ref may be content
 * the wildcard admits, whose subtree no `descendants` list describes); none otherwise. Built once per parent, read per
 * child without allocating. The walk always reads a tag the definition does not know.
 *
 * @internal
 */
export function openChildrenOf(params: {
	dialecteConfig: AnyDialecteConfig
	parent: AnyRawRecord
}): (childTagName: string) => boolean {
	const { dialecteConfig, parent } = params
	const tagLevel = declaredTagLevel({ dialecteConfig, record: parent })
	if (tagLevel !== undefined && tagLevel.children.any !== true) return closed
	return function opensTo(childTagName: string): boolean {
		if (!Object.hasOwn(dialecteConfig.definition, childTagName)) return false
		return tagLevel === undefined || !Object.hasOwn(tagLevel.children.details, childTagName)
	}
}

function closed(): boolean {
	return false
}
