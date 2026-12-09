import { describe } from 'vitest'

import { XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE, runTestCases } from '@/test'

import type { ActResult, BaseXmlTestCase, TestCases } from '@/test'

describe('export of an imported document - wildcard content keeps its place', () => {
	const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} xmlns:v="http://vendor.example/elements"`

	const testCases: TestCases<BaseXmlTestCase> = {
		'a vendor child imported before the declared children → exported first again': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<C aC="c">
						<CC_2 aCC_2="parent">
							<v:X />
							<CCC_1 aCCC_1="declared">
								<CCCC_1 aCCCC_1="c" />
							</CCC_1>
						</CC_2>
					</C>
				</Root>
			`,
			expectedQueries: [
				'//default:CC_2/*[1][local-name()="X"]',
				'//default:CC_2/*[2][self::default:CCC_1[@aCCC_1="declared"]]',
			],
		},
	}

	async function act(): Promise<ActResult> {
		return {}
	}

	runTestCases.withExport({ testCases, act })
})
