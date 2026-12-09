import type { AnyRawRecord } from '@/types'

/**
 * Whether two records are the same element kind: the same tag in the same namespace URI. A ref (`{ id, tagName }`) is
 * no element kind; read the records to compare kinds.
 *
 * @intent tell a vendor homonym from the dialecte element of the same tag, compare the kinds of two records
 */
export function sameElementKind(params: {
	left: Pick<AnyRawRecord, 'tagName' | 'namespace'>
	right: Pick<AnyRawRecord, 'tagName' | 'namespace'>
}): boolean {
	const { left, right } = params
	return left.tagName === right.tagName && left.namespace.uri === right.namespace.uri
}
