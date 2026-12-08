import { describe, expect } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import { XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE, runTestCases } from '@/test'

import type { Document } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'

const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}`
const customId = CUSTOM_RECORD_ID_ATTRIBUTE

describe('records moved per store read', () => {
	type RecordsMoved = {
		get: number
		getMany: number
		getByTagName: number
		getByDocumentId: number
	}
	type TestCase = BaseXmlTestCase & {
		/**
		 * The read under test, on the source document: its query, or a transaction. A case that stages
		 * writes first resets the tally after them, so only the reads are counted.
		 */
		read: (source: Document<TestDialecteConfig>) => Promise<unknown>
		expected: RecordsMoved
	}

	// nine records: Root; its three children A, b1 and c1; under A, p1 (holding a1 and a1's child aa1) and p2 (holding
	// a2). a1 and a2 are the two AAA_2, one under each parent, so p1 has room for a third.
	const sourceXml = /* xml */ `
		<Root ${customId}="root" ${ns}>
			<A ${customId}="a" aA="v">
				<AA_1 ${customId}="p1" aAA_1="v">
					<AAA_2 ${customId}="a1" aAAA_2="v">
						<AAAA_1 ${customId}="aa1" aAAAA_1="v" />
					</AAA_2>
				</AA_1>
				<AA_2 ${customId}="p2" aAA_2="1">
					<AAA_2 ${customId}="a2" aAAA_2="v" />
				</AA_2>
			</A>
			<B ${customId}="b1" aB="v" />
			<C ${customId}="c1" aC="v" />
		</Root>
	`
	const none: RecordsMoved = { get: 0, getMany: 0, getByTagName: 0, getByDocumentId: 0 }

	const testCases: TestCases<TestCase> = {
		'getRecord of a stored id → one record moved by get': {
			sourceXml,
			read: (source) => source.query.getRecord({ tagName: 'AAA_2', id: 'a1' }),
			expected: { ...none, get: 1 },
		},
		'getRecord of an id the store does not hold → nothing moved': {
			sourceXml,
			read: (source) => source.query.getRecord({ tagName: 'AAA_2', id: 'missing' }),
			expected: none,
		},
		'getRecords of three ids, one missing → the two found moved by getMany': {
			sourceXml,
			read: (source) =>
				source.query.getRecords([
					{ tagName: 'AAA_2', id: 'a1' },
					{ tagName: 'AAA_2', id: 'missing' },
					{ tagName: 'AAA_2', id: 'a2' },
				]),
			expected: { ...none, getMany: 2 },
		},
		'getRecordsByTagName → every record of the tag moved by getByTagName': {
			sourceXml,
			read: (source) => source.query.getRecordsByTagName('AAA_2'),
			expected: { ...none, getByTagName: 2 },
		},
		'getRecord of a ref without id → its one record moved by getByTagName': {
			sourceXml,
			// a ref without id names a singleton: A, the one record of its tag Root may hold
			read: (source) => source.query.getRecord({ tagName: 'A' }),
			expected: { ...none, getByTagName: 1 },
		},
		'a whole-document getTree → every record of the document moved by getByDocumentId': {
			sourceXml,
			read: (source) => source.query.getTree({ tagName: 'Root', id: 'root' }),
			// the nine records of the document
			expected: { ...none, getByDocumentId: 9 },
		},
		'a getTree of depth 1 → the root by get, its three children by getMany': {
			sourceXml,
			read: (source) => source.query.getTree({ tagName: 'Root', id: 'root' }, { depth: 1 }),
			expected: { ...none, get: 1, getMany: 3 },
		},
		'a transaction staging a third AAA_2, reading a1 twice then the tag → a1 once by get (then cached), the two stored AAA_2 by getByTagName':
			{
				sourceXml,
				read: (source) =>
					source.transaction(async function readAfterStaging(tx) {
						await tx.addChild(
							{ tagName: 'AA_1', id: 'p1' },
							{ tagName: 'AAA_2', attributes: { aAAA_2: 'v' } },
						)
						source.perf.reset()
						await tx.getRecord({ tagName: 'AAA_2', id: 'a1' })
						await tx.getRecord({ tagName: 'AAA_2', id: 'a1' })
						await tx.getRecordsByTagName('AAA_2')
					}),
				expected: { ...none, getByTagName: 2, get: 1 },
			},
	}

	async function act({ source, testCase }: ActParams<TestDialecteConfig, TestCase>): Promise<void> {
		source.perf.reset()
		await testCase.read(source)
		const report = source.perf.report()
		expect({
			get: report['core::store::records.get']?.count ?? 0,
			getMany: report['core::store::records.getMany']?.count ?? 0,
			getByTagName: report['core::store::records.getByTagName']?.count ?? 0,
			getByDocumentId: report['core::store::records.getByDocumentId']?.count ?? 0,
		}).toEqual(testCase.expected)
	}

	runTestCases.withoutExport({ testCases, act, dev: { perf: true } })
})
