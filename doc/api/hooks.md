---
description: Reference for all DialecteHooks extension points in @dialecte/core. Covers the record hooks (beforeClone, afterStandardizedRecord, afterCreated, afterUpdated, beforeDelete, afterDelete, beforeCommit) and links to the IO hooks. All hooks are provided on the Project instance.
---

# Hooks

Dialecte exposes lifecycle hooks for extending behavior without modifying core: **record hooks** (fired during mutations) and **[IO hooks](/io/hooks)** (fired during XML import). Because standardization now runs on both paths, they are provided together as one flat `DialecteHooks` object — **on the `Project` instance, not on the config**:

```ts
export type DialecteHooks<Config> = IOHooks & TransactionHooks<Config>

const project = await new Project({ configs, storage, hooks }).open(name)
```

A hook runs inside the work a close waits for: never await the Project's `open`, `close` or `destroy` from a hook (or from a transaction callback) - the close would wait for the hook, the hook for the close ([Lifecycle](/api/project#lifecycle)).

Providing hooks on the instance keeps them fully typed against the dialecte's concrete config (no cast). Each hook returns additional `Operation[]` to stage (or `void` for read-only hooks), keeping the extension model composable.

## Transaction hooks

Provided via `new Project({ hooks })` (see [Project](/api/project)). All async hooks receive `query` — a read-only `Query` instance scoped to the current transaction state. Use it to call `query.getRecord`, `query.findAncestors`, `query.getRecordsByTagName`, etc. Staged ops from earlier in the same transaction are visible.

### `beforeClone`

Fires **per record** before it is inserted into the clone tree. Use it to suppress or transform records during `deepClone`.

**Signature**

```ts
beforeClone?: (params: {
  record: TreeRecord<Config, Element>
}) => { shouldBeCloned: boolean; transformedRecord: TreeRecord<Config, Element> }
```

**Return** — `shouldBeCloned: false` drops the record and its entire subtree from the clone. `transformedRecord` applies attribute or value changes to the cloned copy without mutating the source.

**Example — strip an attribute on clone**

```ts
hooks: {
  beforeClone: ({ record }) => ({
    shouldBeCloned: true,
    transformedRecord: {
      ...record,
      attributes: record.attributes.filter((a) => a.name !== 'internal-id'),
    },
  }),
}
```

---

### `afterStandardizedRecord`

Fires **per record** wherever `standardizeRecord` runs — which is now every record entry point: `addChild`/`deepClone`, **`update`**, **`project.import`** (per parsed element), and **`initEmptyDocument`** (the root). Use it to enrich a record after core applies definition defaults (e.g., auto-generate a required attribute such as a `uuid`).

Because it fires at every entry point, keep it **idempotent** — running it again on an already-enriched record must be a no-op (e.g. only fill a `uuid` when missing, never regenerate). Core **re-applies canonical attribute ordering after the hook**, so a hook may append or move attributes and the stored record stays order-canonical.

**Signature**

```ts
afterStandardizedRecord?: (params: {
  record: RawRecord<Config, Element>
}) => RawRecord<Config, Element>
```

**Return** — the enriched record. Must return the same element type.

---

### `afterCreated`

Fires **per record** after it is staged via `addChild` (including inside `deepClone`). Use it to stage additional operations alongside the new element (e.g., wrap it in a container, or set dependent attributes on existing records).

**Signature**

```ts
afterCreated?: (params: {
  childRecord: RawRecord<Config, Element>
  parentRecord: RawRecord<Config, ParentElement>
  query: Query<Config>
}) => Promise<Operation<Config>[]>
```

**Return** — additional operations to stage. Return `[]` to add nothing.

::: warning Ordering inside `deepClone`
During `deepClone`, `afterCreated` fires in insertion order. Elements staged earlier in the same pass are visible via `getRecord`; elements staged later are not.
:::

---

### `afterUpdated`

Fires **per update** after the updated record is staged. Receives both the old and new record. Use it to propagate side-effects of attribute changes (e.g., when a record is renamed, recalculate cross-references that point to it by name).

**Signature**

```ts
afterUpdated?: (params: {
  oldRecord: RawRecord<Config, Element>
  newRecord: RawRecord<Config, Element>
  query: Query<Config>
}) => Promise<Operation<Config>[]>
```

**Return** — additional operations to stage.

---

### `beforeDelete`

Fires **once per deletion root** before the subtree is cascaded. Root and all descendants are **still live in `query`** at this point.

The hook receives only the deletion root — not each descendant individually. Use `findDescendants(record)` to collect the full set of elements about to be removed.

**Signature**

```ts
beforeDelete?: (params: {
  record: RawRecord<Config, Element>
  query: Query<Config>
}) => Promise<Operation<Config>[]>
```

