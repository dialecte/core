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
const VENDOR = 'http://vendor.example/elements'

/** cc2 is a CC_2 whose ##other wildcard holds v (a vendor element V, a tag the definition does not know). */
const source = /* xml */ `
	<Root ${ns}>
		<C ${id}="c" aC="c">
			<CC_2 ${id}="cc2" aCC_2="cc2">
				<v:V xmlns:v="${VENDOR}" ${id}="v" />
				<CCC_1 ${id}="k" aCCC_1="k" />
			</CC_2>
		</C>
	</Root>
`

const vendorRef = { tagName: 'V', id: 'v' } as const satisfies AnyRef

/** A new ext BB_3 with the id `added`. */
const NEW_BB_3: AnyAddChildParams = {
	id: 'added',
	tagName: 'BB_3',
	namespace: ext,
	attributes: [{ name: 'aBB_3', value: 'n', namespace: ext }],
}

type VendorParentCase = BaseXmlTestCase & {
	/** The parent the BB_3 is added under. */
	parent: AnyRef
	/** The refusal the transaction ends with (its key and detail). */
	expectedRefusal: { key: string; detail: string }
}

describe('tx.addChild - a vendor element holds no known tag', () => {
	const testCases: TestCases<VendorParentCase> = {
		'BB_3 added under v, a vendor element inside the wildcard of cc2 → INVALID_PARENT_CHILD, nothing stored':
			{
				sourceXml: source,
				parent: vendorRef,
				expectedRefusal: { key: 'INVALID_PARENT_CHILD', detail: 'V may not hold BB_3' },
				unexpectedQueries: ['//*[local-name()="V"]/ext:BB_3'],
			},
	}

	runTestCases.withExport<VendorParentCase>({ testCases, act: addUnderParent })
})

/** Adds NEW_BB_3 under the case's parent in one transaction; the refusal it ends with and whether `added` is stored. */
async function addUnderParent({
	source,
	testCase,
}: ActParams<TestDialecteConfig, VendorParentCase>): Promise<Record<string, never>> {
	const outcome = await source
		.transaction(async function write(tx) {
			await tx.any.addChild(testCase.parent, NEW_BB_3)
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
	const added = stored.some(function isAdded(record) {
		return record.id === 'added'
	})

	expect({ outcome, added }).toEqual({ outcome: testCase.expectedRefusal, added: false })
	return {}
}
