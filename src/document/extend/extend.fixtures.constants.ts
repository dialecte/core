import {
	inMemoryTestStore,
	openScopedProject,
	type VersionedReadLog,
	versionedStore,
} from '../query/read-scope/read-scope.fixtures'

import { XMLNS_DEFAULT_NAMESPACE } from '@/test'

/** A document of two `A` elements, `one` and `two`, each without `AA_1`. */
export const EXTEND_SOURCE_XML = /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE}><A aA="one"/><A aA="two"/></Root>`

/** Settles a write: its error, or nothing when it went through. */
export async function settle(write: () => Promise<unknown>): Promise<unknown> {
	try {
		await write()
		return undefined
	} catch (thrown) {
		return thrown
	}
}

/**
 * A Project over a versioned in-memory store, opened on `EXTEND_SOURCE_XML`: the base Document and a ref. The Project
 * is pushed into `projects`, which the caller owns and destroys.
 */
export async function openExtendProject(params: {
	projects: Array<{ destroy: () => Promise<void> }>
}) {
	const log: VersionedReadLog = []
	const store = versionedStore({ store: inMemoryTestStore({ name: crypto.randomUUID() }), log })
	const opened = await openScopedProject({ store, log, sourceXml: EXTEND_SOURCE_XML })
	params.projects.push(opened.project)
	return opened
}
