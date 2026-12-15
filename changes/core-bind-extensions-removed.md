### Changed

- **Breaking**: `bindExtensions` is removed. To add modules to a Document you were handed, call `doc.extend(modules)`. To test one extension function, call it with `doc.query` or `tx` as its first argument.
- Modules added through `doc.extend` that name a method of a module of the same key are refused with `EXTENSION_METHOD_COLLISION`, where code that bound modules by hand let the added one win. Rename the verb to migrate.
- **Breaking** for code that builds a `Document` itself (only a Project did before): the constructor takes one object (`DocumentParams`: `store`, `config`, `documentId`, `project`, and optional `extensions` and `hooks`), where it took six arguments. `DocumentParams` and `ProjectWiring` are exported.
