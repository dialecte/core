import { invariant, resolveDefinition } from '@/utils'
import { isChildAdmitted } from '@/utils/is-child-admitted'
import { isDeclaredIn } from '@/utils/resolve-definition'

import type { AnyDialecteConfig, AnyRawRecord, ResolvedDefinition } from '@/types'

/**
 * The parent must admit the child - the one placement rule of add, ensure (when it creates) and move. A parent the
 * definition knows admits it by its definition (`isChildAdmitted`: declared in its namespace; a tag the definition
 * knows only under the parents it lists or a wildcard holder; unknown content where a wildcard admits its namespace).
 * A parent with no definition - a tag the definition does not know, or in a namespace its tag is not declared in -
 * holds content the definition does not know (an unknown tag, or a homonym in a namespace its tag is not declared
 * in), at any depth, and never a tag in a namespace the definition declares it in. Throws `INVALID_PARENT_CHILD`,
 * read before anything is staged; returns the parent's definition, `undefined` under a parent with none.
 *
 * @internal one placement check for the transaction verbs that put a record under a parent (move, addChild)
 */
export function assertChildAdmitted(params: {
	dialecteConfig: AnyDialecteConfig
	parent: Pick<AnyRawRecord, 'id' | 'tagName' | 'namespace' | 'attributes' | 'parent'>
	tagName: string
	namespaceUri: string
}): ResolvedDefinition | undefined {
	const { dialecteConfig, parent, tagName, namespaceUri } = params
	const definition = resolveDefinition({ dialecteConfig, record: parent })
	const admitted =
		definition === undefined
			? !isDeclaredIn({ dialecteConfig, tagName, namespaceUri })
			: isChildAdmitted({ dialecteConfig, definition, parent, tagName, namespaceUri })
	invariant(admitted, {
		detail: `${parent.tagName} may not hold ${tagName}`,
		key: 'INVALID_PARENT_CHILD',
		ref: { tagName: parent.tagName, id: parent.id },
	})
	return definition
}
