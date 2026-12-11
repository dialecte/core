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
const DEFAULT = DIALECTE_TEST_NAMESPACES.default

/** A store's reads over a list of records, by id; a document that never moves. */
function recordSource(params: { records: AnyRawRecord[] }): ExportSource {
	const byId = new Map(params.records.map((record) => [record.id, record]))
	return {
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
			return ids.map((id) => byId.get(id))
		},
		getExportVersion: async function getExportVersion() {
			return 0
		},
	}
}

/**
 * Records, not a document: a store holding a dangling ref cannot be imported. A root holding C, its CC_2 (a leading
 * wildcard) referencing a CCC_1 and an X, the X with no record.
 */
const DANGLING_UNDER_WILDCARD: AnyRawRecord[] = [
	{
		id: 'root',
		tagName: 'Root',
		namespace: DEFAULT,
		value: '',
		attributes: [],
		parent: null,
		children: [{ id: 'c', tagName: 'C' }],
	},
	{
		id: 'c',
		tagName: 'C',
		namespace: DEFAULT,
		value: '',
		attributes: [{ name: 'aC', value: 'x' }],
		parent: { id: 'root', tagName: 'Root' },
		children: [{ id: 'cc2', tagName: 'CC_2' }],
	},
	{
		id: 'cc2',
		tagName: 'CC_2',
		namespace: DEFAULT,
		value: '',
		attributes: [{ name: 'aCC_2', value: 'x' }],
		parent: { id: 'c', tagName: 'C' },
		children: [
			{ id: 'ccc1', tagName: 'CCC_1' },
			{ id: 'x', tagName: 'X' },
			{ id: 'ccc1-b', tagName: 'CCC_1' },
		],
	},
	{
		id: 'ccc1',
		tagName: 'CCC_1',
		namespace: DEFAULT,
		value: '',
		attributes: [{ name: 'aCCC_1', value: 'x' }],
		parent: { id: 'cc2', tagName: 'CC_2' },
		children: [],
	},
	{
		id: 'ccc1-b',
		tagName: 'CCC_1',
		namespace: DEFAULT,
		value: '',
		attributes: [{ name: 'aCCC_1', value: 'y' }],
		parent: { id: 'cc2', tagName: 'CC_2' },
		children: [],
	},
]

describe('runExport - a wildcard parent missing a child record', () => {
	type RefusedCase = BaseTestCase & { options?: ExportFileOptions; expectedKey: string }

	const testCases: Record<string, RefusedCase> = {
		'its children read in one batch, nothing written meanwhile -> EXPORT_ORPHAN_CHILD_REF': {
			expectedKey: 'EXPORT_ORPHAN_CHILD_REF',
		},
		'its children read by slice, nothing written meanwhile -> EXPORT_ORPHAN_CHILD_REF': {
			options: { batchSize: 2 },
			expectedKey: 'EXPORT_ORPHAN_CHILD_REF',
		},
	}

	runTestCases.generic(testCases, async (testCase) => {
		const exported = runExport({
			source: recordSource({ records: DANGLING_UNDER_WILDCARD }),
			runtime: RUNTIME,
			documentId: DOCUMENT_ID,
			options: testCase.options,
		})
		await expect(exported).rejects.toMatchObject({ cause: { key: testCase.expectedKey } })
	})
})
