import { getAttributeRules } from './attribute-rules'
import { admittedXsiTypes, isXsiTypeAdmitted, resolveDefinition } from './resolve-definition'
import { twinConfig } from './resolve-definition.twin.fixtures'

import { describe, expect } from 'vitest'

import { DIALECTE_TEST_NAMESPACES, TEST_DIALECTE_CONFIG, runTestCases } from '@/test'

import type { ResolvableRecord } from './resolve-definition.types'
import type { BaseTestCase } from '@/test'
import type { Namespace } from '@/types'

const dialecteConfig = TEST_DIALECTE_CONFIG
const { default: defaultNamespace, ext } = DIALECTE_TEST_NAMESPACES
const VENDOR: Namespace = { prefix: 'v', uri: 'http://vendor.example/elements' }
const NO_NAMESPACE: Namespace = { prefix: '', uri: '' }

/** A record of the tag under FE_2's wildcard (or the tag's own parent), in the namespace given. */
function homonym(params: {
	tagName: string
	namespace?: Namespace
	parent?: string
}): ResolvableRecord {
	const { tagName, namespace, parent = 'FE_2' } = params
	return {
		tagName,
		parent: { id: 'p', tagName: parent },
		attributes: [],
		...(namespace === undefined ? {} : { namespace }),
	}
}

describe('resolveDefinition - a record is its tag element only in a namespace its tag is declared in', () => {
	type TestCase = BaseTestCase & { record: ResolvableRecord; expectedTag: string | undefined }

	const testCases: Record<string, TestCase> = {
		'v:B, a vendor homonym of B → no definition': {
			record: homonym({ tagName: 'B', namespace: VENDOR }),
			expectedTag: undefined,
		},
		'ext:B, B declared only in the default namespace → no definition': {
			record: homonym({ tagName: 'B', namespace: ext }),
			expectedTag: undefined,
		},
		'B in no namespace (xmlns="") → no definition': {
			record: homonym({ tagName: 'B', namespace: NO_NAMESPACE }),
			expectedTag: undefined,
		},
		'B in a vendor namespace bound as the default (no prefix) → no definition': {
			record: homonym({ tagName: 'B', namespace: { prefix: '', uri: VENDOR.uri } }),
			expectedTag: undefined,
		},
		'B in the default namespace under another prefix → B': {
			record: homonym({
				tagName: 'B',
				namespace: { prefix: 'd', uri: defaultNamespace.uri },
				parent: 'Root',
			}),
			expectedTag: 'B',
		},
		'B in the default namespace under Root → B': {
			record: homonym({ tagName: 'B', namespace: defaultNamespace, parent: 'Root' }),
			expectedTag: 'B',
		},
		'BB_3 in ext, where it is declared → BB_3': {
			record: homonym({ tagName: 'BB_3', namespace: ext, parent: 'B' }),
			expectedTag: 'BB_3',
		},
		'B with no namespace yet (a child being created) → B': {
			record: homonym({ tagName: 'B', parent: 'Root' }),
			expectedTag: 'B',
		},
	}

	runTestCases.generic<TestCase>(testCases, function resolveTag(testCase) {
		const definition = resolveDefinition({ dialecteConfig, record: testCase.record })
		expect(definition?.tag).toBe(testCase.expectedTag)
	})
})

describe('admittedXsiTypes and isXsiTypeAdmitted - a vendor homonym names no dialecte type', () => {
	type TestCase = BaseTestCase & {
		record: ResolvableRecord
		expectedAdmitted: 'none' | 'some'
		typeName: string
		expectedTypeAdmitted: boolean
	}

	const testCases: Record<string, TestCase> = {
		'v:DD_1, a vendor homonym of a tag with variants → none admitted': {
			record: homonym({ tagName: 'DD_1', namespace: VENDOR }),
			expectedAdmitted: 'none',
			typeName: `{${defaultNamespace.uri}}tDD_1A`,
			expectedTypeAdmitted: false,
		},
		'DD_1 under D → its variants (guard)': {
			record: homonym({ tagName: 'DD_1', namespace: defaultNamespace, parent: 'D' }),
			expectedAdmitted: 'some',
			typeName: `{${defaultNamespace.uri}}tDD_1A`,
			expectedTypeAdmitted: true,
		},
	}

	runTestCases.generic<TestCase>(testCases, function readAdmitted(testCase) {
		const { record, typeName } = testCase
		const admitted = admittedXsiTypes({ dialecteConfig, record })
		expect(admitted.length > 0 ? 'some' : 'none').toBe(testCase.expectedAdmitted)
		expect(isXsiTypeAdmitted({ dialecteConfig, record, typeName })).toBe(
			testCase.expectedTypeAdmitted,
		)
	})
})

describe('getAttributeRules - a vendor homonym is no known element', () => {
	type TestCase = BaseTestCase & {
		record: ResolvableRecord
		expected: { isKnownElement: boolean; isDefined: boolean; isRequired: boolean }
	}

	const testCases: Record<string, TestCase> = {
		'aB of v:B → not known, not defined, not required': {
			record: homonym({ tagName: 'B', namespace: VENDOR }),
			expected: { isKnownElement: false, isDefined: false, isRequired: false },
		},
		'aB of B under Root → known, defined, required (guard)': {
			record: homonym({ tagName: 'B', namespace: defaultNamespace, parent: 'Root' }),
			expected: { isKnownElement: true, isDefined: true, isRequired: true },
		},
	}

	runTestCases.generic<TestCase>(testCases, function readRules(testCase) {
		const rules = getAttributeRules({
			dialecteConfig,
			record: testCase.record,
			attributeName: 'aB',
		})
		expect({
			isKnownElement: rules.isKnownElement,
			isDefined: rules.isDefined,
			isRequired: rules.isRequired,
		}).toEqual(testCase.expected)
	})
})

describe('resolveDefinition - a parent record that is a vendor homonym holds wildcard content', () => {
	type TestCase = BaseTestCase & { parentRecord?: ResolvableRecord; expectedUri: string }

	const twin: ResolvableRecord = {
		tagName: 'Twin',
		namespace: ext,
		parent: { id: 'vp', tagName: 'P' },
		attributes: [],
	}
	const vendorP: ResolvableRecord = {
		tagName: 'P',
		namespace: VENDOR,
		parent: { id: 'cc2', tagName: 'CC_2' },
		attributes: [],
	}

	const testCases: Record<string, TestCase> = {
		'ext:Twin under v:P, the parent record given → the global ext declaration': {
			parentRecord: vendorP,
			expectedUri: ext.uri,
		},
		'ext:Twin under v:P, no parent record → the tag level, the parent read by name (guard)': {
			expectedUri: defaultNamespace.uri,
		},
	}

	runTestCases.generic<TestCase>(testCases, function readTwin(testCase) {
		const definition = resolveDefinition({
			dialecteConfig: twinConfig(),
			record: twin,
			parentRecord: testCase.parentRecord,
		})
		expect(definition?.namespace.uri).toBe(testCase.expectedUri)
	})
})
