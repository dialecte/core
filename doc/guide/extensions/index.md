---
description: How to write and register domain-specific extensions for a dialecte. Extensions are plain functions bound onto the Query/Transaction instances, making methods like doc.query.a.getAaItems() available with full type safety.
---

# Writing Extensions

Extensions add domain-specific methods as plain functions registered under a named group. Once declared in the dialecte's `extensions`, they appear directly on `doc.query` and on the `tx` callback argument — fully typed against your element set.

## How it works

1. **Write functions** — plain async functions whose first argument is the dialecte's `Query` or `Transaction` type
2. **Bundle into a module** — gather related functions into `{ query, transaction }` objects
3. **Register** — collect named modules into a plain object: `{ a, b, ... }`
4. **Wire** — pass the result as `extensions` to the dialecte's declaration (`defineDialecte`)

The `Document` binds them onto each `Query`/`Transaction` instance automatically. No subclassing needed.

## Writing extension functions

Each function takes the query (or transaction) as its first argument. The remaining arguments become its public signature after binding.

> Examples below use `TestDialecteConfig` from `@dialecte/core/test` — the built-in Rule-of-3 tree with elements like `A`, `AA_1`, `AAA_1`, etc.

**Query extension** (`a/query/get-aa-items.ts`):

```ts
import type { Document } from '@dialecte/core'
import type { TestDialecteConfig } from '@dialecte/core/test'

type Query = Document<TestDialecteConfig>['query']

export async function getAaItems(query: Query): Promise<void> {}
```

**Calling sibling functions of the same module** — import the function directly, passing `query` through. The first parameter keeps core's `Query` / `Transaction` type:

```ts
import { getAaItems } from './get-aa-items'

import type { Document } from '@dialecte/core'
import type { TestDialecteConfig } from '@dialecte/core/test'

type Query = Document<TestDialecteConfig>['query']

export async function getLatestAaItem(query: Query): Promise<void> {
	await getAaItems(query)
}
```

A function that calls **another module's bound verbs** (`query.a.getAaItems()`, from the dialecte or from another local module) takes `ExtendedQuery` / `ExtendedTransaction` instead: see [Typing a local verb](#typing-a-local-verb).

**Transaction extension** (`a/transaction/add-aa-item.ts`):

```ts
import type { Document } from '@dialecte/core'
import type { TestDialecteConfig } from '@dialecte/core/test'

type Transaction = Parameters<Parameters<Document<TestDialecteConfig>['transaction']>[0]>[0]

export async function addAaItem(tx: Transaction, params: { aAA_1: string }): Promise<void> {}
```

## Bundling into a module

Collect the functions for one domain concept into an `index.ts` and export a module object. Module names are **lowercase** (camelCase for multi-word names):

```ts
// a/index.ts
import * as aQueries from './query'
import * as aTransactions from './transaction'

export const a = {
	query: aQueries,
	transaction: aTransactions,
}
```

If the module has no transaction methods, omit the key:

```ts
export const a = {
	query: aQueries,
}
```

## Nesting methods into sub-groups

A module's `query`/`transaction` group can nest **arbitrarily deep**: a value is either an extension function (a leaf) or another group. This lets you organise a large module's API by sub-concept instead of flattening every method onto one level. The author decides the shape.

```ts
// a/index.ts — group methods under `aa` and `aaa`
import * as aaQueries from './aa/query'
import * as aaaQueries from './aaa/query'

export const a = {
	query: {
		aa: aaQueries, // → doc.query.a.aa.getItems()
		aaa: aaaQueries, // → doc.query.a.aaa.getItems()
	},
}
```

Nesting is preserved end to end — binding, types, and intellisense all mirror the shape you register:

```ts
await doc.query.a.aa.getItems('id') // fully typed, first-arg stripped
await doc.transaction(async (tx) => {
	await tx.a.aa.addItem({ aAA_1: 'value' })
})
```

Only the **first argument** (`query`/`tx`) is stripped, at every depth. A flat group (`{ query: aQueries }`) is just the depth-1 case of the same mechanism, so existing modules keep working unchanged.

## Registering extensions

Collect all modules into a plain object and export it:

