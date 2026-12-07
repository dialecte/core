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

import type { AnyAddChildParams } from '../any/any.types'
import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const ext = TEST_DIALECTE_CONFIG.namespaces.ext
const VENDOR = { prefix: 'v', uri: 'http://vendor.example/elements' }

/** The test dialecte with CC_2 a wildcard holder of the ext namespace while its bCC_2 is "h". */
const HOLDER_CONFIG = {
	...TEST_DIALECTE_CONFIG,
	wildcardHolders: [{ tagName: 'CC_2', namespace: ext, when: { attribute: 'bCC_2', value: 'h' } }],
} as const
const HOLDER_DIALECTE = defineDialecte({
	id: 'core/test-add-child-holder',
	version: '0.0.0',
	configs: { [TEST_CONFIG_KEY]: HOLDER_CONFIG },
	defaultConfigKey: TEST_CONFIG_KEY,
})
const runHolderCases = createTestRunner({ dialecte: HOLDER_DIALECTE })

/**
 * B (b) holds BB_3 (ext, bb3), a tag it lists. cc2, cc2h and cc2x are CC_2 (an ##other wildcard before its declared
 * CCC_1..3), with bCC_2 absent, "h" and "x": CC_2 does not list BB_3 nor AA_1.
 */
const source = /* xml */ `
	<Root ${ns}>
		<B ${id}="b" aB="b">
			<ext:BB_3 ${id}="bb3" ext:aBB_3="bb3" />
		</B>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<CCC_1 ${id}="k" aCCC_1="k" />
			</CC_2>
		</C>
		<C ${id}="c2" aC="c2">
			<CC_2 ${id}="cc2h" aCC_2="cc2h" bCC_2="h">
				<CCC_1 ${id}="kh" aCCC_1="kh" />
			</CC_2>
		</C>
		<C ${id}="c3" aC="c3">
			<CC_2 ${id}="cc2x" aCC_2="cc2x" bCC_2="x">
				<CCC_1 ${id}="kx" aCCC_1="kx" />
			</CC_2>
		</C>
	</Root>
`

const ref = {
	b: { tagName: 'B', id: 'b' },
	bb3: { tagName: 'BB_3', id: 'bb3' },
	cc2: { tagName: 'CC_2', id: 'cc2' },
	cc2h: { tagName: 'CC_2', id: 'cc2h' },
	cc2x: { tagName: 'CC_2', id: 'cc2x' },
} as const satisfies Record<string, AnyRef>

type Source = ActParams<TestDialecteConfig, BaseXmlTestCase>['source']
type Tx = Parameters<Parameters<Source['transaction']>[0]>[0]

/** A new ext BB_3 with the id `added`. */
const NEW_BB_3: AnyAddChildParams = {
	id: 'added',
	tagName: 'BB_3',
	namespace: ext,
	attributes: [{ name: 'aBB_3', value: 'n', namespace: ext }],
}

type PlacementCase = BaseXmlTestCase & {
	/** The write of the case, inside one transaction. */
	write: (tx: Tx) => Promise<unknown>
	/** The refusal the transaction ends with (its key and detail); none when it commits. */
	expectedRefusal?: { key: string; detail: string }
	/** Whether a record `added` is stored after the transaction. */
	expectedStored: boolean
}

