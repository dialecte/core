---
description: Type guards, record converters, and utility helpers exported from @dialecte/core/helpers.
---

# Helpers

Utility functions exported from `@dialecte/core/helpers`. All are pure, zero-overhead TypeScript helpers — no async, no side effects.

---

## Type guards

### `isRecordOf`

Narrows a record to a specific element tag name. Works on `RawRecord`, `TrackedRecord`, and `TreeRecord`.

```ts
import { isRecordOf } from '@dialecte/core/helpers'

if (isRecordOf(record, 'A')) {
	record // TrackedRecord<Config, 'A'>
}
```

### `isAttributeOf`

Narrows a runtime `string` to a typed `AttributesOf<Config, Element>` by checking the attribute exists on the record. Enables `query.getAttribute` without a cast.

```ts
import { isAttributeOf } from '@dialecte/core/helpers'

if (isAttributeOf(record, name)) {
	await query.getAttribute(record, name) // fully typed
}
```

### `isElementOf`

Narrows a runtime `string` to `ElementsOf<Config>` by checking the tag name is a known element in the config. Enables `query.getRecordsByTagName` without a cast.

```ts
import { isElementOf } from '@dialecte/core/helpers'

if (isElementOf(tagName, dialecteConfig)) {
	await query.getRecordsByTagName(tagName) // fully typed
}
```

### `isChildOf` / `isParentOf`

Narrow a relationship (`children[]` / `parent`) to a specific tag name.

```ts
import { isChildOf, isParentOf } from '@dialecte/core/helpers'

const aa1Refs = record.children.filter((child) => isChildOf(child, 'AA_1'))
// aa1Refs: (AnyRelationship & { tagName: 'AA_1' })[]

if (record.parent && isParentOf(record.parent, 'A')) {
	record.parent // AnyRelationship & { tagName: 'A' }
}
```

### `isRawRecord` / `isTrackedRecord` / `isTreeRecord`

Discriminate between the three record variants by checking their exact key sets.

```ts
import { isTrackedRecord } from '@dialecte/core/helpers'

if (isTrackedRecord(record)) {
	record.status // 'unchanged' | 'created' | 'updated' | 'deleted'
}
```

### `isFullAttributeArray`

Discriminates between attribute object format (`{ name: value }`) and array format (`FullAttributeObject[]`).

```ts
import { isFullAttributeArray } from '@dialecte/core/helpers'

if (isFullAttributeArray(attributes)) {
	attributes // FullAttributeObject[]
}
```

---

## Converters

### `toRawRecord`

Strips `status` (and `tree`) from any record variant to produce a `RawRecord`. Safe to pass any variant.

```ts
import { toRawRecord } from '@dialecte/core/helpers'

const raw = toRawRecord(trackedRecord) // RawRecord<Config, Element>
```

### `toTrackedRecord`

Promotes any record variant to a `TrackedRecord`. Preserves the existing `status` unless overridden.

```ts
import { toTrackedRecord } from '@dialecte/core/helpers'

const tracked = toTrackedRecord({ record, status: 'updated' })
```

### `toTreeRecord`

Promotes any record variant to a `TreeRecord`. Preserves existing `tree` unless overridden.

```ts
import { toTreeRecord } from '@dialecte/core/helpers'

const tree = toTreeRecord({ record, tree: childTrees })
```

### `toRef`

Extracts a `Ref` (`{ tagName, id }`) from any record variant, relationship, or ref. Throws if `undefined`.

```ts
import { toRef } from '@dialecte/core/helpers'

const ref = toRef(record) // Ref<Config, Element>
const ref = toRef(childRelationship)
```

### `widen`

Widens a value from a **specific element** to the config's **element union**, cast-free. Accepts a `TreeRecord`, `TrackedRecord`, `RawRecord`, `Ref`, or `Attribute`, and returns the same shape re-typed to `ElementsOf<Config>`. The config is inferred from the argument, so you write `widen(thing)` with no type arguments.

