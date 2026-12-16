---
description: How to use DocumentState and DocumentEntry for UI feedback (loading, error, progress, history) and how to create structured errors via throwDialecteError and the invariant utility.
---

# State & Errors

## Document state

### DocumentState

Every `Document` exposes a single `state` object of type `DocumentState` that drives UI feedback. In Vue, wrap it with `reactive()` to trigger re-renders automatically.

```ts
const doc = project.openDocument(documentId)

const { loading, error, progress, history, lastUpdate } = doc.state
```

`state` is a plain data object — it does not emit change events itself. To react without polling, use [`doc.subscribe`](#reactivity-doc-subscribe): a synchronous, in-realm callback fired on every state change (progress, `loading`, undo/redo, folded cross-realm commits).

#### Fields

| Field        | Type                    | Purpose                                                      |
| ------------ | ----------------------- | ------------------------------------------------------------ |
| `loading`    | `boolean`               | `true` while a transaction, commit, undo, or redo is running |
| `error`      | `DialecteError \| null` | Last error (structured, UI-consumable)                       |
| `progress`   | `DocumentProgress`      | Two-level progress — see below                               |
| `history`    | `TransactionEntry[]`    | Breadcrumb trail of committed transactions                   |
| `lastUpdate` | `number \| null`        | Timestamp of the last successful commit (local or cross-tab) |

#### Progress — two levels, one bar

```ts
type DocumentProgress = {
	current: number // completed steps of the main plan (advanced by nextStep, close-previous)
	total: number // main plan step count, fixed by its plan({ steps })
	label: string // live caption (deepest plan's, else the main's)
	step: { current: number; total: number } | null // fine sub-progress of the deepest nested plan
	fraction: number // share of the whole plan stack done, 0..1
} | null
```

`current`/`total` are the ONE main bar, projected from the outermost plan
(`plan()` opened when nothing else is on the stack). `step` is the deepest nested
plan of whatever long-running core op (`commit`, `deepClone`, `importTypes`, ...)
is currently running inside that main — purely cosmetic, it never changes
`current`/`total`. A bare `doc.transaction()` where a lone op opens a `plan()`
simply makes that op the main bar itself (no `step`).

`fraction` is the whole stack as one bar, 0..1: each nested plan fills the step of
its parent it runs in, so a plan two levels down moves the bar by its share of that
step. It never goes down while plans step and end normally: a nested plan that ends
leaves its share as the mark of its parent's step until that step closes, and a
second plan in the same step starts under that mark. A plan cut by a throw gives its
share back. It stays below 1 while a plan is open (a plan's last step is never
closed); the bar clears (`null`) when the transaction ends. For one bar over a body
and its commit, open a body plan with one step per part: without it, the op's plan
ends with the bar cleared and the commit's plan starts a new one at 0.

```ts
await doc.transaction(async (tx) => {
	tx.progress.plan({ steps: 2 }) // the work, then the commit
	tx.progress.nextStep('Applying…') // opens step 0: the op below fills it
	await applyChanges(tx) // its own plans nest in step 0
	tx.progress.nextStep('Saving…') // closes step 0: the commit's plan nests in step 1
})
```

The first `nextStep()` right after `plan()` matters: `nextStep` closes the previous
step only once one is open, so without it `'Saving…'` would only open step 0 and the
commit would land in the same step as the work.

```ts
v-if="doc.state.progress"
{{ doc.state.progress.label }}
{{ doc.state.progress.current }} / {{ doc.state.progress.total }}
<template v-if="doc.state.progress.step">
  ({{ doc.state.progress.step.current }} / {{ doc.state.progress.step.total }})
</template>
```

#### Reporting progress — `tx.progress`

Inside a transaction, `tx.progress` (a `ProgressReporter`) is the only writer
of `state.progress`. `doc.query` (read-only) gets a no-op reporter — reads never
report progress.

```ts
await doc.transaction(async (tx) => {
	tx.progress.plan({ steps: items.length, label: 'Applying…' }) // main bar
	for (const item of items) {
		tx.progress.nextStep(`Processing ${item.name}`) // caption + advance, one call
		await doSomething(tx, item)
	}
	// no endPlan(): the main is owned by the transaction (see below)
})
```

Progress is a **stack of plans**. `plan({ steps, label? })` pushes a level,
`nextStep(label?)` advances the innermost level, `endPlan()` pops it. `nextStep`
is close-previous: it captions the new step **and** advances the bar in one call,
closing the _previous_ step, so the first `nextStep` opens step 0 without
advancing and `current` stays = **completed** steps.

**Balancing rule:** open a plan with `runInPlan({ plan, run })` when your op runs
nested ops or may throw: it pushes the plan, awaits `run`, and cuts the stack back
to where it was before - its own plan and any plan a nested op left open - whether
`run` answers or throws, so a caller that catches the error goes on with the bar it
had. A hand-written `plan()` / `endPlan()` pair stays for a flat plan that cannot
throw. The transaction body's main plan is the exception: the transaction closes it
for you (its `finally` runs `forceClear()`). You never inspect the stack: a nested op
reports the same way whether it runs top-level or inside another plan.

Steps weigh 1 each unless the plan gives `weights`, one per step (each finite and not
negative, with a finite sum above 0; `plan()` throws otherwise): a step's weight is
its share of the plan's `fraction`, and a plan nested in it fills that share.

```ts
tx.progress.plan({ steps: 3, weights: [1, 8, 1], label: 'Merging' })
tx.progress.nextStep('Checking')
tx.progress.nextStep('Writing') // the nested plans below fill 8/10 of the bar
await cloneStuff(tx, nodes)
tx.progress.nextStep('Saving')
```

```ts
async function cloneStuff(tx, nodes) {
	await tx.progress.runInPlan({
		plan: { steps: nodes.length }, // no label → inherits the main's caption
		run: async () => {
			for (const node of nodes) {
				tx.progress.nextStep()
				await cloneOne(tx, node) // may throw: the plan still closes
			}
		},
	})
}
```

Run plan-opening ops on one transaction **one at a time** (no `Promise.all` of two
ops that each open a plan): one stack cannot hold ops running at once, and the end
of one, on success or on a throw, cuts the frames of one started after it.

Nested plans **compose safely**. `plan`/`endPlan` push/pop an internal stack, so
a nested op (e.g. a `deepClone` called inside an `importTypes` loop) reports into
its own frame without clobbering its caller's — the caller's frame resurfaces when
the child pops. The UI surfaces the deepest active plan as `step` (finest movement)
and its caption, falling back to the main's caption when the deepest has none.

`forceClear()` is called unconditionally by `Document.transaction`'s outer
`finally`, so `state.progress` is always cleared at the end of a transaction —
even if the callback left the main plan open (the normal case) or an unbalanced
`plan()`/`endPlan()` pair.

### Reactivity — doc.subscribe

`state` is a plain object, so a consumer needs a signal to know when it changed.
`doc.subscribe(cb)` fires `cb(terminal)` **synchronously, in this realm** on
every state mutation — progress steps, `loading` toggles, `undo`/`redo`, and
cross-realm commits folded in from the channel. It returns an unsubscribe
function.

```ts
const unsubscribe = doc.subscribe((terminal) => {
	render(doc.state) // read the live state
})
onScopeDispose(unsubscribe)
```

- `terminal` is `true` only for the final frame of an operation. A UI layer
  coalesces non-terminal frames (e.g. one repaint per animation frame) and
  flushes terminal ones immediately, so the last 100%/cleared frame is never
  dropped. Core emits every change; throttling lives in the consumer.
- `subscribe` is the **in-realm reactive signal**; the `BroadcastChannel`
  (`doc.channelName`) is the **cross-realm transport**. They are complementary:
  a folded cross-realm commit also fires `subscribe`. High-frequency progress
  never touches the channel.
- The subscriber registry lives on the owning `Project` (keyed by `documentId`),
  so every `Document` for the same file shares one set and `Project.undo`/`redo`
  reach it.
- For a commit received from another Project instance, subscribers are notified
  immediately with a non-terminal frame; history flags may still hold their
  previous values. The terminal notification follows the history-status refresh.
  If the refresh succeeds, a subscriber can read the updated `canUndo` and
  `canRedo` flags from `project.state.documents` without polling. If the history
  read fails, Core reports the failure and still sends the terminal notification;
  the flags retain their last-known values. During resync, each document's
  subscribers are notified when its own history read settles, including when it
  fails; another document's read does not delay that notification.
- The terminal notification is always sent once for a foreign commit, even if
  its history answer is outdated and dropped or has the same version as the
  applied answer. An equal version is applied without changing the flags.
- History answers with a version from the same engine are applied by count.
  An answer is compared with the last successfully applied version, not a
  later announcement whose read may fail. A resync discards in-flight answers
  started before it. Answers without comparable versions use request order as
  a best-effort fallback.
- A local undo or redo also sends a terminal notification if its history read
  fails. The call rejects with the read failure after notifying subscribers;
  its flags retain their last-known values.

### DocumentEntry (Project-level)

At the Project level, `DocumentEntry` extends `DocumentState` with project-specific fields:

```ts
type DocumentEntry = DocumentState & {
	record: DocumentRecord
	canUndo: boolean
	canRedo: boolean
}
```

`ProjectState.documents` is a `Map<string, DocumentEntry>`.

### Lifecycle during a transaction

```
transaction start -> loading=true, error=null
  |
callback runs    -> tx.progress.plan/nextStep/endPlan (state.progress fills in)
  |
commit           -> tx.progress.plan({ steps: totalOps })/nextStep (nested plan only)
  |
success          -> loading=false, forceClear() -> progress=null, history entry added, lastUpdate set
  | (or)
failure          -> error=DialecteError, loading=false, forceClear() -> progress=null
```

### Cross-tab sync

`lastUpdate`, `canUndo`, and `canRedo` live on the shared `DocumentEntry` (one object per `documentId`, common to every `Document` and to `project.state.documents`). Every mutation source — a local commit, another view's commit, an `undo`/`redo` — converges through the Project, which folds each change back into that entry (from its store when the store announces its changes, from the project name's channel otherwise). Open `doc.channelName` to react to updates.

