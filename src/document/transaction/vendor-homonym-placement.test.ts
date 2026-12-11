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

import type { AnyAddChildParams } from './any/any.types'
import type { AnyRef } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE}`
const VENDOR = { prefix: 'v', uri: 'http://vendor.example/elements' }
const ext = TEST_DIALECTE_CONFIG.namespaces.ext

/**
 * The real B holds bb1 (BB_1 > BBB_1 > BBBB_1). FE_2's ##other wildcard holds three vendor elements: vb (v:B, a
 * homonym of B), vcc2 (v:CC_2, a homonym of CC_2, whose content model opens with ##other) and vy (v:Y, a tag the
 * definition does not know), and eb (ext:B, a homonym of B in a dialecte namespace B is not declared in).
 */
const source = /* xml */ `
	<Root ${ns}>
		<B ${id}="b" aB="b">
			<BB_1 ${id}="bb1" aBB_1="bb1">
				<BBB_1 aBBB_1="bbb1"><BBBB_1 aBBBB_1="bbbb1">text</BBBB_1></BBB_1>
			</BB_1>
		</B>
		<F aF="f">
			<FE_1 aFE_1="fe1">
				<FE_2 ${id}="fe2" aFE_1="fe2">
					<v:B xmlns:v="${VENDOR.uri}" ${id}="vb" />
					<v:CC_2 xmlns:v="${VENDOR.uri}" ${id}="vcc2" />
					<v:Y xmlns:v="${VENDOR.uri}" ${id}="vy" />
					<ext:B ${id}="eb" />
					<FZ_1 aFZ_1="z2" />
				</FE_2>
				<FZ_1 aFZ_1="z1" />
			</FE_1>
		</F>
	</Root>