```ts
import { widen } from '@dialecte/core/helpers'

declare const bay: RawRecord<Config, 'Bay'>
const record = widen(bay) // RawRecord<Config, ElementsOf<Config>>

declare const ref: Ref<Config, 'LN'>
const anyRef = widen(ref) // Ref<Config, ElementsOf<Config>>
```

Purely a type operation — at runtime it returns the argument untouched. It exists for the one upcast TypeScript cannot verify on its own: the element parameter of `RawRecord`/`Ref`/etc. is invariant, so a specific-element value is not directly assignable to the element-union form even though it is structurally valid. `widen` is the single sanctioned place for that widening, keeping call sites free of `as unknown as` casts.

Note this widens only the **element** type parameter. It does not loosen or coerce an attribute's `name` from `string` to the element's attribute union — that is a different, unsound conversion `widen` deliberately does not perform.

### `toFullAttributeArray`

Converts attributes from object format (`{ aA: 'val' }`) to the internal array format (`[{ name: 'aA', value: 'val', namespace }]`), resolving each attribute's namespace and **canonicalizing its name** to the two naming rules (see [Attribute namespaces](#attribute-namespaces) below). Accepts either format as input.

```ts
import { toFullAttributeArray } from '@dialecte/core/helpers'

const attrs = toFullAttributeArray({
	dialecteConfig,
	tagName: 'A',
	attributes: { aA: 'hello' },
})
```

An attribute whose name carries a prefix that the config's `namespaces` cannot resolve (and that isn't given an explicit `namespace`) throws `DialecteError` (`UNKNOWN_NAMESPACE_PREFIX`).

### `stripAttributes`

Returns a new record with specified attribute names removed. Preserves the record variant (`RawRecord`, `TrackedRecord`, or `TreeRecord`). When given a `TreeRecord`, strips recursively across the entire subtree. Pure — does not mutate the input.

```ts
import { stripAttributes } from '@dialecte/core/helpers'

const clean = stripAttributes(record, ['aA_1', 'aA_2'])
// → same variant as input, attributes filtered
```

---

## Attribute reads

### `readAttribute` / `readAttributes`

