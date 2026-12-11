import { isChildAdmittedByName } from './is-child-admitted'
import { configWith, parentOf } from './is-child-admitted.fixtures'
import {
	ANY_TYPE_PARENT,
	DEFAULT_URI,
	DEV_URI,
	EXT_ONLY_PARENT,
	EXT_URI,
	HOLDER_H,
	PLAIN_PARENT,
	WILDCARD_PARENT,
} from './is-child-admitted.fixtures.constants'

import { describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { NamedAdmissionRow } from './is-child-admitted.fixtures.types'

const ext = TEST_DIALECTE_CONFIG.namespaces.ext
const dev = TEST_DIALECTE_CONFIG.namespaces.dev
// the by-name rows give the synthetic definitions the parent CC_2, the tag their holders name
const cc2 = parentOf({ tagName: 'CC_2' })
const cc2h = parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'h' } })

/** A child known by its tag only: a tag the config declares is known in each namespace it is declared in. */
const rows: Record<string, NamedAdmissionRow> = {
	'an anyType parent, a known same-namespace tag it does not declare → refused': {
		definition: ANY_TYPE_PARENT,
		parent: parentOf({ tagName: 'DDD_2' }),
		tagName: 'AA_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a wildcard of the ext namespace only, a tag the config does not declare → refused': {
		definition: EXT_ONLY_PARENT,
		parent: cc2,
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a wildcard of the ext namespace only, a twin of the default and ext namespace, no holder → refused':
		{
			definition: EXT_ONLY_PARENT,
			parent: cc2,
			tagName: 'Twin',
			dialecteConfig: configWith({ twinUris: [DEFAULT_URI, EXT_URI] }),
			expected: false,
		},
	'a wildcard of the ext namespace only, a twin of the default and ext namespace, a holder of ext → admitted':
		{
			definition: EXT_ONLY_PARENT,
			parent: cc2,
			tagName: 'Twin',
			dialecteConfig: configWith({
				twinUris: [DEFAULT_URI, EXT_URI],
				holders: [{ tagName: 'CC_2', namespace: ext }],
			}),
			expected: true,
		},
	'a wildcard of the ext namespace only, a twin of the default and ext namespace, a holder of dev only → refused':
		{
			definition: EXT_ONLY_PARENT,
			parent: cc2,
			tagName: 'Twin',
			dialecteConfig: configWith({
				twinUris: [DEFAULT_URI, EXT_URI],
				holders: [{ tagName: 'CC_2', namespace: dev }],
			}),
			expected: false,
		},
	'a wildcard of the ext namespace only, a twin of the default and dev namespace → refused': {
		definition: EXT_ONLY_PARENT,
		parent: cc2,
		tagName: 'Twin',
		dialecteConfig: configWith({ twinUris: [DEFAULT_URI, DEV_URI] }),
		expected: false,
	},
	'a declared same-namespace tag the wildcard parent does not hold → refused': {
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'AA_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a declared tag the wildcard parent holds → admitted': {
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'CCC_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a declared ext tag the wildcard parent does not hold, no holder → refused': {
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'BB_3',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a declared ext tag the wildcard parent does not hold, a holder of ext on bCC_2="h" → admitted': {
		definition: WILDCARD_PARENT,
		parent: cc2h,
		tagName: 'BB_3',
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		expected: true,
	},
	'a declared ext tag under CC_2 with bCC_2="x", a holder of ext on "h" → refused': {
		definition: WILDCARD_PARENT,
		parent: parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'x' } }),
		tagName: 'BB_3',
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		expected: false,
	},
	'a tag the config does not declare (a Vendor element), under ##other → admitted': {
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a tag the config does not declare, under a parent without a wildcard → refused': {
		definition: PLAIN_PARENT,
		parent: parentOf({ tagName: 'A' }),
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a twin declared in the default and the ext namespace, under ##other, no holder → refused': {
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'Twin',
		dialecteConfig: configWith({ twinUris: [DEFAULT_URI, EXT_URI] }),
		expected: false,
	},
}

describe('isChildAdmittedByName', () => {
	for (const [name, row] of Object.entries(rows)) {
		it(name, () => {
			expect(
				isChildAdmittedByName({
					definition: row.definition,
					parent: row.parent,
					tagName: row.tagName,
					dialecteConfig: row.dialecteConfig,
				}),
			).toBe(row.expected)
		})
	}
})
