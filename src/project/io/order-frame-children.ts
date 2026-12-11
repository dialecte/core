import { orderByConfigSequence } from '@/utils'
import { declaredTagLevel } from '@/utils/resolve-definition'
import { yieldToQueue } from '@/utils/yield-to-queue'

import type { FrameChildren } from './order-frame-children.types'
import type { ExportSource } from '@/store/store.types'
import type { AnyDialecteConfig, AnyRawRecord } from '@/types'

/**
 * A written record's children in the order the export writes them. A ref carries no namespace, so a parent whose
 * content model holds a wildcard - and that is its tag's element - is ordered on its children's records: read
 * first, as the frame's first chunk, when they fit one `batchSize` read; else one `{ id, uri }` pre-pass per
 * `batchSize` slice, with a yield between slices, and the children read again in the new order as they are written.
 * Any other parent is ordered on its refs, by tag, with no read. A child with no record is answered as `missing`,
 * for the caller's moved-or-orphan check.
 *
 * @internal
 */
export async function orderFrameChildren(params: {
	source: ExportSource
	documentId: string
	record: AnyRawRecord
	config: AnyDialecteConfig
	batchSize: number
}): Promise<FrameChildren> {
	const { source, documentId, record, config, batchSize } = params
	const refs = record.children
	const ordering = {
		parentTagName: record.tagName,
		parentNamespaceUri: record.namespace.uri,
		childrenConfig: config.children,
		definition: config.definition,
	}
	if (refs.length === 0 || !holdsWildcard({ record, config }))
		return { childRefs: orderByConfigSequence({ ...ordering, children: refs }), chunk: [] }

	if (refs.length <= batchSize) {
		const records = await source.getMany(refs.map(idOf), documentId)
		const missing = refs.find((_, index) => records[index] === undefined)
		if (missing) return { missing }
		const ordered = orderByConfigSequence({ ...ordering, children: records as AnyRawRecord[] })
		return { childRefs: ordered.map(refOf), chunk: ordered }
	}

	const nodes: { tagName: string; id: string; namespace: { uri: string } }[] = []
	for (let start = 0; start < refs.length; start += batchSize) {
		// a commit between slices may mix states in the order; the export's next batch check sees it and restarts
		if (start > 0) await yieldToQueue()
		const slice = refs.slice(start, start + batchSize)
		const records = await source.getMany(slice.map(idOf), documentId)
		for (const [index, ref] of slice.entries()) {
			const child = records[index]
			if (!child) return { missing: ref }
			nodes.push({ tagName: ref.tagName, id: ref.id, namespace: { uri: child.namespace.uri } })
		}
	}
	return {
		childRefs: orderByConfigSequence({ ...ordering, children: nodes }).map(refOf),
		chunk: [],
	}
}

/** Whether the record is its tag's element and that tag's content model holds a wildcard. */
function holdsWildcard(params: { record: AnyRawRecord; config: AnyDialecteConfig }): boolean {
	const { record, config } = params
	// the tag level, as the ordering reads it; none for a record that is not its tag's element
	return declaredTagLevel({ dialecteConfig: config, record })?.children.any === true
}

function idOf(ref: { id: string }): string {
	return ref.id
}

function refOf(node: { tagName: string; id: string }): AnyRawRecord['children'][number] {
	return { tagName: node.tagName, id: node.id }
}
