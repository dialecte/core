import { describe, expect } from 'vitest'

import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	runTestCases,
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
	TEST_DIALECTE_CONFIG,
} from '@/test'

import type { AnyAddChildParams } from '../any/any.types'
import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const VENDOR = 'http://vendor.example/elements'

/** cc2 holds only a vendor v:CCC_2 (vc) in its wildcard, beside its required CCC_1. */
const vendorOnly = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR}" ${id}="vc" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
			</CC_2>
		</C>
	</Root>
`

/** cc2 holds a vendor v:CCC_2 (vc) and a declared CCC_2 (c1). */
const withDeclared = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR}" ${id}="vc" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
			</CC_2>
		</C>
	</Root>
`

/** cc2 holds only a vendor v:CCC_2 (vc) carrying aCCC_2="x", beside its required CCC_1. */
const vendorWithAttribute = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR}" ${id}="vc" aCCC_2="x" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
			</CC_2>
		</C>
	</Root>
`

const CC_2: AnyRef = { tagName: 'CC_2', id: 'cc2' }
const DEFAULT_URI = TEST_DIALECTE_CONFIG.namespaces.default.uri

type EnsureCase = BaseXmlTestCase & {
	/** What ensureChild is asked for under cc2. */
	child: AnyAddChildParams
	/** The record ensureChild answers: a stored one's id, or `created` for a new one; none when it refuses. */
	expectedAnswer?: string
	/** The refusal the transaction ends with: its key and the namespace URIs its detail names; none when it commits. */
	expectedRefusal?: { key: string; mentions: string[] }
}

describe('tx.ensureChild - an existing child matches only in the namespace the new one would take', () => {
	const testCases: TestCases<EnsureCase> = {
		'CCC_2 ensured under cc2, which holds only a vendor v:CCC_2 → a CCC_2 created': {
			sourceXml: vendorOnly,
			child: { tagName: 'CCC_2', attributes: [] },
			expectedAnswer: 'created',
			expectedQueries: [
				'//default:CC_2[count(default:CCC_2)=1]',
				`//default:CC_2[count(*[local-name()="CCC_2" and namespace-uri()="${VENDOR}"])=1]`,
			],
		},
		'CCC_2 ensured under cc2, which holds a vendor v:CCC_2 and c1 → c1': {
			sourceXml: withDeclared,
			child: { tagName: 'CCC_2', attributes: [] },
			expectedAnswer: 'c1',
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=1]'],
		},
		'CCC_2 with aCCC_2 "x" ensured under cc2, which holds only a vendor v:CCC_2 with aCCC_2 "x" → a CCC_2 created':
			{
				sourceXml: vendorWithAttribute,
				child: { tagName: 'CCC_2', attributes: { aCCC_2: 'x' } },
				expectedAnswer: 'created',
				expectedQueries: ['//default:CC_2/default:CCC_2[@aCCC_2="x"]'],
			},
		'a vendor v:CCC_2 ensured under cc2, which holds the vendor v:CCC_2 vc → vc': {
			sourceXml: vendorOnly,
			child: { tagName: 'CCC_2', namespace: { prefix: 'v', uri: VENDOR }, attributes: [] },
			expectedAnswer: 'vc',
			unexpectedQueries: ['//default:CC_2/default:CCC_2'],
		},
		'CCC_2 ensured under cc2 with the id of the vendor v:CCC_2 → INVALID_PARENT_CHILD, nothing written':
			{
				sourceXml: vendorOnly,
				child: { id: 'vc', tagName: 'CCC_2', attributes: [] },
				expectedRefusal: { key: 'INVALID_PARENT_CHILD', mentions: [VENDOR, DEFAULT_URI] },
				unexpectedQueries: ['//default:CC_2/default:CCC_2'],
			},
	}

	runTestCases.withExport<EnsureCase>({ testCases, act: ensureInOneTransaction })
})

/** Ensures the case's child under cc2 in one transaction; checks the record answered, or the refusal. */
async function ensureInOneTransaction({
	source,
	testCase,
}: ActParams<TestDialecteConfig, EnsureCase>): Promise<Record<string, never>> {
	const stored = new Set(['vc', 'c1'])
	let answer: string | undefined
	const outcome = await source
		.transaction(async function ensure(tx) {
			const child = await tx.any.ensureChild(CC_2, testCase.child)
			answer = stored.has(child.id) ? child.id : 'created'
		})
		.then(
			function committed() {
				return undefined
			},
			function refused(error: unknown) {
				const refusal = toDialecteError(error)
				if (refusal === undefined) return error
				const detail = refusal.detail ?? ''
				return {
					key: refusal.key,
					mentions: [VENDOR, DEFAULT_URI].filter((uri) => detail.includes(uri)),
				}
			},
		)

	expect({ outcome, answer }).toEqual({
		outcome: testCase.expectedRefusal,
		answer: testCase.expectedAnswer,
	})
	return {}
}
