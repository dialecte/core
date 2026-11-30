import { copyOf, storeRefusingCommits } from './progress-unwind.fixtures'
import { CLONE_FAILURE, SOURCE_XML, THROW_AT_AA_1 } from './progress-unwind.fixtures.constants'

import { describe, expect, it } from 'vitest'

import { createTestProject } from '@/test'

import type { DocumentProgress } from './progress.types'

describe('progress after a prepare', () => {
	it('a prepare body that throws with plans open -> progress null, the error thrown', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document

		await expect(
			document.prepare(async (tx) => {
				tx.progress.plan({ steps: 3, label: 'Preparing' })
				tx.progress.nextStep()
				tx.progress.plan({ steps: 2, label: 'Inner' })
				throw new Error('prepare failed')
			}),
		).rejects.toThrow('prepare failed')

		expect(document.state.progress).toBeNull()
	})

	it('a prepare body that throws after a successful deepClone -> progress null', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [a] = await document.query.getRecordsByTagName('A')

		await expect(
			document.prepare(async (tx) => {
				tx.progress.plan({ steps: 2, label: 'Preparing' })
				const tree = await tx.getTree(a)
				if (!tree) throw new Error('tree required')
				await tx.deepClone(root, tree)
				throw new Error('after the clone')
			}),
		).rejects.toThrow('after the clone')

		expect(document.state.progress).toBeNull()
	})

	it('a prepare body whose deepClone throws, uncaught -> progress null, the clone error thrown', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML, hooks: THROW_AT_AA_1 })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [a] = await document.query.getRecordsByTagName('A')

		await expect(
			document.prepare(async (tx) => {
				const tree = await tx.getTree(a)
				if (!tree) throw new Error('tree required')
				await tx.deepClone(root, tree)
			}),
		).rejects.toThrow(CLONE_FAILURE)

		expect(document.state.progress).toBeNull()
	})

	it('a prepared commit after a body that left its plan open -> progress null after the commit', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')

		const prepared = await document.prepare(async (tx) => {
			tx.progress.plan({ steps: 1, label: 'Preparing' })
			await tx.addChild(root, { tagName: 'A', attributes: { aA: 'added' } })
		})
		await expect(prepared.commit()).resolves.toBeUndefined()

		expect(document.state.progress).toBeNull()
	})

	it('a prepared commit whose store write throws, after a body that left its plan open -> progress null, the store error thrown', async () => {
		const { source } = await createTestProject({
			sourceXml: SOURCE_XML,
			storage: {
				type: 'custom',
				store: storeRefusingCommits({ failure: new Error('store refused') }),
			},
		})
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')

		const prepared = await document.prepare(async (tx) => {
			tx.progress.plan({ steps: 1, label: 'Preparing' })
			await tx.addChild(root, { tagName: 'A', attributes: { aA: 'added' } })
		})
		await expect(prepared.commit()).rejects.toThrow('store refused')

		expect(document.state.progress).toBeNull()
	})

	it('a prepare discarded after a body that left its plan open -> progress null', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')

		const prepared = await document.prepare(async (tx) => {
			tx.progress.plan({ steps: 1, label: 'Preparing' })
			await tx.addChild(root, { tagName: 'A', attributes: { aA: 'added' } })
		})
		prepared.discard()

		expect(document.state.progress).toBeNull()
	})

	it('a prepare discarded while another transaction runs -> that transaction keeps its progress', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const prepared = await document.prepare(async (tx) => {
			tx.progress.plan({ steps: 1, label: 'Preparing' })
			await tx.addChild(root, { tagName: 'A', attributes: { aA: 'added' } })
		})
		let afterDiscard: DocumentProgress = null

		await document.transaction(async (tx) => {
			tx.progress.plan({ steps: 2, label: 'Running' })
			prepared.discard()
			afterDiscard = copyOf(document.state.progress)
		})

		expect(afterDiscard).toEqual({
			current: 0,
			total: 2,
			label: 'Running',
			step: null,
			fraction: 0,
		})
	})
})

describe('an extension op closing its own plan in a finally, a nested deepClone throwing inside it', () => {
	it('the error caught inside the body -> the prepare resolves, progress null', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML, hooks: THROW_AT_AA_1 })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [parent] = await document.query.getRecordsByTagName('A')
		let caught: unknown

		const prepared = await document.prepare(async (tx) => {
			tx.progress.plan({ steps: 2, label: 'Applying' })
			try {
				tx.progress.nextStep('Cloning')
				const tree = await tx.getTree(parent)
				if (!tree) throw new Error('tree required')
				await tx.deepClone(root, tree).catch((error: unknown) => {
					caught = error
				})
			} finally {
				tx.progress.endPlan()
			}
		})

		expect(caught).toBeInstanceOf(Error)
		expect(document.state.progress).toBeNull()
		prepared.discard()
	})

	it('the error not caught -> the prepare throws the clone error, progress null', async () => {
		const { source } = await createTestProject({ sourceXml: SOURCE_XML, hooks: THROW_AT_AA_1 })
		const document = source.document
		const [root] = await document.query.getRecordsByTagName('Root')
		const [parent] = await document.query.getRecordsByTagName('A')

		await expect(
			document.prepare(async (tx) => {
				tx.progress.plan({ steps: 2, label: 'Applying' })
				try {
					tx.progress.nextStep('Cloning')
					const tree = await tx.getTree(parent)
					if (!tree) throw new Error('tree required')
					await tx.deepClone(root, tree)
				} finally {
					tx.progress.endPlan()
				}
			}),
		).rejects.toThrow(CLONE_FAILURE)

		expect(document.state.progress).toBeNull()
	})
})
