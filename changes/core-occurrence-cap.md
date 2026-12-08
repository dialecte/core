### Changed

- **Breaking** - `tx.addChild`, `tx.any.addChild`, `tx.ensureChild` and `tx.any.ensureChild` (when they create) refuse a declared child past its `maxOccurs` under its parent (`MAX_OCCURRENCES_REACHED`, detail `<parent> may hold at most <max> <tag> and already holds <n>`), before anything is staged: a caller that catches the refusal and lets the transaction commit writes nothing. The count is the parent's children of that tag in its namespace, staged ones included; wildcard content is never capped or counted. `tx.move` refuses with the same detail, which replaces its former `<parent> already holds <n> <tag>, the most it may`. `tx.deepClone` and import copy stored records as they are, uncapped.
- Migration: write a document within its definition's `maxOccurs` (delete a child before adding its replacement, or add under another parent that admits it).

### Fixed

- `tx.move` no longer caps or counts wildcard content by a declared child's local name: a vendor element moves under a parent whose declared children of that name are at their max, and vendor homonyms no longer count against a declared child moved in.
