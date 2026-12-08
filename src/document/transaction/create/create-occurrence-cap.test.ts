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
const ext = TEST_DIALECTE_CONFIG.namespaces.ext
const VENDOR = { prefix: 'v', uri: 'http://vendor.example/elements' }

/** cc2 holds CCC_2 at its max (c1, c2) and ext:CCC_3 at its max (x1..x3); cc3 (ext:CC_3) holds m1, a CCC_2. */
const atMax = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
				<CCC_2 ${id}="c2" aCCC_2="c2"><CCCC_1 aCCCC_1="c2" /></CCC_2>
				<ext:CCC_3 ${id}="x1" ext:aCCC_3="x1"><CCCC_1 aCCCC_1="x1" /></ext:CCC_3>
				<ext:CCC_3 ${id}="x2" ext:aCCC_3="x2"><CCCC_1 aCCCC_1="x2" /></ext:CCC_3>
				<ext:CCC_3 ${id}="x3" ext:aCCC_3="x3"><CCCC_1 aCCCC_1="x3" /></ext:CCC_3>
			</CC_2>
			<ext:CC_3 ${id}="cc3" ext:aCC_3="cc3">
				<CCC_1 ${id}="k3" aCCC_1="k3"><CCCC_1 aCCCC_1="k3" /></CCC_1>
				<CCC_2 ${id}="m1" aCCC_2="m1"><CCCC_1 aCCCC_1="m1" /></CCC_2>
			</ext:CC_3>
		</C>
	</Root>
`

/** cc2 holds one CCC_2 (c1); cc3 (ext:CC_3) holds m1, a CCC_2. */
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

/** cc2 holds three vendor v:CCC_2 in its wildcard (v1..v3) and one declared CCC_2 (c1). */
const belowMaxWithVendors = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR.uri}" ${id}="v1" />
				<v:CCC_2 xmlns:v="${VENDOR.uri}" ${id}="v2" />
				<v:CCC_2 xmlns:v="${VENDOR.uri}" ${id}="v3" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
			</CC_2>
		</C>
	</Root>
`

/** cc2 holds two vendor v:CCC_2 in its wildcard (v1, v2) and CCC_2 at its max (c1, c2). */
const atMaxWithVendors = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 xmlns:v="${VENDOR.uri}" ${id}="v1" />
				<v:CCC_2 xmlns:v="${VENDOR.uri}" ${id}="v2" />
				<CCC_1 ${id}="k" aCCC_1="k"><CCCC_1 aCCCC_1="k" /></CCC_1>
				<CCC_2 ${id}="c1" aCCC_2="c1"><CCCC_1 aCCCC_1="c1" /></CCC_2>
				<CCC_2 ${id}="c2" aCCC_2="c2"><CCCC_1 aCCCC_1="c2" /></CCC_2>
			</CC_2>
		</C>
	</Root>
