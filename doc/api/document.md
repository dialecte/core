---
description: API reference for the Document class - per-file entry point for query, transaction, prepare, DocumentState, cross-tab sync, and extend.
---

# Document

`Document` is the per-file entry point. It owns the query and transaction surface for a single file's records. Within a [Project](/api/project), documents are obtained via `project.openDocument(id)`.

Each `Document` carries a `documentId` that scopes all store operations to its partition.

## query

Read-only access to the database. Returns a [Query](/api/query) instance.

```ts
const root = await doc.query.getRoot()
const record = await doc.query.getRecord(ref)
```

A new `Query` is created on each access - no stale state.

## transaction

Scoped unit of work. The callback receives a [Transaction](/api/transaction) - a `Query` subclass that also exposes mutation methods. All staged operations are committed atomically when the callback returns.

```ts
await doc.transaction(async (tx) => {
	const ref = await tx.addChild(root, {
		tagName: 'A',
		attributes: { aA: 'value' },
	})
	await tx.update(ref, { attributes: { aA: 'updated' } })
})
```

Concurrent transactions are **not allowed** - starting a second transaction while one is active throws `CONCURRENT_TRANSACTION`.

### Options

| Option  | Type     | Description                       |
| ------- | -------- | --------------------------------- |
| `label` | `string` | Label recorded in `state.history` |

```ts
await doc.transaction(
	async (tx) => {
		await tx.addChild(root, { tagName: 'A', attributes: { aA: 'v' } })
	},
	{ label: 'Add element A' },
)
```

## prepare

Build up operations without committing. Returns a `PreparedTransaction` with staged operations for preview, then call `commit()` to apply or `discard()` to throw away.

```ts
const prepared = await doc.prepare(async (tx) => {
	await tx.addChild(root, { tagName: 'A', attributes: { aA: 'v' } })
	await tx.deepClone(root, tree)
})

// Preview
console.log(prepared.summary) // { creates: 5, updates: 1, deletes: 0, byTag: { A: { created: 1, updated: 0, deleted: 0 }, ... } }
console.log(prepared.operations) // ReadonlyArray<Operation>

// User confirms
await prepared.commit()

// Or discard
// prepared.discard()
```

With `{ reports: true }`, the dialecte's `beforeCommit` hook hands back what it computed (see [hook reports](/api/hooks#beforecommit)); read it from `prepared.reports` with `readHookReport({ reports, key })`. The commit does not run the hook again, so it holds exactly what the reports describe.

### PreparedTransaction

`summarizeOperations(operations)` (exported from `@dialecte/core`) gives the same summary for any list of staged operations.

| Field        | Type                       | Description                                                                                                          |
| ------------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `operations` | `ReadonlyArray<Operation>` | Staged operations for preview                                                                                        |
| `summary`    | `OperationsSummary`        | One count per record, as the commit merges the operations (created then updated is one creation): totals and `byTag` |
| `query`      | `Query`                    | Read-only view of the uncommitted state — use `query.getSnapshot()` to preview the staged tree/XML before committing |
| `reports`    | `HookReports`              | What `beforeCommit` reported, empty unless the prepare asked `{ reports: true }`; kept after `commit()`/`discard()`  |
| `commit()`   | `() => Promise<void>`      | Apply all staged operations                                                                                          |
| `discard()`  | `() => void`               | Throw away all staged operations                                                                                     |

## channelName

`doc.channelName` is the name of the owning project's `BroadcastChannel`. Open your own instance to receive every [ProjectChannelEvent](/api/project#project-channel-events) for this project, same-tab and cross-tab:

```ts
const channel = new BroadcastChannel(doc.channelName)
channel.addEventListener('message', (e) => {
	// e.data is a ProjectChannelEvent: a change (ProjectChannelMessage), or a resync
})
```

## state (DocumentState)

Each `Document` exposes a reactive `state` object of type `DocumentState`. This is the **same object** as the owning Project's [DocumentEntry](/api/document#documententry-project-level) for this `documentId` — every `Document` opened for the same file (e.g. across extensions) and `project.state.documents.get(documentId)` all share it. A commit is therefore visible everywhere synchronously, without any messaging:

```ts
doc.state.loading // boolean - true while busy
doc.state.error // DialecteError | null
doc.state.progress // DocumentProgress - { current, total, label, step, fraction } | null
doc.state.history // TransactionEntry[] - breadcrumb trail
doc.state.lastUpdate // number | null - timestamp of last commit
```

### DocumentState

```ts
type DocumentState = {
	loading: boolean
	error: DialecteError | null
	progress: DocumentProgress
	history: TransactionEntry[]
	lastUpdate: number | null
}

type DocumentProgress = {
	current: number // completed steps of the main plan (advanced by nextStep)
	total: number // main plan step count
	label: string // live caption (deepest plan's, else the main's)
	step: { current: number; total: number } | null // fine sub-progress of the deepest nested plan, cosmetic
	fraction: number // share of the whole plan stack done, 0..1: one bar over every nested plan
} | null

type TransactionEntry = {
	method: string
	message: string
	timestamp: number
	ref?: { tagName: string; id: string }
}
```

### DocumentEntry (Project-level)

