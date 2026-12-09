### Changed

- **Breaking** - the test dialecte that `@dialecte/core/test` exports is regenerated on `@dialecte/create` 0.3.0, which types an attribute closed when its schema closes the value set: `bA` of `A` is `'x' | 'y' | 'z'`, so a write naming another value does not compile. Migration: write one of the three values. A value in a document outside the enumeration is still read as it is stored.
- `FilterAttributes` keeps accepting any string for an attribute whose type is closed: a filter looks for a value, it does not write one, and a document may hold a value outside the enumeration.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 21 (0.20.0: 20): the shared shape gained `FilterAttributes`' open values, so a copy of the library at another version finds no storage kind (`PROJECT_STORAGE_NOT_REGISTERED`). The stored data is not affected. Migration: load one version of core per page.
