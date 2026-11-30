/** Type-only brand, module-local (no runtime binding): a key is built by `defineHookReport` only. */
declare const hookReportBrand: unique symbol

/**
 * One report a hook can hand back to the caller of `prepare`, typed by its value. A dialecte builds it once, as a
 * constant, with `defineHookReport`. Reports are found by the key object: two keys sharing a name never collide.
 * Pass the key object itself; never copy or spread it (a copy is another key).
 */
export type HookReportKey<GenericReport> = {
	/** For errors and debugging; the key object, not the name, identifies the report. */
	readonly name: string
	/** Type only, never set: required and invariant, so a key of one type is no key of another. */
	readonly [hookReportBrand]: (value: GenericReport) => GenericReport
}

/**
 * Any key, as the reports hold it: every `HookReportKey<T>` is one (the invariant brand makes a `HookReportKey<T>` no
 * `HookReportKey<unknown>`), so the reports take every typed key without a cast.
 */
export type AnyHookReportKey = { readonly name: string }

/**
 * Hand one report back to the caller of `prepare`: at most once per key, while the hook runs. Given to the hook only
 * when the caller asked for reports (`prepare(fn, { reports: true })`).
 */
export type ReportToCaller = <GenericReport>(params: {
	key: HookReportKey<GenericReport>
	value: NoInfer<GenericReport>
}) => void

/** The reports the hooks handed back, by key. Plain data: kept after the commit and after a discard. */
export type HookReports = ReadonlyMap<AnyHookReportKey, unknown>
