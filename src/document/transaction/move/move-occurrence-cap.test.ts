import { describe, expect } from 'vitest'

import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	runTestCases,
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
} from '@/test'

import type { AnyAddChildParams } from '../any/any.types'
import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const VENDOR = 'http://vendor.example/elements'

/**
 * cc2 holds CCC_2 at its max (c1, c2); cc3 (ext:CC_3) holds m1, a CCC_2; fe2 (FE_2) holds vsrc, a vendor v:CCC_2, in
 * its wildcard.
 */
const atMax = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
				<CCC_2 ${id}="c2" aCCC_2="c2"><CCCC_1 aCCCC_1="c2" /></CCC_2>
			</CC_2>
			<ext:CC_3 ${id}="cc3" ext:aCC_3="cc3">
				<CCC_1 ${id}="k3" aCCC_1="k3"><CCCC_1 aCCCC_1="k3" /></CCC_1>
				<CCC_2 ${id}="m1" aCCC_2="m1"><CCCC_1 aCCCC_1="m1" /></CCC_2>
			</ext:CC_3>
		</C>
		<F ${id}="f" aF="f">
			<FE_1 ${id}="fe1" aFE_1="fe1">
				<FE_2 ${id}="fe2" aFE_1="fe2">
					<v:CCC_2 xmlns:v="${VENDOR}" ${id}="vsrc" />
					<FZ_1 aFZ_1="z2" />
				</FE_2>
				<FZ_1 aFZ_1="z1" />
			</FE_1>
		</F>
	</Root>
`

/** cc2 holds one CCC_2 (c1); cc3 (ext:CC_3) holds m1. */
const belowMax = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
			</CC_2>
			<ext:CC_3 ${id}="cc3" ext:aCC_3="cc3">
				<CCC_1 ${id}="k3" aCCC_1="k3"><CCCC_1 aCCCC_1="k3" /></CCC_1>
				<CCC_2 ${id}="m1" aCCC_2="m1"><CCCC_1 aCCCC_1="m1" /></CCC_2>
			</ext:CC_3>
		</C>
	</Root>
`

/** cc2 holds two vendor v:CCC_2 in its wildcard (v1, v2) and one declared CCC_2 (c1); cc3 (ext:CC_3) holds m1. */
const belowMaxWithVendors = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR}" ${id}="v1" />
				<v:CCC_2 xmlns:v="${VENDOR}" ${id}="v2" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
			</CC_2>
			<ext:CC_3 ${id}="cc3" ext:aCC_3="cc3">
				<CCC_1 ${id}="k3" aCCC_1="k3"><CCCC_1 aCCCC_1="k3" /></CCC_1>
				<CCC_2 ${id}="m1" aCCC_2="m1"><CCCC_1 aCCCC_1="m1" /></CCC_2>
			</ext:CC_3>
		</C>
	</Root>
