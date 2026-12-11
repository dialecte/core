### Added

- `Query.kind` and `Transaction.kind`: a public readonly `'query' | 'transaction'`, so code from any copy of core can tell them apart without `instanceof`. `prepared.query` is the transaction, so its kind is `'transaction'`.

### Changed

- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 22 (0.21.1: 21): the shared shape gained `Query.kind`, so a copy of the library at another version finds no storage kind (`PROJECT_STORAGE_NOT_REGISTERED`). The stored data is not affected. Migration: load one version of core per page.
