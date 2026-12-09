import { describe, expect } from 'vitest'

import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import { runTestCases, XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE } from '@/test'

import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} xmlns:v="http://vendor.example/elements"`

/**
 * C's CC_2 holding, in document order: v (a vendor CCC_2, at the leading wildcard), c1 (CCC_1), a and b (CCC_2, the
 * most it may hold). C's choice holds CC_1 or CC_2, so every move stays inside this CC_2.
 */
const homonymSiblings = /* xml */ `
	<Root ${ns}>
		<C aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:CCC_2 ${id}="v" />
				<CCC_1 ${id}="c1" aCCC_1="c1">
					<CCCC_1 aCCCC_1="c1" />
				</CCC_1>
				<CCC_2 ${id}="a" aCCC_2="a">
					<CCCC_1 aCCCC_1="a" />
				</CCC_2>
				<CCC_2 ${id}="b" aCCC_2="b">
					<CCCC_1 aCCCC_1="b" />
				</CCC_2>
			</CC_2>
		</C>
	</Root>
`

/** C's CC_2 holding, in document order: x (vendor X) and y (vendor Y) at the leading wildcard, then c1 (CCC_1). */
const vendorSiblings = /* xml */ `
	<Root ${ns}>
		<C aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:X ${id}="x" />
				<v:Y ${id}="y" />
				<CCC_1 ${id}="c1" aCCC_1="c1">
					<CCCC_1 aCCCC_1="c1" />
				</CCC_1>
			</CC_2>
		</C>
	</Root>
`

const cc2 = { tagName: 'CC_2', id: 'cc2' } as const satisfies AnyRef

type Tx = Parameters<
	Parameters<ActParams<TestDialecteConfig, BaseXmlTestCase>['source']['transaction']>[0]
>[0]

type Move = { moved: AnyRef; before?: AnyRef }

type MoveCase = BaseXmlTestCase & {
	/** The moves of one transaction, each under CC_2, in order. */
	moves: Move[]
	/** CC_2's children ids as stored after the commit. */
	expectedChildren: string[]
}

type RefusedCase = BaseXmlTestCase & { move: Move; expectedKey: string }

/** The typed verb, called with the case's refs (a table mixes tags no single generic call names). */
async function moveUnderCc2(params: { tx: Tx; move: Move }): Promise<void> {
	const { tx, move } = params
	await tx.move(move.moved as never, { parent: cc2 as never, before: move.before as never })
}

describe('tx.move - siblings compared by element kind', () => {
	const testCases: TestCases<MoveCase> = {
		'a CCC_2 moved with no before, a vendor CCC_2 after its kind → placed after the last CCC_2, not the vendor one':
			{
				sourceXml: homonymSiblings,
				moves: [{ moved: { tagName: 'CCC_2', id: 'v' } }, { moved: { tagName: 'CCC_2', id: 'a' } }],
				expectedChildren: ['c1', 'b', 'a', 'v'],
			},
		'a CCC_2 moved before the other CCC_2 → staged, the vendor one left in place': {
			sourceXml: homonymSiblings,
			moves: [{ moved: { tagName: 'CCC_2', id: 'b' }, before: { tagName: 'CCC_2', id: 'a' } }],
			expectedChildren: ['v', 'c1', 'b', 'a'],
		},
		'vendor content moved with no before, its tag alone → last, the reorder staged': {
			sourceXml: vendorSiblings,
			moves: [{ moved: { tagName: 'X', id: 'x' } }],
			expectedChildren: ['y', 'c1', 'x'],
		},
		'vendor content moved before vendor content of another tag → staged in that order': {
			sourceXml: vendorSiblings,
			moves: [{ moved: { tagName: 'Y', id: 'y' }, before: { tagName: 'X', id: 'x' } }],
			expectedChildren: ['y', 'x', 'c1'],
		},
	}

	runTestCases.withoutExport<MoveCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const committed = source.transaction(async (tx) => {
				for (const move of testCase.moves) await moveUnderCc2({ tx, move })
			})
			await expect(committed).resolves.toBeUndefined()
			const [stored] = await source.query.any.getRecords([cc2])
			expect(stored?.children.map((child) => child.id)).toEqual(testCase.expectedChildren)
		},
	})
})

describe('tx.move - a declared child placed before another kind is refused', () => {
	const testCases: TestCases<RefusedCase> = {
		'a CCC_2 moved before the vendor CCC_2 → MOVE_BEFORE_NOT_SIBLING': {
			sourceXml: homonymSiblings,
			move: { moved: { tagName: 'CCC_2', id: 'b' }, before: { tagName: 'CCC_2', id: 'v' } },
			expectedKey: 'MOVE_BEFORE_NOT_SIBLING',
		},
	}

	runTestCases.withoutExport<RefusedCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const committed = source.transaction(async (tx) => moveUnderCc2({ tx, move: testCase.move }))
			const refusal = await committed.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key,
			)
			expect(refusal).toBe(testCase.expectedKey)
		},
	})
})