**Return** — additional operations to stage (e.g., clear or delete elements that reference the deleted subtree).

::: tip Subtree coverage
The hook fires once on the root. Call `findDescendants(record)` inside to get the full set of elements being removed — this is more efficient than per-descendant calls because it allows one shared scan over all affected UUIDs before updating referencing elements.
:::

---

### `afterDelete`

Fires **once per deletion root** after the subtree is cascaded and the parent's children list is updated. The subtree is **no longer visible in `query`**.

`record` is the deletion root as it was before removal. `parentRecord` is the parent as staged — without the deleted child — so a hook can tell whether the parent was left empty.

**Signature**

```ts
afterDelete?: (params: {
  record: RawRecord<Config, Element>
  parentRecord: RawRecord<Config, ParentElement>
  query: Query<Config>
}) => Promise<Operation<Config>[]>
```

**Return** — additional operations to stage (e.g., remove a container the deletion left empty).

::: warning Deleting from a hook
A `deleted` operation returned by a hook only removes that record. To delete an element, also return an `updated` operation on its parent that drops it from `children`, as `delete` does.
:::

---

### `beforeCommit`

Fires **once per transaction**, when its work is done: after the callback of `document.transaction`, or of `document.prepare` (so a preview shows what it adds), before anything is committed. `operations` are every operation staged so far, in order; `query` reads the document with them.

Use it for a rule that needs the whole transaction: `afterCreated` runs as soon as a record is added, before a copy or a caller adds its children; at `beforeCommit` every record the transaction adds is known.

**Signature**

```ts
beforeCommit?: (params: {
  operations: ReadonlyArray<Operation<Config>>
  query: Query<Config>
  reportToCaller?: ReportToCaller
}) => Promise<Operation<Config>[]>
```

**Return** — additional operations to stage (e.g., give each created element a child it must have and was not given). They do not call any hook again, `beforeCommit` included. A transaction whose callback throws does not reach it.

**Reports** — `reportToCaller` is there only when the caller reads them: `document.prepare(fn, { reports: true })`. Hand it what the hook computed that a preview shows, so the preview does not compute it a second time; without it (a plain `prepare`, every `transaction`), build none. Each report goes under a key the dialecte builds once with `defineHookReport`; the caller reads it from `prepared.reports` with `readHookReport`:

```ts
// the dialecte
export const REMOVED_REPORT = defineHookReport<{ removed: number }>({ name: 'removed' })

async function beforeCommit({ operations, query, reportToCaller }) {
	const staged = await planCommit({ operations, query })
	reportToCaller?.({ key: REMOVED_REPORT, value: { removed: staged.length } })
	return staged
}

// the caller
const prepared = await doc.prepare(write, { reports: true })
const removed = readHookReport({ reports: prepared.reports, key: REMOVED_REPORT })
```

A key reported twice, or a report after the hook settled, throws `ASSERTION_FAILED`. A hook that throws fails the `prepare`, its reports with it.

---

## IO hooks

IO hooks (`beforeImport`, `createImportSession` and the session's `beforeImportRecord` / `afterImport`) are documented on the [IO hooks](/io/hooks) page.

---

## Hook firing order

For a single `addChild` call:

```
afterStandardizedRecord → afterCreated
```

For a single `deepClone` call (N elements in the tree):

```
beforeClone            (per element, depth-first)
afterStandardizedRecord (per element)
afterCreated           (per element, insertion order)
```

For `update` (the merged record is re-standardized, so the hook fires here too):

```
afterStandardizedRecord → afterUpdated
```

A `update` whose canonical result is identical to the stored record is a **no-op**: it stages nothing and `afterUpdated` does not fire.

For `delete`:

```
beforeDelete           (once, on root — descendants still live)
[subtree cascade + parent update]
afterDelete            (once, on root — subtree gone)
```

For a transaction (`document.transaction` / `document.prepare`), after every call above:

```
[callback done]
beforeCommit           (once, every staged operation)
[commit — for prepare: when prepared.commit() is called]
```

For `project.import` (see [IO hooks](/io/hooks)) — standardization runs **before** `beforeImportRecord`, so that hook receives the finalized, canonical record:

```
[file hashed]           (once, with hashImportedFile - the bytes as given)
beforeImport            (once, whole XML string)
createImportSession     (once per file - told contentHash with hashImportedFile)
afterStandardizedRecord (per record, as each element closes)
beforeImportRecord      (per record, document order - the session's; handed parsedAttributes, may hand back the record to store)
[records stored]
afterImport             (once - the session's; its diagnostics come back with the document)
```

For `initEmptyDocument`:

```
afterStandardizedRecord (once, on the root)
```

The root it sees already holds the attributes its definition marks required and fixed.