```ts
watch(
	() => doc.state.lastUpdate,
	() => {
		// data changed - refetch your view
	},
)
```

## DialecteError

Errors are structured, serializable objects - not raw `Error` instances. They carry enough context for UI display **and** developer debugging.

```ts
type DialecteError = {
	code: string // e.g. "D2001" — or the code of an error a dialecte declared
	key: string // e.g. "ELEMENT_NOT_FOUND" — a core key, or the key of an error a dialecte declared
	message: string // UI-consumable default wording (toast)
	detail: string // developer-consumable (console)
	method: string // auto-resolved from stack trace
	ref?: { tagName: string; id: string }
	meta?: Record<string, unknown> // what the error is about, as serializable data
	cause?: Error
}
```

A structured error thrown inside `doc.transaction` or `doc.prepare` — by the core, by a dialecte, by your own code — reaches the caller unchanged; only an error that is not structured is reported as `UNKNOWN`, the original kept as `cause`. The structured error the caller gets is also `doc.state.error`, until the next transaction clears it.

`key` is the stable identifier: a consumer that wants its own wording maps `key` to a sentence, fills it from `meta`, and falls back to `message` for a key it does not know. `detail` is for developers — it is not meant to be parsed.

`key` is typed open — any dialecte may declare its own. `isKnownDialecteError(error, { catalogues })` narrows it back to the core keys and the keys of the catalogues named (same key, same code), so a table of sentences keyed by them, or a `switch` on `key`, is checked by the compiler again. It works on a caught error and on `doc.state.error` alike.

