import { describe, expect } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
	runTestCases,
} from '@/test'

import type { Query } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE} xmlns:v="http://vendor.example/elements"`

type TestCase = BaseXmlTestCase & {
	inputs: { tagName: string; id: string }[]
	collect: string
	expected: string[][]
}

async function idsOf(params: {
	query: Query<TestDialecteConfig>
	testCase: TestCase
}): Promise<string[][]> {
	const { query, testCase } = params
	const results = (await query.findDescendantsOfEach(
		testCase.inputs as never,
		{ collect: testCase.collect } as never,
	)) as Record<string, { id: string }[]>[]
	return results.map((groups) => (groups[testCase.collect] ?? []).map(({ id }) => id))
}

async function act({ source, testCase }: ActParams<TestDialecteConfig, TestCase>): Promise<void> {
	await expect(idsOf({ query: source.query, testCase })).resolves.toEqual(testCase.expected)
}

/**
 * A record is its tag's element only in a namespace its tag is declared in: a vendor homonym is content the definition
 * does not list - the walk reads below it, and it is no element of a collected tag the definition knows.
 */
describe('findDescendantsOfEach - vendor homonyms judged on records', () => {
	const testCases: TestCases<TestCase> = {
		'a collected tag inside a vendor homonym of a tag that cannot hold it → found': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<F ${id}="f" aF="f">
						<FE_1 aFE_1="fe1">
							<FE_2 aFE_1="fe2">
								<v:B ${id}="vb">
									<CCC_1 ${id}="ccc1" aCCC_1="ccc1">
										<CCCC_1 aCCCC_1="c" />
									</CCC_1>
								</v:B>
								<FZ_1 aFZ_1="z2" />
							</FE_2>
							<FZ_1 aFZ_1="z1" />
						</FE_1>
					</F>
				</Root>
			`,
			inputs: [{ tagName: 'F', id: 'f' }],
			collect: 'CCC_1',
			expected: [['ccc1']],
		},
		'a collected tag inside vendor content under a vendor homonym → found': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<F ${id}="f" aF="f">
						<FE_1 aFE_1="fe1">
							<FE_2 aFE_1="fe2">
								<v:B ${id}="vb">
									<v:BB_1 ${id}="vbb1">
										<CCC_1 ${id}="ccc1" aCCC_1="ccc1">
											<CCCC_1 aCCCC_1="c" />
										</CCC_1>
									</v:BB_1>
								</v:B>
								<FZ_1 aFZ_1="z2" />
							</FE_2>
							<FZ_1 aFZ_1="z1" />
						</FE_1>
					</F>
				</Root>
			`,
			inputs: [{ tagName: 'F', id: 'f' }],
			collect: 'CCC_1',
			expected: [['ccc1']],
		},
		'a vendor homonym of the collected tag → not collected': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<F ${id}="f" aF="f">
						<FE_1 aFE_1="fe1">
							<FE_2 aFE_1="fe2">
								<v:B ${id}="vb"></v:B>
								<FZ_1 aFZ_1="z2" />
							</FE_2>
							<FZ_1 aFZ_1="z1" />
						</FE_1>
					</F>
				</Root>
			`,
			inputs: [{ tagName: 'F', id: 'f' }],
			collect: 'B',
			expected: [[]],
		},
		'a homonym of the collected tag in a dialecte namespace it is not declared in → not collected':
			{
				sourceXml: /* xml */ `
				<Root ${ns}>
					<F ${id}="f" aF="f">
						<FE_1 aFE_1="fe1">
							<FE_2 aFE_1="fe2">
								<ext:B ${id}="eb" />
								<FZ_1 aFZ_1="z2" />
							</FE_2>
							<FZ_1 aFZ_1="z1" />
						</FE_1>
					</F>
				</Root>
			`,
				inputs: [{ tagName: 'F', id: 'f' }],
				collect: 'B',
				expected: [[]],
			},
		'a declared tag the leading wildcard admits → found': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<C ${id}="c" aC="c">
						<CC_2 aCC_2="cc2">
							<ext:CCCC_3 ${id}="w" ext:aCCCC_3="w" />
							<CCC_1 aCCC_1="c1"><CCCC_1 aCCCC_1="c" /></CCC_1>
						</CC_2>
					</C>
				</Root>
			`,
			inputs: [{ tagName: 'C', id: 'c' }],
			collect: 'CCCC_3',
			expected: [['w']],
		},
	}

	runTestCases.withoutExport({ testCases, act })
})
