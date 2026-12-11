import { assertBelowMaxOccurrences } from '../assert-below-max-occurrences'
import { assertChildAdmitted } from '../assert-child-admitted'
import { stageOperations } from '../stage-operations'

import { findAncestors, getRecord, getRecords } from '@/document'
import { sameElementKind, toRawRecord, toRef } from '@/helpers'
import { invariant } from '@/utils'
import { isDeclaredChild } from '@/utils/is-child-admitted'

import type { AnyRefOf } from './move.types'
import type { Context, Ref } from '@/document'
import type {
	AnyDialecteConfig,
	AnyRelationship,
	AnyTrackedRecord,
	ElementsOf,
	Operation,
	RawRecord,
} from '@/types'

/**
 * Stages the move of a record and its subtree under another parent of the same document: the record's
 * `parent` and both parents' `children` change, record ids are kept. Under the same parent it is a reorder
 * (one parent update); to the place the record holds, nothing is staged. Reads go through the staged lookup.
 *
 * @internal the staging step behind `tx.move`; callers use the transaction
 */
export async function stageMove<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
>(params: {
	context: Context<GenericConfig>
	ref: Ref<GenericConfig, GenericElement>
	parentRef: AnyRefOf<GenericConfig>
	beforeRef: AnyRefOf<GenericConfig> | undefined
}): Promise<RawRecord<GenericConfig, GenericElement>> {
	const { context, ref, parentRef, beforeRef } = params
	const [record, newParent] = await getRecords({
		context,
		refs: [ref as AnyRefOf<GenericConfig>, parentRef],
	})
	invariant(record, {
		detail: `Record to move not found (tagName=${ref.tagName}, id=${ref.id})`,
		key: 'ELEMENT_NOT_FOUND',
		ref,
	})
	invariant(record.parent, { detail: 'Cannot move the root element', key: 'PROTECTED_ROOT' })
	invariant(newParent, {
		detail: `New parent not found (tagName=${parentRef.tagName}, id=${parentRef.id})`,
		key: 'ELEMENT_NOT_FOUND',
		ref: parentRef,
	})
	const declared = await assertParentAdmits({ context, record, newParent })
	await assertNotIntoOwnSubtree({ context, record, newParent })
	const kind = declared ? await sameKindIdsOf({ context, record, newParent }) : undefined
	assertBeforeIsSibling({ record, newParent, beforeRef, kind })

	const unmoved = toRawRecord(record) as RawRecord<GenericConfig, GenericElement>
	const sameParent = newParent.id === record.parent.id
	if (sameParent && beforeRef?.id === record.id) return unmoved

	const children = placeAmongChildren({ record, newParent, beforeRef, kind })
	if (sameParent) {
		if (!sameOrder({ kind, left: children, right: newParent.children }))
			stageOperations({
				context,
				operations: [updated({ record: newParent, change: { children } })],
			})
		return unmoved
	}

	const oldParent = await getRecord({ context, ref: toRef(record.parent) })
	invariant(oldParent, {
		detail: `Parent of the moved record not found (tagName=${record.parent.tagName}, id=${record.parent.id})`,
		key: 'ELEMENT_NOT_FOUND',
	})
	const parent = { id: newParent.id, tagName: newParent.tagName }
	stageOperations({
		context,
		operations: [
			updated({ record, change: { parent } }),
			updated({
				record: oldParent,
				change: { children: oldParent.children.filter((child) => child.id !== record.id) },
			}),
			updated({ record: newParent, change: { children } }),
		],
	})
	return { ...unmoved, parent } as RawRecord<GenericConfig, GenericElement>
}

/**
 * The new parent must admit the moved element (`assertChildAdmitted`: by its definition, or, under a parent the
 * definition does not know, content the definition does not know) and hold fewer of it than it may when it is a
 * declared child (`assertBelowMaxOccurrences`: wildcard content and content under an unknown parent are never capped;
 * the moved record is not counted when it stays under that parent). `true` when the moved record is the new parent's
 * declared child (`isDeclaredChild`), `false` for undeclared content - every child of an unknown parent.
 */
async function assertParentAdmits<GenericConfig extends AnyDialecteConfig>(params: {
	context: Context<GenericConfig>
	record: AnyTrackedRecord<GenericConfig>
	newParent: AnyTrackedRecord<GenericConfig>
}): Promise<boolean> {
	const { context, record, newParent } = params
	const definition = assertChildAdmitted({
		dialecteConfig: context.dialecteConfig,
		parent: newParent,
		tagName: record.tagName,
		namespaceUri: record.namespace.uri,
	})

	await assertBelowMaxOccurrences({
		context,
		definition,
		parent: newParent,
		child: { id: record.id, tagName: record.tagName, namespaceUri: record.namespace.uri },
	})
	// under a parent the definition does not know, every child is undeclared content
	return (
		definition !== undefined &&
		isDeclaredChild({
			dialecteConfig: context.dialecteConfig,
			definition,
			tagName: record.tagName,
			namespaceUri: record.namespace.uri,
		})
	)
}

/**
 * The ids of the new parent's children of the moved record's element kind (`sameElementKind`), the moved record
 * among them. A ref carries no namespace: the children of its tag are read once, when there are any - the set the
 * occurrence cap reads, so the read is the transaction's cached one.
 */
