### Changed

- **Breaking** - `findDescendants` and `findDescendantsOfEach` answer a collected tag the definition knows only for its own element: its tag in a namespace the definition declares it in. A homonym in another namespace (a vendor `v:B`, `ext:B` where only the default namespace declares `B`) is no longer collected. A collected tag the definition does not know is still matched by name.
- Migration: to reach homonyms, read by tag (`getRecordsByTagName`) or walk children (`getChildren`); both still answer them. A check built on `findDescendants` no longer counts a vendor homonym as the dialecte's element: a tolerance kept for a uniqueness violation that a look-alike caused goes stale, and must be removed.
- `orderByConfigSequence` takes `parentNamespaceUri?`, and its nodes may carry `namespace?`: a vendor parent keeps its children's order, and a record is placed by its own namespace. Additive.
- `resolveDefinition`, `admittedXsiTypes` and `isXsiTypeAdmitted` take `parentRecord?`, the parent record: under a parent that is not its tag's element, the record takes the global declaration of its namespace. `parentDefinition` wins when both are given. Additive.
- `FormValueParams` takes `namespace?`, the child's namespace; the `xsiType` target carries `parentRecord?`. Additive.

### Added

- `sameElementKind({ left, right })` (`@dialecte/core/helpers`): whether two records are the same element kind, the same tag in the same namespace URI. A ref is no element kind; the JSDoc of `isRecordOf`, `isChildOf`, `isParentOf` and `AnyRelationship` says so.

### Fixed

- Export: undeclared content under a parent with a wildcard - an unknown tag, or a homonym of a declared child in another namespace - is written at the wildcard admitting its namespace, no longer after the declared children of its tag; a vendor parent's children are written as they are. The streaming export reads a wildcard parent's children before writing them: in its first read when they fit one batch, else in one `{ id, uri }` pass per batch.
- `tx.move` places and reorders by element kind: a declared child goes after the last sibling of its kind, its `before` must be of its kind, and a homonym in another namespace is neither. Undeclared content may go `before` any child, and a reorder among it is staged.
- `findDescendants` reads below vendor content and below a child a parent's wildcard may hold: a collected element under a vendor element is found.
- `query.getDefinition` resolves a tag declared several ways under a vendor parent to its namespace's global declaration; a form value under a vendor parent is judged by it when `FormValueParams.namespace` is given. Import standardizing hands the open parent record to `resolveDefinition` too.
