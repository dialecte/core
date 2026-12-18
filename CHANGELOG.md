# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.24.0] - 2026-12-18

### Added

- Stores can return history availability and its document version in one atomic read.

### Changed

- **Breaking** - `Project.undo` and `Project.redo` return the applied history step and its changed record references, or `false` when no step was applied, instead of `void`. Callbacks typed to return `Promise<void>` must discard the result.
- **Breaking** for library copies: the storage registry and SQLite engine and hub protocols changed. Align core versions across packages, open views and workers; stored data is unchanged.

### Fixed

- Document subscribers now receive updated Undo/Redo availability when notified of a commit, undo or redo from another Project instance.
- Failed history reads are reported without suppressing document-change notifications; availability flags retain their last-known values.
- A foreign change wakes document subscribers even while its history availability read is pending.
- A successful history read updates Undo/Redo availability even when a newer change's read is pending or fails; an older answer cannot replace a newer applied one.
- An undo or redo whose history read fails still notifies local document subscribers.
- A committed transaction is broadcast once even when its subsequent history read fails; a prepared commit remains settled.
- Document subscribers are notified of a resync even when its history read fails.
- Failed overlapping history reads no longer suppress document-change notifications or overwrite newer availability.

## [0.23.0] - 2026-12-15

### Added

- `ExtendedQuery<Config, Modules>` and `ExtendedTransaction<Config, Modules>` type the first parameter of a local extension verb: core's verbs, the dialecte's groups and every module of `Modules`, all typed, like `ExtendedDocument` does for a document.
- `assertSingleCopySafe`, exported from `@dialecte/core/test`: a source check for an extension package that two copies of core must not break. Given the package's sources, it refuses a `Symbol(` call, an `instanceof` of a core class (`Query`, `Transaction`, `Document`, `Project` by default) and a write to a prototype, naming each file and line. An allow entry (file, rule, a substring of the line, a reason) accepts one finding; an entry with no reason, or one that matches nothing, is refused.

### Changed

- **Breaking**: `bindExtensions` is removed. To add modules to a Document you were handed, call `doc.extend(modules)`. To test one extension function, call it with `doc.query` or `tx` as its first argument.
- **Breaking** for code that builds a `Document` itself (only a Project did before): the constructor takes one object (`DocumentParams`: `store`, `config`, `documentId`, `project`, and optional `extensions` and `hooks`), where it took six arguments. `DocumentParams` and `ProjectWiring` are exported.
- **Breaking** for code that builds a `Query` itself: the constructor takes one object (`QueryParams`: `store`, `dialecteConfig`, `documentId`, and optional `perf` and `reads`), where it took four arguments. `QueryParams` and `QueryReads` are exported. `reads` says how the query's verbs get a read scope; omitted, it opens none, as a query built by hand did before. A `reads` of kind `scoped` carries a read scope the caller then owns.
- **Breaking** for a document subclass: `createQuery` and `createTransaction` are removed. The Document builds every query and transaction it hands out; add verbs as an extension module instead of a subclass.
- **Breaking**: a call that opens a read scope runs on a new query of the same document, every module bound to it, no longer on an object derived from `doc.query`. A property set on `doc.query` by hand is not seen inside the call, and the query a module verb receives does not have `doc.query` as its prototype. On a store with versioned reads, modules registered on the project, or added with `doc.extend`, share one scope per call.
- **Breaking** for a function generic over its modules that forwards them to `doc.extend` or to a project factory: `doc.extend`, the project factory of a dialecte and `defineDialecte` now refuse at compile time a module key that names a member of a query or a transaction (or a name every object carries, such as `toString`). The runtime refusal is unchanged. A function `<M extends ExtensionModules>(m: M) => doc.extend(m)` stops compiling: declare the parameter as `m: M & AssertNoCollision<M, ReservedModuleKey<Config>>` and call `doc.extend<M>(m)`, naming the type argument. A module record keyed by a wide `string` is not checked key by key.
- **Breaking**: an extension module key that names a member of a query or of a transaction (`store`, `kind`, `getRecord`, `any`, `validate` and the like) is refused with `EXTENSION_NAME_RESERVED` (D6002), when a project is made with the module and when a view is made by `doc.extend`. Before, the module silently replaced the member. Migration: register the module under another key.
- **Breaking** for code that builds a `Transaction` itself: the constructor takes one object (`TransactionParams`), and the read epoch a transaction follows is its `readEpoch` input, no longer a hidden property set after construction. A transaction made with no `readEpoch` follows none. `readEpoch` is now also a name a module key may not take (`EXTENSION_NAME_RESERVED`).
- Modules added through `doc.extend` that name a method of a module of the same key are refused with `EXTENSION_METHOD_COLLISION`, where code that bound modules by hand let the added one win. Rename the verb to migrate.
- `reads` and `readScoped` are now names a module key may not take (`EXTENSION_NAME_RESERVED`).
- The version of what copies of the library share through the registry of storage kinds moves from 23 to 24 (the query shape is part of that shared contract): a copy built before this release finds no storage kind registered by a copy built after it.
- `ReservedModuleKey` is exported: the keys a module may not take, read from the query and transaction types. The non-public members are refused at runtime only.
- The `dialecte` skill teaches `doc.extend` for a Document an app is handed, `ExtendedQuery` / `ExtendedTransaction` for a verb that calls another module's verbs, the reserved module keys (refused at run time, and a type error for a public member name) with the form a function generic over its modules takes, and working through the Project or Document an app was handed (in-memory databases belong to the copy of core that opened them).
- The code rules of the `dialecte-contributing` skill add telling a transaction from a query by `kind` instead of `instanceof`, and running `assertSingleCopySafe` in one test of a package.

## [0.22.0] - 2026-12-11

### Added

- `doc.extend(modules)` (`Document`): a view of the same document with extension modules added. The view's registry is the base's merged with the modules by the creation rule, bound by the Document's own core; a verb of an added module calling `query.<module>.<verb>` stays in the call's read scope (on a store with versioned reads). The Document it is called on is not changed. `MergeRegistry<A, B>` is the exported type of the merged registry.
- A view made by `doc.extend` refuses a transaction (or prepare) while one runs on the Document it comes from, and the reverse: one guard per Document and its views.
- `hashImportedFile` (IO hooks): with it set, core reads the file once before `beforeImport` and hands `createImportSession` a `contentHash`, the SHA-256 of the file's bytes as given (lowercase hex). The read is streamed, honours the import's abort and reports no progress of its own. Unset, the file is not read for it.
- `beforeImportRecord` is handed `parsedAttributes`: the record's attributes as the file gave them, in the file's order, before standardizing or a hook filled any (namespace declarations and the custom-id attribute are none of them; an `xsi:type` value is canonical). Every record handed gets them, the root included.
- `beforeImportRecord` may hand back a record: core stores it as given (not standardized again: keep its attributes canonical), in place of the one handed. A record handed back (or changed in place) that changes the handed record's `id`, `tagName`, `namespace`, `parent` or `children` fails the import (`IMPORT_FAILED`, `meta.reason` `session-replacement-changes-record`, `meta.field` the first changed); its text is checked as the file's is. Handing back nothing, or anything that is not an object, stores the record handed.
- `ImportSessionParams` and `BeforeImportRecordParams`, the exported types of what `createImportSession` and `beforeImportRecord` are handed.
- `Query.kind` and `Transaction.kind`: a public readonly `'query' | 'transaction'`, so code from any copy of core can tell them apart without `instanceof`. `prepared.query` is the transaction, so its kind is `'transaction'`.

### Changed

- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 23 (0.21.1: 21): the shared shape gained `Query.kind` and the import hooks' shape changed, so a copy of the library at another version finds no storage kind (`PROJECT_STORAGE_NOT_REGISTERED`). The stored data is not affected. Migration: load one version of core per page.
- **Breaking** for code that calls a session's `beforeImportRecord` itself: `parsedAttributes` is a required field of `BeforeImportRecordParams`, so a call passing `{ record, ancestry }` no longer type-checks. Migration: pass `parsedAttributes`, the record's attributes as the file gave them (or its attributes, where no file was read).
- **Breaking** for sessions that return a value from `beforeImportRecord`: any object it returns is now taken as the record to store, and one that is no record of the handed id, tag name, namespace, parent and children fails the import (`IMPORT_FAILED`); its return type is `AnyRawRecord | void`, so an arrow written as an expression that returns something else (`=> seen.push(record)`, `=> map.set(key, record)`) no longer type-checks. Migration: return nothing or a record; write `=> void seen.push(record)` or a block body.

## [0.21.1] - 2026-12-10

### Fixed

- Content the definition does not know - an unknown tag, or a homonym in a namespace its tag is not declared in - can be added (`tx.addChild`, `tx.any.addChild`, `tx.ensureChild` and `tx.any.ensureChild` when they create) and moved (`tx.move`, `tx.any.move`, a reorder included) under an element the definition does not know, at any depth. A tag the definition knows, in a namespace it declares it in, is still refused there (`INVALID_PARENT_CHILD`). Such content is never capped. The 0.21.0 migration line "To put vendor content under a vendor element whose local name matches a definition tag, build that subtree by import (a whole document) or clone it from one, not with `addChild`" no longer applies: add it with `addChild`.

## [0.21.0] - 2026-12-09

Core 0.21.0: placement and occurrence limits on `addChild` / `ensureChild`, elements judged by their namespace, closed attribute value types in the test dialecte (breaking: see Changed).

### Changed

- **Breaking** - `tx.addChild`, `tx.any.addChild`, `tx.ensureChild` and `tx.any.ensureChild` (when they create) refuse a child its parent does not admit, by the rule `tx.move` applies (`INVALID_PARENT_CHILD`, detail `<parent> may not hold <tag>`, wildcard holders included): a tag the definition knows only under a parent its definition lists or a wildcard holder of its namespace; content the definition does not know where a wildcard of the parent admits its namespace; nothing under a parent the definition does not know. The refusal comes before anything is staged: a caller that catches it and lets the transaction commit writes nothing.
- **Breaking** - the test dialecte that `@dialecte/core/test` exports is regenerated on `@dialecte/create` 0.3.0, which types an attribute closed when its schema closes the value set: `bA` of `A` is `'x' | 'y' | 'z'`, so a write naming another value does not compile. Migration: write one of the three values. A value in a document outside the enumeration is still read as it is stored.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 21 (0.20.0: 20): the shared shape gained `FilterAttributes`' open values, so a copy of the library at another version finds no storage kind (`PROJECT_STORAGE_NOT_REGISTERED`). The stored data is not affected. Migration: load one version of core per page.
- **Breaking** - `tx.addChild`, `tx.any.addChild`, `tx.ensureChild` and `tx.any.ensureChild` (when they create) refuse a declared child past its `maxOccurs` under its parent (`MAX_OCCURRENCES_REACHED`, detail `<parent> may hold at most <max> <tag> and already holds <n>`), before anything is staged: a caller that catches the refusal and lets the transaction commit writes nothing. The count is the parent's children of that tag in its namespace, staged ones included; wildcard content is never capped or counted. `tx.move` refuses with the same detail, which replaces its former `<parent> already holds <n> <tag>, the most it may`. `tx.deepClone` and import copy stored records as they are, uncapped.
- **Breaking** - a record in a namespace its tag is not declared in (a vendor homonym `v:B`, a dialecte-namespace homonym `ext:B` where only the default namespace declares `B`, an element reset by `xmlns=""`) is an element the definition does not know. `query.getDefinition`, `resolveDefinition`, `admittedXsiTypes`, `isXsiTypeAdmitted` and `getAttributeRules` (`isKnownElement` false) answer for it as for an unknown tag, by namespace URI, never by prefix. Export injects none of the tag's `fixed` or `required` attributes into it. Import keeps such a record in a dialecte namespace verbatim, without `afterStandardizedRecord`, as it already kept a foreign-namespace one. `tx.addChild` and `tx.move` refuse every child under it (`INVALID_PARENT_CHILD`), a known child and vendor content alike, a reorder within it included, as under an unknown vendor element; so does `tx.ensureChild` when it would create (an existing matching child under it is still returned). The test helpers' `assertValidXml` judges no attribute or child of such an element; its namespace is still reported.
- **Breaking** - `findDescendants` and `findDescendantsOfEach` answer a collected tag the definition knows only for its own element: its tag in a namespace the definition declares it in. A homonym in another namespace (a vendor `v:B`, `ext:B` where only the default namespace declares `B`) is no longer collected. A collected tag the definition does not know is still matched by name.
- `tx.deepClone` copies stored records as they are: their placement is not checked. Import does not check placement either; that belongs to document validation.
- Migration: put a known element under a parent its definition lists, or declare the parent a wildcard holder (`wildcardHolders`); put vendor content under a parent whose wildcard admits its namespace.
- `FilterAttributes` keeps accepting any string for an attribute whose type is closed: a filter looks for a value, it does not write one, and a document may hold a value outside the enumeration.
- Migration: write a document within its definition's `maxOccurs` (delete a child before adding its replacement, or add under another parent that admits it).
- Migration: place known children under the dialecte's own element, not a homonym of another namespace; read a vendor element's attributes as stored. To put vendor content under a vendor element whose local name matches a definition tag, build that subtree by import (a whole document) or clone it from one, not with `addChild`.
- Migration: to reach homonyms, read by tag (`getRecordsByTagName`) or walk children (`getChildren`); both still answer them. A check built on `findDescendants` no longer counts a vendor homonym as the dialecte's element: a tolerance kept for a uniqueness violation that a look-alike caused goes stale, and must be removed.
- `orderByConfigSequence` takes `parentNamespaceUri?`, and its nodes may carry `namespace?`: a vendor parent keeps its children's order, and a record is placed by its own namespace. Additive.
- `resolveDefinition`, `admittedXsiTypes` and `isXsiTypeAdmitted` take `parentRecord?`, the parent record: under a parent that is not its tag's element, the record takes the global declaration of its namespace. `parentDefinition` wins when both are given. Additive.
- `FormValueParams` takes `namespace?`, the child's namespace; the `xsiType` target carries `parentRecord?`. Additive.

### Added

- `sameElementKind({ left, right })` (`@dialecte/core/helpers`): whether two records are the same element kind, the same tag in the same namespace URI. A ref is no element kind; the JSDoc of `isRecordOf`, `isChildOf`, `isParentOf` and `AnyRelationship` says so.

### Fixed

- `tx.move` no longer caps or counts wildcard content by a declared child's local name: a vendor element moves under a parent whose declared children of that name are at their max, and vendor homonyms no longer count against a declared child moved in.
- `tx.ensureChild` and `tx.any.ensureChild` match only existing children in the namespace the new child would take: a vendor `v:CCC_2` beside no `CCC_2` no longer answers `ensureChild(CCC_2)`. An id held by a child of another namespace is refused with `INVALID_PARENT_CHILD`, never returned or created twice.
- An `xsi:type` update on an element the definition does not know no longer reports its children as left content.
- Export: undeclared content under a parent with a wildcard - an unknown tag, or a homonym of a declared child in another namespace - is written at the wildcard admitting its namespace, no longer after the declared children of its tag; a vendor parent's children are written as they are. The streaming export reads a wildcard parent's children before writing them: in its first read when they fit one batch, else in one `{ id, uri }` pass per batch.
- `tx.move` places and reorders by element kind: a declared child goes after the last sibling of its kind, its `before` must be of its kind, and a homonym in another namespace is neither. Undeclared content may go `before` any child, and a reorder among it is staged.
- `findDescendants` reads below vendor content and below a child a parent's wildcard may hold: a collected element under a vendor element is found.
- `query.getDefinition` resolves a tag declared several ways under a vendor parent to its namespace's global declaration; a form value under a vendor parent is judged by it when `FormValueParams.namespace` is given. Import standardizing hands the open parent record to `resolveDefinition` too.

## [0.20.0] - 2026-12-05

Core 0.20.0: a known tag sits only under its definition parents (breaking: see Changed); new `wildcardHolders` config.

### Changed

- **Breaking** - `tx.move`, `validate.value` and `createXmlSchemaAssertions` refuse a tag the definition knows (its local name declared in that namespace, by its tag level or one of its declarations) under a parent that does not declare it, even where a wildcard of the parent admits its namespace: `INVALID_PARENT_CHILD` (containment for the schema assertions). A wildcard admits only content the definition does not know. This covers every wildcard: `##other`, a namespace list, `##any` and anyType (`##any` and anyType both read as `notNamespace: []`).
- **Breaking** - in `tx.move` and `createXmlSchemaAssertions`, a tag the parent declares is admitted only in a namespace the parent holds it in: a tag declared in another namespace (a twin) or a same-name element of a namespace the definition does not declare it in is no longer admitted by its name. `validate.value` takes no child namespace and still admits a tag the parent declares by its name.
- **Breaking** - same-namespace placement changes only where a wildcard admits the parent's own namespace: under `##any`, anyType or a namespace list naming it, a known same-namespace tag the parent does not declare is now refused (unknown same-namespace content stays admitted). Under `##other` nothing changes: it already refused them.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 20 (0.19.0: 19): the shared shape gained the dialecte config's `wildcardHolders`, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`). Stored data is unchanged: existing projects open as they are. Every package of an app must resolve the same core version.
- Migration: put every known element under a parent its definition lists, or declare the parent a wildcard holder (below). Import does not check placement: that belongs to document validation.

### Added

- `wildcardHolders` on the dialecte config, type `WildcardHolder`: a parent tag that holds, through its own wildcard, the known elements of one namespace outside their listed parents, optionally only while one of its attributes has a given value (`{ tagName: 'CC_2', namespace: ext, when: { attribute: 'bCC_2', value: 'h' } }`). The attribute is named as the definition keys it and its stored value is compared (a schema default does not count); the parent must be in a namespace the definition declares its tag in. None by default.
- `createXmlSchemaAssertions({ wildcardHolders })`: optional; `createTestHelpers` passes the config's.

## [0.19.0] - 2026-12-04

Core 0.19.0: tag-family helpers (`readTagFamily`, `landingTag`), and a wildcard parent admits only what its wildcard admits (breaking: see Changed).

### Changed

- **Breaking** - `tx.move` and `validate.value` no longer let a parent whose definition has a wildcard hold any tag: a tag the parent does not declare is admitted only in a namespace one of its wildcards admits (`##other` admits none of the parent's own). A same-namespace tag the parent does not declare is now refused with `INVALID_PARENT_CHILD`; before, a wildcard parent held any tag.
- **Breaking** - `createXmlSchemaAssertions` follows the same rule for the containment of a child under a wildcard parent: a document that puts an undeclared same-namespace child under a wildcard parent now fails containment.
- **Breaking** - a definition that sets `children.any` without a `contentModel` wildcard particle (hand-written, not generated) now admits no undeclared child: give it a `contentModel` with an `any` particle.
- Migration: fix the documents or the definitions so that every same-namespace child is declared by its parent.

### Added

- `readTagFamily` (`@dialecte/core/helpers`): the nested twins of a dialecte, read from its `children`, `parents` and `definition` alone: an outer tag and a nested tag with the same children, the nested tag admitted by both, and the outer tag's attribute names a subset of the nested one's (`FA_1` / `FA_2` in the test schema). Computed once per config.
- `landingTag` (`@dialecte/core/helpers`): the tag a copied or moved tag lands as under a parent: itself when the parent admits it, else the parent's single admitted twin (nested or outer), else `undefined`.
- Types `TagFamily`, `TagFamilyConfig`, `ReadTagFamilyParams`, `LandingTagParams`.
- Test schema branch F (nested twins and decoys).
- Type cost: the test schema's branch F adds 19 elements to the generated test dialecte (definition, constants and types), which the type-bench "coverage: calls" scenario instantiates (+11.9% there, +1.1% whole program); the helpers themselves are plain-typed.

### Fixed

- A tag declared in the parent's children list is admitted by its name; a twin the parent declares in one namespace only is still told apart by tag-family, not by this check.

## [0.18.0] - 2026-11-30

Core 0.18.0: beforeCommit hands reports back to prepare, and DocumentProgress gains a whole-stack fraction with weighted plan steps. Storage kinds 19: every package that pins core moves together.

### Added

- `DocumentProgress.fraction`: the share of the whole plan stack done, 0..1, so one bar shows every nested plan (a body plan, a weighted phase plan inside it, the op plans inside a phase, the commit). Each nested plan fills the step of its parent it runs in. The fraction never goes down while plans step and end normally; a plan cut by a throw gives its share back.
- `PlanInput.weights`: one weight per step (each finite and not negative, with a finite sum above 0), the share of the plan's `fraction` a step fills; without it every step weighs 1. `plan()` throws on weights that break this rule.
- `document.prepare(fn, { reports: true })` hands the `beforeCommit` hook a `reportToCaller`: what the hook reports is on `prepared.reports`, read with `readHookReport({ reports, key })` for a key the dialecte builds with `defineHookReport`. A preview reads what the commit's hook computed without running it a second time; `prepared.commit()` does not run the hook again, so it commits exactly what the reports describe. A plain `prepare` and every `transaction` hand the hook nothing.

### Changed

- **Breaking** - `DocumentProgress` has a required `fraction`: code that builds a `DocumentProgress` value itself (a wrapper, a test fake, a recorded progress expectation compared with `toEqual`) adds one.
- **Breaking** - `PreparedTransaction` has a required `reports`: code that builds a `PreparedTransaction` itself (a wrapper, a test fake) adds one, an empty `Map` when it reports nothing.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 19 (0.17.1: 18): the shared shape gained `TransactionHooks.beforeCommit`'s `reportToCaller` and `PlanInput.weights`, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`). Stored data is unchanged: existing projects open as they are. Every package of an app must resolve the same core version: upgrade every package that pins core together.

## [0.17.1] - 2026-11-27

Core 0.17.1: the IndexedDB store no longer fails reads or writes with PrematureCommitError under load.

### Fixed

- The IndexedDB store no longer fails a read or a write with `PrematureCommitError: Transaction committed too early` under load. Each store transaction now opens at the top level and hands its work the transaction's own tables, so every request stays in that transaction even when Dexie loses track of it across an `await`. Parallel reads, such as two queries of one document started together, no longer fail.

## [0.17.0] - 2026-11-25

Core 0.17.0: getChild and getChildren look through transparent elements only in the dialecte's own namespace, and created document roots carry their schema-fixed required attributes.

### Changed

- **Breaking** - `project.initEmptyDocument` writes on the new document's root every attribute its definition marks required and fixed, with that value (in its namespace when qualified), before `afterStandardizedRecord` runs: a created document's root now holds what an imported one of the dialecte states, readable with `defaults: 'none'`. A test that compares a created root's stored attributes, or a fresh document's export, sees them (a qualified one now exported with its namespace declaration). A required attribute with no fixed value and an optional fixed one stay absent; no config field is needed.
- **Breaking** - `getChild`, `getChildren` and `getChildrenOfEach` look through a transparent element only when it is in its own namespace, one the dialecte's definition declares for its tag. A same-name element in another namespace (`<other:AA_1 xmlns:other="urn:other">` where `AA_1` is transparent) was looked into, so a child under it was answered as a child of the parent; it is no longer looked into. `tx.ensureChild`, which finds an existing child through `getChildren`, follows the same rule: a child under such a foreign element is no longer taken as the one to ensure, so a new one is staged. The direct-child match is unchanged.

## [0.16.0] - 2026-11-25

Core 0.16.0: a public scoped plan runner (tx.progress.runInPlan), transparent elements unwrapped only in the dialecte's namespace, SaveTarget.discard(), IndexedDB reads through one connection gate.

### Added

- `declaredNamespaces({ dialecteConfig, tagName })` from `@dialecte/core/utils`: the namespaces a tag is declared in (its tag level and each declaration, once each); none for a tag the definition does not know.
- `tx.progress.runInPlan({ plan, run })` runs a step inside a progress plan of its own that always closes: on success and on a throw it cuts the plan stack back to where it was before the plan - its own plan and any plan a nested op left open - and a throw is thrown again. An extension op whose nested op throws no longer leaves its plan stuck when a caller catches the error. A balanced body reports the same progress as a hand-written `plan()` / `endPlan()` pair; runs nest, and on a query's no-op reporter it answers `run`'s result. Run plan-opening ops on one transaction one at a time: a run that ends cuts the plans of another run started after it. `deepClone` and the commit run their plans through it.
- `SaveTarget.discard()`, on every target `openSaveTarget` answers: gives the target up when the file will not be written. The browser may create the chosen file, empty, as the save dialog closes; `discard()` removes it while it is empty (`FileSystemFileHandle.remove()`, where the browser has it; elsewhere it does nothing), so a picked file that holds content is kept. A download or a cancelled target has nothing to remove. Once a write succeeded, `discard()` does nothing (the saved file is the user's); one during a write waits for it; concurrent ones settle together; a write to a file or download target after it is refused with `SAVE_TARGET_DISCARDED` (`D7032`). A file already gone counts as removed; any other failure to remove it is thrown, and the next `discard()` tries again.

### Changed

- **Breaking** - `findAncestors`, `findAncestorsOfEach`, `getTree` and `getSnapshot` unwrap a transparent element (or one `unwrap` names) only when it is in its own namespace, one the dialecte's definition declares for its tag (a tag the definition does not know: its default namespace). A same-name element in another namespace (`<other:AA_1 xmlns:other="urn:other">` where `AA_1` is transparent) was walked through or hoisted as if it were the dialecte's own; it is now a normal element: it stays in the ancestor chain and the tree, takes a `depth` level, can be the `stopAtTagName` element and gets no `select` pass-through. Answers for the dialecte's own transparent elements are unchanged, and `unwrap: []` still unwraps nothing.
- **Breaking** - `SaveTarget` has a required `discard()` on every member: a target a caller builds itself (a wrapper, a test fake) adds one, `async () => {}` when it has nothing to undo.
- **Breaking** - `ProgressReporter` has a required `runInPlan()`: a custom implementation of the type (a wrapper, a test fake) adds one.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 18 (0.15.0: 17): the shared shape gained `ProgressReporter.runInPlan`, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`). Stored data is unchanged: existing projects open as they are. Every package of an app must resolve the same core version.

### Fixed

- On IndexedDB, a read (a record, the documents, a blob, a document's version, its history or its changelog) no longer fails with "Database has been closed" when it runs while the store makes its connection again (an open after a close, another tab's change to the database): it waits for the new connection and answers from it.
- On IndexedDB, a write to a document another tab registered while this store was making its connection again is no longer refused `DOCUMENT_NOT_REGISTERED`: the store's list of documents is read once its new connection is ready.
- On IndexedDB, reading a blob whose document's tables are gone (an inconsistent registry) answers no blob instead of throwing.
- On IndexedDB, a write started while a closed store is opened again, before its connection is made again, lands on the new connection; `reconcile()` and `isDocumentReadable` wait for a reload of the connection that runs.
- On IndexedDB, an operation started while the store's open waits for the open lock (another tab destroying the project holds it) waits for the lock: it is never run on a database being deleted, and a write to a document the destroy removed is refused `DOCUMENT_NOT_REGISTERED`.
- On IndexedDB, a write on a store never opened, to a document another tab registered, lands instead of being refused `DOCUMENT_NOT_REGISTERED`: a store reads the shared schema before its first operation.
- On IndexedDB, an operation waiting for the open lock while the same store is destroyed waits for that destroy to end, then runs on what the project holds after it.
- `project.export` and `project.exportBlob` with `download: true` or `{ filename }` no longer leave an empty file behind when they fail after opening the save dialog: they discard the dialog they opened (where the browser can remove the file), then throw the export's failure. A `{ target }` the caller passed is left to the caller.

## [0.15.0] - 2026-11-24

Core 0.15.0: every store keeps one version per document, progress clears after a throw, findAncestors unwraps by default, and IndexedDB and SQLite races fixed.

### Added

- `FindAncestorsOptions.unwrap`: the elements the ancestor reads walk through and leave out (default: the dialecte's `transparentElements`), the same option `getTree` and `getSnapshot` take.
- `@dialecte/core/test` proves a read cache against the uncached path: `runReadModelCases` runs cases on every store given, each with a writer and a reader project of one name, typed by the dialecte's config. The reader's store sits behind a gate (`gateStore`: hold a call before the store, hold the store's answer until after a change, hold the store's notices, count calls), the realm's BroadcastChannel is made lossy (`installLossyChannel`: drop, hold or reorder a message) and a store is held directly (`openRawStore`, `writeAround`: a change no project makes or tells). `waitForChange`, `answerUncached`, `createVersionTrail`, `expectSnapshot` (an answer of the session, never older than one it gave before) and `expectExposed` state what a cached answer may be.
- Every store keeps one version per document under one contract: `Store.readVersion({ documentId })` answers `{ engineId, count }` without reading a record, on the in-memory store, IndexedDB and SQLite (in the page, in a worker, through the hub). Every commit, undo, redo and removal moves the count by exactly one; a commit, an undo and a redo answer the version they produced (`Store.commit` answers `{ version }`, an undo's or a redo's `HistoryStep` carries `version`); a removal answers nothing: read it with `readVersion`. A write refused or failed never moves it. An import and a bulk write move it by any amount. A document never written answers a count of 0; an id removed and registered again goes on from its count. Every connection to one state answers one `engineId`; a database made again, an in-memory state made anew or an engine started again answers another, and counts of two engine ids are never compared. `readVersion` and `readVersioned` answer the same version. A store without the member (a custom one) works as before: its writes answer no version.
- A commit message (`ProjectChannelMessage` `commit`) carries `version`, the version its write produced, from a commit, an undo and a redo, on every store. A commit whose answer was lost with its connection, then found applied, carries none.

### Changed

- **Breaking** - `findAncestors` and `findAncestorsOfEach` (on `query`, `tx` and `any`) walk through the dialecte's transparent elements and leave them out of the result, as `getTree` and `getSnapshot` unwrap them: a transparent element takes no `depth` level and `stopAtTagName` never matches it. A caller that needs the wrapper in the chain (to read child positions from its parent, to find the wrapper itself, or to follow `record.parent` through the result) passes `unwrap: []`, which answers every stored ancestor as before; `any.findAncestors` takes no options, so such a caller moves to `query.findAncestors(ref, { unwrap: [] })`.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 17 (0.14.0: 15): the shared shape gained the store's document version and `FindAncestorsOptions.unwrap`, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`). Stored data is unchanged: existing projects open as they are. Every package of an app must resolve the same core version.
- **Breaking** - the SQLite engine wire protocol is 9 (0.14.0: 8) and the hub protocol 13 (0.14.0: 12): an engine or a hub of another core version is refused. Close the tabs running an older core before opening a project with this one: their removals move no version and their messages carry none.
- On IndexedDB, a database written before keeps its document versions and goes on from its counts, nothing to migrate. A removal now moves the document's version. A record count is answered again only while the document is at the version it was counted at: a write through another connection or tab no longer leaves `count` behind.

