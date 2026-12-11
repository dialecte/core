import type {
	Config,
	ElementInfo,
	LocalDocument,
	LocalQuery,
	LocalTransaction,
} from './extend.types.test-modules.types'
import type { AnyRefOrRecord, Query, Ref, Transaction } from '@/document'

/** A generic verb shaped like a dialecte's `info.of`: the answer names the tag of the ref. */
export async function of<GenericTag extends string = string>(
	query: Query<Config>,
	ref: AnyRefOrRecord & { readonly tagName: GenericTag },
): Promise<ElementInfo<GenericTag>> {
	const root = await query.getRoot()
	return { tagName: ref.tagName, title: `${ref.tagName} of ${root.tagName}` }
}

/** A transaction verb of the base modules. */
export async function rename(
	tx: Transaction<Config>,
	params: { ref: Ref<Config, 'A'> },
): Promise<void> {
	await tx.getRoot()
	void params
}

/** The stand-in for a dialecte's modules: a generic verb, a nested group and a transaction verb. */
export const BASE_MODULES = {
	info: { query: { of, nested: { deep: { of } } } },
	history: { transaction: { rename } },
}

/** A local query verb calling a base group. */
export async function describe(
	query: LocalQuery,
	params: { ref: Ref<Config, 'A'> },
): Promise<string> {
	const { title } = await query.info.of(params.ref)
	return `A ${title}`
}

/** A local query verb calling another local module and a core verb; its answer is inferred. */
export async function describeAll(query: LocalQuery, params: { refs: Ref<Config, 'A'>[] }) {
	const lines = await Promise.all(params.refs.map((ref) => query.labels.describe({ ref })))
	const root = await query.getRoot()
	return { lines, root: root.id }
}

/** A local transaction verb calling local query verbs through `tx`. */
export async function relabel(
	tx: LocalTransaction,
	params: { refs: Ref<Config, 'A'>[] },
): Promise<number> {
	const { lines } = await tx.ports.describeAll(params)
	await tx.history.rename({ ref: params.refs[0] })
	return lines.length
}

/** A local query verb taking the local document: the self-reference of the types. */
export async function compare(
	query: LocalQuery,
	params: { other: LocalDocument; ref: Ref<Config, 'A'> },
): Promise<string> {
	const mine = await query.labels.describe({ ref: params.ref })
	const theirs = await params.other.query.labels.describe({ ref: params.ref })
	return mine + theirs
}

/** The local modules of an app, as DESIGN 6.1 writes them. */
export const LOCAL_MODULES = {
	labels: { query: { describe }, transaction: { relabel } },
	ports: { query: { describeAll } },
	cmp: { query: { compare } },
}
