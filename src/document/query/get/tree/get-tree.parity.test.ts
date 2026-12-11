import { GET_TREE_CASES, toShape } from './get-tree.fixtures'
import { AUTO_RECURSION_CASES, RECURSIVE_CONFIG } from './get-tree.recursion.fixtures'
import { TRANSPARENT_CASES, TRANSPARENT_CONFIG } from './get-tree.transparent.fixtures'

import { describe, expect } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import {
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	createTestRunner,
	runTestCases,
} from '@/test'

import type {
	GetTreeCase,
	RecursiveTestDialecteConfig,
	TransparentTestDialecteConfig,
} from './get-tree.fixtures.types'
import type { Ref, Transaction } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'
import type { ElementsOf } from '@/types'
import type { AnyDialecteConfig, AnyTreeRecord } from '@/types'

/**
 * Parity runner over the getTree tables: each case read inside a transaction holding a staged write outside its
 * tree (a new F under the root, which holds none in any table's source) answers the same tree, field by field, as
 * the committed read, and the expected shape.
 * A tree read from the root itself differs only in the root's own record (the staged F in its children, its status
 * updated): the root is compared without those two fields, its tree in full.
 */
async function readsTheSameTreeWithStagedWrites<GenericConfig extends AnyDialecteConfig>({
	source,
	testCase,
}: ActParams<GenericConfig, GetTreeCase<GenericConfig>>): Promise<void> {
	const committed: AnyTreeRecord | undefined = await source.query.getTree(
		testCase.ref,
		testCase.options,
	)
	const staged: AnyTreeRecord | undefined = await source.transaction(
		async function readWithStagedWrite(tx) {
			await tx.any.addChild({ tagName: 'Root' }, { tagName: 'F', attributes: { aF: 'v' } })
			return tx.any.getTree(testCase.ref, testCase.options as never)
		},
	)
	expect(withoutStagedParentFields({ tree: staged, ref: testCase.ref })).toEqual(
		withoutStagedParentFields({ tree: committed, ref: testCase.ref }),
	)
	expect(toShape(staged as AnyTreeRecord)).toEqual(testCase.expectedShape)
}

/** The tree as compared: without the root's children refs and status when the root is the staged write's parent. */
function withoutStagedParentFields(params: {
	tree: AnyTreeRecord | undefined
	ref: { tagName: string }
}): unknown {
	const { tree, ref } = params
	if (!tree || ref.tagName !== 'Root') return tree
	const { children: _children, status: _status, ...rest } = tree
	return rest
}

describe('getTree - parity with staged writes pending', () => {
	runTestCases.withoutExport({ testCases: GET_TREE_CASES, act: readsTheSameTreeWithStagedWrites })
})

describe('getTree - parity with staged writes pending, auto-recursion', () => {
	createTestRunner<RecursiveTestDialecteConfig>({
		dialecteConfig: RECURSIVE_CONFIG,
	}).withoutExport({ testCases: AUTO_RECURSION_CASES, act: readsTheSameTreeWithStagedWrites })
})

describe('getTree - parity with staged writes pending, transparent elements', () => {
	createTestRunner<TransparentTestDialecteConfig>({
		dialecteConfig: TRANSPARENT_CONFIG,
	}).withoutExport({ testCases: TRANSPARENT_CASES, act: readsTheSameTreeWithStagedWrites })
})

type SubtreeOracleCase = BaseXmlTestCase & {
	stage: (tx: Transaction<TestDialecteConfig>) => Promise<void>
	refs: Ref<TestDialecteConfig, ElementsOf<TestDialecteConfig>>[]
}

/** Two parents under one A: p1 (an AA_1) holding c1 (over cc1) and c2, p2 (an AA_2) holding c3. */
const oracleXml = /* xml */ `
	<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}>
		<A aA="v">
			<AA_1 ${CUSTOM_RECORD_ID_ATTRIBUTE}="p1" aAA_1="v">
				<AAA_1 ${CUSTOM_RECORD_ID_ATTRIBUTE}="c1" aAAA_1="v">
					<AAAA_1 ${CUSTOM_RECORD_ID_ATTRIBUTE}="cc1" aAAAA_1="v" />
				</AAA_1>
				<AAA_2 ${CUSTOM_RECORD_ID_ATTRIBUTE}="c2" aAAA_2="v" />
			</AA_1>
			<AA_2 ${CUSTOM_RECORD_ID_ATTRIBUTE}="p2" aAA_2="1">
				<AAA_2 ${CUSTOM_RECORD_ID_ATTRIBUTE}="c3" aAAA_2="v" />
			</AA_2>
		</A>
	</Root>
`

/** The node of an id in a tree, depth first. */
function findNode(params: {
	tree: AnyTreeRecord | undefined
	id: string
}): AnyTreeRecord | undefined {
	const { tree, id } = params
	if (!tree) return undefined
	if (tree.id === id) return tree
	for (const child of tree.tree) {
		const found = findNode({ tree: child as AnyTreeRecord, id })
		if (found) return found
	}
	return undefined
}

/**
 * Oracle runner: a subtree root read with no options (by levels) answers, field by field, the node of the same id in
 * the document root's tree (one whole-document read), with the case's staged writes pending.
 */
async function readsTheSubtreeOfTheWholeDocumentRead({
	source,
	testCase,
}: ActParams<TestDialecteConfig, SubtreeOracleCase>): Promise<void> {
	const { subtrees, nodes } = await source.transaction(async function readBothWays(tx) {
		await testCase.stage(tx)
		const whole: AnyTreeRecord | undefined = await tx.any.getTree({ tagName: 'Root' })
		const read: (AnyTreeRecord | undefined)[] = await Promise.all(
			testCase.refs.map((ref) => tx.getTree(ref)),
		)
		return {
			subtrees: read,
			nodes: testCase.refs.map((ref) => findNode({ tree: whole, id: ref.id as string })),
		}
	})
	expect(nodes.every((node) => node !== undefined)).toBe(true)
	expect(subtrees).toEqual(nodes)
}

describe('getTree - a subtree root by levels answers its node of the whole-document read', () => {
	const p1 = { tagName: 'AA_1', id: 'p1' } as const
	const p2 = { tagName: 'AA_2', id: 'p2' } as const
	const testCases: TestCases<SubtreeOracleCase> = {
		'nothing staged → the same subtrees': {
			sourceXml: oracleXml,
			stage: async function stageNothing() {},
			refs: [p1, p2, { tagName: 'AAA_1', id: 'c1' }],
		},
		'a staged child created → the same subtrees': {
			sourceXml: oracleXml,
			stage: async function stageCreate(tx) {
				await tx.addChild(p1, { tagName: 'AAA_2', id: '0-0-0-0-1', attributes: { aAAA_2: 'v' } })
			},
			refs: [p1, p2],
		},
		'a staged delete and update → the same subtrees': {
			sourceXml: oracleXml,
			stage: async function stageDeleteAndUpdate(tx) {
				await tx.delete({ tagName: 'AAAA_1', id: 'cc1' })
				await tx.update({ tagName: 'AAA_1', id: 'c1' }, { attributes: { aAAA_1: 'new' } })
			},
			refs: [p1, { tagName: 'AAA_1', id: 'c1' }],
		},
		'a staged move from p1 to p2 → the same subtrees': {
			sourceXml: oracleXml,
			stage: async function stageMove(tx) {
				await tx.any.move({ tagName: 'AAA_2', id: 'c2' }, { parent: p2 })
			},
			refs: [p1, p2],
		},
	}

	runTestCases.withoutExport({ testCases, act: readsTheSubtreeOfTheWholeDocumentRead })
})
