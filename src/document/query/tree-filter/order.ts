import { orderByConfigSequence } from '@/utils'

import type { AnyDialecteConfig, AnyTreeRecord, ElementsOf, TreeRecord } from '@/types'

/**
 * Order every node's children by the config-declared child sequence, undeclared
 * content at the wildcard that admits its namespace, a vendor node's children as
 * they are (pure `TreeRecord → TreeRecord`).
 *
 * Reuses the same `orderByConfigSequence` comparator as XML building, so a tree
 * and its XML serialization share one ordering. Apply as the final post-pass
 * (after `omit`/`unwrap`) so promoted children also sort into sequence.
 *
 * @internal child-order post-pass of the tree reads
 */
export function applyOrder<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
>(params: {
	tree: TreeRecord<GenericConfig, GenericElement>
	childrenConfig: GenericConfig['children']
	definition?: GenericConfig['definition']
}): TreeRecord<GenericConfig, GenericElement> {
	const { tree, childrenConfig, definition } = params

	function orderNode(node: AnyTreeRecord): AnyTreeRecord {
		if (node.tree.length === 0) return node

		const children = orderByConfigSequence({
			parentTagName: node.tagName,
			parentNamespaceUri: node.namespace.uri,
			children: node.tree.map(orderNode),
			childrenConfig,
			definition,
		})
		return { ...node, tree: children }
	}

	return orderNode(tree as AnyTreeRecord) as TreeRecord<GenericConfig, GenericElement>
}