```ts
// extensions/index.ts
import { a } from './a'
import { b } from './b'

export const MY_EXTENSION_MODULES = { a, b }
```

### Module keys

A module key must not name any member of a `Query` or a `Transaction`: a verb (`getRecord`, `addChild`), `any`, `validate`, `perf`, `kind`, an internal field (`store`, `reads`, `readScoped`, `readEpoch`, ...) or a name of `Object.prototype` (`toString`, `constructor`). Such a key is refused with `EXTENSION_NAME_RESERVED` (D6002), when the project is made and when `doc.extend` is called. Register the module under another key.

A key naming a **public** member (a verb, `any`, `validate`, `perf`, `kind`, `toString`, `constructor`) is also a type error at `doc.extend`, at the project factory and at `defineDialecte`. `ReservedModuleKey<Config>`, exported by core, is that set of names. The non-public members (`store`, `reads`, `readScoped`, `readEpoch`, ...) and the legacy names of `Object.prototype` (`__proto__`, `__defineGetter__`, ...) are refused at run time only, and so are the keys the compiler cannot read one by one: a record typed with `string` keys (`Record<string, ExtensionModule>`), the `Project` constructor's `extensions` and the deprecated `extensions: { base, custom }` of the test entry's `createTestProject` and `createTestRunner`. The run-time refusal is the complete guard.

The set of refused names is read from a built query and a built transaction each time, so a name that becomes a member in a later release is refused from then on. Pick a key from your domain (`inventory`, not `store`).

## Wiring into a dialecte

The modules go in the dialecte's declaration; the project factory core derives from it merges them into every project (see [Dialecte declaration](/api/dialecte)):

```ts
import { version } from '../package.json'
import { MY_CONFIG } from './config'
import { MY_EXTENSION_MODULES } from './extensions'

// dialecte.ts
import { createProjectFactory, defineDialecte } from '@dialecte/core'

export const MY_DIALECTE = defineDialecte({
	id: 'my/v1',
	version,
	configs: { my: MY_CONFIG },
	defaultConfigKey: 'my',
	extensions: MY_EXTENSION_MODULES,
})

export const createMyProject = createProjectFactory({ dialecte: MY_DIALECTE })
```

## Letting consumers add their own extensions

The factory takes the consumer's modules as `extensions`. Core merges the dialecte's and the consumer's at the function level. If both share the same module key (e.g. both define `a`), their methods are merged — but a `DialecteError` (`EXTENSION_METHOD_COLLISION`, D6001) is thrown if the same function name appears in both groups. It is thrown when the project is made, or when `doc.extend` adds a method that a module of the same key already holds.

Consumers pass their own modules without importing core:

```ts
const project = await createMyProject({ extensions: { myFeature: myExtension } }).open('my-project')
const doc = project.openDocument(documentId)
// doc.query.a.getLatestAaItem()      ← built-in
// doc.query.myFeature.doSomething()  ← custom, fully typed
```

## Consumer API

Extensions appear on `doc.query` and `tx`, grouped by module name:

```ts
const project = await createMyProject().open('my-project')
const doc = project.openDocument(documentId)

// Query extensions
const items = await doc.query.a.getAaItems()

// Transaction extensions
await doc.transaction(async (tx) => {
	await tx.a.addAaItem({ aAA_1: 'value' })
})
```

The first argument (`query`/`tx`) is bound automatically — it never appears in the call site.

## Type safety

TypeScript infers the full extension shape from the extension modules object:

