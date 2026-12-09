import { sameElementKind } from './same-element-kind'

import { describe, expect } from 'vitest'

import { DIALECTE_TEST_NAMESPACES, runTestCases } from '@/test'

import type { BaseTestCase } from '@/test'
import type { AnyRawRecord } from '@/types'

describe('sameElementKind', () => {
	type Kind = Pick<AnyRawRecord, 'tagName' | 'namespace'>
	type TestCase = BaseTestCase & { left: Kind; right: Kind; expected: boolean }

	const { default: defaultNamespace, ext } = DIALECTE_TEST_NAMESPACES

	const testCases: Record<string, TestCase> = {
		'the same tag in the same namespace → the same kind': {
			left: { tagName: 'CCC_2', namespace: defaultNamespace },
			right: { tagName: 'CCC_2', namespace: defaultNamespace },
			expected: true,
		},
		'the same namespace under another prefix → the same kind': {
			left: { tagName: 'CCC_2', namespace: defaultNamespace },
			right: { tagName: 'CCC_2', namespace: { prefix: 'd', uri: defaultNamespace.uri } },
			expected: true,
		},
		'the same tag in another namespace → another kind': {
			left: { tagName: 'CCC_2', namespace: defaultNamespace },
			right: { tagName: 'CCC_2', namespace: ext },
			expected: false,
		},
		'another tag in the same namespace → another kind': {
			left: { tagName: 'CCC_1', namespace: defaultNamespace },
			right: { tagName: 'CCC_2', namespace: defaultNamespace },
			expected: false,
		},
	}

	function act({ left, right, expected }: TestCase) {
		expect(sameElementKind({ left, right })).toBe(expected)
	}

	runTestCases.generic(testCases, act)
})