describe('tx.addChild - a child is placed only where its parent admits it', () => {
	const testCases: TestCases<PlacementCase> = {
		'BB_3 added under b, which lists it → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.b, NEW_BB_3),
			expectedStored: true,
			expectedQueries: ['//default:B/ext:BB_3[@ext:aBB_3="n"]'],
		},
		'BB_3 added under cc2, whose wildcard admits ext but which does not list BB_3 → INVALID_PARENT_CHILD':
			{
				sourceXml: source,
				write: (tx) => tx.any.addChild(ref.cc2, NEW_BB_3),
				expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'CC_2 may not hold BB_3' },
				expectedStored: false,
				unexpectedQueries: ['//default:CC_2/ext:BB_3'],
			},
		'AA_1, a default-namespace tag cc2 does not declare, added under cc2 → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) =>
				tx.any.addChild(ref.cc2, { id: 'added', tagName: 'AA_1', attributes: { aAA_1: 'n' } }),
			expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'CC_2 may not hold AA_1' },
			expectedStored: false,
			unexpectedQueries: ['//default:CC_2/default:AA_1'],
		},
		'the refusal under cc2 caught inside the transaction, the transaction committed → nothing written':
			{
				sourceXml: source,
				write: async function addAndCatch(tx) {
					await tx.any.addChild(ref.cc2, NEW_BB_3).catch(function ignore() {
						return undefined
					})
				},
				expectedStored: false,
				unexpectedQueries: ['//default:CC_2/ext:BB_3'],
			},
		'BB_3 ensured under cc2, none there → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.ensureChild(ref.cc2, NEW_BB_3),
			expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'CC_2 may not hold BB_3' },
			expectedStored: false,
			unexpectedQueries: ['//default:CC_2/ext:BB_3'],
		},
		'BB_3 added under cc2 through the typed addChild → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.addChild(ref.cc2 as never, NEW_BB_3 as never),
			expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'CC_2 may not hold BB_3' },
			expectedStored: false,
			unexpectedQueries: ['//default:CC_2/ext:BB_3'],
		},
		'a vendor element added under cc2, whose wildcard admits its namespace → added': {
			sourceXml: source,
			write: (tx) =>
				tx.any.addChild(ref.cc2, { id: 'added', tagName: 'V', namespace: VENDOR, attributes: [] }),
			expectedStored: true,
			expectedQueries: ['//default:CC_2/*[local-name()="V"]'],
		},
	}

	runTestCases.withExport<PlacementCase>({ testCases, act: addAct })
})

/** A parent the stored BB_3 tree of b is deep-cloned under. */
type CloneCase = BaseXmlTestCase & { parent: AnyRef }

describe('tx.deepClone - stored records are copied as they are', () => {
	const testCases: TestCases<CloneCase> = {
		'the BB_3 tree of b deep-cloned under cc2, which does not list BB_3 → copied as it is': {
			sourceXml: source,
			parent: ref.cc2,
			expectedQueries: ['//default:CC_2/ext:BB_3', '//default:B/ext:BB_3'],
		},
	}

	runTestCases.withExport<CloneCase>({ testCases, act: cloneAct })
})

describe('tx.addChild - a wildcard holder the dialecte declares', () => {
	const testCases: TestCases<PlacementCase> = {
		'BB_3 added under cc2h, whose bCC_2 is the holder value → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.cc2h, NEW_BB_3),
			expectedStored: true,
			expectedQueries: ['//default:CC_2[@bCC_2="h"]/ext:BB_3'],
		},
		'BB_3 added under cc2x, whose bCC_2 is not the holder value → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.cc2x, NEW_BB_3),
			expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'CC_2 may not hold BB_3' },
			expectedStored: false,
			unexpectedQueries: ['//default:CC_2/ext:BB_3'],
		},
	}

	runHolderCases.withExport<PlacementCase>({ testCases, act: addAct as never })
})

/** Runs the case's write in one transaction; the refusal it ends with and whether `added` is stored. */
async function addAct({
	source,
	testCase,
}: ActParams<TestDialecteConfig, PlacementCase>): Promise<Record<string, never>> {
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
	const stored = await source.query.getRecordsByTagName('BB_3')
	const others = await source.query.getRecordsByTagName('AA_1')
	const vendors = await source.query.getRecordsByTagName('V' as never)
	const added = [...stored, ...others, ...vendors].some(function isAdded(record) {
		return record.id === 'added'
	})

	expect({ outcome, added }).toEqual({
		outcome: testCase.expectedRefusal,
		added: testCase.expectedStored,
	})
	return {}
}

/** Deep-clones the stored BB_3 tree of b under the case's parent; the transaction commits. */
async function cloneAct({
	source,
	testCase,
}: ActParams<TestDialecteConfig, CloneCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async function cloneUnderParent(tx) {
			const tree = await tx.getTree(ref.bb3)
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