```ts
import { isKnownDialecteError, toDialecteError } from '@dialecte/core'

import type { DialecteErrorKey } from '@dialecte/core'

const SENTENCES: Record<
	DialecteErrorKey | keyof typeof MY_ERRORS,
	(meta?: Record<string, unknown>) => string
> = {/* … one sentence per key: a key left out is a type error */}

try {
	await doc.transaction(/* … */)
} catch (thrown) {
	const error = toDialecteError(thrown) // undefined for anything that is not a structured error
	if (!error) showToast('Something went wrong')
	else if (isKnownDialecteError(error, { catalogues: [MY_ERRORS] }))
		showToast(SENTENCES[error.key](error.meta))
	else showToast(error.message) // a key from a catalogue not named: its default wording
}
```

### Error catalog

Errors use a typed catalog organized by domain. Core's own catalogue (`ERROR_CATALOG`, from `@dialecte/core`) declares every code below but the SQLite ones: SQLite storage declares its own, `SQLITE_ERRORS` from `@dialecte/core/sqlite` (same `DialecteError` shape, codes in the same ranges).

| Range   | Domain                | Declared by core's catalogue (`@dialecte/core`)                                                                                                                                                                                                                                                                                                                                                                                             | Declared by `SQLITE_ERRORS` (`@dialecte/core/sqlite`)                                                                                                                          |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `D0xxx` | Generic               | `UNKNOWN`, `ASSERTION_FAILED`                                                                                                                                                                                                                                                                                                                                                                                                               |                                                                                                                                                                                |
| `D1xxx` | Store/persistence     | `STORE_COMMIT_FAILED`, `STORE_READ_FAILED`, `STORE_RECORD_NOT_FOUND`, `STORE_DUPLICATE_ID`, `STORE_CLOSED`, `STORE_VALUE_NOT_JSON`, `STORE_UNAVAILABLE`, `STORE_QUOTA_EXCEEDED`, `STORE_CONNECTION_LOST`, `STORE_KIND_TAKEN`                                                                                                                                                                                                                | `STORE_PROTOCOL_MISMATCH`, `STORE_REALM_ID_TAKEN`, `STORE_REALM_UNKNOWN`, `STORE_HUB_SPAWNERS_FIXED`, `STORE_SQLITE_ENGINE_FIXED`                                              |
| `D2xxx` | Element lookup        | `ELEMENT_NOT_FOUND`, `ROOT_NOT_FOUND`, `DUPLICATE_ID`                                                                                                                                                                                                                                                                                                                                                                                       |                                                                                                                                                                                |
| `D3xxx` | Constraint violations | `INVALID_PARENT_CHILD`, `INVALID_ATTRIBUTE`, `PROTECTED_ROOT`, `REQUIRED_ATTRIBUTE_MISSING`, `UNIQUE_CONSTRAINT_VIOLATION`, `UNKNOWN_NAMESPACE_PREFIX`, `PREFIXED_ATTRIBUTE_NAME`, `FIXED_VALUE_VIOLATION`, `XSI_TYPE_REQUIRED`, `XSI_TYPE_NOT_ADMITTED`, `XSI_TYPE_CHANGE_LEAVES_CONTENT`, `XML_CHARACTER_NOT_ALLOWED`, `NAMESPACE_DECLARATION_NOT_ALLOWED`, `MAX_OCCURRENCES_REACHED`, `MOVE_INTO_OWN_SUBTREE`, `MOVE_BEFORE_NOT_SIBLING` |                                                                                                                                                                                |
| `D4xxx` | Transaction lifecycle | `ALREADY_COMMITTED`, `CONCURRENT_TRANSACTION`                                                                                                                                                                                                                                                                                                                                                                                               |                                                                                                                                                                                |
| `D5xxx` | Import/Export         | `EXPORT_ROOT_NOT_FOUND`, `EXPORT_ORPHAN_CHILD_REF`, `PARSE_ERROR`, `IMPORT_FAILED`, `IMPORT_ABORTED`, `EXPORT_CONFLICT`, `EXPORT_ABORTED`                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                |
| `D6xxx` | Config                | `EXTENSION_METHOD_COLLISION`, `EXTENSION_NAME_RESERVED`                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                                                |
| `D7xxx` | Project               | `UNKNOWN_CONFIG_KEY`, `DOCUMENT_NOT_REGISTERED`, `PROJECT_DESTROY_FAILED`, `PROJECT_OPEN_ELSEWHERE`, `PROJECT_STORAGE_NOT_REGISTERED`                                                                                                                                                                                                                                                                                                       | `PROJECT_LAYOUT_OUTDATED`, `PROJECT_ENGINE_UNAVAILABLE`, `PROJECT_ENGINE_BUSY`, `PROJECT_DATABASE_LOST`, `PROJECT_ENGINE_NOT_DECLARED`, `PROJECT_SQLITE_ENGINE_NOT_REGISTERED` |

