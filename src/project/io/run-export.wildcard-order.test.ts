import { runExport } from './run-export'

import { describe, expect } from 'vitest'

import { DIALECTE_TEST_NAMESPACES, runTestCases, TEST_DIALECTE_CONFIG } from '@/test'

import type { StoreRuntime } from './store-runtime.types'
import type { ExportFileOptions, ExportSource } from '@/store/store.types'
import type { BaseTestCase } from '@/test'
import type { AnyRawRecord } from '@/types'

const RUNTIME: StoreRuntime = {
	configs: { default: TEST_DIALECTE_CONFIG },
	defaultConfigKey: 'default',
}
const DOCUMENT_ID = 'document-1'
const VENDOR = { prefix: 'v', uri: 'http://vendor.example/elements' }

/** A store's reads over a list of records, keeping the size of every `getMany`. */
function countingSource(params: { records: AnyRawRecord[] }): ExportSource & { sizes: number[] } {
	const byId = new Map(params.records.map((record) => [record.id, record]))
	const sizes: number[] = []
	return {
		sizes,
		getDocument: async function getDocument() {
			return {
				id: DOCUMENT_ID,
				name: 'project',
				extension: '.xml',
				configKey: 'default',
				createdAt: 0,
				status: 'ready',
			}
		},
		count: async function count() {
			return byId.size
		},
		getByTagNameInDocument: async function getByTagNameInDocument(tagName) {
			return [...byId.values()].filter((record) => record.tagName === tagName)
		},
		getMany: async function getMany(ids) {
			sizes.push(ids.length)
			return ids.map((id) => byId.get(id))
		},
		getExportVersion: async function getExportVersion() {
			return 0
		},
	}
}

function record(
	overrides: Partial<AnyRawRecord> & Pick<AnyRawRecord, 'id' | 'tagName'>,
): AnyRawRecord {
	return {
		namespace: DIALECTE_TEST_NAMESPACES.default,
		value: '',
		attributes: [],
		parent: null,
		children: [],
		...overrides,
	}
}

/** A root holding C, its CC_2 holding a CCC_1, then a vendor X and a vendor CCC_2 that only its leading wildcard admits. */
const VENDOR_WILDCARD_TREE: AnyRawRecord[] = [
	record({ id: 'root', tagName: 'Root', children: [{ id: 'c', tagName: 'C' }] }),
	record({
		id: 'c',
		tagName: 'C',
		parent: { id: 'root', tagName: 'Root' },
		attributes: [{ name: 'aC', value: 'x' }],
		children: [{ id: 'cc2', tagName: 'CC_2' }],
	}),
	record({
		id: 'cc2',
		tagName: 'CC_2',
		parent: { id: 'c', tagName: 'C' },
		attributes: [{ name: 'aCC_2', value: 'x' }],
		children: [
			{ id: 'ccc1', tagName: 'CCC_1' },
			{ id: 'x', tagName: 'X' },
			{ id: 'vccc2', tagName: 'CCC_2' },
		],
	}),
	record({
		id: 'ccc1',
		tagName: 'CCC_1',
		parent: { id: 'cc2', tagName: 'CC_2' },
		attributes: [{ name: 'aCCC_1', value: 'x' }],
	}),
	record({ id: 'x', tagName: 'X', namespace: VENDOR, parent: { id: 'cc2', tagName: 'CC_2' } }),
	record({
		id: 'vccc2',
		tagName: 'CCC_2',
		namespace: VENDOR,
		parent: { id: 'cc2', tagName: 'CC_2' },
	}),
]

describe('runExport - undeclared content at the wildcard that admits its namespace', () => {
	type TestCase = BaseTestCase & { options?: ExportFileOptions; expectedReads: number[] }

	const testCases: Record<string, TestCase> = {
		'a vendor child and a vendor homonym under the leading wildcard -> written first, one read per parent, none for a leaf':
			{
				expectedReads: [1, 1, 3],
			},
		'the same parent exactly at the batch size -> one read for its children, no slice pass': {
			options: { batchSize: 3 },
			expectedReads: [1, 1, 3],
		},
		'the same parent over the batch size -> the same order, its children read once more by slice': {
			options: { batchSize: 2 },
			expectedReads: [1, 1, 2, 1, 2, 1],
		},
	}

	runTestCases.generic(testCases, async (testCase) => {
		const source = countingSource({ records: VENDOR_WILDCARD_TREE })
		const result = await runExport({
			source,
			runtime: RUNTIME,
			documentId: DOCUMENT_ID,
			options: testCase.options,
		})
		const written = await result.file.text()
		const at = ['<v:X/>', '<v:CCC_2/>', '<CCC_1 '].map((tag) => written.indexOf(tag))
		expect({ at, reads: source.sizes }).toEqual({
			at: [...at].sort((left, right) => left - right).filter((index) => index !== -1),
			reads: testCase.expectedReads,
		})
	})
})
