// From the document index, not `../query` / `../transaction`: the index loads the classes in an order that
// survives their import cycle when this file is the first one loaded.
import { Query, Transaction } from '@/document'

/**
 * The module keys a module may not take: every member of a built Query and of a built Transaction.
 *
 * Computed on each call from a probe query and a probe transaction, never written by hand: the own keys (lazy
 * members forced first) and every name on the prototype chain up to and including `Object.prototype`.
 *
 * @intent list the names an extension module key cannot bind over
 */
export function reservedModuleKeys(): ReadonlySet<string> {
	const query = new Query({ store: never(), dialecteConfig: never(), documentId: '' })
	const transaction = new Transaction({
		store: never(),
		dialecteConfig: never(),
		documentId: '',
		documentActivity: never(),
	})

	// force the lazily set members so their own keys exist
	void query.any
	void query.validate
	void transaction.any

	const names = new Set<string>()
	for (const probe of [query, transaction]) {
		for (const name of Object.keys(probe)) names.add(name)
		for (const name of prototypeChainNames(probe)) names.add(name)
	}
	return names
}

/** Placeholder constructor arguments: the probe objects are never used to read or write. */
function never(): never {
	return {} as never
}

/** The names an object holds on its prototype chain, up to and including `Object.prototype`. */
function prototypeChainNames(target: object): string[] {
	const names: string[] = []
	let current: object | null = Object.getPrototypeOf(target)
	while (current) {
		names.push(...Object.getOwnPropertyNames(current))
		current = Object.getPrototypeOf(current)
	}
	return names
}
