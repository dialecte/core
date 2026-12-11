import type { ExtensionModules } from '@/document'

/** A verb that does nothing. */
export async function noop(): Promise<void> {}

/** A module holding a query group and a transaction group, both with `noop`. */
export const NOOP_MODULE = { query: { noop }, transaction: { noop } }

/** A module with only a query group. */
export const QUERY_ONLY_MODULE = { query: { noop } }

/** The modules of one key `key`, each holding `NOOP_MODULE`. */
export function modulesKeyed(key: string): ExtensionModules {
	return { [key]: NOOP_MODULE }
}

/** What `run` threw, or `undefined` when it threw nothing. */
export function thrownBy(run: () => unknown): unknown {
	try {
		run()
		return undefined
	} catch (thrown) {
		return thrown
	}
}