`

const ref = {
	b: { tagName: 'B', id: 'b' },
	bb1: { tagName: 'BB_1', id: 'bb1' },
	vb: { tagName: 'B', id: 'vb' },
	vcc2: { tagName: 'CC_2', id: 'vcc2' },
	vy: { tagName: 'Y', id: 'vy' },
	eb: { tagName: 'B', id: 'eb' },
	x: { tagName: 'X', id: 'n' },
	z: { tagName: 'Z', id: 'z' },
} as const satisfies Record<string, AnyRef>

const NEW_BB_1: AnyAddChildParams = { id: 'n', tagName: 'BB_1', attributes: { aBB_1: 'n' } }
const NEW_VENDOR_X: AnyAddChildParams = { id: 'n', tagName: 'X', namespace: VENDOR, attributes: [] }
const NEW_VENDOR_Z: AnyAddChildParams = { id: 'z', tagName: 'Z', namespace: VENDOR, attributes: [] }
const NEW_VENDOR_CCC_1: AnyAddChildParams = {
	id: 'n',
	tagName: 'CCC_1',
	namespace: VENDOR,
	attributes: [],
}
const NEW_EXT_B: AnyAddChildParams = { id: 'n', tagName: 'B', namespace: ext, attributes: [] }
const NEW_CCC_1: AnyAddChildParams = { id: 'n', tagName: 'CCC_1', attributes: { aCCC_1: 'n' } }
const NEW_BB_3: AnyAddChildParams = {
	id: 'n',
	tagName: 'BB_3',
	namespace: ext,
	attributes: [
		{ name: 'aBB_3', value: 'bb1', namespace: ext },
		{ name: 'bBB_3', value: '', namespace: ext },
	],
}

type Source = ActParams<TestDialecteConfig, BaseXmlTestCase>['source']
type Tx = Parameters<Parameters<Source['transaction']>[0]>[0]

type PlacementCase = BaseXmlTestCase & {
	/** The writes of the case, inside one transaction. */
	write: (tx: Tx) => Promise<unknown>
	/** The refusal key the transaction ends with; none when it commits. */
	expectedRefusal?: string
}

/** An XPath step to a vendor element of the local name. */
function vendor(local: string): string {
	return `*[local-name()="${local}" and namespace-uri()="${VENDOR.uri}"]`
}

describe('placement - a vendor homonym of a known parent holds no known tag, as an unknown vendor element', () => {
	const testCases: TestCases<PlacementCase> = {
		'bb1 (BB_1) moved from B under vb, a vendor v:B → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.move(ref.bb1, { parent: ref.vb }),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			expectedQueries: ['//default:B/default:BB_1[@aBB_1="bb1"]'],
			unexpectedQueries: [`//${vendor('B')}/*`],
		},
		'BB_1 added under vb, a vendor v:B → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vb, NEW_BB_1),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			unexpectedQueries: [`//${vendor('B')}/*`],
		},
		'BB_1 added under eb, an ext:B (B is declared in the default namespace only) → INVALID_PARENT_CHILD':
			{
				sourceXml: source,
				write: (tx) => tx.any.addChild(ref.eb, NEW_BB_1),
				expectedRefusal: 'INVALID_PARENT_CHILD',
				unexpectedQueries: ['//ext:B/*'],
			},
		'a vendor v:X added under vcc2, a vendor v:CC_2 (CC_2 opens with ##other) → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vcc2, NEW_VENDOR_X),
			expectedQueries: [`//${vendor('CC_2')}/${vendor('X')}`],
		},
		'a vendor v:X added under vb, a vendor v:B → added, as under an unknown v:Y': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vb, NEW_VENDOR_X),
			expectedQueries: [`//${vendor('B')}/${vendor('X')}`],
		},
		'a vendor v:X added under vy, a vendor v:Y the definition does not know → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vy, NEW_VENDOR_X),
			expectedQueries: [`//${vendor('Y')}/${vendor('X')}`],
		},
		'a vendor v:X added under eb, an ext:B (B is declared in the default namespace only) → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.eb, NEW_VENDOR_X),
			expectedQueries: [`//ext:B/${vendor('X')}`],
		},
		'a vendor v:Z added under the v:X just added under vy → added, two deep': {
			sourceXml: source,
			write: async (tx) => {
				await tx.any.addChild(ref.vy, NEW_VENDOR_X)
				await tx.any.addChild(ref.x, NEW_VENDOR_Z)
			},
			expectedQueries: [`//${vendor('Y')}/${vendor('X')}/${vendor('Z')}`],
		},
		'a v:CCC_1, a vendor homonym of a known tag, added under vy → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vy, NEW_VENDOR_CCC_1),
			expectedQueries: [`//${vendor('Y')}/${vendor('CCC_1')}`],
		},
		'an ext:B (B is declared in the default namespace only) added under vy → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vy, NEW_EXT_B),
			expectedQueries: [`//${vendor('Y')}/ext:B`],
		},
		'CCC_1, a known tag in its namespace, added under vy → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vy, NEW_CCC_1),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			unexpectedQueries: [`//${vendor('Y')}/*`],
		},
		'ext:BB_3, a known tag in its namespace, added under vy → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.vy, NEW_BB_3),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			unexpectedQueries: [`//${vendor('Y')}/*`],
		},
		'a vendor v:X ensured under vy, none there → created': {
			sourceXml: source,
			write: (tx) => tx.any.ensureChild(ref.vy, NEW_VENDOR_X),
			expectedQueries: [`//${vendor('Y')}/${vendor('X')}`],
		},
		'CCC_1 ensured under vy, none there → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.ensureChild(ref.vy, NEW_CCC_1),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			unexpectedQueries: [`//${vendor('Y')}/*`],
		},
		'vb, a vendor v:B, moved from FE_2 under vy → moved': {
			sourceXml: source,
			write: (tx) => tx.any.move(ref.vb, { parent: ref.vy }),
			expectedQueries: [`//${vendor('Y')}/${vendor('B')}`],
			unexpectedQueries: [`//default:FE_2/${vendor('B')}`],
		},
		'v:X then v:Z added under vy, v:Z moved before v:X → reordered': {
			sourceXml: source,
			write: async (tx) => {
				await tx.any.addChild(ref.vy, NEW_VENDOR_X)
				await tx.any.addChild(ref.vy, NEW_VENDOR_Z)
				await tx.any.move(ref.z, { parent: ref.vy, before: ref.x })
			},
			expectedQueries: [`//${vendor('Y')}/${vendor('Z')}[following-sibling::${vendor('X')}]`],
			unexpectedQueries: [`//${vendor('Y')}/${vendor('X')}[following-sibling::${vendor('Z')}]`],
		},
		'bb1 (BB_1) moved from B under vy → INVALID_PARENT_CHILD': {
			sourceXml: source,
			write: (tx) => tx.any.move(ref.bb1, { parent: ref.vy }),
			expectedRefusal: 'INVALID_PARENT_CHILD',
			expectedQueries: ['//default:B/default:BB_1[@aBB_1="bb1"]'],
			unexpectedQueries: [`//${vendor('Y')}/*`],
		},
		'ext:BB_3 added under the real B → added': {
			sourceXml: source,
			write: (tx) => tx.any.addChild(ref.b, NEW_BB_3),
			expectedQueries: ['//default:B/ext:BB_3[@ext:aBB_3="bb1"]'],
		},
	}

	runTestCases.withExport<PlacementCase>({ testCases, act: writeInOneTransaction })
})

/** The definition getDefinition answers for a record. */
type DefinitionCase = BaseXmlTestCase & { target: AnyRef; expectedTag: string | undefined }

describe('query.getDefinition - a vendor homonym has no definition', () => {
	const testCases: TestCases<DefinitionCase> = {
		'vb, a vendor v:B → undefined': { sourceXml: source, target: ref.vb, expectedTag: undefined },
		'b, the real B → B': { sourceXml: source, target: ref.b, expectedTag: 'B' },
	}

	runTestCases.withoutExport<DefinitionCase>({ testCases, act: readDefinition })
})

/** Runs the case's writes in one transaction and checks the refusal key it ends with, if any. */
async function writeInOneTransaction({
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
				return toDialecteError(error)?.key ?? error
			},
		)

	expect(outcome).toBe(testCase.expectedRefusal)
	return {}
}

/** Reads the target's definition through the document's query. */
async function readDefinition({
	source,
	testCase,
}: ActParams<TestDialecteConfig, DefinitionCase>): Promise<void> {
	const definition = await source.query.getDefinition(testCase.target as never)
	expect(definition?.tag).toBe(testCase.expectedTag)
}
