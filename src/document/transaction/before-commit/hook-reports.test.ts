import { describe, expect, expectTypeOf, it } from 'vitest'

import { toDialecteError } from '@/errors'
import { CUSTOM_RECORD_ID_ATTRIBUTE, defineHookReport, readHookReport } from '@/helpers'
import { XMLNS_DEFAULT_NAMESPACE, XMLNS_DEV_NAMESPACE, runTestCases } from '@/test'

import type { Document } from '@/document'
import type { ActParams, BaseXmlTestCase, TestCases, TestDialecteConfig } from '@/test'
import type { DialecteHooks, HookReportKey, HookReports, ReportToCaller } from '@/types'

const ns = `${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE}`
const customId = CUSTOM_RECORD_ID_ATTRIBUTE

const sourceXml = /* xml */ `
	<Root ${ns} ${customId}="root">
		<A ${customId}="a1" aA="kept" />
	</Root>
`

const parent = { tagName: 'A', id: 'a1' } as const

/** The operations the hook was given, counted. */
type Staged = { staged: number }

const STAGED = defineHookReport<Staged>({ name: 'staged' })
const SAME_NAME = defineHookReport<string>({ name: 'staged' })
const NEVER_REPORTED = defineHookReport<number>({ name: 'never' })

type BeforeCommit = NonNullable<DialecteHooks<TestDialecteConfig>['beforeCommit']>
type Source = ActParams<TestDialecteConfig, BaseXmlTestCase>['source']

/** What one case saw: what it read and what the hook was given. */
type Seen = Record<string, unknown>

type TestCase = BaseXmlTestCase & {
	/** The beforeCommit the case runs under; none when absent. */
	hook?: BeforeCommit
	/** The writes and reads of the case: what it saw. */
	run: (params: { source: Source; calls: HookCall[] }) => Promise<Seen>
	expected: Seen
}

/** One call of the hook: whether it was handed `reportToCaller`. */
type HookCall = { handed: boolean; reportToCaller?: ReportToCaller }

let currentHook: BeforeCommit | undefined
const calls: HookCall[] = []

const hooks: DialecteHooks<TestDialecteConfig> = {
	beforeCommit: async (params) => {
		calls.push({
			handed: params.reportToCaller !== undefined,
			reportToCaller: params.reportToCaller,
		})
		return currentHook ? currentHook(params) : []
	},
}

/** Reports the number of operations staged before the hook. */
async function reportStaged({
	operations,
	reportToCaller,
}: Parameters<BeforeCommit>[0]): ReturnType<BeforeCommit> {
	reportToCaller?.({ key: STAGED, value: { staged: operations.length } })
	return []
}

/** Adds one AA_2 under A: two operations staged (the child created, its parent updated). */
async function addOne(
	tx: Parameters<Parameters<Document<TestDialecteConfig>['prepare']>[0]>[0],
): Promise<void> {
	await tx.addChild(parent, { tagName: 'AA_2', attributes: { aAA_2: 'new' } })
}

/** The error key a promise rejects with, or `undefined` when it resolves. */
async function rejectedKey(params: { pending: Promise<unknown> }): Promise<string | undefined> {
	return params.pending.then(
		() => undefined,
		(error: unknown) => toDialecteError(error)?.key,
	)
}

/** The key and detail a promise rejects with, or `undefined` when it resolves. */
async function rejected(params: {
	pending: Promise<unknown>
}): Promise<{ key?: string; detail?: string } | undefined> {
	return params.pending.then(
		() => undefined,
		(error: unknown) => {
			const carried = toDialecteError(error)
			return { key: carried?.key, detail: carried?.detail }
		},
	)
}

/** The error key a report handed after the hook settled throws; `'accepted'` when none, `'not handed'` without a channel. */
function lateReport(params: { reportToCaller: ReportToCaller | undefined }): string | undefined {
	try {
		params.reportToCaller?.({ key: NEVER_REPORTED, value: 1 })
		return params.reportToCaller ? 'accepted' : 'not handed'
	} catch (error) {
		return toDialecteError(error)?.key
	}
}