`

const ref = {
	cc2: { tagName: 'CC_2', id: 'cc2' },
	cc3: { tagName: 'CC_3', id: 'cc3' },
	c1: { tagName: 'CCC_2', id: 'c1' },
	c2: { tagName: 'CCC_2', id: 'c2' },
	m1: { tagName: 'CCC_2', id: 'm1' },
} as const satisfies Record<string, AnyRef>

type Source = ActParams<TestDialecteConfig, BaseXmlTestCase>['source']
type Tx = Parameters<Parameters<Source['transaction']>[0]>[0]

/** A new declared CCC_2 with the id given. */
function newCcc2(params: { id: string }): AnyAddChildParams {
	return { id: params.id, tagName: 'CCC_2', attributes: { aCCC_2: params.id } }
}

/** Adds a declared CCC_2 under cc2, then its required CCCC_1 leaf: a whole CCC_2 when the cap admits it. */
async function addCcc2(params: { tx: Tx; id: string }): Promise<void> {
	const { tx, id } = params
	await tx.any.addChild(ref.cc2, newCcc2({ id }))
	await tx.any.addChild(
		{ tagName: 'CCC_2', id },
		{ tagName: 'CCCC_1', attributes: { aCCCC_1: id } },
	)
}

/** A new vendor v:CCC_2 with the id given: wildcard content with a declared child's local name. */
function newVendorCcc2(params: { id: string }): AnyAddChildParams {
	return { id: params.id, tagName: 'CCC_2', namespace: VENDOR, attributes: [] }
}

const vendorCount = `count(*[local-name()="CCC_2" and namespace-uri()="${VENDOR.uri}"])`
const AT_MAX_REFUSAL = {
	key: 'MAX_OCCURRENCES_REACHED',
	detail: 'CC_2 may hold at most 2 CCC_2 and already holds 2',
}

type CapCase = BaseXmlTestCase & {
	/** The writes of the case, inside one transaction. */
	write: (tx: Tx) => Promise<unknown>
	/** The refusal the transaction ends with (its key and detail); none when it commits. */
	expectedRefusal?: { key: string; detail: string }
}

describe('tx.addChild - a declared child is capped at its maxOccurs, wildcard content is not', () => {
	const testCases: TestCases<CapCase> = {
		'CCC_2 added under cc2, which holds 2 (its max) → MAX_OCCURRENCES_REACHED, nothing stored': {
			sourceXml: atMax,
			write: (tx) => addCcc2({ tx, id: 'n' }),
			expectedRefusal: AT_MAX_REFUSAL,
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]'],
		},
		'CCC_2 added under cc2 at its max through the typed addChild → MAX_OCCURRENCES_REACHED': {
			sourceXml: atMax,
			write: (tx) => tx.addChild(ref.cc2 as never, newCcc2({ id: 'n' }) as never),
			expectedRefusal: AT_MAX_REFUSAL,
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]'],
		},
		'CCC_2 ensured under cc2 at its max, its attribute matching none → MAX_OCCURRENCES_REACHED': {
			sourceXml: atMax,
			write: (tx) => tx.any.ensureChild(ref.cc2, newCcc2({ id: 'n' })),
			expectedRefusal: AT_MAX_REFUSAL,
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]'],
		},
		'the refusal at the max caught inside the transaction, the transaction committed → nothing written':
			{
				sourceXml: atMax,
				write: async function addAndCatch(tx) {
					const caught = await addCcc2({ tx, id: 'n' }).then(
						function added() {
							return undefined
						},
						function refused(error: unknown) {
							return toDialecteError(error)?.key
						},
					)
					expect(caught).toBe('MAX_OCCURRENCES_REACHED')
				},
				expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]'],
			},
		'CCC_2 added under cc2, which holds 1 → added': {
			sourceXml: belowMax,
			write: (tx) => addCcc2({ tx, id: 'n' }),
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]/default:CCC_2[@aCCC_2="n"]'],
		},
		'a vendor v:CCC_2 added under cc2, whose CCC_2 are at their max → added': {
			sourceXml: atMax,
			write: (tx) => tx.any.addChild(ref.cc2, newVendorCcc2({ id: 'v' })),
			expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=1]`],
		},
		'CCC_2 added under cc2, which holds 1 CCC_2 and 3 vendor v:CCC_2 → added': {
			sourceXml: belowMaxWithVendors,
			write: (tx) => addCcc2({ tx, id: 'n' }),
			expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=3]`],
		},
		'CCC_2 added under cc2, which holds 2 CCC_2 (its max) and 2 vendor v:CCC_2 → MAX_OCCURRENCES_REACHED, counting 2':
			{
				sourceXml: atMaxWithVendors,
				write: (tx) => addCcc2({ tx, id: 'n' }),
				expectedRefusal: AT_MAX_REFUSAL,
				expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=2]`],
			},
		'three vendor v:CCC_2 added in one transaction under cc2, whose CCC_2 are at their max → all added':
			{
				sourceXml: atMax,
				write: async function addThreeVendors(tx) {
					await tx.any.addChild(ref.cc2, newVendorCcc2({ id: 'v1' }))
					await tx.any.addChild(ref.cc2, newVendorCcc2({ id: 'v2' }))
					await tx.any.addChild(ref.cc2, newVendorCcc2({ id: 'v3' }))
				},
				expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=3]`],
			},
		'CCC_2 added twice in one transaction under cc2, which holds 1 → the second refused, nothing written':
			{
				sourceXml: belowMax,
				write: async function addTwice(tx) {
					await addCcc2({ tx, id: 'n1' })
					await addCcc2({ tx, id: 'n2' })
				},
				expectedRefusal: AT_MAX_REFUSAL,
				expectedQueries: ['//default:CC_2[count(default:CCC_2)=1]'],
			},
		'one of the 2 CCC_2 of cc2 deleted, then CCC_2 added, in one transaction → added': {
			sourceXml: atMax,
			write: async function deleteThenAdd(tx) {
				await tx.any.delete(ref.c2)
				await addCcc2({ tx, id: 'n' })
			},
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]/default:CCC_2[@aCCC_2="n"]'],
		},
		'one of the 2 CCC_2 of cc2 moved to cc3, then CCC_2 added, in one transaction → added': {
			sourceXml: atMax,
			write: async function moveAwayThenAdd(tx) {
				await tx.any.move(ref.c2, { parent: ref.cc3 })
				await addCcc2({ tx, id: 'n' })
			},
			expectedQueries: [
				'//default:CC_2[count(default:CCC_2)=2]/default:CCC_2[@aCCC_2="n"]',
				'//ext:CC_3[count(default:CCC_2)=2]/default:CCC_2[@aCCC_2="c2"]',
			],
		},
		'm1 moved from cc3 under cc2, which holds 1, then CCC_2 added, in one transaction → the add refused':
			{
				sourceXml: belowMax,
				write: async function moveInThenAdd(tx) {
					await tx.any.move(ref.m1, { parent: ref.cc2 })
					await addCcc2({ tx, id: 'n' })
				},
				expectedRefusal: AT_MAX_REFUSAL,
				expectedQueries: [
					'//default:CC_2[count(default:CCC_2)=1]',
					'//ext:CC_3/default:CCC_2[@aCCC_2="m1"]',
				],
			},
		'a vendor v:CCC_2, then CCC_2, added in one transaction under cc2, which holds 1 → both added':
			{
				sourceXml: belowMax,
				write: async function addVendorThenDeclared(tx) {
					await tx.any.addChild(ref.cc2, newVendorCcc2({ id: 'v' }))
					await addCcc2({ tx, id: 'n' })
				},
				expectedQueries: [`//default:CC_2[count(default:CCC_2)=2][${vendorCount}=1]`],
			},
		'ext:CCC_3 added under cc2, which holds 3 (its max) → MAX_OCCURRENCES_REACHED': {
			sourceXml: atMax,
			write: (tx) =>
				tx.any.addChild(ref.cc2, {
					id: 'n',
					tagName: 'CCC_3',
					namespace: ext,
					attributes: [{ name: 'aCCC_3', value: 'n', namespace: ext }],
				}),
			expectedRefusal: {
				key: 'MAX_OCCURRENCES_REACHED',
				detail: 'CC_2 may hold at most 3 CCC_3 and already holds 3',
			},
			expectedQueries: ['//default:CC_2[count(ext:CCC_3)=3]'],
		},
		'CCC_2 ensured under cc2 at its max, its attribute matching c1 → c1 returned, nothing written':
			{
				sourceXml: atMax,
				write: async function ensureExisting(tx) {
					const child = await tx.any.ensureChild(ref.cc2, newCcc2({ id: 'c1' }))
					expect(child.id).toBe('c1')
				},
				expectedQueries: ['//default:CC_2[count(default:CCC_2)=2]'],
			},
	}

	runTestCases.withExport<CapCase>({ testCases, act: writeInOneTransaction })
})

