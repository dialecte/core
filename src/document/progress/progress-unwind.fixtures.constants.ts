import { TEST_DIALECTE_CONFIG } from '@/test'

import type { TestDialecteConfig } from '@/test'
import type { TransactionHooks } from '@/types'

/** One whole document: a parent `A` with two `AA_1` children, cloned by the progress unwind tests. */
export const SOURCE_XML = /* xml */ `
	<Root>
		<A aA="parent">
			<AA_1 aAA_1="one" />
			<AA_1 aAA_1="two" />
		</A>
	</Root>
`

export const CLONE_FAILURE = 'clone refused'

/** A clone that stages A, then throws at its first AA_1 child. */
export const THROW_AT_AA_1: TransactionHooks<TestDialecteConfig> = {
	beforeClone: ({ record }) => {
		if (record.tagName === 'AA_1') throw new Error(CLONE_FAILURE)
		return { shouldBeCloned: true, transformedRecord: record }
	},
}

export const STORE_RUNTIME = {
	configs: { default: TEST_DIALECTE_CONFIG },
	defaultConfigKey: 'default',
}
