import { describe, expect } from 'vitest'

import { defineDialecte } from '@/dialecte'
import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	createTestRunner,
	TEST_CONFIG_KEY,
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
	TEST_DIALECTE_CONFIG,
} from '@/test'

import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const ext = TEST_DIALECTE_CONFIG.namespaces.ext

/** The test dialecte with CC_2 a wildcard holder of the ext namespace while its qualified ext:cCC_2 is "h". */
const QUALIFIED_HOLDER_CONFIG = {
	...TEST_DIALECTE_CONFIG,
	wildcardHolders: [
		{ tagName: 'CC_2', namespace: ext, when: { attribute: 'ext:cCC_2', value: 'h' } },
	],
} as const
const QUALIFIED_HOLDER_DIALECTE = defineDialecte({
	id: 'core/test-move-wildcard-qualified-holder',
	version: '0.0.0',
	configs: { [TEST_CONFIG_KEY]: QUALIFIED_HOLDER_CONFIG },
	defaultConfigKey: TEST_CONFIG_KEY,
})
const runQualifiedHolderCases = createTestRunner({ dialecte: QUALIFIED_HOLDER_DIALECTE })

type Config = typeof QUALIFIED_HOLDER_CONFIG
type MoveCase = BaseXmlTestCase & { moved: AnyRef; parent: AnyRef }

describe('tx.move - a wildcard holder on a qualified attribute, the document binding another prefix', () => {
	const testCases: TestCases<MoveCase> = {
		'BB_3 moved under cc2e, whose e:cCC_2 (e bound to ext) is the holder value → moved': {
			sourceXml: /* xml */ `
				<Root ${ns}>
					<B ${id}="b" aB="b">
						<ext:BB_3 ${id}="bb3" ext:aBB_3="bb3" />
					</B>
					<C ${id}="c" aC="c">
						<CC_2 ${id}="cc2e" aCC_2="cc2e" xmlns:e="${ext.uri}" e:cCC_2="h">
							<CCC_1 ${id}="k" aCCC_1="k" />
						</CC_2>
					</C>
				</Root>
			`,
			moved: { tagName: 'BB_3', id: 'bb3' },
			parent: { tagName: 'CC_2', id: 'cc2e' },
			expectedQueries: ['//default:CC_2/ext:BB_3'],
			unexpectedQueries: ['//default:B/ext:BB_3'],
		},
	}

	runQualifiedHolderCases.withExport<MoveCase>({ testCases, act: moveAct })
})

/** Moves the case's record under its parent; the move must not be refused. */
async function moveAct({
	source,
	testCase,
}: ActParams<Config, MoveCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async (tx) => {
			await tx.any.move(testCase.moved, { parent: testCase.parent })
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key ?? error,
		)
	expect(outcome).toBeUndefined()
	return {}
}
