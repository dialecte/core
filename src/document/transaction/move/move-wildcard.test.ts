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

import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const VENDOR = 'http://vendor.example/elements'

/**
 * cc2 (CC_2) holds an ##other wildcard before its declared CCC_1, CCC_2 and CCC_3: it admits the ext namespace and
 * no default-namespace tag it does not declare. A (a) holds AA_1, and an AA_2 (aa2) holds an AAA_1 written as <x:AAA_1> with the prefix x bound to the
 * default namespace (xa); B (b) holds BB_3 (ext), which cc2 does not declare; cc1 (CC_1) holds CCC_1 (k1); dd (DD_2) holds
 * an anyType DDD_2 (x) holding a vendor element (v).
 */
const source = /* xml */ `
	<Root ${ns}>
		<A ${id}="a" aA="a">
			<AA_1 ${id}="aa1" aAA_1="aa1" />
			<AA_2 ${id}="aa2" aAA_2="aa2">
				<x:AAA_1 xmlns:x="${TEST_DIALECTE_CONFIG.namespaces.default.uri}" ${id}="xa" aAAA_1="xa" />
			</AA_2>
		</A>
		<B ${id}="b" aB="b">
			<BB_1 ${id}="bb1" aBB_1="bb1">
				<BBB_1 ${id}="bbb1" aBBB_1="bbb1" />
			</BB_1>
			<ext:BB_3 ${id}="bb3" ext:aBB_3="bb3" />
		</B>
		<C ${id}="c" aC="c">
			<CC_1 ${id}="cc1" aCC_1="fixed_val">
				<CCC_1 ${id}="k1" aCCC_1="k1" />
			</CC_1>
		</C>
		<C ${id}="c2" aC="c2">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<CCC_1 ${id}="k2" aCCC_1="k2" />
			</CC_2>
		</C>
		<D ${id}="d" aD="d">
			<DD_2 ${id}="dd" aDD_2="dd">
				<DDD_2 ${id}="x">
					<v:V xmlns:v="${VENDOR}" ${id}="v" />
				</DDD_2>
			</DD_2>
		</D>
	</Root>
`

const ref = {
	aa1: { tagName: 'AA_1', id: 'aa1' },
	xa: { tagName: 'AAA_1', id: 'xa' },
	bb3: { tagName: 'BB_3', id: 'bb3' },
	cc1: { tagName: 'CC_1', id: 'cc1' },
	cc2: { tagName: 'CC_2', id: 'cc2' },
	v: { tagName: 'V', id: 'v' },
} as const satisfies Record<string, AnyRef>

type Source = ActParams<TestDialecteConfig, BaseXmlTestCase>['source']
type Tx = Parameters<Parameters<Source['transaction']>[0]>[0]
type WildcardCase = BaseXmlTestCase & {
	moved: AnyRef
	parent: AnyRef
	/** Writes done before the move, returning the moved ref when the move is of what they made. */
	before?: (tx: Tx) => Promise<AnyRef | void>
	expectedKey?: string
}

describe('tx.move - a parent whose definition has a wildcard', () => {
	const testCases: TestCases<WildcardCase> = {
		'AA_1, a default-namespace tag cc2 does not declare, moved under cc2 → INVALID_PARENT_CHILD': {
			sourceXml: source,
			moved: ref.aa1,
			parent: ref.cc2,
			expectedKey: 'INVALID_PARENT_CHILD',
			expectedQueries: ['//default:A/default:AA_1', '//default:C/default:CC_2'],
			unexpectedQueries: ['//default:CC_2/default:AA_1'],
		},
		'AAA_1 stored as <x:AAA_1> bound to the default namespace, moved under cc2 → INVALID_PARENT_CHILD':
			{
				sourceXml: source,
				moved: ref.xa,
				parent: ref.cc2,
				expectedKey: 'INVALID_PARENT_CHILD',
				expectedQueries: ['//default:AA_2/default:AAA_1'],
				unexpectedQueries: ['//default:CC_2/default:AAA_1'],
			},
		'BB_3, an ext tag cc2 does not declare, moved under cc2 → moved': {
			sourceXml: source,
			moved: ref.bb3,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2/ext:BB_3'],
			unexpectedQueries: ['//default:B/ext:BB_3'],
		},
		'a vendor element held by an anyType parent, moved under cc2 → moved': {
			sourceXml: source,
			moved: ref.v,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2/*[local-name()="V"]'],
			unexpectedQueries: ['//default:DDD_2/*[local-name()="V"]'],
		},
		'a CCC_2 added under cc1, moved under cc2, which declares it → moved': {
			sourceXml: source,
			moved: { tagName: 'CCC_2', id: 'added' },
			parent: ref.cc2,
			before: async (tx) => {
				return tx.any.addChild(ref.cc1, {
					id: 'added',
					tagName: 'CCC_2',
					attributes: { aCCC_2: 'n' },
				})
			},
			expectedQueries: ['//default:CC_2/default:CCC_2[@aCCC_2="n"]'],
			unexpectedQueries: ['//default:CC_1/default:CCC_2'],
		},
	}

	runTestCases.withExport<WildcardCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const outcome = await source
				.transaction(async (tx) => {
					const made = await testCase.before?.(tx)
					await tx.any.move(made ?? testCase.moved, { parent: testCase.parent })
				})
				.then(
					() => undefined,
					(error: unknown) => toDialecteError(error)?.key ?? error,
				)
			expect(outcome).toBe(testCase.expectedKey)
			return {}
		},
	})
})
