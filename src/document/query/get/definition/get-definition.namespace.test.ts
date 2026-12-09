import { describe, expect } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
	createTestRunner,
} from '@/test'
import { twinConfig } from '@/utils/resolve-definition.twin.fixtures'

import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const runTwinCases = createTestRunner({
	dialecteConfig: twinConfig() as unknown as TestDialecteConfig,
})

/**
 * The test dialecte with Twin declared locally in the default namespace and globally in ext, and P holding Twin in the
 * default namespace only (`twinConfig`). CC_2's leading wildcard holds v:P, a vendor homonym of P, holding an ext:Twin.
 */
const sourceXml = /* xml */ `
	<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE} xmlns:v="http://vendor.example/elements">
		<C aC="c">
			<CC_2 aCC_2="cc2">
				<v:P ${id}="vp">
					<ext:Twin ${id}="twin" aCCC_1="T">
						<CCCC_1 aCCCC_1="t" />
					</ext:Twin>
				</v:P>
				<CCC_1 aCCC_1="c1">
					<CCCC_1 aCCCC_1="c" />
				</CCC_1>
			</CC_2>
		</C>
	</Root>
`

type TestCase = BaseXmlTestCase & { ref: { tagName: string; id: string }; expectedUri: string }

const testCases: TestCases<TestCase> = {
	'a Twin declared two ways under a vendor homonym of its parent → the global declaration of its namespace':
		{
			sourceXml,
			ref: { tagName: 'Twin', id: 'twin' },
			expectedUri: 'http://dialecte.dev/XML/DEV-EXT',
		},
}

describe('getDefinition - the parent record decides a tag declared several ways', () => {
	async function act({ source, testCase }: ActParams<TestDialecteConfig, TestCase>): Promise<void> {
		const definition = await source.query.getDefinition(testCase.ref as never)
		expect(definition?.namespace.uri).toBe(testCase.expectedUri)
	}

	runTwinCases.withoutExport({ testCases, act })
})
