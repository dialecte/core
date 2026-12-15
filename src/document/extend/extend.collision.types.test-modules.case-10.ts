import { defineDialecte } from '@/dialecte'
import { TEST_DIALECTE_CONFIG } from '@/test/config'

import type { Config } from './extend.types.test-modules.types'
import type { Query } from '@/document'

/** A query verb of a module: it reads the root and answers its id length. */
async function verb(query: Query<Config>): Promise<number> {
	return (await query.getRoot()).id.length
}

const REFUSED = { getRecord: { query: { verb } } }

/** `defineDialecte` refuses a module keyed like a member. */
export function refused() {
	return defineDialecte({
		id: 'refused',
		version: '0.0.0',
		configs: { only: TEST_DIALECTE_CONFIG },
		defaultConfigKey: 'only',
		// @ts-expect-error a module keyed like a query verb
		extensions: REFUSED,
	})
}
