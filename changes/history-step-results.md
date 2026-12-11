### Added

- Stores can return history availability and its document version in one atomic read.

### Changed

- **Breaking** - `Project.undo` and `Project.redo` return the applied history step and its changed record references, or `false` when no step was applied, instead of `void`. Callbacks typed to return `Promise<void>` must discard the result.
- **Breaking** for library copies: the storage registry and SQLite engine and hub protocols changed. Align core versions across packages, open views and workers; stored data is unchanged.

### Fixed

- Document subscribers are notified of a resync even when its history read fails.
- Failed overlapping history reads no longer suppress document-change notifications or overwrite newer availability.
