import { stageOperations } from '../stage-operations'

import { throwDialecteError } from '@/errors'

import type { Context, Query } from '@/document'
import type {
	AnyDialecteConfig,
	AnyHookReportKey,
	HookReports,
	HookReportKey,
	TransactionHooks,
} from '@/types'

/**
 * Stage what the `beforeCommit` hook returns for the operations staged so far. With `reporting`, the hook is handed a
 * `reportToCaller` and what it reports is returned (each key once, only while it runs); without, it is handed none and
 * no reports come back.
 */
export async function stageBeforeCommit<GenericConfig extends AnyDialecteConfig>(params: {
	hooks: TransactionHooks<GenericConfig> | undefined
	context: Context<GenericConfig>
	query: Query<GenericConfig>
	reporting: boolean
}): Promise<HookReports> {
	const { hooks, context, query, reporting } = params
	const reports = new Map<AnyHookReportKey, unknown>()
	if (!hooks?.beforeCommit) return reports
	let open = true
	function reportToCaller<GenericReport>(params: {
		key: HookReportKey<GenericReport>
		value: GenericReport
	}): void {
		const { key, value } = params
		if (!open) {
			throwDialecteError('ASSERTION_FAILED', {
				detail: `beforeCommit reported "${key.name}" after it settled`,
			})
		}
		if (reports.has(key)) {
			throwDialecteError('ASSERTION_FAILED', {
				detail: `beforeCommit reported "${key.name}" twice`,
			})
		}
		reports.set(key, value)
	}
	try {
		const operations = await hooks.beforeCommit({
			operations: context.stagedOperations.log,
			query,
			...(reporting ? { reportToCaller } : {}),
		})
		stageOperations({ context, operations })
	} finally {
		// a report after the hook settled would reach nobody: refused
		open = false
	}
	return reports
}