/** Whether the document takes a write after a refused prepare: no transaction left open. */
async function writesAgain(params: { source: Source }): Promise<string> {
	// the case's hook is done: the write runs with a hook that only passes
	currentHook = undefined
	await params.source.transaction(addOne)
	return 'written'
}

/** The value a hook reported under `key`. */
function read<GenericReport>(params: {
	reports: HookReports
	key: HookReportKey<GenericReport>
}): GenericReport | undefined {
	return readHookReport(params)
}

async function act({ source, testCase }: ActParams<TestDialecteConfig, TestCase>): Promise<void> {
	currentHook = testCase.hook
	calls.length = 0
	await expect(testCase.run({ source, calls })).resolves.toEqual(testCase.expected)
}

describe('hook reports — prepare hands back what beforeCommit reports', () => {
	const testCases: TestCases<TestCase> = {
		'prepare with reports, a hook reporting one key -> the value; the hook ran once, the commit runs it not again; still read after the commit':
			{
				sourceXml,
				hook: reportStaged,
				run: async ({ source, calls }) => {
					const prepared = await source.prepare(addOne, { reports: true })
					const before = read({ reports: prepared.reports, key: STAGED })
					await prepared.commit()
					return {
						before,
						after: read({ reports: prepared.reports, key: STAGED }),
						calls: calls.length,
					}
				},
				expected: { before: { staged: 2 }, after: { staged: 2 }, calls: 1 },
			},
		'prepare with reports, then discard -> the report still read': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				prepared.discard()
				return { after: read({ reports: prepared.reports, key: STAGED }) }
			},
			expected: { after: { staged: 2 } },
		},
		'prepare with reports, a commit not applied (store closed) -> the report unchanged, the hook not run again':
			{
				sourceXml,
				hook: reportStaged,
				run: async ({ source, calls }) => {
					const prepared = await source.prepare(addOne, { reports: true })
					source.close()
					const refused = await rejectedKey({ pending: prepared.commit() })
					return {
						refused,
						after: read({ reports: prepared.reports, key: STAGED }),
						calls: calls.length,
					}
				},
				expected: { refused: 'STORE_CLOSED', after: { staged: 2 }, calls: 1 },
			},
		'a plain prepare -> the hook gets no reportToCaller, no reports': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source, calls }) => {
				const prepared = await source.prepare(addOne)
				const size = prepared.reports.size
				prepared.discard()
				return { handed: calls.map((call) => call.handed), size }
			},
			expected: { handed: [false], size: 0 },
		},
		'a transaction -> the hook gets no reportToCaller': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source, calls }) => {
				await source.transaction(addOne)
				return { handed: calls.map((call) => call.handed) }
			},
			expected: { handed: [false] },
		},
		'prepare with reports, a hook reporting nothing -> empty reports': {
			sourceXml,
			hook: async () => [],
			run: async ({ source }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				const size = prepared.reports.size
				prepared.discard()
				return { size }
			},
			expected: { size: 0 },
		},
		'prepare with reports, a key never reported -> undefined': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				const never = read({ reports: prepared.reports, key: NEVER_REPORTED })
				prepared.discard()
				return { never }
			},
			expected: { never: undefined },
		},
		'prepare with reports, two keys sharing a name -> two reports, each by its key': {
			sourceXml,
			hook: async ({ operations, reportToCaller }) => {
				reportToCaller?.({ key: STAGED, value: { staged: operations.length } })
				reportToCaller?.({ key: SAME_NAME, value: 'second' })
				return []
			},
			run: async ({ source }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				prepared.discard()
				return {
					size: prepared.reports.size,
					first: read({ reports: prepared.reports, key: STAGED }),
					second: read({ reports: prepared.reports, key: SAME_NAME }),
				}
			},
			expected: { size: 2, first: { staged: 2 }, second: 'second' },
		},
	}

	runTestCases.withoutExport({ testCases, act, hooks })
})

