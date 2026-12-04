import { isChildAdmitted } from './is-child-admitted'
import { configWith, parentOf } from './is-child-admitted.fixtures'
import {
	ANY_TYPE_PARENT,
	CHOICE_WRAPPED,
	DEFAULT_URI,
	EXT_URI,
	LISTED_PARENT,
	OWN_LIST_PARENT,
	PLAIN_PARENT,
	TWIN_HOLDER,
	VENDOR_URI,
	WILDCARD_PARENT,
} from './is-child-admitted.fixtures.constants'

import { describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AdmissionRow } from './is-child-admitted.fixtures.types'

// the TWIN_HOLDER rows give the synthetic definition the parent CC_2; no holder is declared, so the tag is not read
const cc2 = parentOf({ tagName: 'CC_2' })
const twins = configWith({ twinUris: [DEFAULT_URI, EXT_URI] })

/** A known tag sits only under a parent that holds it in its namespace; unknown content follows the wildcard. */
const rows: Record<string, AdmissionRow> = {
	'B, a parent BB_3 lists, the ext tag BB_3 → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: LISTED_PARENT,
		parent: parentOf({ tagName: 'B' }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'B, BB_3 in the default namespace, where it is not declared → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: LISTED_PARENT,
		parent: parentOf({ tagName: 'B' }),
		tagName: 'BB_3',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'A, a Vendor-namespace element named AA_1 (a look-alike of a tag A lists) → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: PLAIN_PARENT,
		parent: parentOf({ tagName: 'A' }),
		tagName: 'AA_1',
		namespaceUri: VENDOR_URI,
		expected: false,
	},
	'a parent holding Twin in the default namespace only, the default Twin → admitted': {
		dialecteConfig: twins,
		definition: TWIN_HOLDER,
		parent: cc2,
		tagName: 'Twin',
		namespaceUri: DEFAULT_URI,
		expected: true,
	},
	'a parent holding Twin in the default namespace only, the ext Twin its wildcard admits → refused':
		{
			dialecteConfig: twins,
			definition: TWIN_HOLDER,
			parent: cc2,
			tagName: 'Twin',
			namespaceUri: EXT_URI,
			expected: false,
		},
	'CC_2 without bCC_2, the ext tag BB_3 it does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'a wildcard inside a choice, the ext tag BB_3 it does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: CHOICE_WRAPPED,
		parent: cc2,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'a wildcard inside a choice, a Vendor element → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: CHOICE_WRAPPED,
		parent: cc2,
		tagName: 'Vendor',
		namespaceUri: VENDOR_URI,
		expected: true,
	},
	'a wildcard inside a choice, a same-namespace tag it does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: CHOICE_WRAPPED,
		parent: cc2,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a same-namespace tag the wildcard parent does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a same-namespace tag the wildcard parent declares → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'CCC_1',
		namespaceUri: DEFAULT_URI,
		expected: true,
	},
	'an ext-namespace tag the wildcard parent declares → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'CCC_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'a namespace the definition does not know, a tag it does not know → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'Vendor',
		namespaceUri: VENDOR_URI,
		expected: true,
	},
	'a tag the definition does not know in the default namespace, under ##other → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'Plain',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a tag of no namespace, under ##other → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'Plain',
		namespaceUri: '',
		expected: false,
	},
	'an anyType parent, a known same-namespace tag it does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: ANY_TYPE_PARENT,
		parent: parentOf({ tagName: 'DDD_2' }),
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'an anyType parent, a Vendor element → admitted': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: ANY_TYPE_PARENT,
		parent: parentOf({ tagName: 'DDD_2' }),
		tagName: 'Vendor',
		namespaceUri: VENDOR_URI,
		expected: true,
	},
	'CC_2, a Vendor-namespace element named AA_1 (unknown content, a look-alike of a known tag) → admitted':
		{
			dialecteConfig: TEST_DIALECTE_CONFIG,
			definition: WILDCARD_PARENT,
			parent: cc2,
			tagName: 'AA_1',
			namespaceUri: VENDOR_URI,
			expected: true,
		},
	'a wildcard listing the default namespace, the known default tag AA_1 → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: OWN_LIST_PARENT,
		parent: cc2,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a wildcard listing the default namespace, a default tag the definition does not know → admitted':
		{
			dialecteConfig: TEST_DIALECTE_CONFIG,
			definition: OWN_LIST_PARENT,
			parent: cc2,
			tagName: 'Plain',
			namespaceUri: DEFAULT_URI,
			expected: true,
		},
	'a parent without a wildcard, an ext tag it does not declare → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: PLAIN_PARENT,
		parent: parentOf({ tagName: 'A' }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
}

describe('isChildAdmitted - a known tag under the parents its definition lists', () => {
	for (const [name, row] of Object.entries(rows)) {
		it(name, () => {
			expect(
				isChildAdmitted({
					dialecteConfig: row.dialecteConfig,
					definition: row.definition,
					parent: row.parent,
					tagName: row.tagName,
					namespaceUri: row.namespaceUri,
				}),
			).toBe(row.expected)
		})
	}
})
