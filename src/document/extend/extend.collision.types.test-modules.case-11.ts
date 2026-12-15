import { createProjectFactory } from '@/dialecte'
import { TEST_DIALECTE } from '@/test'

import type { Config, HandedDocument } from './extend.types.test-modules.types'
import type { AssertNoCollision, ExtensionModules, Query, ReservedModuleKey } from '@/document'

declare const handed: HandedDocument

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

const createProject = createProjectFactory({ dialecte: TEST_DIALECTE })

/** A function generic over its modules, with the recipe parameter, forwards them to `extend`. */
function extendWith<Modules extends ExtensionModules>(
	modules: Modules & AssertNoCollision<Modules, ReservedModuleKey<Config>>,
) {
	return handed.extend<Modules>(modules)
}

/** The same recipe over the project factory. */
function projectWith<Modules extends ExtensionModules>(
	modules: Modules & AssertNoCollision<Modules, ReservedModuleKey<Config>>,
) {
	return createProject<Modules>({ extensions: modules })
}

/** The wrappers compile, and their callers are checked. */
export function callers() {
	extendWith({ labels: { query: { verb } } })
	projectWith({ labels: { query: { verb } } })
	// @ts-expect-error a caller of the wrapper is refused for a reserved key
	extendWith({ getRecord: { query: { verb } } })
	// @ts-expect-error a caller of the project wrapper is refused for a reserved key
	projectWith({ getRecord: { query: { verb } } })
}
