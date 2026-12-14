### Changed

- **Breaking** for code that builds a `Query` itself: the constructor takes one object (`QueryParams`: `store`, `dialecteConfig`, `documentId`, and optional `perf` and `reads`), where it took four arguments. `QueryParams` and `QueryReads` are exported. `reads` says how the query's verbs get a read scope; omitted, it opens none, as a query built by hand did before. A `reads` of kind `scoped` carries a read scope the caller then owns.
- **Breaking** for a document subclass: `createQuery` and `createTransaction` are removed. The Document builds every query and transaction it hands out; add verbs as an extension module instead of a subclass.
- **Breaking**: a call that opens a read scope runs on a new query of the same document, every module bound to it, no longer on an object derived from `doc.query`. A property set on `doc.query` by hand is not seen inside the call, and the query a module verb receives does not have `doc.query` as its prototype.
- `reads` and `readScoped` are now names a module key may not take (`EXTENSION_NAME_RESERVED`).
- `bindExtensions` no longer opens a read scope: a module bound with it runs each of its reads in its own scope, until it is removed. Modules registered on the project, or added with `doc.extend`, still share one scope per call.
- The version of what copies of the library share through the registry of storage kinds moves from 23 to 24 (the query shape is part of that shared contract): a copy built before this release finds no storage kind registered by a copy built after it.