### Fixed

- Destroying a SQLite project no longer fails with `PROJECT_DESTROY_FAILED` while the worker that deletes it is still starting. That worker is now waited for within the open window (30 s), as an engine's open is: its start (seconds on a loaded machine) no longer counts as a worker deaf to the destroy. A worker that never answers is still ended and the destroy refused `PROJECT_DESTROY_FAILED`, once the window has passed; the error's `meta.windowMs` names it.
- On IndexedDB, a write no longer fails with "Invalid table argument" or "Database has been closed" when it runs while the store reopens its connection (an open after a close, another document registered, another tab's change to the database): it waits for the new connection and lands. Opening a store that is already open keeps its connection.
- On IndexedDB, a commit or a bulk write to a document another tab removed meanwhile is refused `DOCUMENT_NOT_REGISTERED`, no longer `STORE_COMMIT_FAILED` or a raw error; an undo or a redo of it answers `false`, nothing to step, as for any document not registered.
- On IndexedDB, two undos (or two redos) of one document at once now step two changes, never the same one twice.
- A failed operation no longer leaves a stale progress bar. A `deepClone` that throws pops its own progress plan (and any plan a hook left open inside it), so a body that catches the error goes on with the bar it had before the clone. `doc.prepare` clears progress when its body throws, and a prepared transaction clears it when it is committed (successfully or not) or discarded, as `doc.transaction` does, even when the prepare body left its own plan open.

## [0.14.0] - 2026-11-22

Core 0.14.0 keeps what a transaction reads in a read cache, so repeated attribute lookups inside one transaction
answer from memory, and drops it when another view commits; breaking.

### Changed

- A transaction that looks one tag up by attribute values many times reads that tag once and answers the rest from memory. At the 8th `findByAttributes` of a tag in one transaction, the tag is read whole (one store call). Every later lookup of it, and every `getRecordsByTagName` of it, then makes no store call. The staged writes are laid on top as before, so the records and their order are those the store's lookup gives. The first seven lookups ask the store one each, as before: a transaction asking a tag a few times reads nothing more. A lookup the store's own attribute lookup does not take (a store without one, or a filter of only `xsi:type` or QName-typed values) reads the tag whole as before, and a `getRecordsByTagName` in a transaction does too: such a read now keeps the tag, so the transaction's later lookups and tag reads of it make no store call. In a document above 250,000 records the tag is read whole later, at `records / 2,000` lookups (the document's record count is read once per transaction). On a 59,000-record document over SQLite, one template apply went from about 19,600 store lookups (5.8 s) to one read of each tag it asks (about 160 ms).
- **Breaking** - a transaction's cached reads follow changes told on the project channel: once another view's commit, an undo or a reimport of the document is told, the transaction's next read drops what it read before (its records by id included) and asks the store again. Before, the records a transaction had read stayed cached until it ended, so a record read before another view's commit was answered as it was.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 15 (0.13.0: 13): the shared context shape gained the transaction's read cache, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`). Stored data is unchanged: no IndexedDB or SQLite schema or record change, so existing projects open as they are, with no export and re-import. The version keys the in-page registry that library copies share; every package of an app must resolve the same core version.
- The type bench measures each change against the base it goes onto, fresh, and stores nothing: the committed type-bench baseline is gone, and the release gate no longer runs the type bench (CI runs it on every pull request and merge-queue run, handing it the change's base). A change more than 5% over its base explains the cost with a `- Type cost: <why>` line in its changelog fragment instead of re-baselining. The contributor guide and the `dialecte-contributing` skill say so.

## [0.13.0] - 2026-11-20

Core 0.13.0 lets a lazy tree open only the ids it lists (`getTree` `expanded`, depth skipping hoisted elements;
breaking) and lets an export say where its file went, saving to a target opened at the user's click.

### Added

- `getTree` takes `expanded: ReadonlySet<string>`: only the listed ids open, one level each, starting from the root. Every other node keeps its `children` refs with an empty `tree`, as past `depth`, and a listed id under a node that does not open is never read. One call rebuilds a lazy tree view's open frontier (an open state restored, a reload after an `unknown` commit, a target revealed with its ancestors listed): the root, then one store read per open level, never the whole document, on the document root too. The tree is the full `getTree` with every node not opened cut to an empty `tree`.
- **An export says where its file went, and can save to a target opened before.** `project.export` and `project.exportBlob` asked to `download` answer `saved`: `written` (the file chosen in the save dialog), `downloaded` (a browser download: no dialog, or one refused for a lapsed gesture) or `cancelled` (the user cancelled the dialog, nothing written; the file is still answered). `openSaveTarget` is public in `@dialecte/core/utils`: open the dialog at the user's click, do the long work, then `export({ download: { target } })` writes there with no dialog of its own; a cancelled target lets the caller skip the work.
- `SaveOutcome`, `SaveTarget` (a `cancelled` target, or one with its `outcome` and `write`) and `SavePickerType` exported from `@dialecte/core/utils`; `SaveDownload`, `SavedFor` and `ExportBlobAnswer` from the package root.

### Changed

- **Breaking** - `getTree`'s `depth` counts the levels the caller sees: an element `unwrap` hoists (by default the dialecte's transparent elements) no longer uses up a level, so `depth: 1` on a parent of a transparent wrapper answers the wrapper's children too, each with an empty `tree`. With `unwrap: []` every element counts, as before. A caller passing `depth` over a transparent element counts its levels without the transparent elements, or passes `expanded` with the ids to open.
- `getSnapshot`'s `depth` is unchanged and still counts stored levels, a hoisted element included: it bounds the records the XML is written from too, so it no longer matches `getTree`'s `depth` under a transparent element.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 13 (0.12.1: 12): the shared `Query` shape gained `getTree`'s `expanded`, so a copy of the library at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`) instead of a store whose query takes an option it does not know.
- **`saveToDisk` answers where the file went** (`SaveOutcome`) instead of nothing; a cancelled dialog answers `cancelled`. A write that fails after the dialog releases the chosen file and is thrown.

## [0.12.1] - 2026-11-18

`getTree` reads a root below the document root level by level instead of the whole document; a SQLite attribute pair's
first lookup builds its index in the call, so the first edits after an import no longer scan (a 90,000-record tag:
73 s → 2 s for a burst of 400 lookups); the skills teach plain `lot land`.

### Changed

- `getTree` on an element below the document root (a ref with an `id`) reads only that element's subtree, one read per level, even with no `select`, `omit` or `depth`; it no longer reads the whole document. The trees are the same. The document root, or a ref without `id`, with nothing to prune still reads the whole document once.
- The `dialecte-lot` and `dialecte-contributing` skills land a lot in a CI-first repository with plain `npx dialecte lot land <id>`, which always opens a draft pull request (the cli no longer takes `--draft`): `lot land` never queues; only `lot approve`, by a person, does.
- The `dialecte` skill's table of cli lookups points at `references/ask-ladder.md`: an agent's own question goes through `npx @dialecte/cli ask "<question>"` before a person.
- The `sqlite` store indexes a (tag, attribute) pair inside the first `getByAttributes` that asks for it, in one write, and answers from the index; the lookups that follow never scan the tag again. Before, a pair was indexed in background slices that got no turn while lookups ran back to back, so a burst of lookups right after an import scanned the tag each time (`attribute-index.bench.test.ts` under `npm run test:perf`, headless Chromium, wasm engine in the page, 400 lookups alternating a unique and a 100-value attribute of one tag: 16.4 s -> 0.45 s at 20,000 records, 73 s -> 2.0 s at 90,000, both pair builds included; the rest of the 90,000 figure is the answers, about 900 records per 100-value lookup). A build costs about two tag scans, once per pair per file; requests from other tabs wait behind it. While an import runs, or when the file is full, the lookup is answered by the SQL filter as before.

## [0.12.0] - 2026-11-18

Large documents read in batches and through indexes (`findAncestorsOfEach`, `getChildrenOfEach`, `findDescendantsOfEach`,
`getByAttributes`, a pruned `getTree`, one read scope per call); every commit, undo and redo message carries its changes
and a `changeId` (breaking); QName and NOTATION values are stored resolved and their namespaces declared on export
(breaking); `validate.value` checks a single value against its XSD type; `tx.move` moves an element and its subtree; the
skills teach the CI-first lot flow and answering questions through `dialecte ask`. Documents stored by an earlier core
are not migrated: export them with that version and import the file again.

### Added

