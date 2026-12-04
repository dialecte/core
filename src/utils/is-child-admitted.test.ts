import { isChildAdmitted, isChildAdmittedByName } from './is-child-admitted'

import { describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AdmittingConfig, AdmittingDefinition } from './is-child-admitted.types'

const DEFAULT_URI = TEST_DIALECTE_CONFIG.namespaces.default.uri
const EXT_URI = TEST_DIALECTE_CONFIG.namespaces.ext.uri
const VENDOR_URI = 'http://vendor.example/elements'

// CC_2: an ##other wildcard before its declared CCC_1, CCC_2 and CCC_3 (ext). DDD_2: anyType. A: no wildcard.
const wildcardParent: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.CC_2
const anyTypeParent: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.DDD_2
const plainParent: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.A

type Row = {
	definition: AdmittingDefinition
	tagName: string
	namespaceUri: string
	expected: boolean
}

// an ##other wildcard inside a choice wrapper, and a wildcard admitting the ext namespace only
const choiceWrapped: AdmittingDefinition = {
	children: { sequence: ['CCC_1'], any: true, details: {} },
	contentModel: {
		kind: 'sequence',
		particles: [
			{
				kind: 'choice',
				particles: [
					{ kind: 'element', name: 'CCC_1' },
					{ kind: 'any', notNamespace: ['', DEFAULT_URI], processContents: 'lax' },
				],
			},
		],
	},
}
const extOnlyParent: AdmittingDefinition = {
	children: { sequence: [], any: true, details: {} },
	contentModel: {
		kind: 'sequence',
		particles: [{ kind: 'any', namespace: [EXT_URI], processContents: 'lax' }],
	},
}

const rows: Record<string, Row> = {
	'a wildcard inside a choice, an ext tag → admitted': {
		definition: choiceWrapped,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'a wildcard inside a choice, a same-namespace tag it does not declare → refused': {
		definition: choiceWrapped,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a same-namespace tag the wildcard parent does not declare → refused': {
		definition: wildcardParent,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: false,
	},
	'a same-namespace tag the wildcard parent declares → admitted': {
		definition: wildcardParent,
		tagName: 'CCC_1',
		namespaceUri: DEFAULT_URI,
		expected: true,
	},
	'an ext-namespace tag the wildcard parent declares → admitted': {
		definition: wildcardParent,
		tagName: 'CCC_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'an ext-namespace tag the wildcard parent does not declare (BB_3) → admitted': {
		definition: wildcardParent,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: true,
	},
	'a namespace the definition does not know, a tag it does not know → admitted': {
		definition: wildcardParent,
		tagName: 'Vendor',
		namespaceUri: VENDOR_URI,
		expected: true,
	},
	'a tag of no namespace, under ##other → refused': {
		definition: wildcardParent,
		tagName: 'Plain',
		namespaceUri: '',
		expected: false,
	},
	'an anyType parent, a same-namespace tag it does not declare → admitted': {
		definition: anyTypeParent,
		tagName: 'AA_1',
		namespaceUri: DEFAULT_URI,
		expected: true,
	},
	'a parent without a wildcard, an ext tag it does not declare → refused': {
		definition: plainParent,
		tagName: 'BB_3',
		namespaceUri: EXT_URI,
		expected: false,
	},
}

describe('isChildAdmitted', () => {
	for (const [name, row] of Object.entries(rows)) {
		it(name, () => {
			expect(
				isChildAdmitted({
					definition: row.definition,
					tagName: row.tagName,
					namespaceUri: row.namespaceUri,
				}),
			).toBe(row.expected)
		})
	}
})

type NamedRow = {
	definition: AdmittingDefinition
	tagName: string
	dialecteConfig: AdmittingConfig
	expected: boolean
}

const DEV_URI = TEST_DIALECTE_CONFIG.namespaces.dev.uri
function twinIn(uris: string[]): AdmittingConfig {
	const base = TEST_DIALECTE_CONFIG.definition.CCC_1
	return {
		...TEST_DIALECTE_CONFIG,
		definition: {
			...TEST_DIALECTE_CONFIG.definition,
			Twin: {
				...base,
				tag: 'Twin',
				declarations: Object.fromEntries(
					uris.map((uri, index) => [String(index), { ...base, namespace: { prefix: '', uri } }]),
				),
			},
		},
	} as unknown as AdmittingConfig
}

const namedRows: Record<string, NamedRow> = {
	'an anyType parent, a declared same-namespace tag → admitted': {
		definition: anyTypeParent,
		tagName: 'AA_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a wildcard of the ext namespace only, a tag the config does not declare → refused': {
		definition: extOnlyParent,
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a wildcard of the ext namespace only, a twin of the default and ext namespace → admitted': {
		definition: extOnlyParent,
		tagName: 'Twin',
		dialecteConfig: twinIn([DEFAULT_URI, EXT_URI]),
		expected: true,
	},
	'a wildcard of the ext namespace only, a twin of the default and dev namespace → refused': {
		definition: extOnlyParent,
		tagName: 'Twin',
		dialecteConfig: twinIn([DEFAULT_URI, DEV_URI]),
		expected: false,
	},
	'a declared same-namespace tag the wildcard parent does not hold → refused': {
		definition: wildcardParent,
		tagName: 'AA_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a declared tag the wildcard parent holds → admitted': {
		definition: wildcardParent,
		tagName: 'CCC_1',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a declared ext tag the wildcard parent does not hold → admitted': {
		definition: wildcardParent,
		tagName: 'BB_3',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a tag the config does not declare (a vendor element), under ##other → admitted': {
		definition: wildcardParent,
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: true,
	},
	'a tag the config does not declare, under a parent without a wildcard → refused': {
		definition: plainParent,
		tagName: 'Vendor',
		dialecteConfig: TEST_DIALECTE_CONFIG,
		expected: false,
	},
	'a twin declared in the default and the ext namespace, under ##other → admitted by its ext declaration':
		{
			definition: wildcardParent,
			tagName: 'Twin',
			dialecteConfig: twinIn([DEFAULT_URI, EXT_URI]),
			expected: true,
		},
}

describe('isChildAdmittedByName', () => {
	for (const [name, row] of Object.entries(namedRows)) {
		it(name, () => {
			expect(
				isChildAdmittedByName({
					definition: row.definition,
					tagName: row.tagName,
					dialecteConfig: row.dialecteConfig,
				}),
			).toBe(row.expected)
		})
	}
})
