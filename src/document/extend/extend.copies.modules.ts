import { toRef } from '@/helpers'

import type { ElementRef, KeptQuery, ModuleQuery } from './extend.copies.modules.types'

const refOf = toRef as (ref: ElementRef) => ElementRef

export async function readTwice(query: ModuleQuery, ref: ElementRef) {
	const own = refOf(ref)
	return [await query.getRecord(own), await query.getRecord(own)]
}

export async function readViaLocal(query: ModuleQuery, ref: ElementRef) {
	const own = refOf(ref)
	await query.getRecord(own)
	return query.labels.readTwice(own)
}

export async function readViaDialecte(query: ModuleQuery, ref: ElementRef) {
	const own = refOf(ref)
	await query.getRecord(own)
	return query.probe.readTwice(own)
}

/** Not async: it starts a read, hands the query and the read out, then throws synchronously. */
export function throwAfterRead(
	query: ModuleQuery,
	params: { ref: ElementRef; keep: (kept: KeptQuery) => void; error: Error },
): never {
	const started = query.getRecord(refOf(params.ref))
	params.keep({ query, started })
	throw params.error
}
