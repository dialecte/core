---
description: API reference for Transaction — extends Query with atomic mutation methods including addChild, update, delete, deepClone, and move. All operations stage in memory and commit atomically; reads within the callback see staged changes.
---

# Transaction

`Transaction` extends [Query](/api/query) with mutation methods. It is created by `doc.transaction()` and scoped to a single unit of work. All operations are staged in memory and committed atomically when the callback returns.

Inside a transaction, all Query methods are available and **see staged changes** — reads overlay staged operations on top of store data. That includes [`tx.validate.value`](/api/query#validate-value): a value checked under a parent the transaction just added.

## Mutation methods

### ensureChild

Gets an existing child record or creates it if absent. Idempotent — safe to call multiple times.

```ts
await doc.transaction(async (tx) => {
	const a = await tx.ensureChild(root, {
		tagName: 'A',
	})

	const aa = await tx.ensureChild(a, {
		tagName: 'AA_1',
		attributes: { aAA_1: 'foo' },
	})
})
```

The lookup is always scoped to `parentRef`'s own direct children — it never matches an element elsewhere in the document — and to those in the namespace the new child would take: the `namespace` given, else the one its parent declares the tag in. A same-name child of another namespace (a vendor `v:CCC_2` beside a `CCC_2`) is another element and never matches. Lookup strategy (in order):

1. **Non-empty attributes** → first direct child matching the attribute filter.
2. **No attributes, id present** → the direct child with that id; one held in another namespace is refused with `INVALID_PARENT_CHILD` (its detail names both namespaces), never returned nor created a second time.
3. **No attributes, no id (singleton)** → first existing direct child with that tag name.
4. **No match** → creates via `addChild`.

When it creates, the child is placed as `addChild` places it: a parent that does not admit it refuses it with `INVALID_PARENT_CHILD`, and one already holding as many of it as it may with `MAX_OCCURRENCES_REACHED`.

Returns `Promise<TrackedRecord<Config, ChildElement> | RawRecord<Config, ChildElement>>`.

Accepts both attribute forms (`AttributesValueObject` or `FullAttributeObject[]`). When using a `FullAttributeObject[]`, the array is converted to a key-value map before the lookup.

### addChild

Creates a new child element under a parent.

```ts
await doc.transaction(async (tx) => {
	const record = await tx.addChild(parentRef, {
		tagName: 'AA_1',
		attributes: { aAA_1: 'foo', bAA_1: 'bar' },
	})
	// record: RawRecord<Config, 'AA_1'>
})
```

The value-object `attributes` form takes every attribute the dialecte declares under the name it is stored by - the object `getAttributes` returns: `{ aAA_1: 'req', 'ext:cAA_1': 'qualified', 'xsi:type': 'tDD_1A' }`. A prefix no namespace of the dialecte has throws `UNKNOWN_NAMESPACE_PREFIX`. The array form names an attribute by a **local** `name` plus a `namespace` (a registered namespace **key** string or a `{ prefix, uri }` object, for a namespace the dialecte does not declare); dialecte derives the stored `prefix:local` name:

```ts
await tx.addChild(parentRef, {
	tagName: 'AA_1',
	attributes: [
		{ name: 'aAA_1', value: 'foo' },
		{ name: 'cAA_1', value: 'q', namespace: 'ext' },
	],
})
```

A prefixed authored `name` (e.g. `ext:cAA_1`) throws `PREFIXED_ATTRIBUTE_NAME`. See [Attribute namespaces](/guide/development/helpers#attribute-namespaces).

The type the child names with `xsi:type` is checked: an element whose declared type is abstract must name one (`XSI_TYPE_REQUIRED`), and only a type it may take is accepted (`XSI_TYPE_NOT_ADMITTED`). See [`xsi:type` values](/guide/development/utils#xsi-type-values).

The child goes only where its parent admits it, by the rule [`move`](#move) applies (its list of admitted cases, wildcard holders included). A parent that does not admit it refuses it with `INVALID_PARENT_CHILD` before anything is staged: a caller that catches the refusal and lets the transaction commit writes nothing. A parent the definition does not know - an unknown tag `v:Y`, or a tag in a namespace it is not declared in: a vendor `v:B`, or `ext:B` where only the default namespace declares `B` - holds content the definition does not know, at any depth: an unknown tag, or a homonym in a namespace its tag is not declared in (`v:X`, `v:CCC_1`, `ext:B`). It refuses a tag the definition knows in a namespace it declares it in (`CCC_1`, `ext:BB_3`); `ensureChild` refuses only when it would create: an existing matching child is still returned. Content under such a parent is never capped, and `move` places and reorders it there as wildcard content.

A declared child is capped at its `maxOccurs` under its parent: a parent already holding as many children of that tag as it may refuses one more with `MAX_OCCURRENCES_REACHED`, before anything is staged. The count is the parent's children of that tag in its namespace, those staged earlier in the transaction included; wildcard content of the same local name in another namespace is never counted, and is never capped itself (a wildcard's own `maxOccurs` is not checked here; that belongs to document validation). `move` applies the same cap (see [move](#move)).

#### AddChildParams

| Field        | Type                                           | Description                                                                                                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tagName`    | `ChildElement`                                 | Tag name of the child to create                                                                                                                                                                                                                                                                        |
| `attributes` | `AttributesValueObject \| AuthoredAttribute[]` | Every declared attribute under its stored name via the value-object form; or the array form (`{ name, value, namespace }`). Optional when the child has no required attribute (as declared under this parent); required otherwise - an abstract-type element always, since it must name its `xsi:type` |
| `namespace`  | `Namespace`                                    | Override the element's namespace                                                                                                                                                                                                                                                                       |
| `value`      | `string`                                       | Text content of the element                                                                                                                                                                                                                                                                            |
| `id`         | `UUID`                                         | Explicit ID (for tests with `dev:db-id`)                                                                                                                                                                                                                                                               |

Returns `Promise<RawRecord<Config, ChildElement>>` — the full record of the newly created element.

The child's tag name is type-narrowed to the parent's allowed children. The compiler rejects invalid parent–child combinations.

### update

Updates attributes and/or text content of an existing element.

```ts
await doc.transaction(async (tx) => {
	await tx.update(ref, {
		attributes: { aAA_1: 'new-value' },
	})
})
```

#### UpdateParams

| Field        | Type                             | Description                                                                                                        |
| ------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `attributes` | `Partial<AttributesValueObject>` | Attributes to update; `undefined` / `null` removes, `''` too unless the attribute has a `default` or `fixed` value |
| `value`      | `string`                         | New text content                                                                                                   |

Returns `Promise<RawRecord<Config, Element>>`.

Setting a schema attribute to `undefined` or `null` removes it from the record — it will no longer appear in the XML output. An empty string `''` removes it too when the attribute's definition declares neither a `default` nor a `fixed` value: there an empty carries no information over the schema (a `required` value is re-materialized on export). On an attribute with a `default` or `fixed` value an empty overrides it, so it is kept: stored as `''`, read as `''` (not the default) and exported as `a=""`. This applies to every write path (`addChild` / `ensureChild` / `deepClone` / `update`) and to import. An empty on an attribute fixed to another value is refused with `FIXED_VALUE_VIOLATION` on every write path; import keeps it as written, so a `deepClone` of such a record is refused too.

An update that touches `xsi:type` is checked like a create (`XSI_TYPE_REQUIRED`, `XSI_TYPE_NOT_ADMITTED`), and one naming another type while attributes or children the new type does not admit remain is refused with `XSI_TYPE_CHANGE_LEAVES_CONTENT` - clear the attributes in the same update, delete the children first. An update that leaves `xsi:type` alone is never refused for it. See [`xsi:type` values](/guide/development/utils#xsi-type-values).

Every record a transaction writes - created, updated, cloned, by its hooks too - holds XML characters only: a value, a namespace URI, a tag name, a namespace prefix, an attribute name, value or prefix holding a control character below U+0020 but tab, line feed and carriage return, U+FFFE or U+FFFF is refused with `XML_CHARACTER_NOT_ALLOWED` (`meta`: `recordId`, `tagName`, `attribute` when in an attribute, `part` - `'value'`, `'namespace'` for a namespace URI, `'name'`, `'prefix'` -, `character` as `U+000B`), nothing written. A name is not otherwise checked as an XML name (a space in it is written as is). No XML file can hold such a character, as written or as a character reference. The whole record written is checked: a record stored before that already holds one (IndexedDB data) is refused at any write of it - an update of another attribute, a child of it deleted (the delete updates it), a clone of its subtree - until an update replaces that value.

`update` fires `hooks.afterUpdated` with the old and new record. See [Hooks — afterUpdated](/api/hooks#afterupdated) for the full reference.

### delete

Deletes an element and its entire subtree.

```ts
await doc.transaction(async (tx) => {
	const parentRecord = await tx.delete(ref)
	// parentRecord: RawRecord<Config, ParentElement>
})
```

Returns `Promise<RawRecord<Config, ParentElement>>` — the updated parent record.

`delete` fires `hooks.beforeDelete` before cascading the subtree and `hooks.afterDelete` once the subtree and the parent update are staged. See [Hooks — beforeDelete](/api/hooks#beforedelete) and [Hooks — afterDelete](/api/hooks#afterdelete) for the full reference.

::: tip
Define `beforeDelete` to clear or delete elements that reference the deleted subtree before it is removed.
:::

### move

Moves an element and its subtree under another parent of the same document, or to another place among its
siblings. Nothing is copied: record ids are kept, and only the element's `parent` and both parents' `children`
change. The subtree comes along, its records untouched.

```ts
await doc.transaction(async (tx) => {
	// under another parent, after its last child of the same tag
	await tx.move(aa2, { parent: otherA })
	// right before a sibling of the same tag
	const moved = await tx.move(aa2, { parent: otherA, before: firstAA2 })
	// moved: RawRecord<Config, 'AA_2'>, its parent the new one
})
```

Returns `Promise<RawRecord<Config, Element>>` — the moved element's record, under its new parent.

**Position.** Among the siblings of the same element kind - the same tag in the same namespace - as the export
writes children in the definition's order: `before` names a child of the new parent of the element's kind, and the
element goes right before it; without `before`, it goes right after the new parent's last child of that kind, or last
when there is none. A ref carries no namespace, so for a declared child the new parent's other children of that tag, when there
are any, are read once to tell a homonym in another namespace (vendor content) from the element's kind. Undeclared content - an element the new
parent holds through a wildcard - may go `before` any child: the export writes it at its wildcard's place, and
`before` fixes only its order among the other undeclared content; without `before`, it goes after the last child of
its tag, or last. One limit: under a parent that declares one tag in two namespaces, the two are two kinds for
`move`, while the export sorts them together by tag. Under the same parent, a move is a reorder; a move that leaves the order an export keeps unchanged
(`before` the element itself included) stages nothing.

**Staged.** Three `updated` operations (the element, its old parent, its new parent), one for a reorder. They fold
with the other writes of the transaction as any update does: a move back to where the element was leaves no parent
change at commit, and a move of an element created in the same transaction commits it as created under its new
parent. Reads inside the transaction see the new tree, and undo restores the parent and both children orders.

**Refused**, with nothing staged:

| Case                                                                                     | Key                       |
| ---------------------------------------------------------------------------------------- | ------------------------- |
| the element or the new parent not found, or deleted earlier in the transaction           | `ELEMENT_NOT_FOUND`       |
| the root element                                                                         | `PROTECTED_ROOT`          |
| a new parent that does not admit the element (see below)                                 | `INVALID_PARENT_CHILD`    |
| a new parent already holding as many children of that tag as it may, as a declared child | `MAX_OCCURRENCES_REACHED` |
| a new parent that is the element or one of its descendants                               | `MOVE_INTO_OWN_SUBTREE`   |
| a `before` that is no child of the new parent with the element's tag                     | `MOVE_BEFORE_NOT_SIBLING` |

The types refuse a new parent whose tag may not hold the element's tag, and a `before` of another tag. A required child
leaving its old parent is not refused, as with `delete`. Core admits the element when:

- the new parent declares its tag in the element's namespace;
- or the definition does not know the element (no tag of that local name declared in that namespace) and a wildcard
  of the new parent admits its namespace (`##other` admits no namespace of the parent's own);
- or the new parent is a wildcard holder of the element's namespace (`wildcardHolders`, see
  [defineDialecte](/api/dialecte#wildcard-holders)) and its wildcard admits that namespace;
- or the definition does not know the new parent (an unknown tag, or a tag in a namespace it is not declared in) and
  does not know the element either: no tag of that local name declared in that namespace.

A tag the definition knows is refused under any parent its definition does not list, even where a wildcard (`##any`
and anyType included) admits its namespace. The cap counts as [addChild](#addchild) counts: a declared child is capped,
the element itself not counted when it is reordered within its parent; wildcard content is never capped or counted. Core does not check the moved element's own declaration under its new
parent; a dialecte checks that.

`move` calls no hook and follows no reference: core is identity-agnostic. A dialecte that keeps references, paths or
derived names in sync detects the moved elements at its commit (an updated record whose parent changed) and updates
them there.

#### MoveParams

| Field    | Type                                            | Description                                                                |
| -------- | ----------------------------------------------- | -------------------------------------------------------------------------- |
| `parent` | a ref, record or relationship of the parent tag | The new parent                                                             |
| `before` | a ref, record or relationship of the moved tag  | A child of the new parent with the element's tag, to place it right before |

The element itself is passed the same way: anything carrying its own `tagName` and `id`.

### deepClone

Clones a tree record (with its entire subtree) as a new child of a parent element. All IDs are regenerated.

Stored records are copied as they are: their placement under the new parent, and how many of their tag it holds, are not checked (import does not check either; that belongs to document validation).

```ts
await doc.transaction(async (tx) => {
	const tree = await tx.getTree(sourceRef)
	const { record, mappings } = await tx.deepClone(parentRef, tree)
	// record: RawRecord to the cloned root
	// mappings: [{ source, target }] -- old ID -> new ID for every element
})
```

#### CloneResult

```ts
type CloneResult<Config, Element> = {
	record: RawRecord<Config, Element>
	mappings: CloneMapping<Config>[]
}

type CloneMapping<Config> = {
	source: Ref<Config, ElementsOf<Config>> & {
		attributes: readonly AnyAttribute[]
	}
	target: Ref<Config, ElementsOf<Config>>
}
```

`source` carries the original record's attributes so hooks can recover source-side data without querying across databases.

`mappings` in `CloneResult` are the source->target pairs for every element cloned in the current `deepClone` call. `deepClone` stays purely structural; use these pairs to stage any follow-up work (e.g. re-pointing references) after the subtree is staged.

## Untyped namespace — `tx.any`

`tx.any` extends `query.any` with mutation methods. It provides the full read+write surface without type constraints - useful for custom/private elements or dynamic tag names.

See [Query — any namespace](/api/query#untyped-namespace-query-any) for the complete read-side reference.

An element the definition does not know is added only under a parent whose wildcard admits its namespace, or under an element the definition does not know (see [addChild](#addchild)); `parentRef` below is such a parent.

```ts
await doc.transaction(async (tx) => {
	// Create a custom element
	const child = await tx.any.addChild(parentRef, {
		tagName: 'Private',
		// its namespace on the element: a record holds no xmlns declaration (the export writes it on the root)
		namespace: { prefix: 'p', uri: 'http://example.com/private' },
		attributes: { type: 'custom' },
	})

	// Update it
	await tx.any.update(child, {
		attributes: { type: 'updated' },
	})

	// Clone a subtree
	const tree = await tx.any.getTree(child)
	const { record, mappings } = await tx.any.deepClone(otherParent, tree)

	// Move it under another parent
	await tx.any.move(child, { parent: otherParent })

	// Delete
	await tx.any.delete(child)
})
```

### Mutation methods

| Method        | Params                              | Return                             |
| ------------- | ----------------------------------- | ---------------------------------- |
| `addChild`    | `AnyRefOrRecord, AnyAddChildParams` | `AnyRawRecord`                     |
| `ensureChild` | `AnyRefOrRecord, AnyAddChildParams` | `AnyTrackedRecord \| AnyRawRecord` |
| `update`      | `AnyRefOrRecord, AnyUpdateParams`   | `AnyRawRecord`                     |
| `delete`      | `AnyRefOrRecord`                    | `AnyRawRecord`                     |
| `move`        | `AnyRefOrRecord, AnyMoveParams`     | `AnyRawRecord`                     |
| `deepClone`   | `AnyRefOrRecord, AnyTreeRecord`     | `CloneResult`                      |

#### AnyAddChildParams

| Field        | Type                                       | Description                      |
| ------------ | ------------------------------------------ | -------------------------------- |
| `tagName`    | `string`                                   | Tag name of the child to create  |
| `attributes` | `Record<string, string> \| AnyAttribute[]` | Attributes for the new element   |
| `namespace`  | `Namespace`                                | Override the element's namespace |
| `value`      | `string`                                   | Text content                     |
| `id`         | `string`                                   | Explicit ID (testing only)       |

#### AnyMoveParams

| Field    | Type             | Description                                                     |
| -------- | ---------------- | --------------------------------------------------------------- |
| `parent` | `AnyRefOrRecord` | The new parent                                                  |
| `before` | `AnyRefOrRecord` | A child of the new parent with the element's tag, placed before |

#### AnyUpdateParams

| Field        | Type                                       | Description                                      |
| ------------ | ------------------------------------------ | ------------------------------------------------ |
| `attributes` | `Record<string, string> \| AnyAttribute[]` | Attributes to update; missing keys are unchanged |
| `value`      | `string`                                   | New text content                                 |

## Reporting progress — tx.progress

`tx.progress` is a `ProgressReporter` — the only writer of `doc.state.progress`
(see [State & Errors](/guide/development/state-and-errors#progress-two-levels-one-bar)
for the full model). Reads (`doc.query`) get a no-op reporter.

```ts
await doc.transaction(async (tx) => {
	tx.progress.plan({ steps: items.length, label: 'Applying…' }) // main bar (transaction closes it)
	for (const item of items) {
		tx.progress.nextStep(`Processing ${item.name}`) // caption + advance
		await doSomething(tx, item)
	}
})
```

| Method                              | Purpose                                                                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan({ steps, label?, weights? })` | Push a plan level (child of the current innermost, or the main when none is open); `weights`: one per step, its share of `fraction`                                                   |
| `nextStep(label?)`                  | Advance the innermost plan one step (close-previous: `current` = completed steps); optional caption                                                                                   |
| `endPlan()`                         | Pop the innermost plan; balance every hand-written `plan()` **except** the main (transaction owns it)                                                                                 |
| `runInPlan({ plan, run })`          | Run `run` inside a plan of its own that closes on success and on a throw (with any plan a nested op left open); answers `run`'s result. One plan-opening op at a time per transaction |
| `forceClear()`                      | Unconditional clear — called by `Document.transaction`'s outer `finally` regardless of balance                                                                                        |

## Reading inside a transaction

Since `Transaction` extends `Query`, all query methods are available and **see staged changes** - a record given in full included: `tx.getAttributes(record)` reads it through the staged operations, so a record held from before a staged write reads as the transaction sees it (see [Reading from a record](/api/query#reading-from-a-record)):

```ts
await doc.transaction(async (tx) => {
	const record = await tx.addChild(root, {
		tagName: 'A',
		attributes: { aA: 'new' },
	})

	// Read the staged record before commit
	const staged = await tx.getRecord(record)
	console.log(staged?.attributes.aA) // 'new'

	// Find descendants including staged elements
	const results = await tx.findDescendants(root)
})
```

The synchronous [`readAttribute(s)`](/guide/development/helpers#readattribute-readattributes) from `@dialecte/core/helpers` do not see staged changes: they read the record as you hold it. Use `tx.getAttribute(s)` here.

### What a transaction keeps of its reads

A transaction keeps the stored records it read, for itself only:

- **Lookups of one tag.** The first seven `findByAttributes` of a tag ask the store, one call each. The 8th reads the
  tag whole, and every later lookup of it, and every `getRecordsByTagName` of it, is answered from memory with no store
  call. The staged writes are laid on top as always, so the answers are the records, in the order, the store's lookup
  gives. In a document above 250,000 records the tag is read whole at `records / 2,000` lookups instead.
- **Tag reads.** A `getRecordsByTagName` in a transaction, and a lookup the store's own attribute lookup does not take
  (a store without one, or a filter of only `xsi:type` or QName-typed values), read the tag whole as they always did,
  and the transaction keeps it: its later lookups and tag reads of that tag make no store call.
- **Freshness.** Nothing is kept from one transaction to the next: a commit, a discard or a prepared transaction
  discarded drops it. A change told on the project channel while the transaction runs (another view's commit, an undo,
  a reimport) drops it before the transaction's next read, which asks the store again.

## RefOrRecord

Like Query, all Transaction methods accept any `RefOrRecord` — refs, records, or relationships:

```ts
await doc.transaction(async (tx) => {
	const parent = await tx.getRecord(parentRef)
	// Pass the record directly — no need to extract a ref
	await tx.addChild(parent, { tagName: 'A', attributes: { aA: 'v' } })
})
```

## Adding verbs

Write a domain mutation such as `createAA` as a function of `tx` in an extension module:

```ts
async function createAA(
	tx: Transaction<MyConfig>,
	aRef: RefOrRecord<MyConfig, 'A'>,
	params: { aAA_1: string; bAA_1?: string },
) {
	return tx.addChild(aRef, {
		tagName: 'AA_1',
		attributes: params,
	})
}

export const a = { transaction: { createAA } }
```

Once the module is registered, the verb is called without its first argument: `await tx.a.createAA(aRef, { aAA_1: 'value' })`. See [Writing Extensions](/guide/extensions/).

`tx.kind` is `'transaction'` (`'query'` on a query): read it, never use `instanceof`, because a second copy of core has its own classes.

The `Transaction` constructor takes one object (`TransactionParams`) and is not for application code: a Document builds every transaction it hands out.