- `doc.query.a` is typed with the exact functions in `aQueries`
- `tx.a` adds transaction methods on top
- Nested sub-groups are preserved: `doc.query.a.aa.getItems` is typed with the exact function registered at that path
- The `query` first-arg is stripped from each function's public signature, at every depth
- Unknown group names and invalid argument types are caught at compile time
- A view made by `doc.extend(modules)` is typed `Document<Config, MergeRegistry<Ext, MergedExtensions<Added>>>`, assignable to `ExtendedDocument<Config, Base & Added>`
- A module key naming a public query or transaction member is a type error at `extend`, the project factory and `defineDialecte` (see [Module keys](#module-keys)). A function generic over the modules it forwards declares `modules: M & AssertNoCollision<M, ReservedModuleKey<Config>>` and names the type argument, `doc.extend<M>(modules)`: without it the call does not compile. The factory takes the same form, `createProject<M>({ extensions: modules })`:

```ts
import { createMyProject } from './dialecte'

import type { MyConfig } from './config'
import type {
	AssertNoCollision,
	Document,
	ExtensionModules,
	ReservedModuleKey,
} from '@dialecte/core'

function extendWith<M extends ExtensionModules>(
	doc: Document<MyConfig>,
	modules: M & AssertNoCollision<M, ReservedModuleKey<MyConfig>>,
) {
	return doc.extend<M>(modules)
}

function createWith<M extends ExtensionModules>(
	modules: M & AssertNoCollision<M, ReservedModuleKey<MyConfig>>,
) {
	return createMyProject<M>({ extensions: modules })
}

extendWith(doc, { getRecord: { query: {} } }) // type error: `getRecord` is a query member
```

**Collision rule** — when `base` and `custom` share the same module key, their methods are merged at the function level. If the same function name appears in both, a `DialecteError` (`EXTENSION_METHOD_COLLISION`) is thrown when the project is made, or when `doc.extend` adds the method. Collision is never silently ignored.

## Naming the augmented document

Registering extensions changes the shape of the returned `Document`: its `query` and its `transaction` callback now carry your extension methods. To _name_ that augmented type — for a function parameter, a store, or a re-export — use the `ExtendedDocument<Config, Modules>` helper instead of hand-rolling it:

```ts
import { MY_EXTENSION_MODULES } from './extensions'

import type { MyConfig } from './config'
import type { ExtendedDocument } from '@dialecte/core'

// A Document augmented with MY_EXTENSION_MODULES, on both query.* and tx.*
type MyDocument = ExtendedDocument<MyConfig, typeof MY_EXTENSION_MODULES>

async function loadItems(doc: MyDocument): Promise<void> {
	const items = await doc.query.a.getAaItems() // typed
	await doc.transaction(async (tx) => {
		await tx.a.addAaItem({ aAA_1: 'value' }) // typed
	})
}
```

`ExtendedDocument<Config, Modules>` is defined as `Document<Config, MergedExtensions<Modules>>` — exactly what the document factory returns — so the named type never drifts from what you actually get at runtime.

::: warning Don't hand-roll the augmented shape
A manual intersection such as `BaseDocument & { query: …; transaction: … }` looks equivalent but is subtly wrong. `query` is a property, so it merges — but `transaction` is a **call signature**, and intersecting call signatures produces an _overload set_ ordered by source. The base overload wins, so the callback `tx` never exposes the bound modules. `ExtendedDocument` sidesteps this by describing the whole document in one shot.
:::

## Hydrating a one-parameter helper

A config package already knows its own `Config` and its base modules, so it can pre-bind both and expose a **single-parameter** helper. Consumers then name their document from just the modules they add, without repeating the config:

```ts
import { MY_BASE_MODULES } from './extensions'

import type { MyConfig } from './config'
// my-dialecte/hydrated.types.ts
import type * as Core from '@dialecte/core'

type BaseModules = typeof MY_BASE_MODULES

export namespace My {
	/** A document with the base modules plus the caller's custom modules. */
	export type ExtendedDocument<Custom extends Core.ExtensionModules = Record<never, never>> =
		Core.ExtendedDocument<MyConfig, BaseModules & Custom>

	/** The query a local verb receives: core, the base modules and the caller's custom modules. */
	export type ExtendedQuery<Custom extends Core.ExtensionModules = Record<never, never>> =
		Core.ExtendedQuery<MyConfig, BaseModules & Custom>

	/** The transaction a local verb receives. */
	export type ExtendedTransaction<Custom extends Core.ExtensionModules = Record<never, never>> =
		Core.ExtendedTransaction<MyConfig, BaseModules & Custom>
}
```

`ExtendedQuery<Custom>` and `ExtendedTransaction<Custom>` name the first parameter of a verb that calls the verbs of sibling modules, the way `ExtendedDocument<Custom>` names a document.

Downstream code — in any framework, or none — then writes:

```ts
import { localExtensions } from './local-extensions'

import type { My } from 'my-dialecte'

const LOCAL_MODULES = { local: localExtensions }

// query.local.*, tx.local.* — plus everything MY_BASE_MODULES ships — all typed.
type LocalDocument = My.ExtendedDocument<typeof LOCAL_MODULES>
```

This keeps a single source of truth: the augmentation logic lives once in core's `ExtendedDocument`, each config hydrates it into a `<Modules>`-only alias, and every consumer derives its local document type from that.

## Extending a dialecte at the consumption site

The most common place to use this is **not inside a dialecte** — it's in an application that _consumes_ one. When your app depends on a published dialecte and needs its own domain methods with full type support, you don't fork or patch the dialecte package. You register **local** extension modules alongside it, in the project's `extensions` or with `doc.extend` on a Document you were handed, and name the augmented document with the config's hydrated `ExtendedDocument<Modules>` helper.

The key is to write those local extensions in the **exact same folder structure a real dialecte extension uses** — plain `(query | tx, …args)` functions, grouped into `{ query, transaction }` modules — so the code is shaped like something that could already live inside the dialecte:

```
src/
  dialecte-extension/          # mirrors a dialecte's extensions/ folder
    index.ts                   # LOCAL_MODULES + LocalDocument
    local/
      index.ts                 # export const local = { query, transaction }
      query/
      transaction/
```

```ts
import { local } from './local'

// dialecte-extension/index.ts
import type { My } from 'my-dialecte'

export const LOCAL_MODULES = { local }
export type LocalDocument = My.ExtendedDocument<typeof LOCAL_MODULES>
```

### When you are handed a Document

An app often receives a Document made elsewhere. Here `B_MODULES` is the module record defined under "Typing a local verb" below. `doc.extend(modules)` answers a **view** of the same document with the modules added, bound by the document's own copy of core:

```ts
const view = doc.extend(B_MODULES)

await view.query.b.countAaItems({ ref })
await view.transaction((tx) => tx.b.addAaItemCounted({ ref, aAA_1: 'v' }))
```

- The view shares the base's state, channel, history and read epoch. The base is not changed, and `extend` on a view composes.
- A transaction started on the view while one runs on the base, or the reverse, throws `CONCURRENT_TRANSACTION`.
- On a store with versioned reads, a module verb called through the view shares one read scope for the call, as the project's own modules do.
- `tx.<module>` holds the module's query and transaction groups merged per top-level key.
- `extend` is synchronous. It throws `EXTENSION_NAME_RESERVED` for a reserved key (see [Module keys](#module-keys)) and `EXTENSION_METHOD_COLLISION` for a method a module of the same key already holds.

### Typing a local verb

A verb that calls core verbs only takes core's `Query<Config>` / `Transaction<Config>`. A verb that calls another module's verbs takes `ExtendedQuery<Config, Modules>` / `ExtendedTransaction<Config, Modules>`, `Modules` being the modules it needs. Annotate its parameters with them:

```ts
import type { ExtendedQuery, ExtendedTransaction, Query, Ref, Transaction } from '@dialecte/core'
import type { TestDialecteConfig } from '@dialecte/core/test'

type Config = TestDialecteConfig

async function listAaItems(query: Query<Config>, params: { ref: Ref<Config, 'A'> }) {
	const found = await query.findDescendants(params.ref, { collect: 'AA_1' })
	return found.AA_1
}

async function appendAaItem(
	tx: Transaction<Config>,
	params: { ref: Ref<Config, 'A'>; aAA_1: string },
) {
	return tx.addChild(params.ref, { tagName: 'AA_1', attributes: { aAA_1: params.aAA_1 } })
}

const A_MODULES = { a: { query: { listAaItems }, transaction: { appendAaItem } } }

// calls the verbs of module `a`: typed with the modules it needs
async function countAaItems(
	query: ExtendedQuery<Config, typeof A_MODULES>,
	params: { ref: Ref<Config, 'A'> },
): Promise<number> {
	const items = await query.a.listAaItems(params)
	return items.length
}

async function addAaItemCounted(
	tx: ExtendedTransaction<Config, typeof A_MODULES>,
	params: { ref: Ref<Config, 'A'>; aAA_1: string },
): Promise<number> {
	await tx.a.appendAaItem(params)
	const items = await tx.a.listAaItems(params)
	return items.length
}

export const B_MODULES = { b: { query: { countAaItems }, transaction: { addAaItemCounted } } }
```

Handed a document that holds `a`, the app extends it with `B_MODULES`, and the view is assignable to `ExtendedDocument<Config, typeof A_MODULES & typeof B_MODULES>`.

### What the types do not check

The first parameter of a verb is registered as `any`, so `extend` accepts a module whose verb assumes a group the Document does not hold. Extending `B_MODULES` onto a Document without `a` compiles, and the call fails at run time:

```ts
const view = doc.extend(B_MODULES) // `doc` holds no module `a`: compiles

await view.query.b.countAaItems({ ref }) // TypeError: Cannot read properties of undefined (reading 'listAaItems')
```

Extend with the modules a verb needs: nothing else checks it.

### Put a service layer between the document and the rest of the app

The extension functions are your **business logic**; the UI, stores, and state around them are **consumption**. Route every `doc.query.*` / `doc.transaction(...)` call through a thin **service layer** so the document-access boundary lives in exactly one place:

```ts
// features/apply/apply.service.ts — the only layer that touches the document
import type { LocalDocument } from '@/dialecte-extension'

export async function applyChange(doc: LocalDocument, input: { value: string }): Promise<void> {
	await doc.transaction((tx) => tx.local.addAaItem({ aAA_1: input.value }))
}
```

The rest of the app calls `applyChange(doc, input)` and never sees `query` or `transaction`. Stores and views stay free of persistence concerns, and the logic works from any framework — or none.

### Why this shape pays off

Because the local extension is written exactly like a real dialecte extension and typed through `ExtendedDocument`, the whole thing stays decoupled from its host:

- **Self-contained** — the `dialecte-extension/` folder and its service layer depend only on the dialecte, not on the surrounding framework or app.
- **Extractable & promotable** — if the methods prove broadly useful, lift the folder **into the dialecte itself** and ship it as a `base` module. Nothing at the call sites changes: `tx.local.addAaItem(...)` reads identically whether `local` is a consumer-side module or a promoted built-in.

## Two copies of core

An app and an extension package can each load a copy of core. A class, a `Symbol(` and a module-level registry exist once per copy, so code written for one copy must not depend on them being shared. Core itself takes this into account:

- `kind` tells a query from a transaction: read it, never use `instanceof` (`query.kind === 'transaction'`).
- Shared keys are made with `Symbol.for`.
- An error is recognised by its shape (`toDialecteError`), not by a class.
- Storage kinds are shared through a versioned registry.

**What stays per copy: the in-memory databases.** A second copy that opens an in-memory project by name sees its own, empty one. Open documents through the Project you were handed; a second copy never opens a project by name.

`assertSingleCopySafe` refuses, in one test of the package, the source patterns that break under a second copy: see [Guarding a package against a second copy of core](/guide/development/testing#guarding-a-package-against-a-second-copy-of-core-assertsinglecopysafe).

## Testing extension functions in isolation

A verb is a plain function, so call it with the query or the transaction as its first argument. The Document comes from an [in-memory project](/guide/development/testing#in-memory-projects):

```ts
await getAaItems(doc.query)
await doc.transaction((tx) => addAaItem(tx, { aAA_1: 'v' }))
```

Or test the bound method on a view of the document:

```ts
const view = doc.extend({ a })

await view.query.a.getAaItems()
```

A verb that calls sibling modules needs a view that holds them (see [What the types do not check](#what-the-types-do-not-check)).

The bound shape strips the first `query`/`tx` argument from each function. The exposed signature is described by the `OmitFirstArg<F>` helper:

```ts
import type { OmitFirstArg } from '@dialecte/core'

type PublicSignature = OmitFirstArg<typeof getAaItems>
// (...args: []) => Promise<void>
```