- **`validateValue({ value, type, namespaces? })`** in `@dialecte/core/utils`: whether a value is one its `DataType` admits, as an XSD validator says it - whitespace (the built-in's, tightened by a `whiteSpace` facet), the built-in's lexical and value space (every XSD built-in: names with the XML name characters, so `été` is a `Name`; integers of any size; float and double with `INF` and `NaN`; dates, times and durations; binary data counted in octets; QNames resolved through the namespaces given), a list's items, a union's first accepting member, then the facets in order: enumeration, pattern, lengths, ranges, digits. Enumeration and ranges compare in value space (`1.0` is `1`, the same instant in two offsets is one value, a QName compares its resolved name); an order left indeterminate (a value with an offset against one without, `P1M` against `P30D`) refuses the value. Pure and synchronous, it runs in Node unchanged; it returns a `ValueIssue` - `{ reason, actual, expected?, facet? }`, plain data - or `undefined`.
- **`query.validate.value({ parent, tagName, xsiType?, attribute?, value })`** and **`tx.validate.value`** (which sees the staged writes), the first verb of a `validate` namespace built lazily like `query.any`: whether a value may be written to an attribute - or the text - of a child under a parent, the child read as declared under that parent before it exists; `xsiType` reads the child as the type it names (its text judged as an admitted XSD built-in it names), and an `xsi:type` value - a QName or a Clark name `{uri}local` - must name a type the declaration admits. For a wildcard attribute the `xml:` prefix is always bound. It reads the parent once and no ancestor: every prefix resolves through the dialecte's namespaces (`xs` for XSD, `xml:` always bound; a Clark name `{uri}local` as itself), as the write path reads it - an `xsi:type` value and the `xsiType` param by one reader. A QName value whose prefix the dialecte does not declare is refused (`datatype`), as the write refuses it; a union's value is judged by its first admitting member. `attribute` takes the write path's two forms, read by its own reader and refused with its keys: a typed value-object key (`'ext:cA'`, `'xsi:type'`; a prefix the dialecte does not declare throws `UNKNOWN_NAMESPACE_PREFIX`) or the full-object form `{ name, namespace }` (a prefixed local name throws `PREFIXED_ATTRIBUTE_NAME`, an unknown namespace key `UNKNOWN_NAMESPACE_PREFIX`); an undeclared attribute throws `INVALID_ATTRIBUTE`, a child the parent cannot hold `INVALID_PARENT_CHILD`.
- `isXsiTypeAdmitted` in `@dialecte/core/utils`: the one rule the write path and `validate.value` judge an xsi:type by.
- `DefinitionConfig` type in `@dialecte/core/utils`: the part of a dialecte config resolving a definition reads (`definition`, `types`, `namespaces`), the config `isXsiTypeAdmitted` and the value guard take.
- `ValueIssue`, `ValueIssueReason`, `ValidateValueParams`, `ValidateQuery` (the class behind `query.validate` / `tx.validate`) and `ValidateFormValueParams` (`validate.value`'s params) exported from the package root; `XML_NAMESPACE_URI` and `XML_NAMESPACE` (`{ prefix: 'xml', uri }`) from `@dialecte/core/helpers`.
- `query.findDescendantsOfEach(refsOrRecords, options)`: what `findDescendants` answers for each element given, one answer per input position in the input order, with the same `collect` and `omit` options applied under each element. A record given is used as given (its `children` are followed, it is not read again); the refs are read in one store `getMany`. A flat collect under elements that are not the document root then reads every subtree at once, one `getMany` per level: the sixteen scope records of the scenario fixture cost 5 store reads and 992 records, against 96 reads and 1,008 records for one `findDescendants` call per scope. A record under two elements given (nested scopes) is answered for both; an element given twice is answered at each position, each position after the first with its own shallow copy of a record, and from what that position gave (a record read before a later commit answers its own children, a ref the stored ones); a ref that names no element answers empty groups. A path collect, and a flat collect under the document root, read per element as before. Works on every store, staged operations included; also as `query.any.findDescendantsOfEach(refsOrRecords)`, which collects every descendant tag of each element as `query.any.findDescendants` does.
- `query.findAncestorsOfEach(refsOrRecords, options?)`: the ancestors of many elements at once, one list per input position in the input order, with the options of `findAncestors` (`depth`, `stopAtTagName`, `order`) applied to each element. It reads one store `getMany` per ancestor level instead of one read per level per element: an ancestor shared by several elements is read once (1,000 leaves four levels deep: 5 store reads). A record given is used as given (its `parent` is followed, it is not read again); a ref is read, all refs in one call. A ref that names no element answers `[]`. Works on every store, staged operations included; also as `query.any.findAncestorsOfEach` (bottom-up, no options). A parent cycle in a corrupt store ends the chain instead of looping.
- `findByAttributes` with a list of values is one lookup, however long the list: `{ uuid: ids }` finds every element whose `uuid` is in `ids` in one store call. A store may now answer such lookups itself with the optional `Store.getByAttributes` (the records of one tag holding the given attribute values, in id order); the in-memory store does, from an attribute map it builds per tag on first use and drops at the tag's next write, so a lookup reads only the matching records. The query layer pushes the plain attributes of the filter to it (not `xsi:type`, not QName-typed attributes, never `''`), lays a transaction's staged writes over the answer from staged indexes instead of scanning every staged write, and checks the whole filter again: the same records in the same order as before. IndexedDB and SQLite stores read the tag and filter it, as before.
- `query.getChildrenOfEach(refsOrRecords, { tagName })`: the children of one tag of many parents at once, one list per input position in the input order, each as `getChildren` answers it, through `transparentElements` included. It makes at most three store `getMany` calls whatever the number of parents (the parents, then their direct children and wrappers, then the children inside the wrappers) instead of two to four reads per parent (1,000 parents through their wrappers: 3 store reads, 3,000 records). A record given is used as given (its `children` are followed, it is not read again); a ref is read, all refs in one call. A parent that names no element answers `[]`. Works on every store, staged operations included; also as `query.any.getChildrenOfEach`.
- One read scope per public query verb call. A read verb of `doc.query` (core's own methods and the query verbs of every extension module) called outside a scope runs on a scoped child of its query; every call nested in it shares that scope, which closes when the call settles. Core's store reads (`getRecord`, `getRecords`, `getRecordsByTagName`, `findByAttributes`, whole-document reads, snapshots) ask the scope first and the store only for what it lacks, so a verb that reads the same records several times reads them once. A call sees a snapshot of what it already read until a miss or a told change; a miss answered at another document version resets the scope (an older answer is returned and not kept), and a list read partly from the scope is read again whole rather than mixed. Answers are copies; records are never frozen. `query.any.*` and `query.validate.*` open no scope of their own: inside a verb call they read through its scope. Two unrelated calls on one query, even concurrent, never share a scope, and a query kept past its call opens a fresh one. A transaction (and a prepared transaction's `query`) never uses one. Every write the Project makes or folds in (a commit, a prepared commit, an undo, a redo, a removal, an import, a change of another realm, a resync, a write refused with its connection lost) empties the document's scopes right after the store write lands, and a store answer of another document version empties them too. A scope opens only over a store that answers `readVersioned` (the in-memory store now does, through `runVersionedRead`, as the SQLite stores do); elsewhere (the local IndexedDB store, a custom store without it) reads go to the store as before. Scenario "one verb call over the leaves of a subtree" (the one-fetch reads inside one call): 224 `getMany` moving 224 records → 22 moving 22 on the in-memory store; every other scenario unchanged. `findDescendants` keeps its own per-call record memo until every built-in store answers `readVersioned` (the local IndexedDB store opens no scope).
- `Store.readVersioned({ documentId, read })` (optional): one read member's answer and the document's version, read in the same step. `read` names the member (`get`, `getMany`, `getByTagNameInDocument`, `getByAttributes`, `getByDocumentId`) and its arguments as plain data; the answer is `{ value, version }`, `version` a `StoreVersion` (`{ engineId, count }`). Equal versions mean the document did not change between two answers; any write that changes what a read answers, from this connection or another tab, gives a new version. This lets a read scope notice another tab's commit even when the message telling it was missed.
- The SQLite store serves it on every link: in the page, in a worker and through the hub. Its version counts the engine's writes per document (bulk writes, commits, undo, redo, removals and the writes of an import) and carries an id drawn when the engine starts, so a restarted engine never repeats an older version.
- Dev perf tallies the records each store read of the query layer moves, beside its call: `core::store::records.get`, `records.getMany`, `records.getByTagName` and `records.getByDocumentId` (an id the store does not hold moves none). A read through a worker costs per record it moves, which the call tally alone hides.
- `tx.move(element, { parent, before? })` (and `tx.any.move`), returning the moved record, moves an element and its subtree under another parent of the same document, or to another place among its siblings, keeping every record id: only the element's `parent` and both parents' `children` change, staged as plain `updated` operations every store already takes (a reorder stages one, a move to the same place none). `before` places it right before a sibling of the same tag; without it, after the last one. Refused with nothing staged: the root (`PROTECTED_ROOT`), an element or parent not found (`ELEMENT_NOT_FOUND`), a parent whose definition does not hold the tag (`INVALID_PARENT_CHILD`, a wildcard parent holds any), a parent already holding as many of that tag as it may (`MAX_OCCURRENCES_REACHED`), a parent inside the moved subtree (`MOVE_INTO_OWN_SUBTREE`), a `before` that is no same-tag child of the new parent (`MOVE_BEFORE_NOT_SIBLING`). Core calls no hook and follows no reference: a dialecte updates its references and paths at its commit.

### Changed

- **Breaking** - export: every namespace the written records use (element names, attribute names, `xsi:type` values)
  is declared on the written root - the document's root or a fragment's start element - and nowhere below it, except
  the default namespace's `xmlns=""` / `xmlns="..."` where an element leaves or re-enters it. Order: `xmlns`,
  `xmlns:xsi`, the dialecte's namespaces in config order, the others by URI, then the root's attributes. One prefix
  per URI: the dialecte's for its namespaces, `xs` for XSD, else the first stored one, `ns<k>` for a namespace known
  only from an `xsi:type` value or a subtree default; a clash renames `<prefix>2`. The one second prefix: the
  dialecte's default namespace also takes an alias, declared on the root, for what cannot be written unprefixed in it
  (an attribute of that namespace, an `xsi:type` value where another default is in force), so no name or value changes
  namespace on export; the alias is the attribute's stored prefix when free (its stored name survives an export and a
  re-import), else `ns<k>`. A declaration no record uses is no longer exported. An `xs:` value whose prefix the file
  declared on an ancestor is now bound (it was written unbound).

  ```xml
  <!-- before -->
  <Root xmlns="urn:d" xmlns:xsi="...">
    <Part><Value xmlns:ns1="http://www.w3.org/2001/XMLSchema" xsi:type="ns1:integer"/></Part>
  </Root>
  <!-- after -->
  <Root xmlns="urn:d" xmlns:xsi="..." xmlns:xs="http://www.w3.org/2001/XMLSchema">
    <Part><Value xsi:type="xs:integer"/></Part>
  </Root>
  ```

- **Breaking** - import stores no `xmlns` / `xmlns:*` attribute on any record:
  `getAttributes(ref, { fullObject: true })` and `readAttributes` no longer list declarations. An unprefixed element
  under a subtree default namespace (or `xmlns=""`) is stored in that namespace (it was stored in the dialecte's
  default).
- **Breaking** - a stored `xsi:type` value takes one form that needs no declaration: `local` (the dialecte's default
  namespace), `prefix:local` (another dialecte namespace), `xs:local` (XSD, whatever prefix the file used), Clark
  `{uri}local` (any other namespace; `{}local` in no namespace). A value whose prefix the file binds nowhere is kept
  as written. A record's own declarations are no longer read. An unprefixed value in a file that declares no default
  namespace names the dialecte's default, as its unprefixed elements do.
- **Breaking** - a QName or NOTATION value (an attribute or a text typed `xs:QName`, `NOTATION`, a list of one, or a
  union whose first admitting member reads it) is stored in the `xsi:type` form, resolved with the file's bindings
  where it stands: `f:Thing` under `xmlns:f="urn:f"` is stored `{urn:f}Thing` (it was stored as written, its binding
  lost), and the export declares its namespace on the root and writes it with that prefix (it wrote `f` unbound). A
  NOTATION of the dialecte's default namespace is written with the default's alias prefix. `addChild` and `update`
  store such values in that form and refuse a prefix outside the engine table, or a malformed Clark name, with
  `UNKNOWN_NAMESPACE_PREFIX`; `deepClone` copies them as they are. `findByAttributes` reads a filter on such an
  attribute the same way. A Clark name (`xsi:type` or a QName value) needs a local name that is an NCName. Import
  reads a file's value lexically: a Clark name written in a file is not resolved as a QName on import (it is stored as
  written, or read by a union's other member), though a hook re-run and the export read stored values, where a
  Clark-looking literal reads as a Clark name. The `xml` prefix is bound for these values as in every document
  (`xml:lang` stays `xml:lang`, its Clark name is stored `xml:lang`).
- **Breaking** - export: a qualified name in no namespace (stored `{}local`: an `xsi:type` value or a QName value) is
  written unprefixed where no default namespace is in force. Its element, when written below a default, declares
  `xmlns=""` and is written under the default namespace's alias prefix (`<ns1:Item xmlns="" xsi:type="Kind"/>`); a
  written root holding one takes the alias and binds no default. A written root outside the dialecte's default
  namespace (a fragment of another namespace, `getSnapshot` of an `ext:` element) binds no default either: each element
  below it in the default namespace declares `xmlns` on itself.
- **Breaking** - `getSnapshot({ declareNamespaces: false })` writes a stored Clark `xsi:type` value literally
  (`{urn:f}Kind`, `{}Kind`), where it wrote the value as the file had it.
- **Breaking** - `addChild`, `update`, `deepClone` and an `afterStandardizedRecord` hook given an `xmlns` / `xmlns:*`
  attribute (or a namespace object of the `xmlns` prefix) are refused with the new `NAMESPACE_DECLARATION_NOT_ALLOWED`
  (`D3013`). On `addChild` and `update`, an `xsi:type` written with a prefix outside the engine's table (the
  dialecte's prefixes, `xs`), or a malformed Clark value, is refused with `UNKNOWN_NAMESPACE_PREFIX`, before the type
  is judged; `deepClone` copies stored values as they are (on an element the dialecte declares, its type is still
  judged). `xs:integer` written on an element whose file declared `xs` on an ancestor is now admitted.
- **Breaking** - `ParseSession` is no longer exported. Nothing replaces it for a consumer: `parseXmlFile` and
  `runImport` keep the children a parse resolves across batches themselves.
- **Breaking** on the write path (`addChild`, `ensureChild`, clone, `update`): an xsi:type naming an XSD built-in is judged like any other type. On an element of a complex type it is refused with `XSI_TYPE_NOT_ADMITTED` (`xs:string`, `xs:anyType`); under a built-in declared type it must be a built-in derived from it (`xs:integer` under `xs:decimal`, not `xs:string`); an element of no type (`anyType`) still takes every built-in. Before, every type of the XSD namespace was let through. A document is still loaded as it is.
- `addChild` / `ensureChild` in the full-object form report an unknown namespace key (`UNKNOWN_NAMESPACE_PREFIX`) before the parent is read: an input with an unknown key under a missing parent throws `UNKNOWN_NAMESPACE_PREFIX`, not `ELEMENT_NOT_FOUND`.
- `addChild`, `ensureChild` and `update` take an `xml:` attribute (`xml:lang`, `xml:space`) by its key in the value-object form: the `xml` prefix is bound in every document, it threw `UNKNOWN_NAMESPACE_PREFIX`. The write path and `validate.value` read an attribute input by one reader.
- `valuePatterns` compiles each pattern level once and returns the same `RegExp` on the next call.
- The `dialecte` skill gains `references/ask-ladder.md`: an agent's own question about a dialecte goes through `dialecte ask` before any person - the facts recorded before, the definition, the catalogues and api index, then the standard's documents for readers. It follows the ask's `next` line by exit code: `ask pack` and independent readers whose reports `ask verdict` checks, the adjudicator at high effort, and a person last, whose reply `ask answer` (or `lot answer`) records so it is not asked twice. An answer from outside the documents stays unchecked until a person confirms it.
- The `dialecte-lot` skill's standard check runs the cross-check of a decision through `ask --decision --lot`, `ask pack`, the readers' reports and `ask verdict`, and keeps the result next to the plan as well as in the facts ledger; the ask writes the lot's `standard` note itself. The manual cross-check stays for a cli without `ask`. Station 0's discovery list starts with `dialecte ask`.
- **Breaking (channel message):** a `commit` message carries `changeId: string`, one id per change: a Document's commit posts its `writeId`, a Project's undo or redo an id drawn for the step, a store's bulk write one the store draws. The writer's copy and every copy told or reposted to another tab or connection carry the same id, so a listener drops a message whose id it already applied; a commit, its undo and its redo carry three different ids. Listeners comparing whole messages, and code building `commit` messages, add the field.
- **Breaking (Store port):** `Store.commit({ documentId, writeId, creates, updates, deletes, onProgress })` takes its deletes as refs, `deletes: ReadonlyArray<ChangedRecord>` (`{ id, tagName, parentId }`, the parent the record had) instead of ids, and requires its `writeId` (a store no longer generates one: a commit without one is refused `STORE_VALUE_NOT_JSON`, nothing written). A store deletes by `id` and keeps the stored record as the history image: the ref's tag and parent only tell the change. A custom store reads `ref.id` and drops its `writeId` default; code calling `store.commit` passes refs and an id.
- **Breaking (Store port):** `Store.undo` and `Store.redo` take `{ documentId, changeId }` (was `documentId`) and answer `HistoryStep | false` instead of `void`: `{ changeId, changes }`, the id the step was given and what it applied (an undo the commit's inverse, a redo the commit), `false` when there was nothing to step (nothing written, nothing told). A `changeId` missing or not well-formed text is refused `STORE_VALUE_NOT_JSON`, nothing stepped. A custom store builds the changes with `describeHistoryStep({ images, direction })` over its history entry's images (exported, with `describeCommitChanges`, `HistoryStep`, `HistoryImages` and `HistoryStepDirection`). A store that announces tells a commit with `describeCommitChanges` over its arguments under its `writeId`, an undo or a redo with its answer's changes under the `changeId` it was given, and a bulk write under one id it draws per call.
- On a store that announces, a Project matches its own change with the store's announcement of it by `changeId` (it matched by type and document): a commit made on the store directly while a transaction of the same document runs is no longer taken for the transaction's.
- **Breaking** for library copies: `STORAGE_KINDS_VERSION` is 12 (0.11.0: 2), `HUB_PROTOCOL_VERSION` 12 (7) and `ENGINE_WIRE_PROTOCOL` 8 (3). The shared `Query` and `Store` shapes gained `findAncestorsOfEach`, `getChildrenOfEach`, `findDescendantsOfEach`, `getByAttributes`, `readVersioned`, `query.validate` and the hook `Context`; the engine serves the attribute lookup and `readVersioned` over its wire; the commit message carries its changes and `changeId`, and `Store.commit`, `undo` and `redo` their new params and answers. A copy of the library at an older version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`), and a realm or engine of another version is refused as before.
- **Breaking:** the `commit` message of a Project's channel (`ProjectChannelMessage`) carries a required `changes`: `CommitChanges` (`created`, `updated`, `deleted`, each a list of `ChangedRecord` = `{ id, tagName, parentId }`), or `{ unknown: true }` (`UnknownCommitChanges`: read again). A Document's commit (`transaction`, `prepare().commit()`) tells every record it wrote, `beforeCommit` hook writes included: `created` and `updated` with the parent after the write, `deleted` with the parent it had; a record moved under another parent is in `updated` with both parents. An undo, a redo and another connection's commit are told with their exact changes too, on `inMemory`, `local` (IndexedDB) and `sqlite` alike. Past 5,000 refs in one commit, undo or redo, for a commit refused with its connection lost that may have landed, and for a bulk write (its patches carry no tag), `changes` is `{ unknown: true }`. A listener patching a view from `changes` handles both forms; code building a `commit` message (a test, a custom store's announcement) adds `changes`. `ChangedRecord`, `CommitChanges` and `UnknownCommitChanges` are exported. A message at the cap is about 570 KB as JSON (structured clone ~1.3 ms in Chromium); one past it about 120 bytes.
- `query.findDescendants` with a flat collect (a tag name or an array) under an element that is not the document root reads its subtree top-down, one store `getMany` per level, following only the children that can hold a collected tag, instead of reading every record of each collected tag and climbing each one's parent chain (which switched to a whole-document read past 128 reads). Content the definition does not list is followed: an element it does not know, xs:any content, a transparent element, and every branch when a collected tag is itself unknown to the definition. Same answers, except two: each tag's records now come in id order (before, in the store's order), and a descendant placed where the definition allows no such tag, under elements the definition knows, is no longer found there. The element itself is still answered when its own tag is collected. Under the document root and for a path collect, reads are unchanged. In dev perf counters such a call shows `core::store::getMany` calls only: no `get`, `getByTagName`, `count` or `getByDocumentId`. Scenario benches, 16 scope roots on the 8,189-record fixture: from 16 `count` + 16 `getByTagName` (8,192 records) + 7,696 `get` + 16 `getByDocumentId` (131,024 records) to 96 `getMany` moving 1,008 records; the new one-call scenario, given the scope records, takes 5 `getMany` and 992 records.
- `query.findAncestors` walks through `findAncestorsOfEach` for its one element: same answers, and in dev perf counters each store read is now one `core::store::getMany` per level instead of one `core::store::get` (records read unchanged, the start element still read from its ref). Scenario benches: the per-leaf ancestors scenario goes from 192 `get` to 192 `getMany`, the one-fetch scenario from 224 `get` + 16 `getMany` to 32 `get` + 208 `getMany`; calls and records moved are the same in number (a one-element walk reads one level at a time either way).
- `query.getChildren` reads through `getChildrenOfEach` for its one parent: same answers, the parent still read from its ref, and in dev perf counters its parent read is now one `core::store::getMany` instead of one `core::store::get` (records read unchanged). Scenario "one fetch over the leaves of a subtree": `get` 32 → 16, `getMany` 208 → 224, the same 240 records moved.
- `query.getTree` reads level by level and decides for each child, from its tag alone, before reading it: the `select` keys at that level (auto-recursion and the `transparentElements` it sees through included), a tag-only `omit` and `depth`. A branch it cannot keep is never read; `where` and an `omit` with `where` are checked once the child is read, before its own children are. One `getRecords` per level, staged writes and the transaction cache answering first, so a bounded `depth` or a `select` inside a transaction with pending writes no longer reads the whole document. A ref without id reads its root by its tag name first. With no `select`, no tag-only `omit` and no `depth`, one whole-document read stays. Same trees. Scenario "getTree with a narrow select": 1 `getByDocumentId` moving 8,189 records → 1 `get` + 11 `getMany` moving 1,025 records (the tree kept). A child ref naming another tag than its record now raises `ELEMENT_TAGNAME_MISMATCH` on a pruned read, as every batch read does.
- Inside a transaction, a `getTree` of a singleton ref without an id that prunes (a `select`, a tag-only `omit` or a `depth`) now resolves the latest staged record of that tag, as `getRecord` does, instead of the first record of that tag in the whole-document read.
- The in-memory store answers a tag read from a tag index it keeps per document on every write (bulk write, commit, undo, redo, import, document removal): a read walks the records of the tag, not the whole document, and answers in id order as before. On a generated 50 MB document (912,963 records), a one-record tag reads in 0.02 ms instead of 8.6 ms. Its answers are copied by a copier made for the record's shape, faster than `structuredClone`; a caller changing a record it read still changes nothing the store holds.
- `Context` is `QueryContext | CachedContext`, told apart by `kind` (`'query'` or `'transaction'`); a query context carries `readScope`, a transaction context none. `isTransactionContext` reads `kind`. A context built by hand names its `kind`.
- A snapshot's whole-document read is counted in the dev perf tallies (`core::store::getByDocumentId` and its records moved), as every other store read of the query layer.
- The `dialecte-lot` and `dialecte-contributing` skills tell which flow lands a lot. A repository whose main takes changes only through the merge queue (its `.github/workflows/ci.yml` runs on `merge_group` with a `ci-ok` job) is CI-first: the lot runs the repository's pinned cli, checks only `npm run check` and `rules` on its touched files locally, commits on its own branch through the commit hook and lands with `lot land <id> --draft`, which rebases, pushes and opens the draft pull request; CI runs the suite, and the person's go queues it. No hand-over, rehearsal or merge-of-main commit there, whatever `lot status` prints (newer clis refuse the hand-over verbs there). Every other repository keeps the hand-over. The new reference `dialecte-lot/references/ci-first.md` holds the flow and the verbs that go with it (`lot start --on`, `lot forecast`, `lot pr`, `lot review`, `plan mark … superseded`, an overlap narrowed before `--overlap-ok`, the `tdd green` the hook names after a rebase).
- The landing eval cases that were set in core or the cli now name a hand-over package (nsd, plc, scl), so they keep testing the hand-over; two new cases test the CI-first landing.
- The SQLite store answers `findByAttributes` from an attribute index instead of reading the whole tag. Each (tag, attribute) pair a lookup asks of a document is indexed in the project file the first time it is asked, in the background and in short slices, then kept exact by SQL triggers on every write. Until the pair is ready, its lookups are filtered inside SQLite, so only the matching records are read out. On a synthetic document of 60,000 records, looking up one uuid among 20,000 elements took 83 ms before and takes 0.1 ms once the pair is built. Only the pairs that are queried are indexed: the file grows with them (+12 % for two pairs covering a third of the records), and a write costs about twice as much for records of a tag with pairs, unchanged for the others. The file keeps its layout: a project written by this version still opens with an older one.
- `findByAttributes` with a long list of values checks each element against a set built once per call instead of searching the list for every element: a 5,000-value list over 5,000 elements no longer takes quadratic time.
- `project.undo()` and `project.redo()` with nothing to step post nothing and signal no state change, on every store (an IndexedDB project posted a `commit` before).
- `PROTECTED_ROOT` now reads "Root element cannot be deleted or moved"; `INVALID_PARENT_CHILD` is raised by core too, by `tx.move`.

### Fixed

- The push to main never publishes a version at or below npm's latest: a lower or equal version (a downgrade, a typo such as `0.0.8` after `0.8.0`, a version that is not semver, `01.0.0` included) fails the publish run with the reason, and a version npm already has is never published again. A first publish (npm answers E404) publishes. The decision lives in `scripts/publish-guard/run-publish-decision.ts`, run by `_check-npm-version.yml`.
- A push that leaves the version unchanged decides from git alone and never asks npm, so an npm outage cannot fail it. On a version-changing push, a failed npm or git lookup fails the publish run with npm's or git's reason (`npm view --json`; only a success or an E404 counts as an answer), instead of being hidden and read as "npm does not have it".
- A pre-release version (one holding `-`) is published under the `next` dist-tag, never as `latest`, and only when it is above npm's `next` too, so `next` never moves back.
- A missing release tag is recovered: when npm has the version and its tag is missing, the version-changing push (a re-run of the release push, or a revert to a published version) pushes the tag on its own commit, without publishing. A release tag that exists while npm lacks the version fails the run with the reason, instead of failing after the publish.
- `_publish.yml` and `_tag-release.yml` are called by `publish.yml` only (no `workflow_dispatch`, which skipped the guard); `_publish.yml` passes the dist-tag to `npm publish` through the environment.
- `_check-npm-version.yml` says what a merge-queue batch does: its head is published, so the ruleset keeps the queue at one entry per merge.
- The SQLite engine sweeps attribute indexes when it starts: index tables whose record table is gone, and an index missing any of its tables or triggers, are removed (triggers first), so no file state left by an older version or a tool can make a write to a document fail. Pinned as well: the index never refuses a write from any path, a connection that registers nothing included; a build refused for space stays on the filtered answer, and the next lookup after a start queues the build again (lazy); no build runs while an import does; and the store never runs a full `VACUUM`, which could renumber the record rows the index points at.

## [0.11.0] - 2026-11-13

An import names every step from the file to the ready document - waiting, storing, indexing, the dialecte's own steps, checking, applying, finishing - so a progress bar never sits on a finished file: `afterImport` gets `{ report, signal }`, `project.import` tells each file with its place and `onFile`, and the SQLite store tells again the phase it was in after an index build. Breaking at the type level in two places: code that calls a session's `afterImport` itself passes it a context, and a `switch` that was exhaustive over `progress.phase` handles the new phases. The engine wire, the hub protocol and the storage kinds registry are bumped, so library copies of 0.10 and 0.11 do not share an engine. Core pins `@dialecte/cli` 0.6.0; the skills name tiers and procedures, never a host's tool, and the repository commits a tool-neutral `AGENTS.md`.

### Added

- `ImportProgress` is a union by `phase`, each report keeping `bytesRead` / `totalBytes` (the whole file once stored): `waiting` (told once when a file's import is queued behind another import of the project or of the SQLite engine, another tab's included), `storing` and `indexing` as before (`indexing` now names its `index`), then `processing` (`step: 'start'` before the dialecte's `afterImport`, then each step it reports, with `done` / `total` when it counts), `checking` (`done` / `total`: the session's diagnostics and writes checked per chunk), `applying` (`done` / `total`: the session's writes, `0` first, then per batch the store writes, then `total`; told only when there are writes) and `finishing` (the document made ready). New exported types `ImportBytes`, `ImportStepReport`, `ImportFilesProgress`, `ImportFileEntry`, `WriteSessionControl`, and the constant `IMPORT_PROGRESS_INTERVAL_MS` (50). `ImportPhase` and `ImportProgress` gained these phases: a `switch` over `progress.phase` that was exhaustive over `storing` and `indexing` must handle them.
- `afterImport` receives a context `{ report, signal }`: `report({ step, done, total })` tells the import's caller where the hook is (at most one counted report per 50 ms per file, the last of each step always told; ignored once aborted); `signal` is the import's abort, for the hook to stop between steps - core then throws `IMPORT_ABORTED` and keeps nothing, whatever the hook returned or threw. A hook that takes no argument works as before; code that calls a session's `afterImport` itself (a test, a session wrapping another) now passes it `{ report, signal }` - `afterImport()` with no argument no longer type-checks. New exported type `AfterImportContext`. `step: 'start'` is core's: a hook names its steps otherwise.
- `project.import(files, options)`: each report also carries `fileIndex` (from 0), `fileCount` and `fileName` (`ImportFilesProgress`), and `options.onFile(entry)` is told as each file ends with its `ImportEntry` and its `fileIndex` (`ImportFileEntry`: two files may share a name), imported or failed.
- `ImportTarget.writeSession(documentId, ops, control?)`: a store tells `control.onProgress({ done, total })` after each batch of the session's writes; the SQLite engine does per bind, the in-memory and IndexedDB stores once. A custom store may ignore it.
- Dev perf: each phase an import tells is a span `import::phase.<name>`, each step the session reports a span `import::hook.<step>` (`store::`-prefixed in the project's report).

### Changed

- Core pins `@dialecte/cli` 0.6.0 exactly (dev dependency).
- The SQLite engine wire (`ENGINE_WIRE_PROTOCOL` 3) and the hub protocol (`HUB_PROTOCOL_VERSION` 7) carry the new progress union, and the storage kinds registry (`STORAGE_KINDS_VERSION` 2) the new hook context: copies of the library of different versions refuse each other as for any change of what they share.
- After an index build the SQLite store tells again the phase it was in (an index is built in the session's writes and while the document is made ready), instead of `storing`.
- The skills name tiers and procedures, never a host's tool or a model: how each host starts a session, spawns a
  station, loads a skill and arms a deadline is on one page, `dialecte-lot` references/hosts.md; a skill text
  change goes through the skill-eval loop (references/skill-eval.md). The skill-change brief
  eval case is renamed `skill-change-brief-runs-the-skill-eval-loop`, and three cases set on a host without station
  adapters are added.
- The repository commits a tool-neutral `AGENTS.md`; machine notes go in an ignored `AGENTS.local.md`.

## [0.10.0] - 2026-11-11

No breaking change. `getRecords` and `getChildren` read the records they ask by id in one store call, `@dialecte/core/test` reports a missed XML expectation as a failed assertion, the SQLite engine answers a close or a destroy once its project's lock is free, and the testing skill states the test rules.

### Added

- `@dialecte/core/test` exports `XmlAssertionError`. The XML query assertions (`assertExpectedElementQueries`, `assertUnexpectedElementQueries`, `createXmlAssertions`, and the `expectedQueries` / `unexpectedQueries` of `runTestCases`) throw it, named `AssertionError`, when an expected query selects nothing or an unexpected one selects a node, so a test runner and tools report a failed assertion. A query the engine refuses, an absence check whose ancestors are missing, and malformed XML stay plain errors: they are defects of the test. The message text is unchanged.

### Changed

- `getRecords` (and `getChildren`, which reads through it) reads the refs that staged operations and the transaction cache do not answer in one store `getMany`, each id once, instead of one `get` per ref. Results, their order, `undefined` for a missing record and `ELEMENT_TAGNAME_MISMATCH` are unchanged; of several mismatching refs, a staged or cached one throws first, else the first stored one in input order. Dev perf counts one `core::store::getMany` per call and one `core::query::getRecord.miss` per id read, instead of one `core::store::get` per ref.
- The `dialecte-lot` and `dialecte-contributing` skills and the guide page _Delivering a change with agents_ cite the `@dialecte/cli` 0.4.0 command forms: `dialecte record review` is `dialecte lot finding <folder> --round <n> --severity <blocking|should-fix|nit> --at <file:line> <finding>`, `record decision` is `lot decide <folder> <finding> <state>` (the state typed `fix-to-verify`), `record snapshot` is `lot snapshot`, `record standard` is `lot standard <folder> consulted <note> | not-consulted <reason>`, `review delta` is `lot delta`, `dialecte recap` is `lot recap`, and `dialecte handover <lots.json>` is `dialecte handover write <lots.json>` (`--rehash` follows it); the manual fallbacks for an older cli stay. Every station brief now carries three file-write safety lines: edit files with the edit tool; a script that rewrites a file reads it fully before opening it for writing, never both in one expression; never run an ad-hoc script that writes files with a lot's worktree as its working folder, but from the scratchpad or the hand-over folder, naming a worktree file by its absolute path. New eval cases: `review-round-records-lot-commands`, `brief-file-write-safety`.
- Core pins `@dialecte/cli` 0.4.0 exactly (dev dependency). With it, `dialecte skills check` reads the cli's command map: the four-layers diagram of the `dialecte` skill says "a dialecte package", and `dialecte-lot` names the machine's live-runs list in plain words, since no cli command lists them yet.
- The `dialecte-lot` skill carries the lessons of recent lots where a station reads them. Station 0: a discovery pass over the whole cli surface before any test or code, written into the lot's `decisions.md` with each hit reused or its reason; an automatic destructive action starts its brief with an invariant and adversarial cases written before the tests; a step that removes content gets a preservation check per unit and a boundary case; a rename across many cases gives the test station the mapping as a rule and one audit pass before `tdd red`. Station 1: the related tests, `check` and `dialecte rules` run per step, any test edit is followed by `tdd red` again, and each case spells its full title (never a `$` field such as `it.each(...)('$name')` for long names: vitest cuts each field at 40 characters and the `tdd` case ids collide). Review rounds: every round, a verify-only one included, gets its snapshot. Every brief: no real person's name or handle in any file, test values included (a rule the Never list carries too), and every background task stopped, checked with `ps`, before a station reports; the orchestrator checks the same after each hand-back and before READY. The reviewer brief checks the diff against the discovery list and greps for real names from a names file kept outside every repository. New eval cases: `station-zero-removing-hook`, `test-brief-rename-and-checks`, `test-brief-table-titles`, `snapshot-every-round`.
- The `dialecte` skill's testing guide states the test rules, most with a short wrong and right example on the test dialecte: a test is a table of cases; each case calls the unit under test once, through the function with `source.query` / `tx` or through its bound method, never both (the skill no longer asks for the function alone); a refusal asserts what it leaves (the error key, nothing staged, the document unchanged), never a spy on a transaction or query method; records come from a real project, never fakes; a fixture is a whole document, inline up to 40 lines or in a named sibling `.xml` file, never spliced or patched with string replaces; a document variant a case needs is made by a throwaway script whose output `.xml` alone is committed; expectations are structural XPath written by hand from the requirement. The `dialecte-contributing` code rules and the `dialecte-lot` test station link to it.

### Fixed

- SQLite storage: an engine answers a close, a destroy (refused or done) and a failed open only once the browser has let its project's lock go, so a view, another tab or a test checking the lock right after the answer finds it free. Before, the answer could arrive while the lock was still being let go.

## [0.9.0] - 2026-11-06

### Changed

- **Breaking, for the opt-in SQLite surface only.** The app assembles the SQLite engine: one worker file for all its dialectes, and one call that tells the page where it is, both from `@dialecte/core/sqlite`. A dialecte ships its declaration only: no worker, no store named. A local or in-memory project changes nothing. To migrate:

  ```ts
  // before: a worker per dialecte, shipped by the dialecte package
  import { serveDialecteEngine } from '@dialecte/core/engine'
  serveDialecteEngine({ dialecte: SCL_DIALECTE })

  // the factory held the worker's address, and the page offered it to the hub
  import engineUrl from './engine.worker?worker&url'
  const createSclProject = createProjectFactory({ dialecte: SCL_DIALECTE, engineUrl })
  await connectHub({ spawners: [createSclProject.spawner] })
  ```

  ```ts
  // after: the app's one worker file (src/engine.worker.ts)
  import { serveSqliteEngine } from '@dialecte/core/sqlite'
  serveSqliteEngine({ dialectes: [SCL_DIALECTE, NSD_DIALECTE] })

  // the page says it once, before the first project; the factory names no engine
  import engineUrl from './engine.worker?worker&url'

  import { connectHub, registerSqliteEngine } from '@dialecte/core/sqlite'
  registerSqliteEngine({ url: engineUrl, dialectes: [SCL_DIALECTE, NSD_DIALECTE] })
  const createSclProject = createProjectFactory({ dialecte: SCL_DIALECTE })
  await connectHub() // optional: a project opening on `sqlite` offers the engines too
  ```

  - `createProjectFactory({ dialecte })` takes the declaration only: `engineUrl` and `factory.spawner` are gone, and so is `engineUrl` on a `Project`'s params.
  - `connectHub()` takes no parameter: it offers every dialecte the app registered, a later call adding those registered since. `ConnectHubParams` and `HubEngineSpawner` are gone.
  - `@dialecte/core/engine` and `serveDialecteEngine` are gone: `serveSqliteEngine({ dialectes })` from `@dialecte/core/sqlite` serves a project of any dialecte given. A dialecte not given is refused `PROJECT_DIALECTE_MISMATCH` as data, naming the ones given, nothing touched; a worker serving a project keeps refusing any other, of any dialecte, before any lock.
  - A child frame of another origin does not register: its shell does, and it joins through `adoptHubPort`.
  - A dialecte package removes its worker file and its worker build settings (`worker.format`, `base`). An app needs no bundler setting. An app's precache list holds the hub's worker, its one engine worker file and the wasm (with `worker.format: 'es'`, also the engine's chunk `sqlite-engine-*.js`). The worker file also carries the entry's page side (its import registers the storage kind): a size cost of the worker file (about 730 kB minified for the engine and that side together), none for the page. A browser test starts the worker from the `?worker&url` import, not from a plain `new URL(file, import.meta.url)`.

- **Breaking: storage is a registry of kinds, and SQLite plugs in like any store.** Core serves `local`, `inMemory` and `custom`; every other storage type is a kind an entry registers. A local or in-memory project changes nothing. To migrate:
  - **Storage kinds.** `StorageParam` is now `StorageKinds[keyof StorageKinds]`, an interface an entry augments. `{ type: 'sqlite' }` is a type error until the app imports `@dialecte/core/sqlite`, which declares and registers it (as before, the import is the opt-in). A third-party package adds its own kind: `declare module '@dialecte/core' { interface StorageKinds { postgres: { type: 'postgres'; url: string } } }`, then `registerStorageKind({ type: 'postgres', kind: { id, storeOf, testStoreOf? } })` (see "Register a storage kind" in the store guide).
  - **`PROJECT_SQLITE_NOT_IMPORTED` (`D7016`) → `PROJECT_STORAGE_NOT_REGISTERED` (`D7018`)**, for any type no kind is registered for (`meta`: `project`, `type`). Match the new key: `error.key === 'PROJECT_STORAGE_NOT_REGISTERED'`.
  - **`STORE_ENGINE_LOST` → `STORE_CONNECTION_LOST`**, same code `D1018`, same `meta` (`reason`, `writeId`, `outcome`): any store whose project is served elsewhere raises it when it loses its connection. Replace the key where you match it. On SQLite, `meta.reason` is still `host-gone`, `no-heartbeat` or `realm-dropped`, typed `ConnectionLostReason` from `@dialecte/core/sqlite`. Every tab of an app must run the same version: the hub's protocol is 6.
  - **The SQLite-only errors are declared by `SQLITE_ERRORS`**, from `@dialecte/core/sqlite`, no longer by core's catalogue: `STORE_PROTOCOL_MISMATCH`, `STORE_REALM_ID_TAKEN`, `STORE_REALM_UNKNOWN`, `STORE_HUB_SPAWNERS_FIXED`, `STORE_SQLITE_ENGINE_FIXED`, `PROJECT_LAYOUT_OUTDATED`, `PROJECT_ENGINE_UNAVAILABLE`, `PROJECT_ENGINE_BUSY`, `PROJECT_DATABASE_LOST`, `PROJECT_ENGINE_NOT_DECLARED`, `PROJECT_SQLITE_ENGINE_NOT_REGISTERED`. Their keys and codes are unchanged, so code matching `error.key` or `error.code` keeps working; to narrow a key, name the catalogue: `isKnownDialecteError(error, { catalogues: [SQLITE_ERRORS] })` (core's keys alone no longer include them). `throwDialecteError('PROJECT_DATABASE_LOST', ...)` in your code becomes `throwDialecteError(SQLITE_ERRORS.PROJECT_DATABASE_LOST, ...)`. The remaining store and project explanations name no store.
  - **`destroyProject` names its storage.** `factory.destroyProject({ name })` → `factory.destroyProject({ name, storage: { type: 'sqlite' } })`. Any kind works (`local`, `inMemory`, `custom`, a registered one): its store is resolved for the dialecte and destroyed, never opened; a type no kind is registered for is refused `PROJECT_STORAGE_NOT_REGISTERED`, nothing deleted.
  - **One SQLite engine registration per page, of this release's shape.** Copies of `@dialecte/core` in one page (a dialecte package's own copy, a pre-bundled test entry) share the engine the app registered only when their registration has the same shape, and this release changes it: a copy that differs finds no engine, and its project on `sqlite` is refused `PROJECT_SQLITE_ENGINE_NOT_REGISTERED` at open, never at import. Move the dialecte packages to core 0.9.0 with the app and keep one `@dialecte/core` in the lockfile. A project's files are unchanged: a project stored by 0.8 opens as before.

### Added

- `registerStorageKind({ type, kind })`, the `StorageKinds` interface, the `StorageKind` type and `StorageKindDialecte` (what `testStoreOf` is given), from `@dialecte/core`: register how a project of a storage type gets its store (`storeOf`) and, optionally, the store a test project opens on in the test's realm (`testStoreOf`). The registry is shared by every copy of `@dialecte/core` in the realm whose registry has the same shape (a later release that changes the kind's shape or the store contract starts a new one, and a copy that differs finds no kind: `PROJECT_STORAGE_NOT_REGISTERED`); the first registration of a type is kept, the same `id` again does nothing, another `id` is refused `STORE_KIND_TAKEN` (`D1021`, `meta` `{ type, registered, asked }`); core's own types are refused.
- `SQLITE_ERRORS`, the `SqliteErrorKey` type and the `ConnectionLostReason` type, from `@dialecte/core/sqlite`: the errors only SQLite storage raises, and the reasons a call on it is refused `STORE_CONNECTION_LOST`.
- `registerSqliteEngine({ url, dialectes })` and its parameter type `SqliteEngineRegistration`, from `@dialecte/core/sqlite`: `url` a `?worker&url` import of the app's engine worker file, `dialectes` every dialecte it serves (declarations fit; only each id and version are kept). Called once, before the first project; the same URL and the same dialectes again do nothing.
- `serveSqliteEngine({ dialectes })` and its parameter types `ServeSqliteEngineParams` and `SqliteEngineDialecte` (a dialecte as the worker is given it: the declaration erased to the shape every config fits), from `@dialecte/core/sqlite`: the one call of an app's engine worker file. The engine and sqlite-wasm are reached through a lazy import inside it, so a page holds neither; a worker that cannot load that chunk answers every open `PROJECT_ENGINE_UNAVAILABLE`, naming why.
- `PROJECT_SQLITE_ENGINE_NOT_REGISTERED` (`D7017`, declared by `SQLITE_ERRORS`): a project on `sqlite`, opened or destroyed by name, in a realm that can store, with no registration or one that does not name its dialecte; nothing started, the message naming `registerSqliteEngine`. A child bound through `adoptHubPort` is not refused: it goes through its page's engine.
- `STORE_SQLITE_ENGINE_FIXED` (`D1020`, declared by `SQLITE_ERRORS`): a second `registerSqliteEngine` naming another URL or other dialectes; the first is kept, `meta` `{ registered, asked }`. Two versions of one dialecte in one call are refused `STORE_HUB_SPAWNERS_FIXED`, nothing kept.

### Fixed

- A page running a project's SQLite engine itself (no hub) and asked for the same project from another version of its dialecte refuses it `PROJECT_DIALECTE_VERSION_MISMATCH`, as the hub does, instead of joining the engine it runs.

## [0.8.1] - 2026-11-04

### Added

- The `dialecte-contributing` skill forbids naming a tool that consumes the package in any committed file or message (code, tests, skill text and evals, docs, CHANGELOG): the text says what the behaviour is, not who asked for it. The names live in the machine's git config (`dialecte.consumerNames`), never in a repository; from `@dialecte/cli` 0.3.0 `dialecte rules` and `dialecte handover` refuse each in a contributor package, and a file a lot touches that already names one gets that line reworded and listed in the hand-over. New eval case: `no-consumer-tool-name`.
- The `dialecte-lot` and `dialecte-contributing` skills say a lot is ready (`READY`) with `@dialecte/cli` 0.3.1 or later as two commands, `cd <worktree> && npx dialecte handover show <name>` and `npx dialecte handover run <name>`, with what was not verified - never a pasted or retyped card, which goes stale once a record changes; with an older cli the card stays the message, pasted as printed. New eval case: `ready-report-is-show-and-run`; `handover-message-is-the-card` now names the cli it runs with (0.3.0).
- The station agents of a lot are defined once, for every coding agent, in `dialecte-lot` (`references/stations.md`: tier, access - `read`, `review`, `edit` - and role of each of the ten): a host without agent files spawns a general sub-agent from that section; Claude Code's `.claude/agents/dialecte-<station>.md` (written by `@dialecte/cli skills sync` when it installs `dialecte-lot`) are adapters of it. The skill-eval grader is on the strong tier. `dialecte-lot` speaks host-neutrally (deadlines armed with whatever wakes the host, the multi-agent workflow and the sub-agent spawn without Claude Code's tool names) and gets a short _Per host_ note: every host starts a session with `doctor --brief` (the `AGENTS.md` section a sync of `@dialecte/cli` 0.2.2 that installs `dialecte-lot` writes says so; Claude Code's hook runs it). New eval case: `host-without-station-adapters`.
- The `dialecte` skill teaches a local extension in an app: what it is (the app's own dialecte extension, in the package shape, passed at project creation), its folder, its node-tier tests, the product's choices passed per call as a policy (an option or a strategy with the plain behaviour as default, a policy file next to the calling service, composition for additions, never a patch of the output), and promotion to the package (an issue with the folder and its tests; the policy stays in the app). A new section keeps document logic out of the UI: local extension, service, composable or store, component, each owning one thing. New eval cases: `local-extension-with-policy`, `logic-out-of-the-ui`, `promote-a-local-extension`.
- Skills declare their audience (`metadata.audience`): `dialecte` and `dialecte-lot` are consumer skills, `dialecte-contributing` is a contributor skill, installed by `@dialecte/cli skills sync --contributing` (0.2.1) only. The `dialecte` skill says that using a dialecte needs nothing of the contributor skill; `dialecte-lot` says that after the hand-over the pull request goes through the repository's own PR process (an app's own PR skill when the stations run in an app). New eval case: `app-pr-after-handover`.
- Guide page _Delivering a change with agents_: for the person working with coding agents on a Dialecte package, the steps from a plan to a published version in one diagram and one table - who acts at each step, the `dialecte` command it runs, what it records, what can stop it - the review depth by risk class, how to read a hand-over card, and what agents never do. The docs now draw Mermaid diagrams (`vitepress-plugin-mermaid`).

### Changed

- `dialecte-lot` is a consumer skill: an app gets the stations without `--contributing` (sync with `@dialecte/cli` 0.3.0). In an app it loads for the app's Dialecte-scoped code only - its local dialecte extension, the services and composables that call `@dialecte/*` APIs, an extension delivered for promotion - and runs there as a sub-loop over that part, handing back to the app's own process at the hand-over; the rest of the app (its UI, layout, styling) stays under the app's process. It keeps the canon - the stations, test station red then test review then green, the review rounds with the findings ledger, `gate --fast` / `gate --full`, the hand-over, the standard check - and a local extension meant for promotion is delivered to the package's bar. A dialecte package's own steps (the mutation switch, `dialecte rules`, `dialecte contrib` after the full gate, `mutants status` before a hand-over, merge lots onto a moved main) move to `dialecte-contributing` `references/lot-in-a-package.md`; the standard check moves from `dialecte-contributing` to `dialecte-lot` `references/standard-check.md`, with what the station records for the card's `standard` line (`dialecte record standard`). New eval cases: `consumer-app-gets-stations`, `contributor-runs-contrib-before-handover`.
- Core declares itself a contributor package of `@dialecte/cli` 0.3.1 (`"dialecte": { "profile": "contributor" }`, the cli pinned exactly). Its `gate --full` is check, skills check, build, the node tests and the browser-only tests; the docs build and the type bench run in `dialecte contrib`, after the full gate and before the hand-over. The commit hook runs `npm run check`, then `npm run test:hook` (`dialecte gate --hook`: the full gate's test steps, answered by a green `gate --full` of the tree being committed), then `npm run build`. The Definition of Done in `dialecte-contributing` names the contrib step; the guide page _Delivering a change with agents_ describes the gate, the contrib step and the hook, and _Testing_ which tier the hook runs.
- The `dialecte-contributing` and `dialecte-lot` skills run tests with the runner's defaults: full parallelism, no `nice`, no `--maxWorkers`, no `--no-file-parallelism`, no machine lock and no waiting on other sessions' runs, limiting only when the user asks, for the time they say. A failing run is rerun once, serially, on its failing files: failing there too it is a real failure; passing there it is flaky in parallel, a defect reported and fixed at its cause (a wall-clock bound, a shared folder, port or build output, browser state, an inherited environment variable), never answered by throttling; the gate of the next `@dialecte/cli` does this rerun on its test steps. The implementer brief's machine line says the same; a timed bench still runs alone. The flag that runs a gate's steps although a green record of the tree exists is `--no-reuse` (it was `--rerun`, unreleased in a cli). New eval cases: `test-runs-at-full-parallelism`, `brief-machine-line-no-throttle`.

## [0.8.0] - 2026-11-02

### Added

- The `dialecte-lot` and `dialecte-contributing` skills stop re-running a check on a tree that already passed it, with `@dialecte/cli` 0.2.0's records keyed by tree: a second `gate` of the same mode on an unchanged tree runs its hygiene and `tdd` step and answers the rest from its record, `--rerun` only when the person asks or something outside the key changed; `handover run --rehearse` decides per lot and its lines are pasted with the card, never forced with `--full`; a merge onto a main that did not move reuses the branch commit's records, a merge onto a moved main is rehearsed and runs, in the kept clone, only the gate steps the hook does not run; the real commit's hook always runs. `references/landing-changes.md` gives the merge lot's form (`kind: "merge"`, the rehearsal's `tree`, then `--rehash`).
- `listProjects({ dialecteId? })`, from `@dialecte/core/sqlite`: the projects on SQLite storage of the origin, read from its private file system alone (no engine started), each `{ name, dialecteId, state, bytes, lastModified }`, its `state` `current`, `outdated` (stored by another version: delete it, import its files again), `lost` (its database gone), `new` (never written) or `unknown` (its files unreadable now: list again); types `ProjectListing`, `ProjectListingState`. A dialecte's factory gains `destroyProject({ name })`: its project of that name deleted without opening it (an outdated or lost one too), refused `PROJECT_OPEN_ELSEWHERE` while a view has it open. Both refuse `STORE_UNAVAILABLE` where the browser gives no private file system.
- `Store.subscribe(listener)`, optional: a store that several connections share tells each of them every change of the project (`StoreNotice`: `{ type: 'change', message, own }`, the change a connection made told to it before its call settles - a commit's once its progress is told -, a call that changed nothing told to no one; `{ type: 'resync' }` when the connection reached another engine and may have missed changes), and returns the unsubscribe. The SQLite and in-memory stores implement it; a closed store is told nothing until opened again; a listener that throws is reported with `console.error` at each failure, the others told all the same (a progress listener's failures - an import's, an export's, a commit's - are reported once per call). Attaching a blob where it is attached and detaching it from a record it is not attached to change nothing, and announce nothing.
- `ProjectChannelMessage` `{ type: 'document-updated', documentId, timestamp }`: a document's registry entry changed (its name, its path, its metadata); a Project folds it in (its `DocumentEntry.record` read again).
- `{ type: 'sqlite' }` as a test store in `@dialecte/core/test` (`useTestStorage`, or `storage` on `createTestRunner`, `createTestProject`, `createTestHelpers` and `createTestContext`): the SQLite engine run in the test's own process, its file in memory, once the setup file imports `@dialecte/core/sqlite` (else `PROJECT_SQLITE_NOT_IMPORTED`) - a runner's setup file choosing it runs a package's Document and Query suites on SQLite with no test changed, as long as a `createTestContext` by name on it names the project's `dialecteId` (none: `ASSERTION_FAILED`).
- `@dialecte/core/sqlite`, the opt-in entry of SQLite storage: imported once in the app's entry, it registers the `sqlite` storage kind (for every copy of the library of the same storage version in the page, the first import kept) and gives what only SQLite storage uses (the hub, `listProjects`). An app that never imports it emits and downloads none of the SQLite engine's side, its wasm file or the hub's worker; a project opened, or destroyed by name, on `sqlite` there is refused `PROJECT_SQLITE_NOT_IMPORTED` (`D7016`), its message naming the import to add.
- `storage: { type: 'sqlite' }`, a storage option beside `local` (which stays IndexedDB and the default), once `@dialecte/core/sqlite` is imported: the project's data in SQLite on the origin's private file system, one engine per project shared by every tab, window and iframe of the app - through the origin's hub when the page has one (a project offers its dialecte's engine to it as it opens), else run by the page itself; a project the page runs itself is joined there by its other projects of the name. A project made by a dialecte's project factory only: the factory gives the dialecte's version and its engine worker's address (`ProjectParams.dialecteVersion` and `.engineUrl`, set by the factory); one made by no factory is refused `PROJECT_ENGINE_NOT_DECLARED` (`D7015`) at `open`. Where the browser gives the view no worker or no private file system (Node, a private window, a sandboxed or storage-blocked frame) `open` and `destroyProject` are refused `STORE_UNAVAILABLE`, nothing started - but a child its page bound through `adoptHubPort` opens its projects through the page's engine, and its destroys are deleted by a view that runs an engine of the dialecte - at its version when one does (its page first; none: `STORE_UNAVAILABLE`; that view gone before it is done: `STORE_ENGINE_LOST`); a view that cannot store offers the hub no engine. The wasm file is fetched by the engine at its first open, never by the page.
- The origin's hub, `connectHub({ spawners? })` and `adoptHubPort({ port })` from `@dialecte/core/sqlite` (with `createHubPort()` on the realm `connectHub` answers): a SharedWorker through which every tab, window and iframe of an app shares one engine per project on `sqlite` storage. It elects the view hosting each project's engine worker, hands every other view a port to it, and elects another host when that view goes away. The hub's worker itself gone (ended by the browser), each view joins the next hub at once: a call waiting for an engine waits for that hub's, a read made again there; a hub lost within a second of its welcome, or hubs that keep ending (past three at-once joins in a row), refuse the calls `STORE_CONNECTION_FAILED` until a later join, after a growing delay. A hub refused its own lock by the browser welcomes no view (`STORE_CONNECTION_FAILED`, no hub). `connectHub` answers the page's connection (the same one for every call and every copy of the library of the same protocol), or `undefined` where the browser has no SharedWorker or the hub never welcomed the page; a spawner whose engine worker is of another origin is left out. A child view that cannot reach the hub's script (another origin) joins through a port its page makes, `realm.createHubPort()`, whose `unbind()` tells the hub it is gone. A page that freezes or enters the back/forward cache lets its engines go and joins again as a new realm when it comes back; its children are dropped with it and refuse their calls `STORE_ENGINE_LOST` (`meta.reason: 'realm-dropped'`) until bound again: `HubRealm.onRejoined(listener)` is called each time the page is welcomed back (never on its first welcome; it answers its unsubscribe), the page makes each child a new port there, and `adoptHubPort` with it joins the same connection again, its projects kept. A port handed before the child was dropped is kept for that moment, and one handed while the child's first join fails becomes its next join. A dialecte's project factory carries the engine a page offers, `factory.spawner` (the dialecte's id, its version, its engine worker's URL): `connectHub({ spawners: [factory.spawner] })`; a later call adds the engines the page does not run yet (a project opened on `sqlite` adds its own as it opens), and one naming a dialecte the page runs at another version is refused `STORE_HUB_SPAWNERS_FIXED` (`D1019`), nothing of it added, the connection kept - as is a project opened or destroyed on `sqlite` from a factory of such a version, nothing opened. A document that joined through `adoptHubPort` hosts no engine (the spawners it names are not registered), nor does a page that cannot store (no private file system; two versions of one dialecte refused all the same): its own projects on `sqlite` are refused `STORE_UNAVAILABLE` unless its page bound it, and its connection serves to hand ports to its children. An engine's files are fetched when the page first starts one. `connectHub` answers `undefined` when the browser refuses to make the hub's worker (a `DOMException`); any other error thrown making it is thrown. The docs' Dialecte declaration page has a section on it.
- The `dialecte-lot` skill has a skill text change evaluated by loading `anthropic-skills:skill-creator` with the Skill tool and following it: the eval case first, failing on the text before the change; runs with the changed text and with the text before it on the standard and strong tiers, several per configuration, with the same tools; grading by a separate agent that is not told which text produced a run, never by the author; skill-creator's benchmark and viewer handed on with the report (its `Skill evals:` line). The implementer brief, the tier table and the retro gates of `dialecte-contributing` and `dialecte` say the same. The skills also tell every station to leave the files under a repository's `.git` alone, even a lock its own run left or a message says to remove, and to hand a stuck lock to whoever started it; a fixer whose fix is already in production takes the red of its new test on the previous round's snapshot (`dialecte review delta <folder> --round <n> --worktree`), never by putting production back. `dialecte-contributing`: a suite that spawns git clears the inherited `GIT_*` variables before any test, in a setup file registered in the `setupFiles` of every vitest project that runs it - read the config before relying on one. New eval cases: `skill-change-brief-loads-skill-creator`, `fixer-red-from-snapshot`, `git-spawning-test-environment`; `stuck-lock-to-orchestrator` now tests a stale `index.lock`.
- The `dialecte-lot` skill gives every agent and command the orchestrator runs in the background a deadline when it launches it: the station's deadline (the station-to-tier table in `references/model-tiers.md` now gives each station its usual time and its deadline, about 2-3x usual) or three times a duration measured on earlier runs of the same command; Claude Code arms the check at launch (a scheduled check or a monitor), another host polls at the deadline. At the deadline the orchestrator looks at the run itself (its process tree and CPU time, the agent's last activity, `dialecte runs` once the cli has it) instead of waiting on a completion notice that a hung run never sends; it stops a run on what it sees (no new output and no CPU time gained), never on the clock: a run still working past a second deadline is reported as over budget, and under `dialecte handover run`, `gate` and `tdd` the runner's stall watchdog does the kill, the deadline being the backstop. A hand-written commit or merge script in a hand-over is a review finding (hand-overs go through `dialecte handover`); a heavy commit hook is rehearsed while another suite loads the machine, or the hand-over notes the load at rehearsal time. The fix-mode brief adds the never-`git stash` rule the other briefs carry. `dialecte-contributing`: a test that reads the disk, spawns a process or measures time carries an explicit, named bound several times what it takes on a quiet machine (core's `SOURCE_SCAN_TIMEOUT_MS`), and the test review and the review check that every such test has one. New eval cases: `deadline-on-every-background-run`, `scan-test-bound-under-load`, and `review-flags-hand-written-script` as a regression guard.
- `XML_CHARACTER_NOT_ALLOWED` (`D3012`): what a write answers when a record holds a character XML does not allow - a control character below U+0020 but tab, line feed and carriage return, U+FFFE, U+FFFF - in what the writer copies into a file: its value, namespace URI, attribute values and namespace URIs, tag name, namespace prefix, attribute names and prefixes - and, by the export of a file written with the database ids only, its id. (Whether a name is otherwise a valid XML name is not checked.) A transaction (`addChild`, `update`, every write it stages, its hooks' included) and an import session's own writes are refused with it, nothing written; an export (`exportFile`, `project.export`, `getSnapshot({ as: 'xml' })`) of a record already holding one is refused with it, no file. `meta`: `recordId`, `tagName` (when the write names it), `attribute` (its name, when in an attribute), `part` (`'value'`, `'namespace'` for a namespace URI, `'name'`, `'prefix'`, `'id'`), `character` (`U+000B`).
- The `dialecte` and `dialecte-contributing` skills teach the two test tiers: a new test runs in Node on the in-memory store unless it needs a browser API, and then goes into the declared browser-only list with its reason (an IndexedDB-specific test also into the node store-contract list, which runs it on fake-indexeddb); one file is run with `npx vitest run --project node <path>` (or `--project browser`); the Definition of Done runs `npm run test:node` per step, the browser-only list once per lot and `npm run test:browser:all` once before a branch merges. A difference between the tiers is a store or assertion bug: pinned first by a red case in the store contract or beside core's assertion helper, never hidden by moving the test to the browser. No test names its store: the runner chooses it (in Node on the in-memory store under a node vitest project whose setup file calls `useTestStorage`). Assertions take XML text; on a big file, a test checks record expectations (tag, attributes, parent, count) with the query API instead of XPath on the whole export. New eval cases cover each rule.
- The `dialecte-lot` and `dialecte-contributing` skills prove the order of the work with `@dialecte/cli`'s `tdd` receipts: per brief step, a test station (own agent, standard tier) writes the tests and `not implemented` stubs from the brief and the existing code and proves them red with `dialecte tdd red`; a test review (strong tier, read-only) reads only the tests against the spec before any code; the implement station (another agent) changes production code only until `dialecte tdd green`, and sends a test it finds wrong back to the test station. The test code is frozen at the red - helpers, fixtures and snapshots included; every `expect(...)` has a matcher; focus markers (`.only`, `only: true`) are removed before the red; an implementer that edited a test undoes its own edit by hand before handing the case back. The skills say what the receipts guarantee and what they only make visible (an agent with a shell can write them; refusals are kept, rollbacks and reds after a green are flagged for the reviewer). A lot that changes no behaviour is declared exempt in `.dialecte/lot.json` (`{ "tdd": "exempt: <reason>" }`, never committed); the review checks the reason against the diff. A single case may be accepted without a red (`"accept"` in the lot file, a reason each; the review checks each one); a snapshot test's snapshot is written before the red; the skills name what the receipts cannot see (a deliberate throw in production, code written first and a red taken at the base state). The tier table and the briefs reference gain the test station and the test review; new eval cases cover the station order, the exemption, a test frozen after red, and red first through `tdd`.
- The `dialecte-lot` and `dialecte-contributing` skills follow `@dialecte/cli`'s hand-over runner and worktree tools: the agent writes only the lots file and runs `dialecte handover`, rehearses with `dialecte handover run <folder> --rehearse` when the repository has a commit hook, and gives the user the card the command printed as the hand-over message; worktrees are made with `dialecte worktree add`, and after a merge `dialecte worktree prune` lists what goes, its commands handed to the user with their `cd` (its `--yes` asks on a terminal); the orchestrator runs `dialecte gate --fast` (hygiene: nothing staged, no stash entry on the worktree's branch, new files declared) after every agent that hands back. `dialecte-contributing` adds two testing rules: a test owns its temporary folder (never the system's temporary folder itself), and a time bound carries slack and measures only the call under test.
- The `dialecte-lot` skill spawns the `dialecte-<station>` agent a host holds (written by `npx @dialecte/cli skills sync` for Claude Code: model and tools set per station, the reviewer unable to edit files), else a sub-agent on the brief's tier; its "Never" list and the implementer brief add `git stash` (shared by every worktree and session) and every git command that writes the index or the tree (`add`, `rm`, `reset`, `restore`, `checkout --`): the base is read with `git show <base>:<file>`.
- The `dialecte-lot` skill sizes each station's agent by **tier** (`fast`, `standard`, `strong`, `frontier`, or no agent for gates and hand-overs) instead of naming a model, with the station-to-tier table and its rules (escalate one tier after a failed round, never down-tier a correctness review); `npx @dialecte/cli models` says which model a tier is. Briefs carry a `Tier:` line, the retro keeps a token ledger per station and the hand-over message gives the user one usage line. `dialecte-contributing` gains "Reading the standard": markdown first, the converted text kept private, and a cross-check by independent readers and an adjudicator for every decision that changes what the engine does or accepts.
- The `dialecte-contributing` and `dialecte-lot` skills send agents to `@dialecte/cli`'s contributor commands: `rules` (the code-rules self-check), `gate --fast` / `gate --full` (the Definition of Done with the real counts), `new verb` (a scaffold in the house style) and `handover` (the guarded commit-by-lots script); and say how to wait on a long run (in the background, on its PID or the harness's notice, with a bound, judged on its exit code and log - never a `pgrep -f` that matches its own wait).
- The XSDs of core's test dialecte ship with the package: `@dialecte/core/test/xsd/test.xsd` (it imports `test-ext.xsd`, next to it), so a test can validate a document of the test dialecte against its schema (`xmllint --schema`) without a core checkout.
- `requiredChoices({ definition })` in `@dialecte/core/utils`: the choices an element's content model requires (where `childOccurrences` reads each alternative as optional), with how many times each is taken and its branches in order - per branch, how often it holds each child and the choices it requires in turn. Types `RequiredChoice`, `ChoiceBranch`.
- `childOccurrences({ definition })` in `@dialecte/core/utils`: how often each child may appear under an element (`{ min, max }`, `max` undefined when unbounded), read from its resolved definition, a choice and repeated groups included.
- **Agent skills ship with the package**, in `skills/`: `dialecte` (how Dialecte is split, what to reuse before writing a helper, hooks, testing), `dialecte-contributing` (changing Dialecte: where a change goes, the gates, the code rules) and `dialecte-lot` (delivering a change as stations - red-first implementation, an independent review loop capped at three rounds, a commit-by-lots hand-over, a retro). Install them for your coding agent with `npx @dialecte/cli skills sync`. Guide page _Working with AI agents_. The skill's API index (`references/api.md`) lists every method by what it is for, generated from the JSDoc summaries and the new `@intent` tags; `npm run skills:generate` refreshes it, `npm run skills:check` fails when a skill cites what does not exist or a public method has no summary or `@intent` (every public method of the project, document, query and transaction now has both).
- `STORE_DUPLICATE_ID` (`D1009`): what a store answers when a write would take an id the store already holds - a record created (`bulkWrite`, `commit`) with the id of a record of the document, or a document registered with the id of a registered one. `meta` carries `documentId` and, for records, `recordIds` (each refused id once); `detail` says which ids the document already holds and which the write gives twice.
- `STORE_CLOSED` (`D1010`): what a store answers to an operation started after its `close()`, until it is opened again; `meta` carries `storeName`.
- `STORE_READ_FAILED` (`D1011`): what the SQLite project store answers when its database fails under a read (the failure as `cause`), including the reads a bulk write makes before writing (the document's table, the ids it already holds); a failure while writing keeps the write's own key (`STORE_COMMIT_FAILED`, `STORE_BULK_ADD_FAILED`, `STORE_BULK_UPDATE_FAILED`, `STORE_DELETE_FAILED`), but for a write the file could not grow for (`STORE_QUOTA_EXCEEDED`).
- `STORE_VALUE_NOT_JSON` (`D1015`): what every store answers to a write handing it a value that is not plain JSON, in a record or in document metadata; `detail` names the value and the field holding it. Nothing of the write lands.
- `STORE_UNAVAILABLE` (`D1016`): what the SQLite project store answers when the browser gives the page no private file system (a private window) or a worker no synchronous file access; nothing is created. `meta` carries `project`.
- `STORE_QUOTA_EXCEEDED` (`D1017`): what the SQLite project store answers when the origin has too little storage left - for a new project's files, or for an import (eight times the file's size and at least 1 MiB, less the project's free pages: a project file measured up to 7.5 times the XML it was imported from), nothing created or registered (`meta`: `project`, `needed` and `available`, in bytes); and when the file system refuses any write for want of space (an import, a commit, a bulk write, a document registered, updated or removed, an undo or a redo, a blob's change), nothing of it applied (`meta`: `project`, and `available` when the file system says it).
- `PROJECT_ENGINE_UNAVAILABLE` (`D7006`): what a call through the hub answers when no open view can start the project's engine worker, or the engine never said it opened; and what a destroy answers when the project is still being destroyed past the open budget, or the page was suspended before the hub granted it; and what a page answers when the engine worker it started gives no answer to its open within 30 seconds, or stays silent, not busy, for the heartbeat timeout while a new connection waits to be adopted - that worker is ended, the other views' calls in flight on it refused `STORE_ENGINE_LOST` (`host-gone`), and the next call starts another engine; through the hub such an engine is replaced the same way.
- `PROJECT_ENGINE_BUSY` (`D7007`): what opening a project's engine answers when another engine still holds it (another tab, or a worker that did not stop) past the budget; `meta`: `project`, and `budgetMs` (its lock waited for) or `retriedOn` (its files still busy).
- `PROJECT_DIALECTE_MISMATCH` (`D7008`): what opening a SQLite project answers when its file was stored by another dialecte (nothing of it written), and what an engine answers when asked for a project of another dialecte than its own - an `engineUrl` pointing at another dialecte's worker - before it takes any lock or file. A SQLite project is the dialecte's and the name's: projects of one name under two dialectes are two projects, each its own files and its own engine; the hub refuses no view for a dialecte.
- `PROJECT_DIALECTE_VERSION_MISMATCH` (`D7009`): what a view's call answers when the project's engine runs another version of the dialecte than the view.
- `STORE_PROTOCOL_MISMATCH` (`D1012`): what joining the hub answers when another version of the library holds it, and what a page answers an engine speaking another wire (the engine's worker ended): every view of an app runs the same build.
- `STORE_REALM_ID_TAKEN` (`D1013`): what joining the hub answers for an id another connected view already uses.
- `STORE_REALM_UNKNOWN` (`D1014`): what the hub answers a view that speaks to it without having joined, or after it left - a child whose page went before it said hello.
- `STORE_ENGINE_LOST` (`D1018`): what a call to a project engine served from a worker answers when that engine is lost - `meta.reason` is `'host-gone'` (the engine ended, on its own or with what hosted it), `'realm-dropped'` (the hub dropped this view with the page that bound it - frozen, gone, or unbinding it: every call is refused so until the page binds it again with a new port) or `'no-heartbeat'` (it sent nothing for too long while the call waited: it may still finish), with `meta.writeId` for a commit or an import. Ask `getWriteOutcome({ writeId })` before writing again: it answers `'running'` while the write's answer has not come.
- `PROJECT_DESTROY_FAILED` (`D7010`): what destroying a project answers when its files are still there afterwards (another tab or worker holds one). `meta` carries `project`, and `budgetMs` when its worker gave no answer. A file held a moment longer (a worker just ended letting go of it) is waited for within the destroy's budget, and so is the lock of an engine the page ended for giving no answer to a close (still held after that budget: `PROJECT_ENGINE_BUSY` through the hub, `meta`: `project` and `budgetMs`; `PROJECT_OPEN_ELSEWHERE` in direct mode).
- `PROJECT_OPEN_ELSEWHERE` (`D7011`): what opening a project answers when another tab or window has it open and no shared connection between them exists; and what destroying a project answers, on every store, while another connection - of the same page or of another tab - has it open, nothing removed (close that connection, then destroy). `meta` carries `project`, and `connections` (the others open) where the store counts them.
- `PROJECT_DATABASE_LOST` (`D7012`): what opening a SQLite project answers when its files hold data but none of them is its database any more (the database file's header damaged by the disk or another program). Nothing is opened or changed - before, a new empty database was made in its place and the project read empty; every later open answers the same until the project is destroyed: `destroy()` on the same Project instance whose `open` was refused removes what that store holds, without opening it, and `open` then makes it again, empty. `meta` carries `project`. A project whose files never held data (an install or a creation that ended early) opens as a new project.
- `PROJECT_NAME_INVALID` (`D7014`): what every store answers, before it is built, for a project whose name or dialecte id is empty, `.` or `..` (a SQLite project's files sit in a directory named after both, which no directory can be: its private file system threw a raw `TypeError`).
- `PROJECT_DESTROYED_WHILE_AWAY` (`D7013`): what a view's calls answer when it comes back to its SQLite project - its page back from a freeze or the back/forward cache, its engine started again - and the project was destroyed meanwhile by another tab (and maybe made again under its name). Every project file carries the id it was created with; a view tells it as it comes back, and an engine never makes the project again empty for it: nothing is opened in its place, nothing of a project made since is read. `meta.project` names the project.
- `@dialecte/core/engine`: `serveDialecteEngine({ dialecte })`, a dialecte's engine worker entry - the project engine on the origin's private file system, served to every view of the project through ports. The entry carries no SQLite wasm of its own: the engine is handed the consumer's one wasm file (`sqlite3-<hash>.wasm`, emitted once by the consumer's bundler for every dialecte), and ships no sqlite-wasm worker chunk. A call to it hears all its progress before its answer, on any machine: the ticks travel on the call's own port, under an id the call sends; an export its caller aborted before the answer is `EXPORT_ABORTED`. A project on `sqlite` storage starts it - through the origin's hub when the page has one, else in the page itself.
- `PROJECT_LAYOUT_OUTDATED` (`D7005`): what the SQLite project store answers when a project file was stored by another version of the library (another layout of the file); nothing of the file is written. `meta` carries `layoutVersion` (the file's) and `expectedLayoutVersion` (the library's); delete the project and import its files again.
- Type `ImportTarget`: what an import writes through - the store operations it needs (`registerDocument`, `getDocument`, `removeDocument`, `bulkWrite` for the file's records), `writeSession` for its session's writes once every record of the file is stored (a create of an id the file gave refused `STORE_DUPLICATE_ID` as one the document holds), and `markReady`, the one way a document becomes ready (refused `DOCUMENT_NOT_REGISTERED` once the document is no longer the import's own, `importing`). `runImport` takes one, `parseXmlFile` a `ParseTarget` (`bulkWrite` and `writeSession`); a `Store` is not one. A store runs its own import against a target of its own, so a `close()` after the import started does not cut it short.
- **A dialecte declares itself once.** `defineDialecte({ id, version, configs, defaultConfigKey, extensions?, createHooks? })` returns a frozen `DialecteDeclaration`: the dialecte's identity (the engine stores it with each project) and package version (a client and its engine must run the same one), every one of its configs with the default key (`UNKNOWN_CONFIG_KEY` when the default names none of them), its extension modules and a hooks factory, called once per Project so no hook state is shared between projects or realms.
- `createProjectFactory({ dialecte, engineUrl })` returns the dialecte's project factory: every config, the default key, the dialecte's extensions merged under the consumer's, a fresh hooks instance per project; per call a consumer chooses only `storage`, its own `extensions` and `dev`. The factory carries `dialecte`, `spawner` (the dialecte's engine as a page offers it to the hub: `connectHub({ spawners: [factory.spawner] })`) and `engineUrl`, the address of the dialecte's engine worker, the URL its module exports from a `?worker&url` import of its worker entry.
- Types `DialecteDeclaration`, `DefineDialecteParams`, `CreateProjectFactoryParams`, `CreateProjectParams`, `ProjectFactory`. Doc page `api/dialecte`: what a dialecte provides and what core derives.
- `@dialecte/core/test`: `createTestRunner({ dialecte, storage? })` and `createTestProject({ dialecte?, sourceXml, targetXml?, storage?, dev? })` build each test project from the declaration - every config, the default key, the dialecte's extensions and its own hooks instance per test project, the source (and target) imported under the default config. Without a `dialecte`, `createTestProject` takes `TEST_DIALECTE`, core's own declared test dialecte (its one config under the key `default`, as before); `runTestCases` is built from it. `storage` names the store the test projects run on (the local store by default, `{ type: 'inMemory' }` or `{ type: 'sqlite' }` on request). `createTestContext` takes a `store` to read, or a `databaseName` to open the local store by: one of the two.
- `createTestHelpers({ dialecte, storage?, schemaName?, extraChecks? })` in `@dialecte/core/test`: every test helper of a dialecte from its declaration - `runTestCases`, `createTestProject`, and, bound to the default config, `createTestRecord`, `assertExpectedElementQueries` / `assertUnexpectedElementQueries`, `assertValidXml` / `assertValidXmlTestCases`. The runner checks every case's XML against the schema before the suite runs (all invalid cases at once) and the test project checks its source and target (required attributes may be left out), each against the config the fixtures are imported under: a runner call and a test project take a `configKey` (the default config when absent, `UNKNOWN_CONFIG_KEY` for a key the dialecte does not declare); a runner call's own `dialecteConfig` replaces the config under that key. `extraChecks` (`testCases`, `fixture`) are a dialecte's own checks, run once the schema check has passed; a test project skips them with `skipExtraChecks: '<why>'`. `schemaName` names the schema in the messages, the dialecte's `id` by default; `storage` is the test projects' store, a test project's own `storage` winning. Types `CreateTestHelpersParams`, `TestHelpers`, `TestHelperExtraChecks`, `TestHelperProjectParams`, `XmlAssertions`, `XmlSchemaAssertions`.
- **The import runs inside the store.** `Store.importFile({ file, options, writeId?, onProgress?, signal? })` registers the document `importing`, parses the file with the dialecte's import session, stores it batch by batch, applies the session's writes and sets it `ready`, next to the data; it answers `{ record, recordCount, diagnostics, perf? }` and leaves nothing of a file that fails or is aborted. `InMemoryStore` and the local store run it with the `runtime` they are built with (the project passes its configs and hooks); the SQLite engine runs it in its worker. Core exports the one pipeline every store runs, `runImport(params, { onProgress, signal })` (`params.perf`, optional: the perf its stages are timed on, shared with the store's own target), with types `StoreRuntime`, `RunImportParams`, `ImportFileParams`, `ImportFileOptions`, `ImportFileResult`, `ImportControl`, `ImportProgress`.
- `Store.getWriteOutcome({ writeId })`: what became of an import asked by the id its caller chose - `'running'`, `'applied'` or `'not-applied'` - after a lost connection, before reading again. The id is kept on the document as `DocumentRecord.writeId`. Type `WriteOutcome`; `importOutcomeOf` answers it from a registry for a custom store.
- Import progress and abort: `project.import` / `importFile` options `onProgress` (told `{ phase, bytesRead, totalBytes }` after each stored batch, never awaited: a listener that never answers, rejects or throws neither holds nor fails the import, its failure reported with `console.error`; `phase` is `'storing'`, or `'indexing'` while a store builds an index of the document - the SQLite project store does, before the document is ready, and edits of other views wait meanwhile; type `ImportPhase`) and `signal` (aborts at the next batch, nothing of the file remains). `IMPORT_ABORTED` (`D5005`). `parseXmlFile` takes the same `{ onProgress, signal }` as a second argument.
- `ImportSession.recordTagNames`: a session names the tags whose records `beforeImportRecord` is handed; the other records pass it by, no ancestry handed for them.
- `perf.snapshot()` and `perf.merge({ report, prefix })`: a realm's spans, tallies and `timeOrigin` as data, folded into another realm's perf under `<prefix>::`, spans shifted onto its timeline. `createPerf({ enabled, timeline: false })` keeps spans off the shared timeline. Types `PerfSnapshot`, `PerfSpan`. With `dev.perf` on, each import's stages land on `project.perf` as `store::import`, `store::import::register`, `decode`, `parse`, `standardize`, `hooks.record`, `insert`, `hooks.after`, `writes.after`, `finalize`.
- `removeUnfinishedImports({ store, isRunning? })`: what a store does as it opens - remove every document left `importing`, but those `isRunning` names (an import still running; it may answer asynchronously), each row read again before it goes so an import that ended meanwhile stays.
- `createTestRunner` calls (`withExport` / `withoutExport`) and `createTestProject` take a `configKey`: the fixtures are imported under that declared config (they were always imported under the default one); a call's `dialecteConfig` replaces the config under that key.
- `createTestContext({ databaseName, storage? })` in `@dialecte/core/test`: the store of the project named, of the kind `storage` names (the local store by default) - an in-memory project's records are read by its name.
- **The export runs inside the store.** `Store.exportFile({ documentId, options?, onProgress?, signal? })` reads the document's records next to the data, parent by parent and `batchSize` children per call (never the whole document in one call), writes them as XML with no DOM - formatted (4 spaces, CRLF, a text value on its element's line) or compact (`options.indent: false`) - and answers `{ file, filename, perf? }`, `file` a `Blob` of UTF-8 XML (`application/xml`). Options `indent`, `withDatabaseIds`, `batchSize` (`EXPORT_BATCH_SIZE`, 2000, exported). A write on the document while it is exported, through any connection, restarts it once; a second fails it with `EXPORT_CONFLICT` (`D5006`). `onProgress` is told `{ recordsWritten, totalRecords }` after each written batch, never awaited; `signal` aborts it with `EXPORT_ABORTED` (`D5007`). `InMemoryStore`, the local store and the SQLite engine run it; core exports the one export every store runs, `runExport(params, { onProgress, signal })`, with types `RunExportParams`, `ExportSource`, `ExportFileParams`, `ExportFileOptions`, `ExportFileResult`, `ExportControl`, `ExportProgress`. With `dev.perf` on, each export's stages land on `project.perf` as `store::export`, `store::export::read`, `store::export::write`, `store::export::assemble`.
- **Writes identified on every store.** `Store.commit` takes the caller's `writeId` (generated when absent), kept on the commit's history entry (`ChangeLogEntry.writeId`); `getWriteOutcome({ writeId })` answers a commit too: `'applied'` once committed until its document is removed - after its undo, and after a later commit discarded it - `'not-applied'` for a refused commit or an id no write carried. `writeOutcomeOf({ documents, writeId, committed })` answers it for a custom store, beside `importOutcomeOf`.
- `parseXmlDocument({ file })`: the DOM of an XML file, in the page; `PARSE_ERROR` when it is not well-formed.
- Types `ProjectExportParams`, `ProjectExportResult`, `ProjectExportResultWithDocument`, `ProjectExportResultMaybeDocument`, `ParseXmlDocumentParams`.
- Core's store contract suite and the project's store switch also run in node, on the in-memory store and on IndexedDB through `fake-indexeddb` (`npm run test:node`). The testing guide says how a package picks the store of its runs (the runner's default, `useTestStorage`, set by its setup file) and what a test may rely on whichever the store.
- `parseDocumentPath({ path })`: a document's path - its folders, then its file name, joined by `/` - read apart into `{ folders, fileName }` (type `DocumentPathParts`). A path is relative and written one way only: no empty folder or file name (no leading or trailing `/`, no `//`), no `.` or `..`, no backslash, no invisible format, separator or control character (Unicode Cc, Cf - bidi overrides, zero-width characters, the byte order mark -, Zl, Zp), well-formed and in Unicode NFC, each folder or file name at most 255 UTF-8 bytes and the whole at most 1024 (`DOCUMENT_PATH_SEGMENT_MAX_BYTES`, `DOCUMENT_PATH_MAX_BYTES`, `DOCUMENT_PATH_SEPARATOR`, `DOCUMENT_PATH_INVISIBLE_CHARACTER`). A path breaking a rule is refused with `DOCUMENT_PATH_INVALID` (`D7030`), `meta.path` the path as given, `detail` the rule; nothing is rewritten.
- **A document's path in the project.** `DocumentRecord.path` (`substations/north.scd`): where a document sits - its folders, then its file name, which is always its `name` + `extension`. `Project.importFile(file, { path })` / `Store.importFile({ options: { path } })` (`ImportFileOptions.path`) and `initEmptyDocument({ path })` place a document as it is registered, its name and extension taken from the path's file name (an extension its config reads). `Store.updateDocument(id, { path })` moves and renames a document (the name follows; the extension stays the document's), `updateDocument(id, { name })` on a document with a path renames the file name in it; type `DocumentUpdates`. A path breaking a rule, naming another file, or changing the extension is refused with `DOCUMENT_PATH_INVALID`; a place another document holds - the same path, or one a folder of the other's - with `DOCUMENT_PATH_TAKEN` (`D7031`, `meta` `documentId`, `path`, `takenBy`); nothing is written. An update takes `name`, `path` and `metadata` only (`DOCUMENT_UPDATE_FIELDS`; any other key, `status` too, is ignored on every store), and checks a stored path again only when it gives a `path` or a `name`. Every store applies the same rules in the same order; helpers for a custom store: `assertDocumentPlace`, `applyDocumentUpdates`, `pathHolderOf` (type `PathHolderCandidate`). An export is named after the path's file name. `Project.import` of several files takes no path (`ImportFilesOptions`): one handed a `path` anyway rejects the call with `DOCUMENT_PATH_INVALID`, no file touched.
- `ELEMENT_TAGNAME_MISMATCH` (`D2004`) carries `meta: { id, expectedTagName, actualTagName }`: the tag the ref named and the tag the record holds.
- `summarizeOperations(operations)`: what staged operations write, one count per record as the commit merges them (a record created then updated is one creation, created then deleted nothing) - `{ creates, updates, deletes, byTag }`, `byTag` in tag order. Types `OperationsSummary`, `OperationCounts`.
- `createSeededRandomUuid({ seed })` in `@dialecte/core/utils`: a stand-in for `crypto.randomUUID` whose ids follow from a seed - the same seed gives the same sequence, each id in the layout of a version 4 UUID. No vitest needed: a Node script installs it to mint the same ids on every run. Types `UuidShaped`, `CreateSeededRandomUuidParams`.
- `evaluateExpectations(query, { expectations })` in `@dialecte/core/helpers`: checks what a document holds against expectations written before the script that builds it, with no DOM - per expectation a tag, optional attribute values (`where`), an optional element it must be under (`under`) and an optional exact `count` (at least one without it, none with `0`). Every expectation is answered, met or failed with the count found and a sentence (`expected 2 Part under Assembly, found 1`); on a prepared transaction's `query` it checks what `commit()` would write. Types `Expectation`, `ExpectationScope`, `ExpectationFailure`, `ExpectationsOutcome`, `EvaluateExpectationsParams`.
- An optional `explanation` per code in error and diagnostic catalogues: `{ when, fix, docs? }` - when it is raised, the usual fix, the docs page. `defineErrors` entries and `DiagnosticCatalogueEntry` take it; every entry of the core catalogue (`ERROR_CATALOG`) has one. Type `CatalogueExplanation`.
- `useTestStorage(storage)` in `@dialecte/core/test`: the store every test helper opens its projects on when a call names none (`createTestRunner`, `createTestProject`, `createTestHelpers`, `createTestContext`), for the whole process - a runner's setup file calls it, `useTestStorage({ type: 'inMemory' })` for a node test project; a call's own `storage` still wins, and `undefined` gives the local store back. It is never read from an environment variable.

### Changed

- Every function exported from `@dialecte/core`, `@dialecte/core/utils`, `@dialecte/core/helpers`, `@dialecte/core/test`, `@dialecte/core/sqlite` and `@dialecte/core/engine` says in its JSDoc what a caller gets and, with an `@intent`, what a caller reaches for it to do: the skill's API index (`skills/dialecte/references/api.md`, `api.json`, what `dialecte api find` answers from) now lists them, one section per entry after the method table. 47 exports that only core's own code calls (the context-level reads behind `doc.query`, staging and overlay steps, snapshot and tree-filter steps, store plumbing, the write-path guards, core's own test helpers) are tagged `@internal` and left out of the index; they stay exported, unchanged.
- The `dialecte-contributing` skill: every new public function or method - an export of any `package.json` entry, the test entry included, or a member of `project`, `doc`, `doc.query` or `tx` - gets a JSDoc summary and an `@intent` in the same change, even where the functions beside it carry none (an export not meant for callers is tagged `@internal`); `skills:generate` then `skills:check` run in the gate on every change. With a package pinning a cli older than 0.2.0 (read with `npm ls @dialecte/cli`), its commands run as `npx @dialecte/cli@^0.2.0 <command>`, never `@latest`. New eval cases: `new-test-helper-documented-and-checked`, `new-helper-export-without-neighbours`, and `new-export-summary-and-intent` as a regression guard.
- **Breaking:** `StorageParam` has a new member, `{ type: 'sqlite' }`: an exhaustive `switch` over `storage.type` (or a `Record` keyed by it) no longer compiles - add a `case 'sqlite'`.
- The store is documented for its users: SQLite storage (what to import, a dialecte's engine worker and its library build, what an app precaches), every store error with what to do (`/api/project#store-errors`, where the `explanation.docs` of the store and engine errors that linked no section about them now point), and a guide to implementing a store. The in-memory store's `reconcile` warning names `sqlite` beside `local`.
- A write whose engine is lost (`STORE_ENGINE_LOST`) is never made again on its own: a Document's commit and a Project's import now carry an id and ask, once, what became of them - a commit that landed resolves as committed; otherwise the refusal carries `meta.outcome` (`not-applied`, `running`, `unknown`; for an import that landed, `applied` with `meta.documentId`: the document is in the project and broadcast, its diagnostics lost). A commit that may have landed (`running`, `unknown`) reads its document's history again; a prepared commit refused `not-applied` can be committed again. An undo, a redo or a removal refused so reads the project's documents and history again first. Whatever the store told of the lost write is broadcast.
- **Breaking:** `ProjectChannelMessage` has a new member, `document-updated`: an exhaustive `switch` over its `type` needs a case for it.
- **Breaking:** on a store that announces its changes (`sqlite`, `inMemory`, a custom store with `subscribe`), a Project's `channelName` is a channel of its own, `dialecte::project::<name>::<instance>`, where it reposts every change of the project and posts its own (one no call of the Project made - a write on a store held directly, a Document of an earlier open - folded and posted once no Project call runs; every change told while it opens, its own or another connection's, folded in the order told once its documents are read; a fold that fails as no call awaits it, a `doc.subscribe` callback throwing, reported with `console.error`): listen through `project.createChannel()` or `doc.channelName`, never a name built by hand. Two in-memory projects of one name in a page hear each other through their store, not the BroadcastChannel; two dialectes' projects of one name no longer hear each other. A call that changed nothing (an undo or a redo with nothing to step, an unknown document removed or updated, an update to what a document holds, an empty bulk write, a blob attached where it is or detached where it is not) is no longer announced there; a new document may be told in its steps (`init-empty-document`, then `commit` for its first records). A resync (the store reached another engine) wakes the Project's Documents and posts `{ type: 'resync' }` on the channel (see the next entry). `local` keeps the name's channel as before.
- **Breaking:** `ProjectChannelResync` (`{ type: 'resync', timestamp }`) and `ProjectChannelEvent` (`ProjectChannelMessage | ProjectChannelResync`): a Project on a store that announces its changes posts a resync on its channel once it has read its documents and history again (its store reached another engine; more changes told while it opened than it holds), so a listener reads again what it shows. A listener typed `ProjectChannelMessage` now gets a member outside that union (an exhaustive switch that throws on an unknown type throws on it): handle `'resync'`, and type the listener `ProjectChannelEvent`. A Document subscriber that throws no longer stops the Document's other subscribers.
- **Behaviour change:** every dialecte now also reads `.xml` files, in addition to the extensions its config lists (`io.supportedFileExtensions`): an import of a file named `*.xml`, an import's `path` and a new document's `path` ending in `.xml` (compared lower-cased, the file name's case kept in the document's `extension`). A dialecte that listed only its own extension (`.nsd`) now also accepts `.xml`, and its test projects (`createTestProject`, `createTestHelpers`, `createTestRunner`, which import `source.xml` / `target.xml`) open. An extension neither listed nor `.xml` is still refused (`Unsupported file type`, `DOCUMENT_PATH_INVALID`, whose message lists `.xml` once). A new document without a path still gets the config's first extension (`.xml` for an empty list, which gave none); an export names its file with the document's own extension, as before.
- **Breaking:** `new InMemoryStore(name)` and `new DexieStore(name)` (and a Project on them) refuse a project named with nothing, `.` or `..`, or of such a dialecte id, `PROJECT_NAME_INVALID`, as every store does; they took any name.
- **Breaking:** `updateDocument` takes no `status` (`DOCUMENT_UPDATE_FIELDS` is `name`, `path`, `metadata`): a status handed is ignored, as any other key it does not take. Only its import marks a document ready, once every record and write of its session is stored: a status set through another connection while an import ran could leave a SQLite document ready without the session's writes or its indexes.
- **Breaking:** an in-memory project is its dialecte's and its name's, as a SQLite one: two dialectes' projects of one name in a page are two projects. A Project made by a dialecte's project factory or test helpers tells its store its dialecte (`new Project({ dialecteId })`, `new InMemoryStore(name, { dialecteId })`); `createTestContext({ databaseName })` takes the project's `dialecteId` to read it (`project.dialecteId`, readable now). A Project or store given no dialecte keeps a state per name: a project made by a dialecte's factory or test helpers and a plain `new Project` (or `new InMemoryStore`) of the same name no longer share their in-memory state. The local (IndexedDB) store stays keyed by name until it moves to SQLite; the local store's BroadcastChannel stays keyed by name.
- **Breaking:** `Store.close()` returns a promise on every store, settled once the connection counts no more: its running operations ended and, for a store shared across tabs, its hold let go - a destroy of the name asked after it, from this page or another tab, is not refused for it. `Document.close()` and `closeTestContexts()` return that promise too: await them before destroying the project. Never await a close inside an operation of the same store (a hook, a transaction callback): it waits for that operation.
- `project.close()`'s console report after 10 seconds names the files of the imports it still waits for. An import whose dialecte hook never settles keeps a close waiting for good: nothing aborts a hook, so an import hook must settle (the IO hooks page says so).
- **Breaking:** a Project's `open`, `close` and `destroy` run one at a time, in the order called, and a call made from an `open`, `close` or `destroy` call on is refused (`PROJECT_NOT_OPENED`) until the last `open`, `close` or `destroy` called has settled - an `open` once it has read the project's documents - (`open(a)` twice without waiting: the first caller's calls are refused until the second has settled). `open` on a Project already open - on another project or on the same one - first closes it as `close()` does: `state.documents` then holds only the new open's documents (a document of the previous project was left in it, `openDocument` returned a Document bound to the new project's store, and a write of the previous project still running - a batch import's later files, a document made or removed, an undo, a redo, a blob's change, a Document's commit - landed in the new project's state or channel). A batch `import` and a Document belong to the open they were made in: a file whose turn comes after it closed is a failed entry `PROJECT_NOT_OPENED`, and a Document's commits are told to no later open. The Documents of the previous open answer `STORE_CLOSED` when the store is made for each open (`local`, `sqlite`, `inMemory`); a `custom` store is the same one opened again. `close()` now also waits for the project's writes running (a document made or removed, an undo, a redo, a blob's change, a Document's transaction or prepared commit - before, a commit in flight was refused `STORE_CLOSED` and the edit lost) and the work other realms' messages started, empties `state.documents` and drops the Documents' subscriptions; `openDocument` on a closed project answers `PROJECT_NOT_OPENED` first. An `open` whose store refuses, or whose documents cannot be read, closes again the channel and the store it opened. `queryFirst` and `queryAll` answer `PROJECT_NOT_OPENED` on a project not open, and when it closes or another opens while they run; they could return an empty or partial answer, or one mixing two projects. A Document's transaction or prepared commit started once a close is called is refused `PROJECT_NOT_OPENED`, nothing written, as the Project's own writes are. A close still waiting after 10 seconds says once on the console what it waits for (imports, writes) and goes on waiting: never await `open`, `close` or `destroy` inside a hook or a transaction callback.
- **Breaking:** `assertValidXml` (from `createXmlSchemaAssertions` and `createTestHelpers`) takes one object: `assertValidXml({ xml, label?, requireComplete? })`. Was `assertValidXml(xml, label?, { requireComplete? })`. Type `AssertValidXmlParams` replaces `AssertValidXmlOptions`.
- **Breaking:** the XML assertions of `@dialecte/core/test` read XML the same way in node and in a browser, with one engine: libxml2 (`libxml2-wasm` `0.7.2`, pinned exactly, bundled into the `@dialecte/core/test` entry; the main entry does not load it), instead of the page's `DOMParser`, `XMLSerializer` and `document.evaluate`. `assertExpectedElementQueries`, `assertUnexpectedElementQueries` (and `createXmlAssertions`), `runTestCases` (`createTestRunner`, `createTestHelpers`) and `assertValidXml` / `assertValidXmlTestCases` (`createXmlSchemaAssertions`) all go through it. A runner's cases now run in node.
- **Breaking:** the query assertions take XML text only, `{ xml, queries }`: a caller holding a page `Document` serializes it. An assertion call parses its text once for all its queries; the runner parses a case's output once for its expected and unexpected queries, and parses an `assertOn: 'custom'` case's `xmlString`.
- **Breaking:** `splitXpathIntoSteps` is no longer exported from `@dialecte/core/test`.
- A failed query assertion says why in labelled lines: the query, the steps that matched (`step k of n`), the step that failed, where the last match sits (its positional path and line; `line ≥ 65535` past the last line the engine keeps), what the failing step finds without its predicates under every match (`nearby`: up to ten candidates with the attributes the predicates name, or `none: <tag> has no <name> child`, naming the same local name in another namespace with the prefix to type), and the XML around it, cut at 200 lines. An unexpected node found is printed with its place; a missing ancestor of an unexpected query fails as `Unexpected element check unreliable`. A query with a top-level `|` is reported as a whole. A query the engine refuses (a syntax error, a prefix the namespaces do not bind, an expression answering a value) fails as `Query refused` with the reason; nothing is written to the console.
- Text that is not well-formed is refused with `<label>: malformed XML - <line>:<column> <libxml2's reason>` (`queried XML` for the query assertions, the fixture's label for `assertValidXml`), and an XML declaration after leading XML whitespace or a byte order mark with `<label>: malformed XML - the XML declaration must be the very first characters ...`. As in XPath 1.0: namespace declarations are not attributes (`@*` and `count(@*)` leave them out), the XML declaration and the whitespace around the root are no nodes of the document, and an expression naming a prefix no namespace is bound to is refused, whatever the document. `project.export({ xmlDocument: true })` is unchanged.
- Core's own tests run in two tiers: `npm run test:node` runs every test file in node on the in-memory store (`node`, with the store contract and the project's store switch also on IndexedDB through `fake-indexeddb`: `node-indexeddb`, and the Document and Query suites again on SQLite: `node-sqlite`), `npm run test:browser` the files that need a browser (the store contract on IndexedDB and on SQLite over OPFS, the engine workers, the save dialog, `xmlDocument: true`, the IndexedDB-specific cases), each listed with why; `npm run test` runs both, `npm run test:browser:all` the whole suite in Chromium (CI, before a merge). The testing guide describes the tiers and how a package picks the store of each.
- **Breaking:** a store `createTestContext` opens by its project's name (no `store` given) is a connection of its own, so the project's `destroy()` is refused `PROJECT_OPEN_ELSEWHERE` while it is open: call `closeTestContexts()` (new in `@dialecte/core/test`) first.
- **Breaking for the in-memory and the local store:** `destroy()` is refused `PROJECT_OPEN_ELSEWHERE` while another connection of the project is open - another store of the name in the page, or (local store) in another tab - and removes nothing; it removed the project under that connection before. Close the other connections, then destroy. A store whose destroy is refused stays counted open, as it was, unless closed meanwhile. Two connections destroying at once are both refused (the local store: in one page; two tabs destroying a local store at once may both go ahead). A project whose destroy is refused is closed all the same, as by `close()`: call `destroy()` again once the other connection closed; a Document's `destroy()` refused keeps its connection. A store closed counts open no more, and a destroy lets the operations it still runs complete first (a store of another tab counts until they end); a store destroyed counts open no more either, until its next operation; on the SQLite store, one whose destroy went ahead then failed (`PROJECT_DESTROY_FAILED`) likewise connects again on its next operation. A connection made while another connection's destroy runs either counts - the destroy refused, its data kept - or waits for the destroy and reads the project empty; it never fails, and never reads the old data after a destroy that resolved (across tabs in direct mode, the engine's lock keeps one tab's engine at a time, as ever). A store counts open from its `open()` or its first operation, used without `open()` too, until its `close()`; an operation started on a store while its own destroy runs goes on once the destroy has ended, and keeps it from nothing - on the local store, one started just before the destroy and still waiting for that store's hold of the project is not waited for (the local store goes in a later release). Destroys of a store run one at a time. A local store's reads after its own destroy answer empty (they threw `DatabaseClosedError`). The SQLite store, not released yet, answers the same, through the hub and in direct mode alike.
- The SQLite project store's page cache follows the device's memory (`navigator.deviceMemory`, 4 GiB when the browser does not report it): 64 MiB per GiB, between 64 and 512 MiB, outside imports as during them; it was a fixed 64 MiB outside imports. On a device of 8 GiB and more, deleting a tenth of a 500 MB document takes about 4.5 s instead of about 10 s.
- **Breaking:** `prepared.summary` counts records as the commit writes them, no longer staged operations: a record updated twice, or created then updated, counts once; it gains `byTag`, the counts per tag.
- **Breaking** (tests): `createMockRandomUUID({ seed? })` (`@dialecte/core/test`), and so the ids `runTestCases` gives elements created during `act`, are UUID-shaped ids of a seeded sequence (seed 0 by default), no longer a counter (`"0"`, `"1"`, ...). An assertion on a created element's id reads it from `createSeededRandomUuid({ seed: 0 })`. The testing guide's examples target record ids as the export writes them, `_temp-idb-id`.
- `@sqlite.org/sqlite-wasm` (`3.54.1-build1`) and `comlink` (`4.4.2`) are dependencies of `@dialecte/core`, pinned to exact versions: the SQLite project store runs on them. An install of core now brings them. A project's files whose install fails (a file that cannot be opened) are kept: sqlite-wasm removed the whole project when its install failed. An engine running an older sqlite-wasm than 3.54.1 (an `overrides` entry, a stale install) refuses to open any project with `ASSERTION_FAILED` naming the version (`meta`: `project`, `sqliteVersion`), before it takes the lock or touches a file: such a version removes the whole project when an install fails.
- **Breaking:** `project.export` takes one object and answers the file: `project.export({ documentId, indent?, withDatabaseIds?, xmlDocument?, download? })` returns `{ file: Blob, filename }`, the store's export. `xmlDocument: true` also answers the DOM, parsed from the compact file in the page (pass `indent: false` to export once); `download: true` (or `{ filename }`) also saves the formatted file - the save dialog is asked before the export runs, while the click still counts as the user's gesture, a dialog refused for a lapsed gesture falls back to a download, and any other failing save is thrown. Was `project.export(documentId, { withDatabaseIds, withDownload })` returning `{ xmlDocument, filename }`. The parsed DOM is the document the records make; its attributes also hold the namespace declarations written into the file; the compact file writes a text value's carriage return as `&#13;`, so the DOM keeps it.
- **Breaking:** a document still `importing` cannot be exported: `exportFile` refuses it with `DOCUMENT_NOT_REGISTERED`, as a document not registered.
- **Breaking:** the `Store` port has a required member more, `exportFile`: a `{ type: 'custom' }` store runs `runExport` with a source of its own (its reads and the per-document write version).
- The exported XML is written by core itself, no longer by the browser's `XMLSerializer`: the same bytes in every browser (the Chromium bytes of before, but for the compact file's `&#13;` for a text value's carriage return; a file exported from Firefox may differ from what Firefox wrote).
- **Breaking:** `project.exportBlob` takes one object, as `export` does: `project.exportBlob({ blobId, download? })`, `download: true` (or `{ filename }`) saving the blob - under another filename the save dialog is opened before the blob is read. Was `project.exportBlob(blobId, { withDownload })`; type `ExportBlobOptions` replaced by `ProjectExportBlobParams`.
- **Breaking:** `saveToDisk` throws a failing save instead of logging it and resolving; a save dialog refused because the user's gesture lapsed (work awaited before the save) falls back to a download of the same file, and one the user cancels still saves nothing.
- `Project.import` / `importFile` hand each file to the store (`Store.importFile`) and keep only the project state and the broadcast.
- **Breaking:** an import left unfinished (a tab closed mid-import) is removed when the store opens - `InMemoryStore.open` and the local store's `open` do it; the project no longer sweeps at open nor every five minutes. The local store keeps an import another tab or frame still runs: each import holds a Web Lock while it runs (where Web Locks are missing, every unfinished import is removed).
- **Breaking:** `Perf` has two more members, `snapshot` and `merge`: a hand-written `Perf` or test double adds them (`NOOP_PERF` has them).
- **Breaking:** `project.importFile` throws a plain `Error` from an import hook as `IMPORT_FAILED`, the `Error` as its `cause` (it threw the `Error` itself); a failed entry of `project.import` is unchanged.
- **Breaking:** the `Store` port: `importFile` and `getWriteOutcome` are required members; `get(id, documentId)` requires the document (no lookup across documents); `updateDocument` no longer takes `importingAt`. A `{ type: 'custom' }` store implements the two new members (`runImport`, `importOutcomeOf`) and removes leftovers as it opens (`removeUnfinishedImports`).
- **Breaking:** `resolveStore({ name, storage, runtime, perf? })` takes one object, with the runtime its store imports with.
- **Breaking:** the dev perf names of the import are `store::import::*` (see Added); the `core::import::*` names and the per-batch `core::store::bulkWrite` span are gone.
- **Breaking:** the in-memory store holds one state per project (its dialecte and its name) in a page, as IndexedDB holds one database per name: every in-memory store, and every in-memory project, of that project reads and writes it. `close()` keeps it; only `destroy()` frees it - an in-memory project never destroyed keeps its memory until the page goes, and a test that builds an in-memory store or project under a fixed name without destroying it leaves its data to the next one of that name in the same worker. A placeholder (`writable: false`) never reads, keeps or frees the state of its name: it reads empty, and its `destroy()` leaves the data.
- **Breaking:** records are values on every store: the in-memory store copies what it is handed and what it hands out, as IndexedDB always did - a caller changing a record, a document, a changelog entry or a blob entry it wrote or read no longer changes the store. The copies cost the in-memory store time on large documents (a whole-document read of 184,000 records takes about 0.4 s). What a store keeps is plain JSON: see the next entry.
- **Breaking:** every store keeps plain JSON values only, in records and in document metadata: strings, finite numbers, booleans, null, and arrays and plain objects of them, nested at most 512 levels counted from what a write hands (its list of records or patches, or the document). A Date, a Map, a Set, NaN or Infinity, a BigInt, a function, a symbol, an instance of a class, a raw JSON value (`JSON.rawJSON`), an object with a `toJSON` method (never called), `undefined` in an array, a cycle or a value nested deeper is refused with `STORE_VALUE_NOT_JSON` (`D1015`) before anything of the write lands, in memory, on IndexedDB and on SQLite alike, in the same order (the in-memory store and IndexedDB kept a Date, a Map or a Set as given; the in-memory store kept a function as given, IndexedDB refused one in a created record with `STORE_BULK_ADD_FAILED` and threw the raw `DataCloneError` elsewhere). A field holding `undefined` is dropped: it reads back absent, `updateDocument(id, { name: undefined })` leaves the name and `updateDocument(id, { metadata: undefined })` no longer clears the metadata. A proxy over a plain object (a reactive object) is kept as the plain object it reads as. Write a date as its ISO string or a number. An import whose session says a diagnostic that is not plain JSON (a function in its `meta`) is refused `STORE_VALUE_NOT_JSON` by every store, nothing of the file kept. Hand values that read the same each time: one that does not (a getter answering something new) is kept as it read for one store and may be read again by another. The check costs a write about 0.3 ms per 1,000 records, and the copy the in-memory and IndexedDB stores keep about 0.6 ms.
- **Breaking:** a project `createTestProject` opens inside a running test (its body or a `beforeEach`) is destroyed when that test ends, so a test that forgets it leaves no store behind - and a project opened in one test can no longer be used in a later one: open it in `beforeAll` (or at module scope), where it stays the caller's to destroy. A destroy by the caller as well is harmless.
- **Breaking:** a store closed by `close()` refuses every operation started after it with `STORE_CLOSED` (`D1010`, `meta.storeName`) until `open()` again, on every store; an operation already running completes - the IndexedDB connection closes once it has, and `open()` and `destroy()` wait for it; an `open()` followed by a `close()` before it ends is refused, the store staying closed - and the other connections of the name go on. On IndexedDB most operations threw the raw `DatabaseClosedError`, a commit `STORE_COMMIT_FAILED`, a running operation could fail midway, and registering a document reopened the database; in memory every operation went through. `document.close()` closes the project's store, which every document of the project shares: every document taken before is refused from then on; once the project is opened again, take them again with `project.openDocument`.
- **Breaking:** the list reads of every store answer in id order - `getDocuments`, `getByDocumentId`, `getByTagNameInDocument`, `getBlobsByDocument`, `getBlobsByRecord`, `getStandaloneBlobs` - as IndexedDB always did; the in-memory store answered in the order written. The query results built on them (`getRecordsByTagName`, the record of a tag, `findByAttributes`) now come in the same order in memory and on IndexedDB.
- **Breaking:** `ChangeLogEntry.writeId` is required: a `{ type: 'custom' }` store writes it on every history entry. Entries an IndexedDB project kept from before have none.
- **Breaking:** every store keeps a record as its type has it - `id`, `tagName`, `namespace` (`prefix`, `uri`), `attributes`, `value`, `parent` (`id`, `tagName`, or `null`), `children` - and drops any other field the object carries at its top, in its namespace or in its parent, after checking the whole record as JSON; a bulk-write patch's extra fields are dropped the same way. The in-memory store and IndexedDB kept them; the SQLite project store never did.
- **Breaking:** a commit on a document still `importing` is refused with `DOCUMENT_NOT_REGISTERED`, nothing written, on every store (as an export of it); an import's own bulk writes go on as before.
- **Breaking:** a blob entry (`addBlob`) and a reference attached to a blob (`attachBlob`) hold plain JSON values only, as records and document metadata do: a value that is not JSON is refused with `STORE_VALUE_NOT_JSON`, nothing written, after the owner document (`DOCUMENT_NOT_REGISTERED`) or the blob (`STORE_BLOB_NOT_FOUND`) is checked. A field holding `undefined` is dropped.
- **Breaking:** every store keeps well-formed text only: a string or an object key holding a lone surrogate (`!text.isWellFormed()`) - in a record, a patch, a commit (its `writeId` too), document metadata, a document's name, path or other field as registered or updated (a `path` handed to `importFile` is refused before, with `DOCUMENT_PATH_INVALID`), a blob entry or reference, an imported file (`&#xD800;`) or a diagnostic its import session says - is refused with `STORE_VALUE_NOT_JSON`, nothing written, where any value that is not JSON is refused (a commit checks its `writeId` right after its document). The in-memory store and IndexedDB kept such text; the SQLite project store would read it back changed (U+FFFD in its place), so the stores would differ. Every store keeps well-formed text as written, the SQLite project store included (a leading byte order mark kept), and an id or a tag name a call looks up that holds a lone surrogate names nothing on any store, unless IndexedDB data written before already holds that key: it still answers to it. A record or a document already holding a lone surrogate on IndexedDB still reads as it is, but a write handing it back whole is refused: write it well-formed first (`text.toWellFormed()` turns each lone surrogate into U+FFFD).
- **Breaking:** an imported text value is trimmed and collapsed on XML whitespace only - space, tab, carriage return, line feed: each run of text (between two tags, comments or other markup) loses that whitespace at its ends and each inner run of it becomes one space, as before; every other character JavaScript counts as whitespace too is kept as written (a no-break space - also as `&#160;` -, a leading byte order mark, U+2028, U+3000), but a vertical tab and a form feed, which XML does not allow (below). They were dropped at a value's ends and collapsed into one space inside it. The export (`exportFile`, `project.export`) and `getSnapshot({ as: 'xml' })` trim a value of XML whitespace only, so they write them back (a value of no-break spaces only is written as text, no longer as an empty element). An `xsi:type` value padded with one of them is read as a type whose name holds it (it was read without it): before a prefix, it starts that prefix, bound nowhere, and the value is kept as written; otherwise it is part of the type's local name. CDATA is kept as written, as before. Documents imported before keep the values they were stored with.
- **Breaking:** a character XML does not allow - a control character below U+0020 but tab, line feed and carriage return, U+FFFE, U+FFFF - is never imported from a file nor written into one. A file holding one in a text value, CDATA or an attribute value, as written or as a character reference (`&#11;`), fails its import with `PARSE_ERROR` (`meta.reason` `'not-xml-character'`, `meta.character` `U+000B`; `detail` names the element and the attribute), nothing kept. Before, a vertical tab or a form feed at the ends of a text value was dropped as whitespace (inside it, collapsed into a space), so such a file imported and exported cleanly: it now fails. Every other such character, and any in CDATA or an attribute value, was imported as written and its export was a file no XML parser reads. A transaction or an import session writing one - in a value, a namespace URI, a name or a prefix - is refused with `XML_CHARACTER_NOT_ALLOWED`, and an export of a record already holding one too; a name a hook gives a record on import is refused by the export, not by the import. A record stored before that holds one (IndexedDB data) cannot be exported, and a transaction writing it again - an update of another of its attributes, a child of it deleted, which updates it, a clone of its subtree - is refused: write it without the character first, in an update that replaces that value. (A lone surrogate, the rest of what XML does not allow, every store already refuses.)
- A commit's progress (`onProgress(current, total)`) is told once the commit has landed, on every store: a listener reading the store sees the whole commit, and a listener that throws or rejects is reported with `console.error` - the commit stands whole, undoable (in memory it was left half written with no history entry; on IndexedDB it was rolled back).

### Removed

- **Breaking:** `buildXmlDocument`, `BuildXmlDocumentParams`, `xmlDocumentToString`, `formatXml` (of the XML build module; the `formatXml` of `@dialecte/core/utils` stays), `downloadFile`, `exportDocument` and the types `ExportDocumentOptions`, `ExportDocumentResult`, `ExportDocumentParams`: the store writes the XML (`Store.exportFile`), `project.export` answers the file, its DOM (`xmlDocument: true`) and its save (`download`); `parseXmlDocument` gives the DOM of a file. `TEMP_IDB_ID_ATTRIBUTE_NAME` stays.
- The `xml-formatter` dependency.
- **Breaking:** `IMPORT_HEARTBEAT_MS`: an import no longer says it is alive; the store that runs it knows.
- **Breaking:** `STALE_IMPORT_MS`: no timed sweep; a store removes every unfinished import as it opens.
- **Breaking:** `DocumentRecord.importingAt`, and `importDocument` with its types `ImportDocumentParams` / `ImportDocumentResult` - `runImport` and `Store.importFile` replace them.

### Deprecated

- `dialecteConfig`, `extensions` and `hooks` on `createTestRunner` and `createTestProject`: the dialecte in parts, one config under the key `default` and one hooks instance shared by every project. Declare the dialecte with `defineDialecte` and pass it as `dialecte`. Both forms keep working; a per-case `dialecteConfig` or `hooks` on `withExport` / `withoutExport` still applies over either.

### Fixed

- The SQLite engine refuses a project named with nothing, `.` or `..` (`PROJECT_NAME_INVALID`) before it asks for the project's engine lock, on open and on destroy: it answered `PROJECT_OPEN_ELSEWHERE` while another engine held that lock.
- `@dialecte/core/test` exports every type its functions' signatures name: `XmlAssertions` (what `createXmlAssertions` returns), `XmlQueriesParams` and `XmlQueriesWithNamespacesParams`, so a dialecte re-exporting the query assertions types them without reaching into core's sources.
- A test project `createTestProject` opens inside a running test is destroyed after every other `onTestFinished` hook of that test, whatever their order of registration: a wrapper's teardown registered before the project was opened still finds it open. A project opened outside a running test (a `beforeAll`) stays the caller's to destroy: vitest offers no way to tie its teardown to that suite.
- core's `package.json` declares its shipped test entry as production for `dialecte tdd` (`"dialecte": { "tdd": { "production": ["src/test"] } }`): an edit there is code, not test code.
- An empty value on an attribute with a `default` or `fixed` value is kept, on import and on every write (`addChild`, `ensureChild`, `deepClone`, `update`): it is read empty and exported empty (`a=""`), overriding the default. It was dropped, so the attribute read and exported its default and a file saying `a=""` came back saying the default. An attribute with neither still drops an empty value, and `undefined` / `null` still remove an attribute: to remove an attribute with a default, `update` it to `undefined` (`''` now stores an empty value). `addChild`, `ensureChild` and `deepClone` with `''` on an attribute fixed to another value now throw `FIXED_VALUE_VIOLATION`, as `update` does, a `deepClone` of a record imported with such an empty too (import keeps it). The empty was silently dropped and the export wrote the fixed value.
- A session create reusing an id the file gave is refused `STORE_DUPLICATE_ID` at the session's write on the SQLite store, the id named as one the document holds, as on the others: it was refused only at the id index's build (`phase: 'indexing'`), as an id "given twice". An import marks ready only the document it registered: on the in-memory and local stores, another document registered `importing` under its id meanwhile was marked ready in its place.
- A browser that refuses to estimate the storage an origin has left no longer fails a SQLite project's creation or import with its own error: it is trusted, as one that tells no quota.
- An import started while a SQLite project's engine gives back the free pages a dead import left no longer commits its window at every step of it: the give-back waits until the import has ended.
- A SQLite project's engine whose failed import could neither roll back nor commit its last window (a lost file handle, no memory) closes and is started again on the file, where it went on with a transaction left open: every later write failed to begin, and the next import's end committed the failed import's rows and left the connection unsynchronised until a restart. The worker running it ends (its clients find their host gone and the next engine starts); in the page, the next call starts a new engine. A call the broken engine still gets is refused `STORE_ENGINE_LOST` (`reason: 'host-gone'`), a read made again on the next engine. An engine's close closes its database whatever failed before it, and a SQLite module loaded without `loadSqlite` refused at the start closes the database it was handed, as every failed start does.
- `getWriteOutcome` of an import that failed and whose removal failed too answers `not-applied` on the in-memory and SQLite stores, where it answered `running` until the next start: their store sees every import of the project, and a document `importing` whose import does not run is a leftover. `importOutcomeOf` and `writeOutcomeOf` take `isRunning` for a custom store that knows it too. The local store still answers `running` (it sees no import of another tab) until it moves to SQLite.
- A Document whose state subscriber throws as a transaction starts or ends takes the next transaction; it refused every later one `CONCURRENT_TRANSACTION`.
- `project.destroy()` removes the project a refused `open` was for (its store closed again and never opened); it did nothing, or - on a Project that had opened another project before, or when an `open` was called while the destroy waited for the imports in flight - destroyed that other project.
- `formatXml`, `formatEmbeddedXml` and `dialecte-xmlfmt` drop XML whitespace only (space, tab, carriage return, line feed) between elements: a no-break space, a byte order mark or U+2028 next to a child is text, kept with the element's content as written. They were dropped as whitespace, changing the text.
- `assertValidXml` names a byte order mark before the XML declaration ("the byte order mark (U+FEFF) before it"); it called it whitespace. A no-break space there is not whitespace: the parser's own message says what is wrong.
- A commit that creates and deletes one record leaves nothing of it after its redo; in memory and on IndexedDB the redo brought it back. A commit deleting a record it also updates keeps that record, in its history, as the commit left it before the delete; its undo gives back the record as it was before the commit.
- An undo or a redo over records a bulk write changed since (outside history) writes them as the history holds them, on IndexedDB as in memory: a deleted record created again by a bulk write is overwritten by the undo, which failed on IndexedDB.
- `doc.prepare` and `prepared.commit()` throw `CONCURRENT_TRANSACTION` while another transaction is open on the Document, as `doc.transaction` does: a prepare inside a transaction, two prepares at once, or a prepared commit inside a transaction staged against records the open transaction was about to overwrite, and the later commit lost the other's writes (an element orphaned).
- An exported file keeps each text value on its line (`<Item>2025-08-04 10:59:16</Item>`); it was written wrapped in a newline and indentation, which added whitespace to values (a strict XML reader saw a different value) and made a file with many text values noticeably larger. An element holding text and children is now written as is on one line, where whitespace text used to be inserted between them. The XML of `getSnapshot({ as: 'xml' })` is written the same way.
- A child a wildcard of its parent admits, and that the parent does not declare, is exported at the wildcard's place in the parent's content model; it was written after every declared child, where a schema validator refuses it when the wildcard comes first (an element of another namespace under an extension element whose `xs:any namespace="##other"` precedes its children). The child's namespace is read from its declared tag: a child whose tag the dialecte does not declare, like a child no particle admits or one every admitting wildcard has no room left for (`maxOccurs`), still goes last. Such a child that was written last now moves before the declared children when the parent's wildcard comes first: an output compared against the former order (test fixture, snapshot) changes. `getTree` and `getSnapshot` order their children the same way. `orderByConfigSequence` takes the dialecte's `definition` (optional) to place them so; without it, a child outside the sequence goes last as before.

A store refuses what it cannot apply whole, on IndexedDB and in memory alike:

- **Breaking (in-memory store):** A create of an id the document holds, or one id twice in the same write, is `STORE_DUPLICATE_ID` and nothing of the write lands - in memory the record was overwritten; on IndexedDB a bulk write threw the raw `BulkError` and a commit wrapped it twice as `STORE_COMMIT_FAILED`. An import whose file yields one record id twice (`useCustomRecordsIds`, or an import hook creating an id the file holds) fails on the in-memory store too, the document removed, instead of keeping the last record.
- **Breaking (in-memory store):** A commit updating a record the document does not hold is `STORE_RECORD_NOT_FOUND` before anything is written - the undo entry carried no `before`, so the undo of it threw. A commit with several faults is refused for the first of: the document not registered, an update of an absent record, a taken id - the same on every store.
- **Breaking (in-memory store):** A write to a document that is not registered is `DOCUMENT_NOT_REGISTERED` - in memory it created the records of a document nobody registered; on IndexedDB it was a raw `InvalidTableError`.
- **Breaking (in-memory store):** Registering an id already registered is `STORE_DUPLICATE_ID` - in memory the document and its records were replaced.
- A structured error thrown inside a commit keeps its key on IndexedDB; it was wrapped as `STORE_COMMIT_FAILED`.
- A document that is not in the store reads as absent on IndexedDB too: `get`, `getByDocumentId`, `getMany`, `getByTagNameInDocument` answer empty and `count` answers 0 for a document never registered or removed (here or in another realm), as the in-memory store did; IndexedDB threw a raw `InvalidTableError`.
- An in-memory project closed and opened again under its name finds its documents, as a local one does; it found an empty store.
- The in-memory store applies the scalar fields of a bulk-write patch (`tagName`, `value`, `parent`, `namespace`); only `attributes` and `children` were merged, the rest was dropped. A patch removing attributes with `attributes` given as `undefined` no longer throws in memory. On IndexedDB a field given as `undefined` in a bulk-write patch is now left as it is; it was cleared.

## [0.7.0] - 2026-10-21

### Added

- **A `Diagnostic`** - what an import hook (and, later, a validation rule) says about one record of a document, in the shape of the language-server protocol: `code`, `severity` (`error` | `warning` | `information` | `hint`), `source` (who said it), `message`, `ref` (the record, and the attribute when it is about one), `related` (the other records it involves) and `meta` (what it is about, as data). Plain data, so it crosses a worker boundary as is. A dialecte declares its codes in a `DiagnosticCatalogue` (`source` + `codes`, each with its severity, family and default wording), builds one with `createDiagnostic(catalogue, code, { ref, meta, related, message? })` and a consumer narrows one with `isKnownDiagnostic(diagnostic, { catalogues })` - matched on the pair `source` + `code`, so two dialectes may share a code.
- The import of a file returns what its import session had to say: `parseXmlFile` and `importDocument` carry `diagnostics: Diagnostic[]`, always present (`[]` when nothing). `Project.import` returns them with each file's entry (below).
- `Project.importFile(file, options)`: one file, the imported document returned (`ImportedDocument` - `fileName`, `documentId`, `recordCount`, `diagnostics`) or the failure thrown, for a caller that has one file and wants the throw.

### Changed

- **Breaking:** `Project.import(files, options)` returns one `ImportEntry` per file, in the order given, and no longer rejects for a file. An imported entry is `{ status: 'imported', fileName, documentId, recordCount, diagnostics }` - `diagnostics` what the file's import session had to say (`[]` when nothing; an open union, narrowed with `isKnownDiagnostic`). A failed entry is `{ status: 'failed', fileName, error }` - nothing of that file lands or is broadcast, the next file is still attempted, and `error` is the structured error of what failed: `PARSE_ERROR` for a malformed file, a dialecte's own error when its import hook threw it, or `IMPORT_FAILED` (`D5004`, new) wrapping anything else, its `detail` the message and its `cause` the thrown `Error` (kept for a console; an entry is plain data, `cause` excepted). The call rejects only for what is about the call: an unknown `configKey` (`UNKNOWN_CONFIG_KEY`, checked once before any file is touched) or a project not opened, closed or destroyed (`PROJECT_NOT_OPENED`). It returned `{ documentId, recordCount }[]` and rejected at the first failing file, the files after it not attempted: a caller that read `results[0].documentId` calls `importFile`; one that imports several files reads the entries.
- A project imports one file at a time: `import` and `importFile` calls made while another import runs wait for it, in call order, so two imports never interleave on the registry (on IndexedDB, a document removed under a sibling's write reopened the database). **Breaking:** `close()` returns a promise; `close()` and `destroy()` wait for the file in flight before closing the channel and the store, so it lands, is in the store and is broadcast; an `importFile` call made after `close()` rejects `PROJECT_NOT_OPENED`, and in an `import` of several files the files after the one in flight are `failed` entries keyed `PROJECT_NOT_OPENED` (nothing of them stored), the call still resolving. A closed project refuses every method that reads or writes the store with `PROJECT_NOT_OPENED` (`openDocument`, `export`, the registry reads, the blobs); it threw a store error or, in memory, went on.
- **Breaking:** the import hooks are one session per file. `IOHooks` loses `beforeImportRecord` and `afterImport`; it gains `createImportSession({ documentId, configKey })`, called once per file imported, which returns an `ImportSession` holding those two hooks. The state a dialecte keeps between the records of a file is now that file's only - two imports can no longer share it, and no reset at the end of `afterImport` is needed. `AfterImportResult.warnings` (an `ImportWarning[]`, which core dropped) becomes `diagnostics` (a `Diagnostic[]`, which core returns); `ImportWarning` is removed.
- `parseXmlFile` takes `configKey`, given to the import session.
- **A document is whole or absent.** `importDocument` registers the document with `status: 'importing'` and sets it to `'ready'` once the last record is stored (`DocumentRecord.status`, new, with `DocumentStatus`; a record stored before the field existed reads as `ready`). Whatever fails in between - the parse, an import hook, a store write - removes the document again and is thrown to the caller; before, a failed import left a half document that `open()` hydrated after a reload. A document still `importing` is never opened, listed (`getDocuments`, `getDocument`, `getDocumentStatus`) or hydrated from a broadcast - here or in another tab. While it imports, a document says it is alive every `IMPORT_HEARTBEAT_MS` (2 s, `importingAt`); `open()` removes the ones whose heartbeat is older than `STALE_IMPORT_MS` (5 min: a tab closed mid-import) and leaves a live import of another tab alone; an open project sweeps again every `STALE_IMPORT_MS`, so a tab that dies later leaves nothing behind either. `Store.updateDocument` accepts `status` and `importingAt`.
- `Project.import` imports the files one after the other, in the order given, and puts each one in the project state (and broadcasts it) as it lands - they were parsed at the same time and registered only once all had landed.

### Fixed

- A malformed file rejects the import with `PARSE_ERROR` - its `detail` says what the parser saw (`Unexpected close tag`, `Unclosed root tag`, `Text data outside of root node.`, …) and `meta` carries `reason: 'malformed-xml'` with the parser's words - instead of being swallowed: the sax error was only recorded, so an error in the last chunk or at the end of the file (a root never closed) let the import succeed with a truncated document. A second root element, which the parser lets through, is a `PARSE_ERROR` too (`reason: 'second-root'`).

## [0.6.4] - 2026-10-16

### Added

- `readAttribute` and `readAttributes` in `@dialecte/core/helpers`: read the attributes of a record you hold the way `getAttribute` / `getAttributes` read them - same `namespace`, `defaults` and `fullObject` options, same results - with no query, synchronously, for an import pass or a pure composer. `getAttribute(s)` delegate to them once they have the record (no behaviour change). They read the record as held, staged operations not consulted: inside a transaction, use the query. Plain types (`string`, `Record<string, string>`, `AnyAttribute`); typed reads stay on the query.

## [0.6.3] - 2026-10-16

### Changed

- `findDescendants` no longer issues one store read per ancestor step. A flat collect climbs each candidate's parent chain through a per-call memo (each ancestor read once; sibling candidates share theirs). Once a call has issued more store reads (by id or by tag name) than one whole-document read is worth for this document - its record count times a per-record cost measured on IndexedDB, never before 128 reads - it reads the document once, staged operations overlaid as `getTree` does, and serves the rest from memory. The path form (`collect: { A: { B: true } }`) reads through the same source. A flat collect under the document root with no `omit` climbs nothing: it relies on every record of a document lying under its root. The result is unchanged; the docs now say that a group's records come in no guaranteed order (the store's own, as before). The dev perf counter `core::store::count` counts the size reads this decision makes.
- **Breaking** for a custom `Store`: the interface gains `count(documentId)`, the number of records a document holds, read without reading the records; an implementation may cache it in step with its own writes. The in-memory store and the local (Dexie) store implement it, the latter cached until its next write to the document.

## [0.6.2] - 2026-10-16

### Changed

- `getAttribute` and `getAttributes` (their `fullObject` forms too) read a record given in full - a `RawRecord`, `TrackedRecord` or `TreeRecord` - as it is, with no store round trip; a ref or a relationship is still fetched. Inside a transaction the staged operations still come first, so a record held from before a staged write reads as the transaction sees it and one deleted in the transaction reads as absent. Outside a transaction the record is a snapshot: a record held across a commit no longer picks that commit up through these reads - pass `toRef(record)` to read the store again. The dev perf counter `core::query::getRecord.fromRecord` counts the reads served from the record given.

## [0.6.1] - 2026-10-14

### Added

- `isNamespaceAllowedByWildcard` in `@dialecte/core/utils`: whether an element's attribute wildcard allows a namespace.

### Fixed

- `assertValidXml` (`createXmlSchemaAssertions`) checks the attributes of every namespace, not only unprefixed ones: an attribute of a namespace the dialecte declares is looked up under the dialecte's prefix, whatever prefix the document binds (`x:unknown` reports `'ext:unknown'`), and one of a foreign namespace is reported too. An attribute the element's wildcard allows passes (`##other`, `##any`, a namespace list) - the wildcard was ignored, so an unprefixed attribute under `##any` was reported. Namespace declarations, `xsi:*` and the test record id are always allowed. A fixture carrying an attribute its element does not declare now fails.

## [0.6.0] - 2026-10-14

### Added

- **A `beforeCommit` transaction hook** (also in 0.5.4). Called once per transaction when its callback is done (`document.transaction` and `document.prepare`, so a preview shows what it adds), with every staged operation and a query that reads them. It returns operations to stage, which call no hook again.
- A declaration's definition may say its declared type, `type` (its Clark name), when the type is named - as `@dialecte/create` writes it from its next release on.
- `resolveXsiType` (the type a record names), `canonicalXsiType` (the form core stores a value in) and `admittedXsiTypes` (the types an element may name) in `@dialecte/core/utils`.
- `addChild` and `ensureChild` take every attribute the dialecte declares in their value-object form, under the name it is stored by - `xsi:type` and namespaced ones included (`{ aShape: 's', 'xsi:type': 'tCircle', 'ext:cShape': 'c' }`): what `getAttributes` returns is written back as is. A prefix no namespace of the dialecte has throws `UNKNOWN_NAMESPACE_PREFIX`; the array form stays for a namespace given by key or one the dialecte does not declare.
- Read the values a datatype enumerates and its patterns per level with `enumeratedValues` and `valuePatterns` from `@dialecte/core/utils`.
- Elements can name a type with `xsi:type`: a declaration lists the types it admits in `variants`, and says `abstractType` when one must be named.

### Changed

- **Breaking:** `getAttributes(record)` without a `namespace` returns every attribute under the name it is stored by: a namespaced one as `prefix:local`, `xsi:type` included; it returned the default-namespace attributes only. Destructuring is unaffected; code iterating the object sees the namespaced attributes too (their keys carry a prefix).
- **Breaking (types):** `DefaultAttributesValueObjectOf` is removed - the value-object forms are `AttributesValueObjectOf`; `DefaultAttributeNamesOf` remains for the array form.
- **Breaking:** writes check the type an element names with `xsi:type`: `XSI_TYPE_REQUIRED` (`D3009`) where its declared type is abstract and none is named, `XSI_TYPE_NOT_ADMITTED` (`D3010`) for a type it may not take, `XSI_TYPE_CHANGE_LEAVES_CONTENT` (`D3011`) for an update naming another type while attributes or children that type does not admit remain - named in the error. Import never refuses.
- **Breaking - one stored form of an `xsi:type` value.** Import and every write store the local name for a type in the dialecte's default namespace, the dialecte's prefix and the local name otherwise; export writes that form. A value core cannot read (a prefix bound nowhere, a namespace the dialecte does not declare) is kept as written.
- **Breaking:** `matchesAttributeFilter` takes the `dialecteConfig`; `parseOmit` takes `{ omit, dialecteConfig }`; `applyOmit` takes a `dialecteConfig`.
- Filters (`findByAttributes`, `findDescendants`, `getTree` `where`, `omit`, `ensureChild`) compare `xsi:type` as the type it names, written as a local name, with the dialecte's prefix or as a Clark name.
- **Breaking (types):** for a dialecte generated by `@dialecte/create` from its next release on, an element that may take another type is a union on `'xsi:type'`. A filter is typed per member: an attribute only a variant has needs no type named, and is refused beside a type that does not have it; `'xsi:type'` takes one type, several, or a variable holding one of several. Any part of an element's value object is a filter too, in code generic over the element included; an element taking no other type keeps the one flat filter it had. A write names one member: an abstract type's element names its type (`attributes` required on `addChild`), a concrete one may omit it. `AttributesOf` reaches every member's attributes. The typed values are the stored literals: another form of the same type is a compile error, still resolved at runtime.
- **Breaking:** Regenerate your dialecte with `@dialecte/create` 0.1: core reads only the definition it writes.
- **Breaking:** A tag declared several ways lists each way under `declarations`, and its tag level keeps only what every way agrees on.
- **Breaking:** A parent names the way of each child it holds, and element particles carry their namespace and that way; edges no longer copy attributes, children or constraints.
- **Breaking:** An attribute's or a text's facets live in its `type`, with patterns grouped per derivation level and written for the `u` flag.
- **Breaking:** Identity constraints sit on the declaration that declares them, with namespaced selector and field steps and `refer` as `{ name, namespace }`.
- **Breaking:** `attributes.any` is a wildcard object (`namespace` or `notNamespace`, with `processContents`), and `anyNamespace` is gone.
- **Breaking:** Pass the generated `TYPES` as `DialecteConfig.types` and to `createXmlSchemaAssertions`.
- **Breaking:** `resolveDefinition` and `query.getDefinition` return the declaration that applies to the record, following its parent and its `xsi:type`.

### Fixed

- `getAttributes` returns `xsi:type`: it was typed in the value object but dropped at runtime, so a check of `attributes['xsi:type']` never matched.
- An attribute of a namespace the dialecte declares is stored under the dialecte's prefix, whatever prefix the document bound to that namespace: `x:cA`, with `x` bound to the namespace the dialecte calls `ext`, was stored as `x:cA`, so `getAttribute('ext:cA')`, filters and updates by `ext:cA` missed it.
- Value objects leave the document's namespace declarations out: `getAttributes` returned a parsed `xmlns:foo` as an attribute `foo`.
- `update` takes an attribute of a namespace the dialecte does not declare by the name it is stored by (`'foo:bar'`): it threw `UNKNOWN_NAMESPACE_PREFIX` although the record holds its namespace.
- `assertValidXml` (`@dialecte/core/test`) finds a required attribute of a dialecte namespace written under another prefix than the dialecte's: it reported it missing.
- An `xsi:type` whose prefix a document binds on an ancestor only is read: the attributes of the type it names were dropped on import.
- Export declares the namespace an `xsi:type` value uses: a type outside the default namespace was written with an unbound prefix.
- An attribute only an `xsi:type` variant declares keeps its namespace when written in the value-object form.
- A fixed value set by an update that also names another `xsi:type` is judged on the new type: it was judged on the old one.
- An attribute in no namespace that the element's wildcard admits is kept on import and create instead of being dropped.
- An element read in a namespace none of its declarations uses keeps it, so export writes back the document that was read.
- Each declaration keeps its own identity constraints instead of taking those declared under another parent.

## [0.5.4] - 2026-10-14

### Added

- **A `beforeCommit` transaction hook.** Called once per transaction when its callback is done (`document.transaction` and `document.prepare`, so a preview shows what it adds), with every staged operation and a query that reads them. It returns operations to stage, which call no hook again. For a rule that needs the whole transaction: `afterCreated` runs as soon as a record is added, before a copy or a caller adds its children.

## [0.5.3] - 2026-10-06

### Added

- `defineErrors` declares the errors of a dialecte. `throwDialecteError` and `invariant` accept them like core keys. A key or a code that clashes with the core catalogue is refused.
- `meta` on `throwDialecteError` and `invariant`: data about the error, read back on `DialecteError.meta`.
- `toDialecteError(thrown)` reads the structured error out of a caught value.
- `isKnownDialecteError(error, { catalogues })` narrows `error.key` to the core keys and the keys of the catalogues given.
- `createDialecteError` builds a structured error without throwing it.

### Fixed

- A structured error thrown inside `doc.transaction` or `doc.prepare` reaches the caller unchanged, instead of being reported as `UNKNOWN`.
- `doc.state.error` is set when a transaction fails.
- `DialecteError.method` names the function that failed, not `invariant` or an internal helper.

### Changed

- `DialecteError.key` and `.code` also accept the keys and codes a dialecte declares. Use `isKnownDialecteError` to get a closed key type back.

## [0.5.2] - 2026-10-01

### Added

- An `afterImport` update can drop attributes: list their names in `removeAttributes` on the `RecordPatch`. It is applied after the attribute merge, in both stores.

## [0.5.1] - 2026-09-29

### Fixed

- A package using `@dialecte/core` type-checks without `skipLibCheck`: the XML parser's types (`@types/sax`) ship with it, and `dexie` 4.4.6 declares its types the way current TypeScript expects.

## [0.5.0] - 2026-09-28

### Added

- Read an element as declared under its parent: `resolveDefinition({ dialecteConfig, record })` and `query.getDefinition(refOrRecord)`. Attribute reads, the `fixed` guard, standardization and export follow it.
- The attribute types take an optional parent (`AttributesOf<Config, 'AAA_1', 'AA_2'>`); `addChild` and `ensureChild` use it, so an attribute not declared under that parent no longer compiles.
- Definition types for what the generator now emits: `type` on attributes and text, `contentModel`, `nillable`, `anyNamespace`, text `default` / `fixed`.
- `afterDelete` transaction hook: fires once per deletion root after the subtree and the parent update are staged, with the deleted `record`, the staged `parentRecord` and `query`. Returned operations are staged.

### Changed

- `config.attributes` is `{ byTag, byParent }`: regenerate the definition with the latest `@dialecte/create`, and read `ATTRIBUTES.byTag[tag]` where you read `ATTRIBUTES[tag]`.
- `getAttributeRules`, `resolveSchemaAttributeValue`, `isSchemaDefaultValue` and `assertNoFixedViolation` take the `record` instead of its `tagName`.

### Removed

- `ChoiceGroup` and `children.choices`: read the `choice` nodes of `contentModel` instead.

## [0.4.17] - 2026-09-21

### Added

- **`createXmlSchemaAssertions` test helper** (`@dialecte/core/test`). Structural fixture validator bound to a dialecte's generated `DEFINITION` + `namespaces`: `assertValidXml(xml)` fails a fixture whose element namespace, containment or attributes don't match the schema (content unknown to the schema, or in a namespace the dialecte doesn't declare, is skipped), and `assertValidXmlTestCases` reports every invalid case at once. Extracted from scl's own test harness so every dialecte shares one validator.

## [0.4.16] - 2026-09-17

### Added

- **`formatXml` / `formatEmbeddedXml` utils** (`@dialecte/core/utils`) and a **`dialecte-xmlfmt` bin**. `formatXml` reindents an XML string to one structural tag per line with text leaves inline; it is NON-VALIDATING and tolerant of `${...}` template interpolations, which is why it is safe on XML embedded in JS/TS template literals — a real XML parser silently mis-parses a whole-attribute interpolation like `${templateUuid}` and drops the element. `formatEmbeddedXml` applies it to every `/* xml */`-marked template literal in a JS/TS source string (closing backtick aligned to the statement); the `dialecte-xmlfmt` bin runs it over a glob (`--check` for CI), so a consuming package formats its fixtures with no wrapper script.

## [0.4.15] - 2026-09-17

### Added

- **`normalizeUuids` test helper** (`@dialecte/core/test`). Rewrites every uuid value in a serialized document to a stable first-appearance token (`uuid-1`, `uuid-2`, …) — the same uuid always maps to the same token, so lineage (a `templateUuid` pointing at an element's `uuid`, a reference's target) stays visible. Lets a snapshot freeze structure + lineage without mocking `crypto.randomUUID` (`expect(normalizeUuids(xml)).toMatchSnapshot()`), immune to uuid ordering or a leaked mock.

### Fixed

- **Flaky `ConstraintError: Key already exists in the object store` in tests using `runTestCases`.** The `crypto.randomUUID` mock swapped in during a test's `act()` was never restored on completion, only reset by the _next_ wrapped test — so a plain `it()` running afterward in the same file could inherit the leaked low-entropy counter, collapsing test project db names down to near-collision-prone values under parallel execution. `crypto.randomUUID` is now always restored in the test's `finally` block.

## [0.4.14] - 2026-09-16

### Changed

- **`getTree`/`getSnapshot` staged-write overlay resolves via the maintained id index instead of replaying the full staged log.** For a full-document read (`getTree` with `depth: undefined`, or a snapshot), the `live` result is now built from `stagedOperations.byId` — the same last-write-wins result as before, without revisiting every historical operation for an id staged more than once in a transaction. The `includeDeleted` tombstone path (which needs the full ordered log to exclude create+delete-in-the-same-set no-ops) is unchanged. No API change.

## [0.4.13] - 2026-09-10

### Added

- **`getTree({ depth })` — expand only part of a tree.** Pass a `depth` to load just the levels you need (`undefined` = full tree, the default; `0` = the node alone; `1` = node + direct children; …). A collapsed node keeps its `children` refs but returns an empty `tree`, so you can tell a collapsed branch from a leaf — ideal for lazy, expand-on-demand UIs. A bounded read only touches the levels it needs (via the new `Store.getMany`), so a shallow expand stays fast on large documents. Inside a transaction with pending writes it reads the whole document so staged changes still show.

### Changed

- **Staged writes no longer slow down as a transaction grows.** A big `deepClone` or a bulk delete used to get slower with every change staged; reads now use a maintained id-index, so a transaction stays fast whatever its size. Behaviour is unchanged.
- **`getTree` reads the document once instead of once per node.** A full tree is now built from a single read assembled in memory — much faster on large documents, with the same `select`/`omit`/`unwrap`/ordering behaviour and no API change.
- **Faster XML parsing for large files.** Two fixes in the import pipeline — no longer re-copying the buffer on every chunk, and no longer rebuilding the parser's state on every element — make large files parse substantially faster. (Overall import also depends on the database write step, which this change doesn't touch.)

## [0.4.12] - 2026-09-07

### Added

- **`tx.progress` — two-level progress via a plan stack.** `plan({ steps, label? })` pushes a level, `nextStep(label?)` advances it (close-previous: `current` = completed steps), `endPlan()` pops. Main plan drives the `current`/`total` bar; the deepest nested plan drives the `step` sub-bar + caption. Balance each `plan()` with `endPlan()` — except the transaction's main plan, which `forceClear()` closes for you. Reads get a no-op reporter.
- **Dev perf helper** (`createPerf`, only when `dev.perf` is on). User-Timing spans under a `dialecte::` root, read synchronously via `perf.report()` → `{ calls, totalMs, avgMs, count? }`; a frozen no-op with zero prod cost when off. Exposed as `doc.perf` / `tx.perf` / `ctx.perf`. See `doc/guide/development/dev-perf.md`.
- **`perf.count(name)`** — tally events (round-trips, cache hits/misses) without a span; surfaced as `count` in `report()` and cleared by `reset()`.
- **Dev instrumentation spans + counters** across the hot paths (all gated by `dev.perf`, no-op when off): import (`core::import`, `::sax`, `::resolveChildren`, `core::store::bulkWrite`), commit (`core::commit`, `::merge`, `core::store::commit`), clone (`core::deepClone`), and query primitives (`core::query::getRecord.cacheHit`/`.miss`, `core::store::get`, `core::store::getByTagName`).

### Fixed

- `addChild`/`deepClone` no longer throw `PREFIXED_ATTRIBUTE_NAME` for a namespaced attribute whose prefixed `name` already agrees with its `namespace` — the canonical form every stored attribute carries. Previously any clone of a subtree containing a namespaced attribute (e.g. a vendor `Private` extension) failed this check, since `deepClone` replays already-standardized attributes through the same param shape as authored input. The guard still rejects a genuinely ambiguous authored name (prefixed with no `namespace`, or a `namespace` whose prefix conflicts with it).

## [0.4.11] - 2026-09-03

### Removed

- **Breaking:** removed the `afterDeepClone` transaction hook. It ran once after each clone with the mappings accumulated across the _entire_ transaction, driving a post-clone pass whose cost grew with the number of cloned elements — a measurable bottleneck on large clones (e.g. importing big type closures). `deepClone` is now purely structural and simply returns the source→target `CloneMapping[]` for that call; staging any follow-up is the dialecte's responsibility, over just the pairs it needs. Nothing is lost — the work moves from a core hook to the caller.

## [0.4.10] - 2026-07-28

### Added

- Type-performance dev guide (`doc/guide/development/type-performance.md`): how to use the `dialecte` CLI (coverage / bench / narrowing / audit), how to read `baseline.json` and `readability-audit.md`, and what the two CI gates catch.

### Fixed

- `state.progress` is now cleared to `null` after a **successful** commit (previously it was reset only on error). It no longer lingers as a stale `Committing changes...` value between operations, so a consumer reading `state.progress` while the document is idle correctly sees `null`.

## [0.4.10] - 2026-07-27

### Changed

- update to latest vitest packages

## [0.4.9] - 2026-07-27

### Fixed

- `Project.destroy()` / `close()` no longer race with channel work: a commit could touch the store after teardown, throwing `DatabaseClosedError` / `ConstraintError`. Each project now uses a single BroadcastChannel and never re-derives its own state from a self-echo — local mutations maintain state inline (a commit refreshes `canUndo` / `canRedo` synchronously), and the listener folds in only messages from other tabs / iframes. `destroy()` drains any in-flight foreign-message work before deleting the store. No public API change.

## [0.4.8] - 2026-07-24

### Added

- `widen` (`@dialecte/core/helpers`): overloaded, pure-identity widener that upcasts a `TreeRecord` / `TrackedRecord` / `RawRecord` / `Ref` / `Attribute` from a specific element to the config's element union. The config is inferred from the argument, so callers write `widen(thing)` cast-free — a single sanctioned place for the widening TypeScript cannot verify on invariant element params.

## [0.4.7] - 2026-07-23

### Added

- `getSnapshot`: `includeXmlDeclaration` option (default `true`) — set `false` to omit the XML prolog (`<?xml version="1.0" encoding="UTF-8"?>`) from `as: 'xml'` / `'both'` output, e.g. for an excerpt embedded in another document.

## [0.4.6] - 2026-07-21

- Add generic `ExtendedDocument` type for local extension

## [0.4.5] - 2026-07-21

### Added

- **Attributes rework — one `defaults` option: `none | optional | required`.** Every read (`getAttribute` / `getAttributes`, including `{ fullObject: true }`) takes it, so you pick the view you need: `none` = exactly what's stored, `optional` = schema `fixed` / `default` filled in (the default), `required` = the XSD/export view (required + fixed). Backed by `resolveSchemaAttributeValue` in `@dialecte/core/utils`. Note: `{ fullObject: true }` now returns the `optional` view — pass `defaults: 'none'` for the stored-only set.
- **Cross-realm document readiness.** `Project.getDocumentStatus()` plus `Store.reconcile` / `Store.isDocumentReadable` let a document imported in another JS realm (e.g. an iframe) open without a broadcast race. **Breaking for custom stores: both `Store` methods are now required.**
- **`FIXED_VALUE_VIOLATION` (`D3008`).** Writing a value that contradicts a schema `fixed` now throws; import stays lenient.

### Changed

- **Faithful store** — supersedes the earlier "fill on import, strip on export" model (see 0.1.16 / 0.2.11 / 0.3.0). The store now holds exactly what the author wrote: import keeps attributes verbatim and drops empty (`''` / `undefined`) values; schema `required` / `fixed` / `default` are no longer baked into storage. They reappear where they belong — filled on read (`optional`) and materialized on export (`required` + `fixed`) — so import → export round-trips without inventing attributes.

### Fixed

- Import no longer standardizes an element whose local name matches a schema element but whose namespace the config does not declare. Such foreign-namespace records now pass through verbatim (namespace + attributes kept) instead of being coerced to the schema namespace. Standardization is gated on the namespace uri.

## [0.4.4] - 2026-07-17

### Added

- `getAttribute` / `getAttributes`: optional `namespace` scope (registered key or raw prefix) to read namespaced attributes by local name — `getAttributes(ref, { namespace: 'ext' })` returns local-keyed values. Unscoped `getAttributes(ref)` now returns default-namespace attributes only (`{ fullObject: true }` for the full set). Per-element IntelliSense.
- `addChild` / `ensureChild`: author namespaced attributes via `{ name: <local>, value, namespace }` (`namespace` = registered key string or `{ prefix, uri }`); the value-object form is for default-namespace attributes.
- `PREFIXED_ATTRIBUTE_NAME` (`D3007`): thrown when an authored attribute name carries a prefix.
- Helper types: `AttributeInputOf`, `NamespaceKeysOf`, `NamespaceKeysUsedByElement`, `DefaultAttributesValueObjectOf`, `NamespacedAttributesValueObjectOf`, `LocalAttributeNamesInNamespace`, `DefaultAttributeNamesOf`, `PrefixOfNamespaceKey`.
- `@dialecte/core/utils`: `resolveNamespaceByScope`, `resolvePrefixByNamespaceScope`.

### Changed

- `query.getFilename()` → `query.getDocumentInfo()`: now returns the full document metadata record (`id`, `name`, `extension`, `configKey`, `createdAt`, `metadata`) instead of only the filename. Async; throws `DOCUMENT_NOT_REGISTERED` if the document is not registered.

## [0.4.3] - 2026-07-17

### Added

- `getSnapshot`: `declareNamespaces` option (default `true`) — set `false` for a bare XML fragment (no `xmlns` declarations).
- Extension groups (`query`/`transaction`) can now nest to arbitrary depth (e.g. `a.aa.getItems`), with binding/types/intellisense preserved; flat modules keep working unchanged.

## [0.4.2] - 2026-07-09

### Changed

- update to typescript 7

### Fixed

- `getRecord`: throws `ELEMENT_TAGNAME_MISMATCH` when a record found by id has a different tagName than the ref (previously only id was validated). Consistent with the staged-lookup path.

## [0.4.1] - 2026-07-09

### Fixed

- `stageEnsureChild`/`ensureChild`: lookup is now always scoped to `parentRef` via `getChildren`.

### Changed

- `AddChildParams.attributes` (used by `addChild`/`ensureChild`) now optional if there is no required attributes

## [0.4.0] - 2026-07-07

Reworks core reactivity around the project `BroadcastChannel`: one shared per-document state, one channel fold for every mutation source (local, cross-tab, undo/redo), and maintained `canUndo`/`canRedo` flags.

### Added

- `ProjectChannelMessage`: exported discriminated union typing every message on the project channel (`commit`, `init-empty-document`, `document-removed`, `document-imported`, `blob-*`) — the public event contract. Every payload now carries a `timestamp`.
- `project.channelName` / `document.channelName` + `project.createChannel()`: open your own channel instance to receive every project event, same-tab and cross-tab.
- `Store.getHistoryStatus(documentId)`: reports `{ canUndo, canRedo }` from the changelog head (implemented by `DexieStore` and `InMemoryStore`). `DocumentEntry.canUndo`/`canRedo` are now maintained from it — on `open()`, after `undo()`/`redo()`, and on every commit (local or cross-tab).

### Changed

- Shared reactive state: `Document.state` is the Project's `DocumentEntry` for that documentId, shared by every Document of the same file and by `project.state.documents`. Commits (and `undo()`/`redo()`, which previously updated nothing locally) are visible in project state synchronously.
- Single channel fold: a dedicated listening channel subscribed via `addEventListener` receives every message — including this tab's own posts — and folds it into project state. Replaces the shared-instance `onmessage =` assignment, where each `openDocument()` silently clobbered the Project's and other Documents' handlers and same-tab delivery never worked.
- **Breaking:** `Document` constructor — the trailing `channel: BroadcastChannel` parameter is replaced by `{ state, channelName, notify }`, provided by `Project.openDocument()` (its only call site; no known subclasses).
- **Breaking:** `Store` implementations must add `getHistoryStatus(documentId)`.

## [0.3.0] - 2026-07-02

### Added

- Standardization now runs at **every** record entry point — `project.import` (per parsed element), `initEmptyDocument`, and `update`, not just `addChild`/`deepClone` — so the store holds one canonical form regardless of how a record was produced. It fills required / `fixed` / `default` attributes, applies a deterministic attribute order (re-applied after the `afterStandardizedRecord` hook), and skips no-op updates. Removes false "updated" diffs from standardization-only differences.
- `DialecteHooks<Config>` (`IOHooks & TransactionHooks<Config>`): every lifecycle hook as one flat, fully-typed object on the `Project` instance (`new Project({ hooks })`) — no cast, no `any`.
- Canonical namespaced-attribute naming across all entry points: a default-namespace attribute is keyed by its bare local name (`aA`, `root`); any non-default one by `prefix:local` (`ext:root`). Collision-safe — a prefixed name never clashes with a bare one (`root` and `ext:root` coexist on one element) — so a namespaced attribute reads and writes under a single name.
- Per-parent-context element namespaces: the generated definition carries a namespace on the parent→child edge (`ChildDefinition.namespace`), so a local name declared in more than one namespace serializes correctly under each parent (falling back to the element's own namespace).
- `UNKNOWN_NAMESPACE_PREFIX` (`D3006`): thrown when writing an attribute in a namespace the config does not declare — pass it explicitly as `{ name, namespace: { prefix, uri } }`.
- `@dialecte/core/utils`: `getAttributeRules`, `orderAttributesBySequence`, `compareQualifiedAttributes`, `extractLocalName`, `resolveNamespaceByPrefix` — the shared attribute/namespace foundation reused by both `standardizeRecord` and XML export.

### Changed

- **Breaking:** lifecycle hooks are provided on the `Project` instance instead of the config. `beforeImportRecord` now runs **after** standardization and receives the finalized record (canonical attributes + any hook-enforced `uuid`).
- **Breaking:** imported non-default-namespace attributes are stored under their `prefix:local` name (previously the bare local name), matching created records and the generated schema keys — fixes value corruption when standardizing such attributes on import.

### Removed

- **Breaking:** `config.hooks` and `config.io.hooks` — hooks moved to the `Project` instance.

## [0.2.22] - 2026-06-29

### Fixed

- `withAllExtensions`: deep-merge extension groups instead of shallow `Object.assign`, so a namespace registered in both `query` and `transaction` no longer loses its query methods when the transaction group is applied.

## [0.2.21] - 2026-06-29

### Added

- `Query.getSnapshot(options?)`: render the current document state — including a transaction's uncommitted changes — as a tree, XML string, or both (`as: 'tree' | 'xml' | 'both'`). Scope with `ref`/`ancestors`/`siblings`/`depth`; shape the tree with `omit`/`unwrap`/`includeDeleted`. `siblings` includes each ancestor-spine node's siblings — `true` for shallow context, `{ expand: true }` for full subtrees. `depth` is honored even without a `ref` (e.g. `{ depth: 1 }` is the root plus its direct children). The XML always reflects the full document (what `commit()` writes); a scoped non-root `ref` yields an XML fragment. Reachable on a live transaction and on `PreparedTransaction.query`.
- `PreparedTransaction.query`: read-only `Query` view of the in-progress transaction, for previewing staged changes (e.g. `getSnapshot`) before `commit()`.
- `buildXmlDocument` accepts `rootId` to build a fragment rooted at a non-root element (document-root attribute enforcement is skipped for fragments); `xmlDocumentToString` exported from `@dialecte/core` xml build.
- Test runner (`@dialecte/core/test`): `ActResult` supports `assertOn: 'custom'` with an `xmlString`, running `expectedQueries`/`unexpectedQueries` against XML produced inside the act (e.g. a `getSnapshot` output) instead of the stored export.

### Changed

- `getTree` and `getSnapshot` now return children in **config order** (`config.children[parent]` sequence, unknown tags last) instead of stored/document order, so a tree matches its XML serialization. The ordering comparator (`orderByConfigSequence`) is shared with `buildXmlDocument` as the single source of truth.
- `getTree`'s `omit`/`unwrap` logic moved to a shared tree-filter module now also used by `getSnapshot` (no behavior change for `getTree`).

## [0.2.20] - 2026-06-26

### Added

- Type-performance dev guide (`doc/guide/development/type-performance.md`): how to use the `dialecte` CLI (coverage / bench / narrowing / audit), how to read `baseline.json` and `readability-audit.md`, and what the two CI gates catch.

## [0.2.19] - 2026-06-10

### Fixed

- add `xmlns` key name on xmlns attribute (was empty before)

## [0.2.18] - 2026-06-10

### Added

- `xsi` namespace string to be consumed in xml string

## [0.2.17] - 2026-06-10

### Added

- `XSI_NAMESPACE` constant (`{ uri: 'http://www.w3.org/2001/XMLSchema-instance', prefix: 'xsi' }`) exported from `@dialecte/core/helpers`
- `inspectXml`: lightweight SAX-based XML inspector; stops early once all requested elements are found; returns typed report of attributes, children, and text value per element
- `DIALECTE_NAMESPACES` (`{ dev, xsi }`) exported from `@dialecte/core/helpers` - groups the two framework-level namespace descriptors as a ready-to-spread base for dialecte config `namespaces` objects
- `IOHooks` type and `IO_HOOKS` export pattern: dialecte packages expose a named `IO_HOOKS` constant (conforming to `IOHooks`) that is passed as `io.hooks` in their dialecte config; currently supports `beforeImport` for normalizing raw XML before parsing

### Changed

- `DIALECTE_NAMESPACES` in `@dialecte/core/test` renamed to `DIALECTE_TEST_NAMESPACES`; derives from `DIALECTE_NAMESPACES` (helpers) and adds `default` + `ext` test-only namespaces. Import path unchanged (`@dialecte/core/test`).

## [0.2.16] - 2026-06-03

### Fixed

- Test helpers: `TestDocument`, `TestProjectResult` and `ActParams` now propagate the `GenericModules` generic so `source.query` / `target.query` expose bound extension namespaces (e.g. `source.query.dataModel.*`) in dialecte test suites.

## [0.2.15] - 2026-06-03

- packages major version update

## [0.2.14] - 2026-06-02

### Added

- Blob storage: attach binary files (PDFs, images, etc.) to a project, document, or specific record
  - `Project` API: `addBlob`, `getBlob`, `getBlobsByDocument`, `getBlobsByRecord`, `getStandaloneBlobs`, `attachBlob`, `detachBlob`, `removeBlob`
  - `Store` API: matching low-level methods on the `Store` interface
  - Storage layout: shared `_blobs` registry table + per-document `blob_{documentId}` data tables (mirrors `record_{documentId}` partitioning); cleaned up with the owning document
  - Types: `BlobRecord`, `BlobAttachment` (logical refs via `attachedTo: { documentId, recordRef, attribute? }[]`; empty array = standalone project blob)
  - BroadcastChannel events: `blob-added`, `blob-attached`, `blob-detached`, `blob-removed`
- `Project.exportBlob(blobId, { withDownload? })`: fetch a blob and optionally trigger a browser download. Mirrors `export(documentId, { withDownload })` for binary attachments. Returns `{ entry, data, filename }`.
- `exportBlob` standalone function exported from `@dialecte/core` with `ExportBlobParams` / `ExportBlobOptions` / `ExportBlobResult` types.
- `saveToDisk` utility (`@/utils`): browser-only blob-to-disk helper (File System Access API with anchor download fallback). Extracted from `downloadFile` and reused by both `exportDocument` and `exportBlob` download paths.
- Public export: `bindExtensions` (binds an extension map to a `Query`/`Transaction` instance)
- Error codes: `STORE_BLOB_NOT_FOUND` (D1008), `UNIQUE_CONSTRAINT_VIOLATION` (D3005), `BLOB_NOT_FOUND` (D7004)

### Changed

- `downloadFile` (XML download path) now delegates the picker / anchor logic to the shared `saveToDisk` utility. Behavior unchanged.
- `QueryExtensionFn` / `TransactionExtensionFn` are now generic over their first argument (defaulting to `any`) to handle TypeScript parameter contravariance when extension authors annotate the concrete `Query`/`Transaction` type. Type safety at the call boundary is recovered via `BoundExtensionMap` + new exported `OmitFirstArg` helper.

## [0.2.13] - 2026-06-01

### Changed

- `getTree`: transparent elements (from `transparentElements` config) are now handled automatically - fetched through any `select` filter and auto-unwrapped from the result; explicit entry in `select` or `unwrap: []` overrides this behavior

## [0.2.12] - 2026-05-22

### Added

- `InMemoryStore`: Map-backed `Store` implementation with `{ type: 'inMemory', writable?: boolean }` storage param
- `STORE_NOT_WRITABLE` error code (D1007): thrown when mutating a non-writable in-memory store

## [0.2.11] - 2026-05-21

### Fixed

- export: only strip empty + optional + non-identity attributes (previously stripped all attributes matching schema default)

### Changed

- test XSD: removed non-conventional `dBB_1`/`eBB_1`/`fBB_1` attributes; distributed defaults across `bBB_1`, `bBB_2`, `bBBB_1` per a/b/c naming convention

## [0.2.10] - 2026-05-19

### Changed

- `createTestRunner` now accepts a single object param: `{ dialecteConfig, hooks?, extensions? }`
- `createTestProject` accepts `extensions?: { base?, custom? }` to produce fully-hydrated projects with extension modules
- `TestProjectResult`, `ActParams`, and `TestRunner` carry a `GenericModules` generic - project type flows through to `act` callbacks

## [0.2.9] - 2026-05-19

### Changed

- `ActParams` now includes `project` - the `Project` instance is passed to `act` callbacks in `runTestCases.withExport` and `runTestCases.withoutExport`s `act` callbakc has now

## [0.2.8] - 2026-05-18

### Changed

- `DocumentActivity` renamed to `DocumentState` (document-internal; lives on `doc.state`)
- `DocumentState` (project-level) renamed to `DocumentEntry` (`DocumentState & { record, canUndo, canRedo }`)
- `DocumentEntry.document` renamed to `DocumentEntry.record`

## [0.2.7] - 2026-05-13

### Added

- handle `cdata` via the xml parser

## [0.2.6] - 2026-05-12

### Added

- `project.queryFirst(fn)` - cross-document query; iterates documents sequentially, returns first non-undefined result
- `project.queryAll(fn)` - cross-document query; iterates all documents, returns flattened results

### Changed

- `project.import(file)` now accepts `files: File[]` for batch import; returns `Array<{ documentId, recordCount }>`

## [0.2.4] - 2026-05-11

### Added

- `Project` class: multi-document container owning the store, config registry, and BroadcastChannel
  - `new Project({ configs, storage, defaultConfigKey?, extensionsRegistry?, hooks? })` - sync constructor, config only
  - `project.open(name)` - async, opens DB connection, hydrates state; returns `this` for chaining
  - `project.import(file)`, `project.export(documentId)`, `project.initEmptyDocument()`
  - `project.openDocument(documentId)` - returns a file-scoped `Document`
  - `project.getDocument(documentId)`, `project.getDocuments()`
  - `project.undo(documentId)`, `project.redo(documentId)`
  - `project.close()`, `project.destroy()`
  - `project.getDatabaseInstance()` - exposes the native DB instance; return type inferred from store generic
- `Store` interface: file-partitioned operations with file registry, bulk writes, file-scoped history
- `DexieStore`: partitioned tables (`xel_{fileId}`) with dynamic schema versioning; implements `getDatabaseInstance(): Dexie`
- `RecordSchema` type: backend-agnostic index declaration
- `Document.fileId` / `Context.fileId`: all operations scoped to a file partition
- `DocumentRecord`, `DocumentState`, `ProjectState` types
- `exportDocument`, `importDocument`, `initEmptyDocument` - pure IO functions usable outside Project
- `ParseSession` class: parent-child tracking during SAX parsing
- Error codes: `D5001`, `D5002`, `D7001 UNKNOWN_CONFIG_KEY`, `D7002 DOCUMENT_NOT_REGISTERED`, `D7003 PROJECT_NOT_OPENED`
- Test infrastructure: `createTestProject` - spins up a Project with source/target files imported

### Changed

- `ProjectParams` replaces `ProjectOpenParams` - `name` removed from constructor, moved to `open(name)`
- Pre-open fields (`name`, `store`, `channel`) guarded by getters; throw `PROJECT_NOT_OPENED` if accessed before `open()`
- `Document`, `Query`, `Transaction` constructors require `fileId`; BroadcastChannel messages filtered per file
- `DatabaseConfig.recordSchema` replaces `tables`
- `DocumentState` renamed to `DocumentActivity` (document-internal); `DocumentState` reused at project level as `DocumentActivity & { document, canUndo, canRedo }`
- IO exports split: `buildXmlDocument`, `downloadFile`, `parseXmlFile`, `ParseSession` exported individually
- Test helpers: `ActResult.assertOn` replaces `assertDatabaseName`; `ActParams.source`/`target` are `Document` instances
- Type files redistributed by DDD boundary

### Removed

- `openDialecteDocument`, `createDialecteDocument` - replaced by `Project`
- `importXmlFiles`, `exportXmlFile` - replaced by `project.import` / `project.export`
- `Document.undo()` / `Document.redo()` - moved to `Project.undo(documentId)` / `Project.redo(documentId)`
- `database-helpers.ts`, `relationships.ts` - absorbed into `ParseSession` and `DexieStore`

## [0.1.22] - 2026-05-07

### Added

- `transparentElements` config field: list of element names treated as transparent wrappers during read operations
  - `getChild` and `getChildren` automatically look through transparent elements when no direct match is found
  - direct children always win (fast path); transparent lookup only triggers on miss
  - `Context` now carries `dialecteConfig` to make this available to FP query functions

## [0.1.21] - 2026-05-04

### Added

- `query.any` namespace (`AnyQuery`): full read surface without `ElementsOf`/`ChildrenOf` constraints - for custom/private elements (`xs:any`), dynamic tag names, or call sites where the element type is unknown
  - mirrors all public `Query` methods: `getRecord`, `getRecords`, `getChild`, `getChildren`, `getRecordsByTagName`, `getAttribute`, `getAttributes`, `getTree`, `findAncestors`, `findDescendants`, `findByAttributes`
  - accepts `string` for tag names, `Record<string, string>` for attributes
  - accessible via `doc.query.any`
- `transaction.any` namespace (`AnyTransaction`): extends `query.any` with untyped mutation methods
  - `addChild`, `ensureChild`, `update`, `delete`, `deepClone`
  - accessible via `tx.any` inside `doc.transaction()`

### Changed

- `query.getAnyAttribute`, `query.getAnyAttributes`, `query.getAnyChild`, `query.getAnyChildren` removed - replaced by `query.any.getAttribute`, `query.any.getAttributes`, `query.any.getChild`, `query.any.getChildren`

## [0.1.20] - 2026-04-30

### Changed

- `getTree`: auto-recursion for self-recursive elements - core detects when an element can contain itself and recurses automatically without explicit `recursive: true`

## [0.1.19] - 2026-04-30

### Changed

- `omit` entries in `getTree` and `findDescendants` now use key-based syntax: `{ TagName: { where?, scope? } }` instead of `{ tagName: 'TagName', where?, scope? }`
- `findDescendants`: `omit` upgraded from plain `string[]` to shared `OmitEntry[]` - supports conditional exclusion with `where` filters

## [0.1.18] - 2026-04-30

### Added

- `query.findDescendants(ref)` overload (no options): collects all descendant tag names from dialecteConfig. Returns `Partial<Record<DescendantsOf<Config, E>, TrackedRecord[]>>`

## [0.1.17] - 2026-04-29

### Changed

- `getTree`: new Prisma-style options - `select` (typed nested object to pick branches), `omit` (string or conditional with `where`/`scope`), `unwrap` (flatten intermediary tagNames)
- `findDescendants`: new `collect` + `omit` API replacing recursive linked-list filter:
  - `collect: string` - single tagName at any depth
  - `collect: array` - multiple tagNames with optional `where` filters
  - `collect: object` - path-aware nesting order
  - return type inferred from `collect` value - typed destructurable `{ [tagName]: TrackedRecord[] }`
  - optimized for large files: indexed bottom-up ancestry (flat mode), pre-filtered level-order traversal (path mode)

## [0.1.16] - 2026-04-24

### Added

- `identityFields` on element definition: precomputed list of attribute names participating in XSD identity constraints (unique/key), derived at generation time
- export: `shouldSkipDefaultAttribute` guard strips optional attributes matching their schema default, unless they participate in identity constraints

### Fixed

- `standardizeRecord`: `||` replaced with `??` - optional attributes with empty-string defaults are now correctly preserved during import and record creation

## [0.1.15] - 2026-04-23

### Changed

- `downloadFile`: file picker description now derived from extension - strips leading dot and uppercases (e.g. `.xml` -> `XML Files`)

## [0.1.14] - 2026-04-23

### Changed

- `getAnyAttribute` / `getAnyAttributes`: signature aligned with typed counterparts - accept `{ name, fullObject? }` params object with overloads for value vs full-object return

## [0.1.13] - 2026-04-21

### Added

- simple untyped api entrypoint (`AnyRefOrRecord`):
  - `query.getAnyAttribute(ref, name)`
  - `query.getAnyAttributes(ref)`
  - `query.getAnyChild(ref, tagName)`
  - `query.getAnyChildren(ref, tagName)`

### Changed

- `afterDeepClone` hook: removed `mappings` param - use `cumulativeCloneMappings` (strict superset)
- `CloneMapping.source` now carries `attributes: readonly AnyAttribute[]` - avoids cross-DB record lookup in hooks

## [0.1.12] - 2026-04-20

### Added

- `createDialecteDocument`: async factory that opens a document **and** commits the root element in a single call
- `query.getFilename()`: returns the document's store name (filename)
- guards: `isElementOf` & `isAttributeOf``
- utils: `stripAttribute`

### Changed

- `hooks` rework: to avoid circular dependencies in types and function, they are now passed as a separate parameters like the extensions.
  - removed from `DialecteConfig` / `RawDialecteConfig`
  - `TransactionHooks` is now generic: `TransactionHooks<GenericConfig>`

## [0.1.11] - 2026-04-14

### Changed

- `assert` utility renamed to `invariant` to avoid clashes with other assert functions in consuming projects

## [0.1.10] - 2026-04-14

### Added

- `FindAncestorsOptions.order`: `'bottom-up'` (default) | `'top-down'` — controls result order of `findAncestors`

### Changed

- `TransactionHooks` async hooks (`afterCreated`, `afterDeepClone`, `afterUpdated`, `beforeDelete`): `context: Context<Config>` replaced by `query: Query<Config>`. Use `query.getRecord`, `query.findAncestors`, `query.getRecordsByTagName` directly instead of bare helper functions.

## [0.1.9] - 2026-04-10

### Added

- `TestRunner<Config>`: exported type for `createTestRunner` return value

## [0.1.8] - 2026-04-10

### Added

- `createTestRunner`: factory returning a pre-bound test runner object `{ withExport, withoutExport, generic }`
- `runTestCases`: pre-bound instance of `createTestRunner` for the core test dialecte config

## [0.1.7] - 2026-04-10

### Added

- `afterDeepClone`, `beforeDelete`, `afterUpdated` transaction hooks
- docs: `llms.txt` generation on deploy
- docs: hooks API, IO API pages

### Changed

- extensions merging reworked — custom extensions can now be defined outside a Dialecte library
- migrated all transaction and query tests to `runXmlTestCases` / `runTestCases`
- updated testing documentation (3 scenarios: sync, async void, async ActResult)

## [0.1.6] - 2026-04-01

### Changed

- definition type fix

## [0.1.5] - 2026-04-01

### Added

- `ensureChild`, `findAncestor`, `getChild`, `getChildren`

## [0.1.4] - 2026-03-30

### Added

- `runTestCases`: table-driven XPath test helper

### Changed

- `test-fixtures` folder renamed to `test`
- migrated transaction tests to `runTestCases`
- definition type updated; `RawRecord` returned instead of `Ref` from transaction methods

## [0.1.3] - 2026-03-13

### Added

- Extension system

### Changed

- updated global documentation

## [0.1.2] - 2026-03-11

### Added

- JSDoc with `@param`, `@returns`, and `@example` on all public `Query` and `Transaction` methods

### Changed

- `findDescendants` filter type: reduced max nesting depth from 20 to 8 to improve TypeScript language server performance

## [0.1.1] - 2026-03-11

### Changed

- packages update (npm audit)

## [0.1.0] - 2026-03-11

### Added

- Reboot: replaced the chain-based API (`chain-methods`) with an explicit `Document` / `Query` / `Transaction` model
  - `doc.query` — read-only interface: `getRoot`, `getRecord`, `getRecords`, `getRecordsByTagName`, `findDescendants`, `getTree`, `getAttribute`, `getAttributes`
  - `doc.transaction(async (tx) => { ... })` — scoped write unit: `addChild`, `update`, `delete`, `deepClone`, `commit`
  - `doc.prepare(...)` — deferred transaction: returns a `{ commit }` handle for user-triggered writes
  - `doc.undo()` / `doc.redo()` / `doc.destroy()` — document lifecycle methods
- `helpers` and `utils` are no longer re-exported from the main `@dialecte/core` entry point; import them from `@dialecte/core/helpers` and `@dialecte/core/utils`
- `errors` and `store` are exported from the main `@dialecte/core` entry point

## [0.0.21] - 2026-03-03

### Added

- `createXmlAssertions`: factory exported from `@dialecte/core/test`. Intended to be instantiated once in a dialecte's test-fixtures and re-exported alongside `createTestDialecte`. Returns:
  - `assertExpectedElementQueries`: asserts each XPath query matches at least one element, with step-level diagnostics showing which segment failed and the last successfully matched element
  - `assertUnexpectedElementQueries`: asserts each XPath query matches no element; for multi-step queries, verifies all ancestor steps exist first to prevent false positives from broken test setup

### Changed

- test-fixture utilities are no longer re-exported from the main `@dialecte/core` entry point but `@dialecte/core/test`

## [0.0.20] - 2026-03-02

### Changed

- `update` method: passing `undefined` or `null` as an attribute value now removes that attribute from the record — it will no longer appear in the XML output

## [0.0.19] - 2026-02-24

### Changed

- allow file export with database ids

## [0.0.18] - 2026-02-24

### Changed

- dependencies update

## [0.0.17] - 2026-02-24

### Changed

- `createDialecte` is now synchronous — root element creation is deferred to the first `fromRoot()` call

## [0.0.16] - 2026-02-17

### Fixed

- `goToElement`: we do not get the last state with updated element for singletons (element without id)
  -> fetch last staged operations for every element before database

## [0.0.15] - 2026-02-16

### Added

- `findDescendantsAsTree`: wrapper around `findDescendants` to get a tree record instead of a flatten result
- testing `pyodide` for the generation script - still wip

### Changed

- `findDescendants`: in between elements are optional if not specified with attributes, and collected if present

### Fixed

- `create` method hook integration: set the focus on the right updated parent

## [0.0.14] - 2026-02-02

### Changed

- extract `extensions` from the configuration to avoid circular type references issues
- expose tagName explicitly in the core methods, to expose the right methods in the chain at runtime

## [0.0.13] - 2026-02-02

### Changed

- allow partial attribute on `update` method (globally)

## [0.0.12] - 2026-02-02

### Changed

- `FindDescendantsReturn`: narrow down unfiltered `findDescendants` results

## [0.0.11] - 2026-02-02

### Added

- `AnyTreeRecord` type

### Fixed

- right chain ending focus on `deepCloneChild` with setFocus parameter

## [0.0.10] - 2026-01-30

### Fixed

- `beforeClone` hook implementation in the `deepCloneChild` method

## [0.0.9] - 2026-01-30

### Added

- `beforeClone` hook added to the clone method

## [0.0.8] - 2026-01-30

### Added

- `getAttributesValues`: new chain method to get currentFocus attributes values

## [0.0.7] - 2026-01-29

### Changed

- allow partial attribute on `update` method

## [0.0.6] - 2026-01-29

### Added

- `withDownload` parameter on `exportFile` with native Api support and fallback to be able to download a file

## [0.0.5] - 2026-01-29

### Changed

- export `ExtensionMethods` type

## [0.0.4] - 2026-01-28

### Added

- io: select an extension from the `supportedExtensions` list of the `dialecteConfig` at file export.

### Changed

- `xmlElements` in favor of `sclElements` for the `xmlElements` tableName in the `dialecteConfig` (legacy support reasons)

## [0.0.3] - 2026-01-28

### Fixed

- add proper type narrowing support to findDescendants
- fix the tests

## [0.0.2] - 2026-01-28

### Added

- add pipelines to lint, format, check, publish and tag

## [0.0.1] - 2026-01-28

### Added

- methods: chainable (mutations and navigation) and non chainable (endings)
- database: create a Dexie database instance (indexedDB)
- io: file import and export to IndexedDB
- dialecte: create a new core dialecte
- script: generate definition and split it up to constants based on XSD
