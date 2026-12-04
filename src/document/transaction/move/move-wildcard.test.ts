import { describe, expect } from 'vitest'

import { defineDialecte } from '@/dialecte'
import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	createTestRunner,
	runTestCases,
	TEST_CONFIG_KEY,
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

/** The test dialecte with CC_2 a wildcard holder of the ext namespace while its bCC_2 is "h". */
const HOLDER_CONFIG = {
	...TEST_DIALECTE_CONFIG,
	wildcardHolders: [
		{
			tagName: 'CC_2',
			namespace: TEST_DIALECTE_CONFIG.namespaces.ext,
			when: { attribute: 'bCC_2', value: 'h' },
		},
	],
} as const
const HOLDER_DIALECTE = defineDialecte({
	id: 'core/test-move-wildcard-holder',
	version: '0.0.0',
	configs: { [TEST_CONFIG_KEY]: HOLDER_CONFIG },
	defaultConfigKey: TEST_CONFIG_KEY,
})
const runHolderCases = createTestRunner({ dialecte: HOLDER_DIALECTE })

/**
 * cc2 (CC_2) holds an ##other wildcard before its declared CCC_1, CCC_2 and CCC_3: it admits the ext namespace and
 * no default-namespace tag it does not declare. A (a) holds AA_1, and an AA_2 (aa2) holds an AAA_1 written as <x:AAA_1> with the prefix x bound to the
 * default namespace (xa); B (b) holds BB_3 (ext), which cc2 does not declare; cc1 (CC_1) holds CCC_1 (k1); dd (DD_2) holds
 * an anyType DDD_2 (x) holding a vendor element (v) and a vendor element named CC_2 with bCC_2="h" (vcc2). cc2h and
 * cc2x are CC_2 with bCC_2 "h" and "x".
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
		<C ${id}="c3" aC="c3">
			<CC_2 ${id}="cc2h" aCC_2="cc2h" bCC_2="h">
				<CCC_1 ${id}="k3" aCCC_1="k3" />
			</CC_2>
		</C>
		<C ${id}="c4" aC="c4">
			<CC_2 ${id}="cc2x" aCC_2="cc2x" bCC_2="x">
				<CCC_1 ${id}="k4" aCCC_1="k4" />
			</CC_2>
		</C>
		<D ${id}="d" aD="d">
			<DD_2 ${id}="dd" aDD_2="dd">
				<DDD_2 ${id}="x">
					<v:V xmlns:v="${VENDOR}" ${id}="v" />
					<v:CC_2 xmlns:v="${VENDOR}" ${id}="vcc2" bCC_2="h" />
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
	cc2h: { tagName: 'CC_2', id: 'cc2h' },
	cc2x: { tagName: 'CC_2', id: 'cc2x' },
	vcc2: { tagName: 'CC_2', id: 'vcc2' },
	b: { tagName: 'B', id: 'b' },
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
		'BB_3, an ext tag cc2 does not declare, moved under cc2 (no holder declared) → INVALID_PARENT_CHILD':
			{
				sourceXml: source,
				moved: ref.bb3,
				parent: ref.cc2,
				expectedKey: 'INVALID_PARENT_CHILD',
				expectedQueries: ['//default:B/ext:BB_3'],
				unexpectedQueries: ['//default:CC_2/ext:BB_3'],
			},
		'a vendor element held by an anyType parent, moved under cc2 → moved': {
			sourceXml: source,
			moved: ref.v,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2/*[local-name()="V"]'],
			unexpectedQueries: ['//default:DDD_2/*[local-name()="V"]'],
		},
		'vcc2, a vendor element named CC_2 held by an anyType parent, moved under cc2 → moved': {
			sourceXml: source,
			moved: ref.vcc2,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2/*[local-name()="CC_2"]'],
			unexpectedQueries: ['//default:DDD_2/*[local-name()="CC_2"]'],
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

	runTestCases.withExport<WildcardCase>({ testCases, act: moveAct })
})

describe('tx.move - a wildcard holder the dialecte declares', () => {
	const testCases: TestCases<WildcardCase> = {
		'BB_3 moved under cc2h, whose bCC_2 is the holder value → moved': {
			sourceXml: source,
			moved: ref.bb3,
			parent: ref.cc2h,
			expectedQueries: ['//default:CC_2[@bCC_2="h"]/ext:BB_3'],
			unexpectedQueries: ['//default:B/ext:BB_3'],
		},
		'BB_3 moved under cc2x, whose bCC_2 is not the holder value → INVALID_PARENT_CHILD': {
			sourceXml: source,
			moved: ref.bb3,
			parent: ref.cc2x,
			expectedKey: 'INVALID_PARENT_CHILD',
			expectedQueries: ['//default:B/ext:BB_3'],
			unexpectedQueries: ['//default:CC_2/ext:BB_3'],
		},
		'BB_3 moved under vcc2, a vendor element named CC_2 with the holder value → INVALID_PARENT_CHILD':
			{
				sourceXml: source,
				moved: ref.bb3,
				parent: ref.vcc2,
				expectedKey: 'INVALID_PARENT_CHILD',
				expectedQueries: ['//default:B/ext:BB_3'],
				unexpectedQueries: ['//*[local-name()="CC_2"]/ext:BB_3'],
			},
		'BB_3 moved under cc2h, then back under b, a parent it lists → moved': {
			sourceXml: source,
			moved: ref.bb3,
			parent: ref.b,
			before: async (tx) => {
				await tx.any.move(ref.bb3, { parent: ref.cc2h })
			},
			expectedQueries: ['//default:B/ext:BB_3'],
			unexpectedQueries: ['//default:CC_2/ext:BB_3'],
		},
	}

	runHolderCases.withExport<WildcardCase>({ testCases, act: moveAct as never })
})

/** Moves the case's record (or what its `before` made) under its parent; the refusal key, or none. */
async function moveAct({
	source,
	testCase,
}: ActParams<TestDialecteConfig, WildcardCase>): Promise<Record<string, never>> {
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
}