/** A parent at the cap a CCC_2 tree is deep-cloned under. */
type CloneCase = BaseXmlTestCase & { parent: AnyRef }

describe('tx.deepClone - copies as it is, past a declared child cap', () => {
	const testCases: TestCases<CloneCase> = {
		'the c1 tree deep-cloned under cc2, whose CCC_2 are at their max → copied as it is': {
			sourceXml: atMax,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2[count(default:CCC_2)=3]'],
		},
	}

	runTestCases.withExport<CloneCase>({ testCases, act: cloneAct })
})

/** Runs the case's writes in one transaction and checks the refusal it ends with, if any. */
async function writeInOneTransaction({
	source,
	testCase,
}: ActParams<TestDialecteConfig, CapCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async function write(tx) {
			await testCase.write(tx)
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

/** Deep-clones the stored c1 tree under the case's parent; the transaction commits. */
async function cloneAct({
	source,
	testCase,
}: ActParams<TestDialecteConfig, CloneCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async function cloneUnderParent(tx) {
			const tree = await tx.getTree(ref.c1)
			await tx.deepClone(testCase.parent as never, tree as never)
		})
		.then(
			function committed() {
				return undefined
			},
			function refused(error: unknown) {
				return toDialecteError(error)?.key ?? error
			},
		)

	expect(outcome).toBeUndefined()
	return {}
}
