import { createProgressReporter } from './create-progress-reporter'
import { copyOf, storeRefusingCommits } from './progress-unwind.fixtures'
import { CLONE_FAILURE, SOURCE_XML, THROW_AT_AA_1 } from './progress-unwind.fixtures.constants'

import { describe, expect, it } from 'vitest'

import { commitTransaction } from '@/document/transaction/commit/commit'
import { createTestProject, createTestRecord } from '@/test'

import type { DocumentProgress } from './progress.types'
import type { DocumentState } from '@/document/types'
import type { TestDialecteConfig } from '@/test'
import type { Operation } from '@/types'

describe('progress after a nested op throws', () => {
	describe('a deepClone that throws under open frames, caught by the body -> the bar shows what it showed before the clone', () => {
		type TestCase = { framesBefore: number }
		const testCases: Record<string, TestCase> = {
			'under 1 frame': { framesBefore: 1 },
			'under 2 frames': { framesBefore: 2 },
			'under 3 frames': { framesBefore: 3 },
		}
		for (const [description, { framesBefore }] of Object.entries(testCases)) {
			it(description, async () => {
				const { source } = await createTestProject({ sourceXml: SOURCE_XML, hooks: THROW_AT_AA_1 })
				const document = source.document
				const [root] = await document.query.getRecordsByTagName('Root')
				const [a] = await document.query.getRecordsByTagName('A')
				let before: DocumentProgress = null
				let after: DocumentProgress = null

				await document.transaction(async (tx) => {
					for (let level = 1; level <= framesBefore; level++) {
						tx.progress.plan({ steps: 2, label: `L${level}` })
						tx.progress.nextStep()
					}
					const tree = await tx.getTree(a)
					if (!tree) throw new Error('tree required')
					before = copyOf(document.state.progress)
					await expect(tx.deepClone(root, tree)).rejects.toThrow(CLONE_FAILURE)
					after = copyOf(document.state.progress)
					for (let level = 1; level <= framesBefore; level++) tx.progress.endPlan()
				})

				expect(after).toEqual(before)
				expect(document.state.progress).toBeNull()
			})
		}
	})

	it('a transaction body that throws after a successful deepClone -> progress null, the error thrown', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [a] = await document.query.getRecordsByTagName('A')

		await expect(
			document.transaction(async (tx) => {
				tx.progress.plan({ steps: 2, label: 'Working' })
				const tree = await tx.getTree(a)
				if (!tree) throw new Error('tree required')
				await tx.deepClone(root, tree)
				throw new Error('after the clone')
			}),
		).rejects.toThrow('after the clone')

		expect(document.state.progress).toBeNull()
	})

	it('successful nested ops -> the same progress values, in the same order, as before this fix', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [a] = await document.query.getRecordsByTagName('A')
		const seen: DocumentProgress[] = []
		let recording = false
		document.subscribe(() => {
			if (recording) seen.push(copyOf(document.state.progress))
		})

		await document.transaction(async (tx) => {
			recording = true
			tx.progress.plan({ steps: 2, label: 'Working' })
			tx.progress.nextStep('Cloning')
			const tree = await tx.getTree(a)
			if (!tree) throw new Error('tree required')
			await tx.deepClone(root, tree)
			tx.progress.nextStep('Cloning again')
			await tx.deepClone(root, tree)
			recording = false
		})

		expect(seen).toEqual([
			{ current: 0, total: 2, label: 'Working', step: null, fraction: 0 },
			{ current: 0, total: 2, label: 'Cloning', step: null, fraction: 0 },
			{ current: 0, total: 2, label: 'Cloning', step: { current: 0, total: 3 }, fraction: 0 },
			{ current: 0, total: 2, label: 'Cloning', step: { current: 0, total: 3 }, fraction: 0 },
			{
				current: 0,
				total: 2,
				label: 'Cloning',
				step: { current: 1, total: 3 },
				fraction: 1 / 3 / 2,
			},
			{
				current: 0,
				total: 2,
				label: 'Cloning',
				step: { current: 2, total: 3 },
				fraction: 2 / 3 / 2,
			},
			{ current: 0, total: 2, label: 'Cloning', step: null, fraction: 2 / 3 / 2 },
			{ current: 1, total: 2, label: 'Cloning again', step: null, fraction: 1 / 2 },
			{
				current: 1,
				total: 2,
				label: 'Cloning again',
				step: { current: 0, total: 3 },
				fraction: 1 / 2,
			},
			{
				current: 1,
				total: 2,
				label: 'Cloning again',
				step: { current: 0, total: 3 },
				fraction: 1 / 2,
			},
			{
				current: 1,
				total: 2,
				label: 'Cloning again',
				step: { current: 1, total: 3 },
				fraction: (1 + 1 / 3) / 2,
			},
			{
				current: 1,
				total: 2,
				label: 'Cloning again',
				step: { current: 2, total: 3 },
				fraction: (1 + 2 / 3) / 2,
			},
			{ current: 1, total: 2, label: 'Cloning again', step: null, fraction: (1 + 2 / 3) / 2 },
		])
		expect(document.state.progress).toBeNull()
	})
})

describe('progress after a commit throws', () => {
	it('a store that throws in the middle of the commit plan, under an open frame -> the commit frame popped, the open frame shown as before', async () => {
		const state: DocumentState = {
			loading: false,
			error: null,
			progress: null,
			history: [],
			lastUpdate: null,
		}
		const loadingAtEachEvent: boolean[] = []
		const progress = createProgressReporter(state, () => {
			loadingAtEachEvent.push(state.loading)
		})
		const failure = new Error('store failure')
		const store = storeRefusingCommits({ failure })
		const operations: Operation<TestDialecteConfig>[] = ['r1', 'r2'].map((id) => ({
			status: 'created',
			oldRecord: undefined,
			newRecord: createTestRecord({ record: { tagName: 'A', id } }),
		}))
		progress.plan({ steps: 2, label: 'Applying' })
		progress.nextStep()
		const before = copyOf(state.progress)

		await expect(
			commitTransaction({
				writeId: 'w-1',
				stagedOperations: operations,
				store,
				documentId: 'doc-1',
				documentState: state,
				progress,
			}),
		).rejects.toBe(failure)

		expect(state.progress).toEqual(before)
		// the cut that closes the commit plan is told after loading went false
		expect(loadingAtEachEvent.at(-1)).toBe(false)
	})
})
