import { getRecords } from '@/document'
import { childOccurrences, invariant } from '@/utils'
import { isDeclaredChild } from '@/utils/is-child-admitted'

import type { Context } from '@/document'
import type { AnyDialecteConfig, AnyRawRecord, ResolvedDefinition } from '@/types'

/**
 * The parent must hold fewer of a declared child than its `maxOccurs`: only siblings the parent holds as that declared
 * child (same local name, a namespace the parent declares it in) count. Content a wildcard admits is never capped and
 * never counted. The siblings are read (one batched read, staged view) only when their local-name count reaches the
 * max. Throws `MAX_OCCURRENCES_REACHED`, read before anything is staged.
 *
 * @internal one occurrence cap for the transaction verbs that put a record under a parent (move, addChild); reads only
 * the definition assertChildAdmitted returned, never resolves one itself
 */
export async function assertBelowMaxOccurrences<GenericConfig extends AnyDialecteConfig>(params: {
	context: Context<GenericConfig>
	/** The parent's definition; none under a parent the definition does not know, whose content is never capped. */
	definition: ResolvedDefinition | undefined
	parent: Pick<AnyRawRecord, 'id' | 'tagName' | 'children'>
	/** The child placed; `id` is left out of the count (a record moved within its parent). */
	child: { id?: string; tagName: string; namespaceUri: string }
}): Promise<void> {
	const { context, definition, parent, child } = params
	const { dialecteConfig } = context
	const { tagName, namespaceUri } = child
	if (definition === undefined) return
	if (!isDeclaredChild({ dialecteConfig, definition, tagName, namespaceUri })) return
	const max = childOccurrences({ definition })[tagName]?.max
	if (max === undefined) return
	const sameName = parent.children.filter(function isSameNameSibling(sibling) {
		return sibling.tagName === tagName && sibling.id !== child.id
	})
	if (sameName.length < max) return

	const siblings = await getRecords({ context, refs: sameName })
	const held = siblings.filter(function isHeldAsDeclared(sibling) {
		return (
			sibling !== undefined &&
			isDeclaredChild({ dialecteConfig, definition, tagName, namespaceUri: sibling.namespace.uri })
		)
	}).length
	invariant(held < max, {
		detail: `${parent.tagName} may hold at most ${max} ${tagName} and already holds ${held}`,
		key: 'MAX_OCCURRENCES_REACHED',
		ref: { tagName: parent.tagName, id: parent.id },
	})
}
