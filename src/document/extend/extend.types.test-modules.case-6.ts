import { LOCAL_MODULES } from './extend.types.test-modules.constants'

import type {
	HandedDocument,
	LocalQuery,
	LocalTransaction,
} from './extend.types.test-modules.types'

declare const handed: HandedDocument

/** In a local query verb: a wrong argument, an unknown group and a transaction group are type errors. */
export async function queryProbe(query: LocalQuery) {
	// @ts-expect-error an unknown group
	await query.nope.x()
	// @ts-expect-error a wrong argument
	await query.ports.describeAll({ refs: [1] })
	// @ts-expect-error a transaction group is not on the query
	await query.labels.relabel({ refs: [] })
}

/** In a local transaction verb: an unknown group is a type error. */
export async function transactionProbe(tx: LocalTransaction) {
	// @ts-expect-error an unknown group
	await tx.nope.x()
}

/** At a call site: the same errors, as extra guards. */
export async function callSite() {
	const doc = handed.extend(LOCAL_MODULES)
	// @ts-expect-error a wrong argument
	await doc.query.ports.describeAll({ refs: [1] })
	// @ts-expect-error an unknown group
	await doc.query.nope.x()
}