async function sameKindIdsOf<GenericConfig extends AnyDialecteConfig>(params: {
	context: Context<GenericConfig>
	record: AnyTrackedRecord<GenericConfig>
	newParent: AnyTrackedRecord<GenericConfig>
}): Promise<Set<string>> {
	const { context, record, newParent } = params
	const homonyms = newParent.children.filter(function isOtherOfTag(child) {
		return child.tagName === record.tagName && child.id !== record.id
	})
	if (homonyms.length === 0) return new Set([record.id])
	const siblings = await getRecords({ context, refs: homonyms as AnyRefOf<GenericConfig>[] })
	const ids: string[] = []
	for (const sibling of siblings) {
		if (sibling !== undefined && sameElementKind({ left: sibling, right: record }))
			ids.push(sibling.id)
	}
	return new Set([record.id, ...ids])
}

/** The new parent may be neither the moved record nor below it: one walk up from the new parent. */
async function assertNotIntoOwnSubtree<GenericConfig extends AnyDialecteConfig>(params: {
	context: Context<GenericConfig>
	record: AnyTrackedRecord<GenericConfig>
	newParent: AnyTrackedRecord<GenericConfig>
}): Promise<void> {
	const { context, record, newParent } = params
	if (newParent.id === record.parent?.id) return
	const inside =
		newParent.id === record.id ||
		// every stored ancestor: a transparent element moved under its own descendant is still found
		(
			await findAncestors({
				context,
				ref: toRef(newParent) as AnyRefOf<GenericConfig>,
				options: { unwrap: [] },
			})
		).some((ancestor) => ancestor.id === record.id)
	invariant(!inside, {
		detail: `Cannot move ${record.tagName} under itself or one of its descendants (${newParent.tagName} ${newParent.id})`,
		key: 'MOVE_INTO_OWN_SUBTREE',
		ref: { tagName: record.tagName, id: record.id },
	})
}

/**
 * `before`, when given, must be a child of the new parent: of the moved record's element kind (`kind`) for a declared
 * child, any child for undeclared content - the export places it in its wildcard's slot, `before` fixes only its order
 * among the other undeclared content.
 */
function assertBeforeIsSibling<GenericConfig extends AnyDialecteConfig>(params: {
	record: AnyTrackedRecord<GenericConfig>
	newParent: AnyTrackedRecord<GenericConfig>
	beforeRef: AnyRefOf<GenericConfig> | undefined
	kind: ReadonlySet<string> | undefined
}): void {
	const { record, newParent, beforeRef, kind } = params
	if (beforeRef === undefined) return
	const sibling =
		newParent.children.some(
			(child) => child.id === beforeRef.id && child.tagName === beforeRef.tagName,
		) &&
		(kind === undefined ||
			(beforeRef.tagName === record.tagName &&
				beforeRef.id !== undefined &&
				kind.has(beforeRef.id)))
	invariant(sibling, {
		detail: `${beforeRef.tagName} ${beforeRef.id} is no ${record.tagName} child of ${newParent.tagName} ${newParent.id}`,
		key: 'MOVE_BEFORE_NOT_SIBLING',
		ref: { tagName: beforeRef.tagName, id: beforeRef.id },
	})
}

/**
 * The new parent's children with the moved record placed: right before `before`, else right after the last child of
 * its element kind (`kind`, for a declared child) or of its tag (undeclared content), else last.
 */
function placeAmongChildren<GenericConfig extends AnyDialecteConfig>(params: {
	record: AnyTrackedRecord<GenericConfig>
	newParent: AnyTrackedRecord<GenericConfig>
	beforeRef: AnyRefOf<GenericConfig> | undefined
	kind: ReadonlySet<string> | undefined
}): AnyRelationship[] {
	const { record, newParent, beforeRef, kind } = params
	const others = newParent.children.filter((child) => child.id !== record.id)
	const lastOfTag = others.findLastIndex((child) =>
		kind === undefined ? child.tagName === record.tagName : kind.has(child.id),
	)
	const afterTag = lastOfTag === -1 ? others.length : lastOfTag + 1
	const index =
		beforeRef === undefined ? afterTag : others.findIndex((child) => child.id === beforeRef.id)
	const moved = { id: record.id, tagName: record.tagName }
	return [...others.slice(0, index), moved, ...others.slice(index)]
}

/**
 * Whether both children lists hold the same order an export keeps: the order of the moved record's element kind
 * (`kind`) for a declared child, the whole list for undeclared content (its order among the other undeclared content
 * is kept by the export).
 */
function sameOrder(params: {
	kind: ReadonlySet<string> | undefined
	left: readonly AnyRelationship[]
	right: readonly AnyRelationship[]
}): boolean {
	const { kind, left, right } = params
	const leftIds = idsOfKind({ kind, children: left })
	const rightIds = idsOfKind({ kind, children: right })
	return leftIds.length === rightIds.length && leftIds.every((id, index) => id === rightIds[index])
}

function idsOfKind(params: {
	kind: ReadonlySet<string> | undefined
	children: readonly AnyRelationship[]
}): string[] {
	const { kind, children } = params
	return children
		.filter((child) => kind === undefined || kind.has(child.id))
		.map((child) => child.id)
}

/** An `updated` operation: the record as read, then with the change applied. */
function updated<GenericConfig extends AnyDialecteConfig>(params: {
	record: AnyTrackedRecord<GenericConfig>
	change: Partial<Pick<AnyTrackedRecord<GenericConfig>, 'parent' | 'children'>>
}): Operation<GenericConfig> {
	const { record, change } = params
	return {
		status: 'updated',
		oldRecord: record,
		newRecord: { ...record, ...change },
	} as Operation<GenericConfig>
}
