import { createProjectFactory } from '@/dialecte'
import { TEST_DIALECTE } from '@/test'

import type { Config } from './extend.types.test-modules.types'
import type { Query } from '@/document'

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

const createProject = createProjectFactory({ dialecte: TEST_DIALECTE })
const REFUSED = { getRecord: { query: { verb } } }

/** The factory of a dialecte refuses a module keyed like a member, as a literal and as a const. */
export function refused() {
	// @ts-expect-error a literal module keyed like a query verb
	createProject({ extensions: { getRecord: { query: { verb } } } })
	// @ts-expect-error a const module keyed like a query verb
	createProject({ extensions: REFUSED })
}
