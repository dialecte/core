import { isChildAdmitted } from './is-child-admitted'
import { configWith, parentOf } from './is-child-admitted.fixtures'
import {
	DEFAULT_URI,
	EXT_URI,
	HOLDER_H,
	HOLDER_K,
	OTHER_WILDCARD_PARENT,
	PLAIN_PARENT,
	QUALIFIED_HOLDER,
	VENDOR_URI,
	WILDCARD_PARENT,
} from './is-child-admitted.fixtures.constants'

import { describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AdmissionRow } from './is-child-admitted.fixtures.types'

const ext = TEST_DIALECTE_CONFIG.namespaces.ext
const dev = TEST_DIALECTE_CONFIG.namespaces.dev
const cc2 = parentOf({ tagName: 'CC_2' })
const cc2h = parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'h' } })
const cc2x = parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'x' } })

/** A known tag outside its listed parents, under a parent the dialecte declares a wildcard holder. */
const rows: Record<string, AdmissionRow> = {
	'CC_2 with bCC_2="h", a holder of ext on that value, the ext tag BB_3 → admitted': {
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		definition: WILDCARD_PARENT,
		parent: cc2h,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'CC_2 with bCC_2="x", a holder of ext on "h", the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		definition: WILDCARD_PARENT,
		parent: cc2x,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'CC_2 without bCC_2, a holder of ext on "h", the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		definition: WILDCARD_PARENT,
		parent: cc2,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'CC_2 with bCC_2="h", a config without wildcard holders, the ext tag BB_3 → refused': {
		dialecteConfig: TEST_DIALECTE_CONFIG,
		definition: WILDCARD_PARENT,
		parent: cc2h,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'FE_2, an ##other parent no holder names, the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		definition: OTHER_WILDCARD_PARENT,
		parent: parentOf({ tagName: 'FE_2' }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'CC_2 with bCC_2="x", a holder of ext with no attribute condition, the ext tag BB_3 → admitted': {
		dialecteConfig: configWith({ holders: [{ tagName: 'CC_2', namespace: ext }] }),
		definition: WILDCARD_PARENT,
		parent: cc2x,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'CC_2 with bCC_2="k", two holders of ext on "h" and on "k", the ext tag BB_3 → admitted': {
		dialecteConfig: configWith({ holders: [HOLDER_H, HOLDER_K] }),
		definition: WILDCARD_PARENT,
		parent: parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'k' } }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'CC_2 with ext:cCC_2="h", a holder on the qualified attribute ext:cCC_2, the ext tag BB_3 → admitted':
		{
			dialecteConfig: configWith({ holders: [QUALIFIED_HOLDER] }),
			definition: WILDCARD_PARENT,
			parent: parentOf({ tagName: 'CC_2', attributes: { 'ext:cCC_2': 'h' } }),
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: true,
		},
	'CC_2 with bCC_2="h", a holder of ext, the default tag AA_1 → refused': {
		dialecteConfig: configWith({ holders: [HOLDER_H] }),
		definition: WILDCARD_PARENT,
		parent: cc2h,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'CC_2 with bCC_2="h", a holder of dev only, the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [{ ...HOLDER_H, namespace: dev }] }),
		definition: WILDCARD_PARENT,
		parent: cc2h,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'A, a holder of ext on A (no wildcard), the ext tag BB_3 → refused (never past its wildcard)': {
		dialecteConfig: configWith({ holders: [{ tagName: 'A', namespace: ext }] }),
		definition: PLAIN_PARENT,
		parent: parentOf({ tagName: 'A' }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'a Vendor-namespace element named CC_2 with bCC_2="h", a holder of ext on CC_2, the ext tag BB_3 → refused':
		{
			dialecteConfig: configWith({ holders: [HOLDER_H] }),
			definition: WILDCARD_PARENT,
			parent: parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'h' }, uri: VENDOR_URI }),
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: false,
		},
	'CC_2 with bCC_2="m", two holders of ext on "h" and on "k", the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [HOLDER_H, HOLDER_K] }),
		definition: WILDCARD_PARENT,
		parent: parentOf({ tagName: 'CC_2', attributes: { bCC_2: 'm' } }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'FE_2, a holder of ext on CC_2 with no attribute condition, the ext tag BB_3 → refused': {
		dialecteConfig: configWith({ holders: [{ tagName: 'CC_2', namespace: ext }] }),
		definition: OTHER_WILDCARD_PARENT,
		parent: parentOf({ tagName: 'FE_2' }),
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
	'CC_2 with ext:cCC_2="x", a holder on the qualified attribute ext:cCC_2 on "h", the ext tag BB_3 → refused':
		{
			dialecteConfig: configWith({ holders: [QUALIFIED_HOLDER] }),
			definition: WILDCARD_PARENT,
			parent: parentOf({ tagName: 'CC_2', attributes: { 'ext:cCC_2': 'x' } }),
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: false,
		},
	'CC_2 with a bare cCC_2="h", a holder on the qualified attribute ext:cCC_2, the ext tag BB_3 → refused':
		{
			dialecteConfig: configWith({ holders: [QUALIFIED_HOLDER] }),
			definition: WILDCARD_PARENT,
			parent: parentOf({ tagName: 'CC_2', attributes: { cCC_2: 'h' } }),
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: false,
		},
	'a CC_2 parent given without a namespace (the dialecte\'s own), bCC_2="h", a holder of ext on "h", BB_3 → admitted':
		{
			dialecteConfig: configWith({ holders: [HOLDER_H] }),
			definition: WILDCARD_PARENT,
			parent: { tagName: 'CC_2', attributes: [{ name: 'bCC_2', value: 'h' }] },
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: true,
		},
	'a CC_2 parent given without a namespace (the dialecte\'s own), bCC_2="x", a holder of ext on "h", BB_3 → refused':
		{
			dialecteConfig: configWith({ holders: [HOLDER_H] }),
			definition: WILDCARD_PARENT,
			parent: { tagName: 'CC_2', attributes: [{ name: 'bCC_2', value: 'x' }] },
			tagName: 'BB_3',
			namespaceUri: EXT_URI,
			expected: false,
		},
}

describe('isChildAdmitted - a wildcard holder the dialecte declares', () => {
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
