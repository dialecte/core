### Added

- `document.prepare(fn, { reports: true })` hands the `beforeCommit` hook a `reportToCaller`: what the hook reports is on `prepared.reports`, read with `readHookReport({ reports, key })` for a key the dialecte builds with `defineHookReport`. A preview reads what the commit's hook computed without running it a second time; `prepared.commit()` does not run the hook again, so it commits exactly what the reports describe. A plain `prepare` and every `transaction` hand the hook nothing.

### Changed

- Storage kinds version 19 (`TransactionHooks.beforeCommit` gained `reportToCaller`): a copy of another core version in the same page finds no storage kind (`PROJECT_STORAGE_NOT_REGISTERED`). Upgrade every package that pins core together.