The store errors, with what to do about each, are in [Store errors](/api/project#store-errors), the SQLite ones in [SQLite errors](/api/project#sqlite-errors). Core's full catalog is in `core/src/errors/codes.constants.ts`, SQLite's in `core/src/store/sqlite/sqlite-errors.constants.ts`. Every entry also carries an `explanation`: `when` it is raised, the usual `fix`, and the `docs` page about it - what `npx @dialecte/cli explain <code>` prints for a code of core's catalogue. A key a catalogue named in `isKnownDialecteError` declares is narrowed, so a SQLite key is known once `SQLITE_ERRORS` is named: `isKnownDialecteError(error, { catalogues: [SQLITE_ERRORS] })`.

### Errors of a dialecte

A dialecte declares its own errors beside the core catalog with `defineErrors`: each entry gets its property name as `key`, and can be passed wherever a core key is. Pick a code prefix of your own (the core uses `D`).

`defineErrors` refuses an entry that takes a key or a code of the core catalog, or a code another entry already has: written out as a literal, the catalog fails the type-check on that entry; built at run time, `defineErrors` throws.

```ts
import { defineErrors } from '@dialecte/core'
import { invariant } from '@dialecte/core/utils'

export const MY_ERRORS = defineErrors({
	NAME_TAKEN: {
		code: 'X1001',
		message: 'The name is already taken',
		// optional: what `dialecte explain X1001` prints
		explanation: { when: 'A sibling already holds the name', fix: 'Pick another name' },
	},
})

invariant(isFree, {
	key: MY_ERRORS.NAME_TAKEN,
	detail: `<${tagName}> name "${name}" is already taken`,
	meta: { name, tagName },
})
```

## Creating errors

### throwDialecteError

Throws a structured `DialecteError` wrapped in a real `Error` (for stack traces). The `method` field is auto-resolved from the call stack - you never need to pass it.

```ts
import { throwDialecteError } from '@dialecte/core'

throwDialecteError('ELEMENT_NOT_FOUND', {
	detail: 'parent record does not exist in the store',
	ref: { tagName: 'Bay', id: bay.id },
})
```

**Parameters:**

| Param     | Required | Description                                                                                       |
| --------- | -------- | ------------------------------------------------------------------------------------------------- |
| `key`     | yes      | Error key from the catalog (e.g. `'ELEMENT_NOT_FOUND'`), or an error declared with `defineErrors` |
| `detail`  | yes      | Developer-facing explanation of what went wrong                                                   |
| `message` | no       | Override the catalog's default UI message                                                         |
| `ref`     | no       | Element reference for contextual error display                                                    |
| `meta`    | no       | What the error is about, as serializable data                                                     |
| `cause`   | no       | Original `Error` to chain                                                                         |

### createDialecteError

Builds the `Error` that `throwDialecteError` throws, without throwing it - same `key` and params. For a caller that reports an error it caught instead of raising one. The structured `DialecteError` is its `cause`; `toDialecteError` reads it back.

```ts
import { createDialecteError } from '@dialecte/core'

const error = createDialecteError('ELEMENT_NOT_FOUND', { detail: 'parent record does not exist' })
```

### toDialecteError

`toDialecteError(thrown)` returns the structured `DialecteError` a caught value carries - thrown by `throwDialecteError` or `invariant`, built by `createDialecteError` - and `undefined` for any other error or value. See the [example above](#dialecteerror).

### invariant

A guard that throws a structured `DialecteError` when a condition is falsy. TypeScript narrows the value after the call (`asserts condition`).

```ts
import { invariant } from '@dialecte/core/utils'

const record = await query.getRecord(ref)
invariant(record, {
	detail: `record ${ref.tagName}#${ref.id} not found`,
})
// record is narrowed to non-nullable here

invariant(record.parentRef, {
	detail: 'root element cannot be moved',
	key: 'PROTECTED_ROOT',
	ref: { tagName: record.tagName, id: record.id },
})
```

**Parameters:**

| Param       | Required | Default              | Description                                                          |
| ----------- | -------- | -------------------- | -------------------------------------------------------------------- |
| `condition` | yes      | -                    | Value to check - if falsy, throws                                    |
| `detail`    | yes      | -                    | Developer-facing error message                                       |
| `key`       | no       | `'ASSERTION_FAILED'` | Error key from the catalog, or an error declared with `defineErrors` |
| `ref`       | no       | -                    | Element reference for context                                        |
| `meta`      | no       | -                    | What the error is about, as data                                     |

### Stack trace resolution

Both `throwDialecteError` and `invariant` auto-resolve the `method` field from the call stack. Internal frames (`throwDialecteError`, `invariant`, and the document's own reporting of a failure) are skipped by function name, so the reported method is always the actual caller. A function called under another name — an extension method bound onto `query` or `tx` — is reported under its own name:

```
core/src/document/query/query::findChildren
```

Format: `package/src/path/to/file::functionName`
