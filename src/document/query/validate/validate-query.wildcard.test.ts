import { actIssue, actThrows } from './validate-query.fixtures'
import { SOURCE_XML } from './validate-query.fixtures.constants'

import { describe } from 'vitest'

import { runTestCases } from '@/test'

import type { IssueCase, ThrowCase } from './validate-query.fixtures.types'

// CC_2 (cc2) holds an ##other wildcard before its declared CCC_1, CCC_2 and CCC_3. A (a1) holds no wildcard.
describe('query.validate.value - a wildcard parent', () => {
	runTestCases.withoutExport<ThrowCase>({
		testCases: {
			'a same-namespace tag the wildcard parent does not declare → INVALID_PARENT_CHILD': {
				sourceXml: SOURCE_XML,
				check: (document) =>
					document.query.validate.value({
						parent: { tagName: 'CC_2', id: 'cc2' },
						tagName: 'AA_1' as 'CCC_1',
						value: 'x',
					}),
				expectedError: 'INVALID_PARENT_CHILD',
			},
			'a tag the dialecte does not declare under a parent without a wildcard → INVALID_PARENT_CHILD':
				{
					sourceXml: SOURCE_XML,
					check: (document) =>
						document.query.validate.value({
							parent: { tagName: 'A', id: 'a1' },
							tagName: 'Vendor' as 'AA_1',
							value: 'x',
						}),
					expectedError: 'INVALID_PARENT_CHILD',
				},
		},
		act: actThrows,
	})

	runTestCases.withoutExport<IssueCase>({
		testCases: {
			'a tag the dialecte does not declare under the wildcard parent → admitted, not judged': {
				sourceXml: SOURCE_XML,
				check: (document) =>
					document.query.validate.value({
						parent: { tagName: 'CC_2', id: 'cc2' },
						tagName: 'Vendor' as 'CCC_1',
						value: 'x',
					}),
			},
			'an ext tag the wildcard parent does not declare → not refused': {
				sourceXml: SOURCE_XML,
				check: (document) =>
					document.query.validate.value({
						parent: { tagName: 'CC_2', id: 'cc2' },
						tagName: 'BB_3' as 'CCC_1',
						value: 'x',
					}),
			},
		},
		act: actIssue,
	})
})
