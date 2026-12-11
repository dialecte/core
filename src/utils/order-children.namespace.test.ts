import { VENDOR_URI } from './is-child-admitted.fixtures.constants'
import { orderByConfigSequence } from './order-children'
import { definitionOf, element, held, nodes } from './order-children.fixtures'
import { DEFAULT_URI, EXT_URI, OTHER_THAN_DEFAULT } from './order-children.fixtures.constants'

import { describe, expect } from 'vitest'

import { runTestCases, TEST_DIALECTE_CONFIG } from '@/test'

import type { Node } from './order-children.fixtures.types'
import type { BaseTestCase } from '@/test'
import type { AnyDefinition, ElementDefinition } from '@/types'

describe('orderByConfigSequence - element kinds by namespace', () => {
	type TestCase = BaseTestCase & {
		parentTagName: string
		parentNamespaceUri?: string
		children: Node[]
		definition?: AnyDefinition
		childrenConfig?: Record<string, readonly string[]>
		expected: string[] // resulting ids, in order
	}

	const twinParent = element({
		tag: 'P',
		uri: DEFAULT_URI,
		sequence: ['Twin'],
		particles: [OTHER_THAN_DEFAULT, { kind: 'element', name: 'Twin' }],
	})
	const twinDefinition = definitionOf(
		{
			...twinParent,
			children: {
				...twinParent.children,
				details: { Twin: { declarations: { [DEFAULT_URI]: ['0'] } } },
			},
		} as ElementDefinition,
		{
			...element({ tag: 'Twin', uri: DEFAULT_URI }),
			declarations: {
				'0': element({ tag: 'Twin', uri: DEFAULT_URI }),
				'1': element({ tag: 'Twin', uri: EXT_URI }),
			},
		} as ElementDefinition,
	)

	const testCases: Record<string, TestCase> = {
		'a vendor child under the leading wildcard → first, before the declared children': {
			parentTagName: 'CC_2',
			children: held(['CCC_1', 'c1', DEFAULT_URI], ['X', 'x', VENDOR_URI]),
			expected: ['x', 'c1'],
		},
		'two wildcards (CC_4) → a vendor child takes the first': {
			parentTagName: 'CC_4',
			children: held(['CCC_1', 'c1', DEFAULT_URI], ['X', 'x', VENDOR_URI]),
			expected: ['x', 'c1'],
		},
		'the first wildcard full (CC_4) → the trailing one takes the rest, a child none admits last': {
			parentTagName: 'CC_4',
			children: held(
				['X', 'n', ''],
				['CCC_1', 'c1', DEFAULT_URI],
				['X', 'x', VENDOR_URI],
				['Y', 'y', VENDOR_URI],
			),
			expected: ['x', 'c1', 'y', 'n'],
		},
		'vendor children among declared ones → at the wildcard, their relative order kept': {
			parentTagName: 'CC_2',
			children: held(
				['CCC_1', 'c1', DEFAULT_URI],
				['X', 'x', VENDOR_URI],
				['CCC_2', 'c2', DEFAULT_URI],
				['Y', 'y', VENDOR_URI],
			),
			expected: ['x', 'y', 'c1', 'c2'],
		},
		'a vendor homonym of a declared child → at the wildcard, by its own namespace': {
			parentTagName: 'CC_2',
			children: held(
				['CCC_2', 'c2', DEFAULT_URI],
				['CCC_2', 'v', VENDOR_URI],
				['CCC_1', 'c1', DEFAULT_URI],
			),
			expected: ['v', 'c1', 'c2'],
		},
		'the children of a vendor homonym parent → input order': {
			parentTagName: 'B',
			parentNamespaceUri: VENDOR_URI,
			children: held(
				['BB_2', 'b2', DEFAULT_URI],
				['Y', 'y', VENDOR_URI],
				['BB_1', 'b1', DEFAULT_URI],
			),
			expected: ['b2', 'y', 'b1'],
		},
		'a child in no namespace under an ##other wildcard → last': {
			parentTagName: 'CC_2',
			children: held(['X', 'n', ''], ['CCC_1', 'c1', DEFAULT_URI]),
			expected: ['c1', 'n'],
		},
		'a twin in a namespace its parent does not hold it in → at the wildcard': {
			parentTagName: 'P',
			children: held(['Twin', 'td', DEFAULT_URI], ['Twin', 'te', EXT_URI]),
			definition: twinDefinition,
			childrenConfig: { P: ['Twin'] },
			expected: ['te', 'td'],
		},
		'a parent without a wildcard, records → by tag, namespaces ignored': {
			parentTagName: 'CC_1',
			children: held(
				['CCC_3', 'c3', EXT_URI],
				['CCC_2', 'v', VENDOR_URI],
				['CCC_1', 'c1', DEFAULT_URI],
			),
			expected: ['c1', 'v', 'c3'],
		},
		'a parent without a wildcard, refs → the same order as records': {
			parentTagName: 'CC_1',
			children: nodes(['CCC_3', 'c3'], ['CCC_2', 'v'], ['CCC_1', 'c1']),
			expected: ['c1', 'v', 'c3'],
		},
	}

	runTestCases.generic(testCases, (tc) => {
		const result = orderByConfigSequence({
			parentTagName: tc.parentTagName,
			parentNamespaceUri: tc.parentNamespaceUri,
			children: tc.children,
			childrenConfig: tc.childrenConfig ?? TEST_DIALECTE_CONFIG.children,
			definition: tc.definition ?? TEST_DIALECTE_CONFIG.definition,
		})
		expect(result.map((node) => node.id)).toEqual(tc.expected)
	})
})
