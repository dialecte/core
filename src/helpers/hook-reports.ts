import type { HookReportKey, HookReports } from '@/types'

/**
 * A key a hook reports under and a caller reads by, typed by the report's value. Build it once, as a constant of the
 * dialecte: the key object identifies the report, `name` only names it in errors.
 *
 * @intent declare a report a hook hands back to the caller of prepare
 */
export function defineHookReport<GenericReport>(params: {
	name: string
}): HookReportKey<GenericReport> {
	// the brand is type-only: a key is its name, kept as an object so its identity is the key
	return { name: params.name } as HookReportKey<GenericReport>
}

/**
 * What a hook reported under `key`, from the `reports` of a prepared transaction; `undefined` when it reported nothing
 * under it (or the prepare did not ask for reports).
 *
 * @intent read what a hook reported from a prepared transaction, read the report of beforeCommit in a preview
 */
export function readHookReport<GenericReport>(params: {
	reports: HookReports
	key: HookReportKey<GenericReport>
}): GenericReport | undefined {
	// the key typed the value when the hook reported it
	return params.reports.get(params.key) as GenericReport | undefined
}
