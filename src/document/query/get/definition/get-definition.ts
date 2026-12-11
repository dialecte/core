import { getRecord } from '@/document'
import { toRef } from '@/helpers'
import { resolveDefinition } from '@/utils'
import { isDeclaredSeveralWays } from '@/utils/resolve-definition'

import type { Context, RefOrRecord } from '@/document'
import type { AnyDialecteConfig, ElementsOf, ResolvedDefinition } from '@/types'

/**
 * The definition of an element in its context. The record is fetched (staged → cache → store),
 * so the parent is always known and a homonym reads as declared under it. For a tag declared several
 * ways the parent record is fetched too: under one that is not its tag's element (vendor content), the
 * record takes its namespace's global declaration. `undefined` when the
 * ref points at no record, or at a tag the dialecte does not know.
 *
 * @internal the context-level read behind `doc.query.getDefinition`; callers use the query
 */
export async function getDefinition<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
>(params: {
	context: Context<GenericConfig>
	ref: RefOrRecord<GenericConfig, GenericElement>
}): Promise<ResolvedDefinition | undefined> {
	const { context, ref } = params
	const record = await getRecord({ context, ref })
	if (!record) return undefined
	const { dialecteConfig } = context
	// the parent decides only for a tag declared several ways: read it then
	const parentRecord =
		record.parent && isDeclaredSeveralWays({ dialecteConfig, tagName: record.tagName })
			? await getRecord({ context, ref: toRef(record.parent) })
			: undefined
	return resolveDefinition({ dialecteConfig, record, parentRecord })
}