At the Project level, `DocumentEntry` extends `DocumentState` with project-specific fields:

```ts
type DocumentEntry = DocumentState & {
	record: DocumentRecord
	canUndo: boolean
	canRedo: boolean
}
```

### Cross-tab sync

A `Document` does not own a channel. When a transaction (or a prepared commit) commits, it announces `{ type: 'commit', documentId, timestamp, changeId, changes }` - `changeId` the commit's `writeId`, `changes` the records it created, updated and deleted, `beforeCommit` hook writes included (see [ProjectChannelMessage](/api/project#project-channel-events)) - through the owning Project (via an injected `broadcast`), which posts it on the project's channel (on a store that announces its changes, once the store told it). The Project posts the event before its follow-up history read, so a failed read after the write lands does not suppress or duplicate the commit event, and a prepared commit stays settled. The Project folds the commits other views make - other tabs, iframes, other projects of it - into the shared `DocumentEntry`, keeping `lastUpdate` and `canUndo`/`canRedo` current. Open `doc.channelName` yourself to react to updates (e.g. refetch a view); see [Project channel & events](/api/project#project-channel-events).

## subscribe

`state` is a plain object — it does not emit change events on its own. `doc.subscribe(cb)` registers a callback fired **synchronously, in this realm** whenever the shared state changes: progress steps and `loading` toggles during a transaction, `undo`/`redo`, and cross-realm commits folded in from the channel. It returns an unsubscribe function.

```ts
const unsubscribe = doc.subscribe((terminal) => {
	// read the live doc.state here (loading, progress, lastUpdate, ...)
	if (terminal) {
		// final frame of an operation — safe to flush immediately without coalescing
	}
})

// later
unsubscribe()
```

- **`terminal`** is `true` only for the last frame of an operation (a transaction's end, `undo`/`redo`, a folded commit). Mid-operation frames (progress steps, `loading = true`) pass `false`. A UI layer coalesces non-terminal frames (e.g. one repaint per animation frame) and flushes terminal ones immediately, so the final 100%/cleared state is never dropped.
- This is distinct from `doc.channelName` / the `BroadcastChannel`: the channel tells the project's changes to whoever listens, whereas `subscribe` is the **in-realm reactive signal**. Commits of other views reach `subscribe` too, because the Project calls the same registry after folding them in. Progress never goes through the channel.
- The registry lives on the owning `Project` (keyed by `documentId`), so every `Document` opened for the same file shares one subscriber set, and `Project.undo`/`redo` reach it.

## close / destroy

```ts
await doc.close() // close the store connection: settled once it counts no more (its running operations ended)
await doc.destroy() // delete the database entirely
```

The store is the project's, shared by every document of the project: once closed, every operation started through it - by this document or any other taken from the project before - is refused with `STORE_CLOSED`; one already running completes. Those documents stay refused: once the project is opened again, take them again with `project.openDocument`.

## extend

```ts
extend<Added extends ExtensionModules>(
	modules: Added & AssertNoCollision<Added, ReservedModuleKey<Config>>,
): Document<Config, MergeRegistry<Ext, MergedExtensions<Added>>>
```

Returns a **view** of the same document with `modules` added to its extensions, bound by this document's own copy of core. The view shares the document's state, channel, history, read epoch and transaction guard: a transaction started on the view while one runs on the base, or the reverse, throws `CONCURRENT_TRANSACTION`. The Document `extend` is called on is not changed, and `extend` on a view composes.

It is synchronous and throws `EXTENSION_NAME_RESERVED` (a module key names a `Query` or `Transaction` member) or `EXTENSION_METHOD_COLLISION` (a method a module of the same key already holds). A key naming a public `Query` or `Transaction` member is also refused at compile time (see [Module keys](/guide/extensions/#module-keys)).

```ts
const view = doc.extend({ a: { query: { getAaItems } } })

await view.query.a.getAaItems()
```

A Document is made by a Project (`project.openDocument`): its constructor takes one object (`DocumentParams`) and is not for application code. Writing verbs, typing them and the limits of that typing are in [Writing Extensions](/guide/extensions/#when-you-are-handed-a-document).

## Typing a document with extensions

When you register [extensions](/guide/extensions/), the returned `Document` carries them on `query.*` and on the `transaction` callback. Name that augmented type with the `ExtendedDocument<Config, Modules>` helper:

```ts
import type { ExtendedDocument } from '@dialecte/core'

type MyDocument = ExtendedDocument<MyConfig, typeof MY_EXTENSION_MODULES>
```

`ExtendedDocument<Config, Modules>` resolves to `Document<Config, MergedExtensions<Modules>>` — the exact type the document factory returns, so it never drifts from the runtime shape. See [Writing Extensions → Naming the augmented document](/guide/extensions/#naming-the-augmented-document) for the full pattern, including how a config package hydrates it into a one-parameter `<Modules>`-only helper.

`ExtendedQuery<Config, Modules>` and `ExtendedTransaction<Config, Modules>` name what a verb of a local extension module receives as its first parameter when it calls the verbs of other modules: core's verbs plus the groups of every module of `Modules`. See [Writing Extensions → Typing a local verb](/guide/extensions/#typing-a-local-verb).