Read the attributes of a record you already hold, the way [`query.getAttribute(s)`](/api/query#reading-from-a-record) reads them, with no query: synchronous, for code that has a record but no query - an import pass (`afterImport` works in memory, with no store reads), or a pure composer shared between an import pass and a query. `query.getAttribute(s)` itself resolves the record, then reads it through these.

Same options, same results as the query: `namespace` scope, `defaults` fill (default `'optional'`), `''` for an absent attribute, `fullObject: true` for the attribute objects. `fullObject: true` returns the stored attributes as they are - as the query does. A record holds no namespace declaration: import drops them, a write refuses them. The schema values come from the `dialecteConfig` passed.

```ts
import { readAttribute, readAttributes } from '@dialecte/core/helpers'

readAttributes({ record, dialecteConfig }) // → { aA: 'v', 'ext:cA': 'w' } - absent schema attributes filled
readAttributes({ record, dialecteConfig, defaults: 'none' }) // → stored only
readAttributes({ record, dialecteConfig, namespace: 'ext' }) // → { cA: 'w' }
readAttribute({ record, dialecteConfig, name: 'bA' }) // → 'x' | ''
```

**Absent or written empty.** The value form reads both as `''`, as the query does. When the difference matters - an attribute left out means "use another one", one written empty does not - read the object with `defaults: 'none'`: `undefined` is absent, `{ value: '' }` is written empty.

```ts
const written = readAttribute({ record, dialecteConfig, name, defaults: 'none', fullObject: true })
const value = written
	? written.value
	: readAttribute({ record, dialecteConfig, name: fallbackName })
```

**Not inside a transaction.** These read the record as you hold it. `tx.getAttribute(s)` reads a record through the transaction's staged writes, so a record held from before a write reads its new values (see [Reading inside a transaction](/api/transaction#reading-inside-a-transaction)); these read its old ones. In a transaction - or wherever a query is at hand and the record may have changed since it was read - use the query.

**Plain types.** They take any record (`AnyRawRecord`; a typed `RawRecord`, `TrackedRecord` or `TreeRecord` too, without a cast) and return plain strings: `string`, `Record<string, string>`, `AnyAttribute | undefined`, `AnyAttribute[]`. For reads typed by element, use the query.

---

## Tag family

### `readTagFamily` / `landingTag`

Find, from a dialecte config alone, the tags that are the same element nested in itself (`FA_1` and `FA_2` of the test schema), and which tag a copied or moved tag lands as under a parent. No tag name is written: the rule reads `children`, `parents` and the `definition` (attribute names, wildcard children).

An outer tag `O` and a nested tag `N` are **twins** when all of these hold:

1. same children: the same declared set and the same wildcard flag (`definition[tag].children.any`);
2. `N`'s parents include both `O` and `N`;
3. `O`'s attribute names are a subset of `N`'s.

```ts
import { readTagFamily, landingTag } from '@dialecte/core/helpers'

readTagFamily({ dialecteConfig }) // → { FA_1: ['FA_2'], … } outer tag → nested twins
landingTag({ dialecteConfig, tagName: 'FA_1', parentTagName: 'FA_1' }) // → 'FA_2'
landingTag({ dialecteConfig, tagName: 'FA_2', parentTagName: 'F' }) // → 'FA_1'
```

**Computed once per config.** The map and its reverse are built on the first call and kept for the config (keyed on its `definition` object), so a fresh object holding the same `children`, `parents` and `definition` hits the same entry; a config that reuses one `definition` with other `children` or `parents` would read a stale entry. Only tags that have a twin are keys; the nested tags follow the order of `children`.

**Landing.** `landingTag` returns `tagName` when the parent admits it. Otherwise it returns the one twin of `tagName` the parent admits, nested or outer (a nested tag pasted under a parent that only admits its outer tag lands as that outer tag). With none, or with several, it returns `undefined`: an ambiguous parent never takes the first. "Admits" means a declared child of the parent; a tag admitted only through a wildcard gives `undefined`.

---

## Hook reports

### `defineHookReport` / `readHookReport`

`defineHookReport<T>({ name })` builds the key a `beforeCommit` hook reports under (once, as a constant of the dialecte: the key object identifies the report, `name` only names it in errors). `readHookReport({ reports, key })` reads it from a prepared transaction's `reports`, typed by the key; `undefined` when nothing was reported under it. See [hook reports](/api/hooks#beforecommit).

## Record factory

### `standardizeRecord`

Builds a complete, **canonical** `RawRecord` from a partial input — the single form every record-entry point produces (`addChild`/`deepClone`, `update`, `project.import`, `initEmptyDocument`), so records compare cleanly regardless of how they were created. It:

- standardizes only elements in a **declared namespace** (default or a registered one). An element whose local name matches a schema element but lives in a namespace the config does not declare is treated as foreign and returned **verbatim** — namespace and attributes untouched (see [Element namespaces](#element-namespaces));
- assigns `crypto.randomUUID()` when no `id` is given, and normalizes attributes to array form with **canonical names** (see [Attribute namespaces](#attribute-namespaces));
- orders schema attributes in **definition-`sequence` order** and never fills in a missing one (schema values are surfaced on read and materialized on export, see [Schema-value materialization](/io/#schema-value-materialization));
- drops a schema attribute given an `undefined` or `null` value, and one given an empty `''` value when its definition declares neither a `default` nor a `fixed` value; an empty on an attribute with a `default` or `fixed` value overrides it and is kept;
- drops an unnamespaced attribute the element neither declares nor admits through its attribute wildcard (one admitting no namespace keeps it); keeps namespaced ones, **deterministically ordered** after the schema attributes (`orderAttributesBySequence`);
- sets the element's namespace, resolved **per parent→child context** (see [Element namespaces](#element-namespaces));
- runs the `afterStandardizedRecord` hook (if provided), then re-applies canonical ordering so hook additions stay ordered.

The per-attribute schema facts come from the shared [`getAttributeRules`](/guide/development/utils#getattributerules), which XML export reuses so the two never drift.

```ts
import { standardizeRecord } from '@dialecte/core/helpers'

const record = standardizeRecord({
	dialecteConfig,
	hooks, // optional — supplies afterStandardizedRecord
	record: { tagName: 'A', attributes: { aA: 'val' } },
})
// → canonical RawRecord<Config, 'A'> with id, namespace, ordered attributes, parent, children
```

#### Attribute namespaces

Every attribute is stored under one predictable name, whether it arrived from a parsed document, `addChild`, or `update`:

- **Default namespace → bare local name**, no `namespace` object: `aA`, `aAA_1`, `root`.
- **Any non-default namespace → `prefix:local`**, with a `namespace` object: `ext:cA`, `ext:cAA_1`, `ext:root`.
- **The prefix is the dialecte's** for a namespace it declares, whatever prefix a document bound to it: `<A xmlns:x="…DEV-EXT" x:cA="v"/>` is stored, read, filtered and exported as `ext:cA`. A namespace the dialecte does not declare keeps the document's prefix (`foo:bar`) - an `update` takes it back by that name (the record holds its namespace); an `addChild` needs the array form with `{ prefix, uri }`, and `deepClone` copies it as it is.
- **Namespace declarations are no attributes**: import drops them, a write given `xmlns` / `xmlns:*` is refused with `NAMESPACE_DECLARATION_NOT_ALLOWED`, and the export declares the namespaces the records use on the root.

A prefixed name is used only when a namespace applies, so a non-default attribute never collides with a bare default one (e.g. `root` and `ext:root` coexist on the `Root` element). This matches the generated schema keys and XML export, so read/write by the same name regardless of how the record was produced.

**Authoring.** The value-object form takes the names reads return - `{ attributes: { aA: 'v', 'ext:cA': 'w' } }` -, so what is read is written back as is; a prefix no namespace of the dialecte has throws `UNKNOWN_NAMESPACE_PREFIX`. The array form names an attribute by a **local** `name` plus a `namespace`, given as a registered namespace **key** string or a full `{ prefix, uri }` object - the way to a namespace the dialecte does not declare. Dialecte derives the stored `prefix:local` name:

```ts
await tx.addChild(parent, {
	tagName: 'A',
	attributes: [
		{ name: 'cA', value: 'v', namespace: 'ext' }, // registered key
		{ name: 'note', value: 'v', namespace: { prefix: 'x', uri: 'http://example.com/x' } }, // custom
	],
})
```

A prefixed authored `name` throws `PREFIXED_ATTRIBUTE_NAME`; an unknown namespace key/prefix throws `UNKNOWN_NAMESPACE_PREFIX`.

#### Element namespaces

An element's namespace can depend on its **parent context**: the same local name may be declared in different namespaces under different parents. The generated definition carries this in the parent's content model - an element particle names its namespace when it differs from its holder's, and the declaration it holds for a tag declared several ways - and the parent lists, per namespace, the declarations it holds the child in (`children.details[tag].declarations`). `standardizeRecord` resolves the declaration that applies through [`resolveDefinition`](/guide/development/utils#resolvedefinition) and stamps its namespace onto a record that has none yet (a created one). A record read in one of the tag's namespaces keeps it, with the definition's prefix; one read in a namespace none of its declarations uses keeps it too - the store stays faithful to the source, validation reports it.

For example, an element declared in the default namespace under one parent but in the `ext` namespace under another serializes as bare `A` under the first parent and `ext:A` under the second — driven entirely by the definition, with no per-element special-casing.

This parent-context resolution applies only to elements in a **declared** namespace. An element whose local name matches a schema element but carries a namespace the config does not declare (a private/vendor element) is **not** standardized: its namespace and attributes are kept verbatim, so an import→export round-trip preserves it unchanged.

---

## Extension registry

### `mergeExtensions`

Merges `base` and `custom` extension module sets into the flat `{ query, transaction }` registry a `Project` binds onto its documents (the project factory merges the declaration's `extensions` with the consumer's). Throws `DialecteError` (`EXTENSION_METHOD_COLLISION`) if the same function name appears in both groups for the same module key. It refuses collisions only: a module key that names a `Query` or `Transaction` member (`EXTENSION_NAME_RESERVED`) is refused by the `Project` and by `doc.extend`, before they merge.

```ts
import { mergeExtensions } from '@dialecte/core/helpers'

const extensions = mergeExtensions({
	base: { history, dataModel },
	custom: { myFeature },
})
```

See [Writing Extensions](/guide/extensions/) for the full authoring guide.

---

## Constants

| Export                            | Value                           | Description                                                             |
| --------------------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| `CUSTOM_RECORD_ID_ATTRIBUTE_NAME` | `'db-id'`                       | Attribute local name for pinned record IDs                              |
| `CUSTOM_RECORD_ID_ATTRIBUTE`      | `'dev:db-id'`                   | Qualified attribute name (`prefix:local`)                               |
| `DIALECTE_DEV_NAMESPACE`          | `{ prefix: 'dev', uri: '...' }` | The `dev` XML namespace used for tool attributes                        |
| `XSI_NAMESPACE`                   | `{ prefix: 'xsi', uri: '...' }` | W3C XML Schema-instance namespace descriptor                            |
| `DIALECTE_NAMESPACES`             | `{ dev: ..., xsi: ... }`        | Grouped framework namespaces - spread into dialecte `namespaces` config |

---

## XML inspection

### `inspectXml`

Lightweight SAX-based inspector. Streams an XML string, collects the first occurrence of each requested element, then stops early. No DOM construction.

Use this in `beforeImport` hooks to detect XML dialect versions without a full parse.

```ts
import { inspectXml } from '@dialecte/core'

const report = inspectXml(xml, { elements: ['Project', 'project'] as const })
// report.Project?.attributes   → Partial<AttributesValueObject>
// report.Project?.children     → string[]
// report.Project?.value        → string (inner text)
```

**Type-safe with a config:**

```ts
import { MY_DIALECTE_CONFIG } from './config'

import { inspectXml } from '@dialecte/core'

const report = inspectXml(xml, {
	config: MY_DIALECTE_CONFIG,
	elements: ['Root'] as const,
})
// report.Root?.attributes → typed to the Root element's attribute map
```

**Params**

| Param             | Type                       | Description                                                    |
| ----------------- | -------------------------- | -------------------------------------------------------------- |
| `xml`             | `string`                   | Raw XML string to inspect                                      |
| `params.elements` | `readonly string[]`        | Element local names to search for (case-sensitive)             |
| `params.config`   | `AnyDialecteConfig` (opt.) | Dialecte config - enables typed attribute access on the report |

**Returns** A `Record<ElementName, InspectedElement | undefined>`. Keys are the requested element names; `undefined` when not found in the input.

## Expectations

### `evaluateExpectations`

Checks what a document holds against expectations written before the script that builds it, without a DOM (Node or a worker alike). Each expectation names a tag, optionally attribute values (`where`, matched as `findByAttributes` matches them: one value or any of several) and an element it must be under (`under`, anywhere below it); with `count` exactly that many must exist (`0`: none), without it at least one. Given a prepared transaction's `query`, it checks what `commit()` would write.

```ts
import { evaluateExpectations } from '@dialecte/core/helpers'

const { passed, failed } = await evaluateExpectations(doc.query, {
	expectations: [
		{ tag: 'Part', under: { tag: 'Assembly', where: { name: 'A1' } }, count: 2 },
		{ tag: 'Part', where: { kind: 'obsolete' }, count: 0 },
	],
})
// failed: [{ expectation, actualCount: 1, message: 'expected 2 Part under Assembly[name="A1"], found 1' }]
```

Every expectation is answered, in the order given. An element under several matching scopes counts once. `dialecte run --expect` reads its expectations file in this shape. Types `Expectation`, `ExpectationScope`, `ExpectationFailure`, `ExpectationsOutcome`, `EvaluateExpectationsParams`.
