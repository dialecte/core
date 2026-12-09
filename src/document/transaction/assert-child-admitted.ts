import { invariant, resolveDefinition } from '@/utils'
import { isChildAdmitted } from '@/utils/is-child-admitted'

import type { AnyDialecteConfig, AnyRawRecord, ResolvedDefinition } from '@/types'

/**
 * The parent's definition must admit the child (`isChildAdmitted`: declared in its namespace; a tag the definition
 * knows only under the parents it lists or a wildcard holder; unknown content where a wildcard admits its namespace).
 * A parent with no definition - a tag the definition does not know, or in a namespace its tag is not declared in -
 * admits nothing. Throws `INVALID_PARENT_CHILD`, read before anything is staged; returns the
 * parent's definition.
 *
 * @internal one placement check for the transaction verbs that put a record under a parent (move, addChild)
 */
export function assertChildAdmitted(params: {
	dialecteConfig: AnyDialecteConfig
	parent: Pick<AnyRawRecord, 'id' | 'tagName' | 'namespace' | 'attributes' | 'parent'>
	tagName: string
	namespaceUri: string
}): ResolvedDefinition {
	const { dialecteConfig, parent, tagName, namespaceUri } = params
	const definition = resolveDefinition({ dialecteConfig, record: parent })
	const admitted =
		definition !== undefined &&
		isChildAdmitted({ dialecteConfig, definition, parent, tagName, namespaceUri })
	invariant(admitted, {
		detail: `${parent.tagName} may not hold ${tagName}`,
		key: 'INVALID_PARENT_CHILD',
		ref: { tagName: parent.tagName, id: parent.id },
	})
	return definition
}
