import { readTwice, readViaLocal, readViaDialecte, throwAfterRead } from './extend.copies.modules'

import { toRef } from '@/helpers'

import type { ElementRef } from './extend.copies.modules.types'

/**
 * The core these modules were loaded with: a test imports this file after `vi.resetModules()`, so the `toRef` below
 * comes from a second copy of core, not from the copy the Document runs on.
 */
export const moduleCore = { toRef: toRef as (ref: ElementRef) => ElementRef }

export const LOCAL_MODULES = {
	labels: {
		query: {
			readTwice,
			readViaLocal,
			readViaDialecte,
			throwAfterRead,
			nested: { deep: { readTwice } },
		},
	},
}