`

const ref = {
	cc2: { tagName: 'CC_2', id: 'cc2' },
	c1: { tagName: 'CCC_2', id: 'c1' },
	c2: { tagName: 'CCC_2', id: 'c2' },
	m1: { tagName: 'CCC_2', id: 'm1' },
	vsrc: { tagName: 'CCC_2', id: 'vsrc' },
} as const satisfies Record<string, AnyRef>

/** A new vendor v:CCC_2 with the id given: wildcard content with a declared child's local name. */
const NEW_VENDOR_CCC_2: AnyAddChildParams = {
	id: 'vnew',
	tagName: 'CCC_2',
	namespace: { prefix: 'v', uri: VENDOR },
	attributes: [],
}

/** A new declared CCC_2 (its required leaf not added: the case is refused before it would be). */
const NEW_CCC_2: AnyAddChildParams = { id: 'n', tagName: 'CCC_2', attributes: { aCCC_2: 'n' } }

const vendorCount = `count(*[local-name()="CCC_2" and namespace-uri()="${VENDOR}"])`

type MoveCapCase = BaseXmlTestCase & {
	/** Children added under the new parent, in the same transaction, before the move. */
	addedFirst: readonly AnyAddChildParams[]
	/** The record moved. */
	moved: AnyRef
	/** Its new parent. */
	parent: AnyRef
	/** A child of the new parent to place it right before. */
	before?: AnyRef
	/** The refusal the transaction ends with (its key and detail); none when it commits. */
	expectedRefusal?: { key: string; detail: string }
}

describe('tx.move - a declared child is capped at its maxOccurs, wildcard content is not', () => {
	const testCases: TestCases<MoveCapCase> = {
		'vsrc, a vendor v:CCC_2, moved from fe2 under cc2, whose CCC_2 are at their max → moved': {
			sourceXml: atMax,
			addedFirst: [],
			moved: ref.vsrc,
			parent: ref.cc2,
			expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=1]`],
			unexpectedQueries: ['//default:FE_2/*[local-name()="CCC_2"]'],
		},
		'm1 moved from cc3 under cc2, which holds 1 CCC_2 and 2 vendor v:CCC_2 → moved': {
			sourceXml: belowMaxWithVendors,
			addedFirst: [],
			moved: ref.m1,
			parent: ref.cc2,
			expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=2]`],
		},
		'm1 moved from cc3 under cc2, whose CCC_2 are at their max → MAX_OCCURRENCES_REACHED': {
			sourceXml: atMax,
			addedFirst: [],
			moved: ref.m1,
			parent: ref.cc2,
			expectedRefusal: {
				key: 'MAX_OCCURRENCES_REACHED',
				detail: 'CC_2 may hold at most 2 CCC_2 and already holds 2',
			},
			expectedQueries: [
				'//default:CC_2[count(default:CCC_2)=2]',
				'//ext:CC_3/default:CCC_2[@aCCC_2="m1"]',
			],
		},
		'c2 placed before c1 within cc2, whose CCC_2 are at their max → reordered': {
			sourceXml: atMax,
			addedFirst: [],
			moved: ref.c2,
			parent: ref.cc2,
			before: ref.c1,
			expectedQueries: ['//default:CC_2/default:CCC_2[1][@aCCC_2="c2"]'],
		},
		'a vendor v:CCC_2 added under cc2, which holds 1, then m1 moved from cc3 under cc2, in one transaction → moved':
			{
				sourceXml: belowMax,
				addedFirst: [NEW_VENDOR_CCC_2],
				moved: ref.m1,
				parent: ref.cc2,
				expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=1]`],
			},
		'CCC_2 added under cc2, which holds 1, then m1 moved from cc3 under cc2, in one transaction → MAX_OCCURRENCES_REACHED':
			{
				sourceXml: belowMax,
				addedFirst: [NEW_CCC_2],
				moved: ref.m1,
				parent: ref.cc2,
				expectedRefusal: {
					key: 'MAX_OCCURRENCES_REACHED',
					detail: 'CC_2 may hold at most 2 CCC_2 and already holds 2',
				},
				expectedQueries: [
					'//default:CC_2[count(default:CCC_2)=1]',
					'//ext:CC_3/default:CCC_2[@aCCC_2="m1"]',
				],
			},
	}

	runTestCases.withExport<MoveCapCase>({ testCases, act: moveInOneTransaction })
})

/** Adds the case's first children, then moves its record under its new parent, in one transaction, and checks the refusal it ends with, if any. */
async function moveInOneTransaction({
	source,
	testCase,
}: ActParams<TestDialecteConfig, MoveCapCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async function move(tx) {
			for (const child of testCase.addedFirst) await tx.any.addChild(testCase.parent, child)
			await tx.any.move(testCase.moved, { parent: testCase.parent, before: testCase.before })
		})
		.then(
			function committed() {
				return undefined
			},
			function refused(error: unknown) {
				const refusal = toDialecteError(error)
				return refusal ? { key: refusal.key, detail: refusal.detail } : error
			},
		)

	expect(outcome).toEqual(testCase.expectedRefusal)
	return {}
}
