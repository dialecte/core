import { actIssue, actThrows } from './validate-query.fixtures'
import { customId, ns, SOURCE_XML } from './validate-query.fixtures.constants'

import { describe } from 'vitest'

import { defineDialecte } from '@/dialecte'
import { createTestRunner, runTestCases, TEST_CONFIG_KEY, TEST_DIALECTE_CONFIG } from '@/test'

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
			'an ext tag the wildcard parent does not declare, no holder declared → INVALID_PARENT_CHILD':
				{
					sourceXml: SOURCE_XML,
					check: (document) =>
						document.query.validate.value({
							parent: { tagName: 'CC_2', id: 'cc2' },
							tagName: 'BB_3' as 'CCC_1',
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
		},
		act: actIssue,
	})
})

/** The test dialecte with CC_2 a wildcard holder of the ext namespace while its bCC_2 is "h". */
const HOLDER_DIALECTE = defineDialecte({
	id: 'core/test-validate-wildcard-holder',
	version: '0.0.0',
	configs: {
		[TEST_CONFIG_KEY]: {
			...TEST_DIALECTE_CONFIG,
			wildcardHolders: [
				{
					tagName: 'CC_2',
					namespace: TEST_DIALECTE_CONFIG.namespaces.ext,
					when: { attribute: 'bCC_2', value: 'h' },
				},
			],
		},
	},
	defaultConfigKey: TEST_CONFIG_KEY,
})
const runHolderCases = createTestRunner({ dialecte: HOLDER_DIALECTE })

/** cc2h and cc2x: CC_2 with bCC_2 "h" (the holder value) and "x". */
const HOLDER_SOURCE_XML = /* xml */ `
	<Root ${ns}>
		<C ${customId}="c1" aC="c">
			<CC_2 ${customId}="cc2h" aCC_2="h" bCC_2="h">
				<CCC_1 ${customId}="ccc1" aCCC_1="c" />
			</CC_2>
		</C>
		<C ${customId}="c2" aC="c">
			<CC_2 ${customId}="cc2x" aCC_2="x" bCC_2="x">
				<CCC_1 ${customId}="ccc2" aCCC_1="c" />
			</CC_2>
		</C>
	</Root>
`

describe('query.validate.value - a wildcard holder the dialecte declares', () => {
	runHolderCases.withoutExport<ThrowCase>({
		testCases: {
			'an ext tag under a CC_2 whose bCC_2 is not the holder value → INVALID_PARENT_CHILD': {
				sourceXml: HOLDER_SOURCE_XML,
				check: (document) =>
					document.query.validate.value({
						parent: { tagName: 'CC_2', id: 'cc2x' },
						tagName: 'BB_3' as 'CCC_1',
						value: 'x',
					}),
				expectedError: 'INVALID_PARENT_CHILD',
			},
		},
		act: actThrows as never,
	})

	runHolderCases.withoutExport<IssueCase>({
		testCases: {
			'an ext tag under a CC_2 whose bCC_2 is the holder value → not refused': {
				sourceXml: HOLDER_SOURCE_XML,
				check: (document) =>
					document.query.validate.value({
						parent: { tagName: 'CC_2', id: 'cc2h' },
						tagName: 'BB_3' as 'CCC_1',
						value: 'x',
					}),
			},
		},
		act: actIssue as never,
	})
})