describe('hook reports — what the channel refuses', () => {
	const testCases: TestCases<TestCase> = {
		'one key reported twice -> the prepare throws ASSERTION_FAILED': {
			sourceXml,
			hook: async ({ reportToCaller }) => {
				reportToCaller?.({ key: STAGED, value: { staged: 1 } })
				reportToCaller?.({ key: STAGED, value: { staged: 2 } })
				return []
			},
			run: async ({ source }) => ({
				refused: await rejectedKey({ pending: source.prepare(addOne, { reports: true }) }),
				progress: source.state.progress,
				next: await writesAgain({ source }),
			}),
			expected: { refused: 'ASSERTION_FAILED', progress: null, next: 'written' },
		},
		'a report after the hook settled -> ASSERTION_FAILED, the reports unchanged': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source, calls }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				const refused = lateReport({ reportToCaller: calls[0]?.reportToCaller })
				prepared.discard()
				return { refused, size: prepared.reports.size }
			},
			expected: { refused: 'ASSERTION_FAILED', size: 1 },
		},
		'a hook that reports, then throws -> the prepare throws that error, no progress left': {
			sourceXml,
			hook: async ({ reportToCaller }) => {
				reportToCaller?.({ key: STAGED, value: { staged: 1 } })
				throw new Error('refused by the hook')
			},
			run: async ({ source, calls }) => {
				const refused = await rejected({ pending: source.prepare(addOne, { reports: true }) })
				return {
					refused,
					late: lateReport({ reportToCaller: calls[0]?.reportToCaller }),
					progress: source.state.progress,
					next: await writesAgain({ source }),
				}
			},
			expected: {
				refused: { key: 'UNKNOWN', detail: 'refused by the hook' },
				late: 'ASSERTION_FAILED',
				progress: null,
				next: 'written',
			},
		},
		'the callback throws -> the hook never runs, no progress left': {
			sourceXml,
			hook: reportStaged,
			run: async ({ source, calls }) => {
				const refused = await rejected({
					pending: source.prepare(
						async function failing() {
							throw new Error('refused by the callback')
						},
						{ reports: true },
					),
				})
				return { refused, calls: calls.length, progress: source.state.progress }
			},
			expected: {
				refused: { key: 'UNKNOWN', detail: 'refused by the callback' },
				calls: 0,
				progress: null,
			},
		},
	}

	runTestCases.withoutExport({ testCases, act, hooks })
})

/** A report channel that keeps nothing: its type is what the type cases check. */
function reportNothing(): void {}

describe('hook reports — a dialecte with no beforeCommit', () => {
	const testCases: TestCases<TestCase> = {
		'prepare with reports, no beforeCommit -> empty reports': {
			sourceXml,
			run: async ({ source }) => {
				const prepared = await source.prepare(addOne, { reports: true })
				prepared.discard()
				return { size: prepared.reports.size }
			},
			expected: { size: 0 },
		},
	}

	runTestCases.withoutExport({ testCases, act, hooks: {} })
})

describe('hook reports — types', () => {
	it('a value not matching its key -> a type error', () => {
		const report: ReportToCaller = reportNothing
		// @ts-expect-error a Staged key takes no string
		report({ key: STAGED, value: 'two' })
		expect(report({ key: STAGED, value: { staged: 2 } })).toBeUndefined()
	})

	it('a bare { name } -> no key', () => {
		// @ts-expect-error a key is built by defineHookReport only
		const bare: HookReportKey<Staged> = { name: 'staged' }
		expect(bare.name).toBe('staged')
	})

	it('readHookReport with a typed key -> the key type, no cast', () => {
		// never called: its type is what the case checks
		function typed(reports: HookReports): ReturnType<typeof readHookReport<Staged>> {
			return readHookReport({ reports, key: STAGED })
		}
		expectTypeOf(typed).returns.toEqualTypeOf<Staged | undefined>()
	})
})
