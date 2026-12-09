---
description: Low-level utilities exported from @dialecte/core/utils — schema-derived attribute rules, canonical ordering, assertions, and file saving.
---

# Utils

Utilities exported from `@dialecte/core/utils`. These are the shared, framework-level primitives that `standardizeRecord` and XML export build on — the "single source of truth" for how attributes are classified and ordered. Most application code uses the higher-level [Helpers](/guide/development/helpers) and the Document/Query/Transaction API instead, but these are public for tooling, custom pipelines, and tests.

```ts
import {
	getAttributeRules,
	resolveDefinition,
	admittedXsiTypes,
	resolveXsiType,
	canonicalXsiType,
	isXsiTypeAdmitted,
	resolveSchemaAttributeValue,
	isSchemaDefaultValue,
	enumeratedValues,
	valuePatterns,
	validateValue,
	extractLocalName,
	resolveNamespaceByPrefix,
	resolveNamespaceByScope,
	resolvePrefixByNamespaceScope,
	isNamespaceAllowedByWildcard,
	compareQualifiedAttributes,
	orderAttributesBySequence,
	orderByConfigSequence,
	childOccurrences,
	requiredChoices,
	invariant,
	saveToDisk,
	formatXml,
	formatEmbeddedXml,
	createSeededRandomUuid,
} from '@dialecte/core/utils'
```

---

## Attribute rules

### `getAttributeRules`

Returns the schema-derived facts about a single attribute of an element. This is the **single source of truth** shared by `standardizeRecord` (which builds the canonical stored form) and XML export (which shapes output) — centralizing the schema reads here keeps the two from drifting.

The element is passed as `record` - any record variant: raw, tracked or tree. A record always knows its parent (`null` for the root), and the rules are those of the element **as declared under that parent**; see [`resolveDefinition`](#resolvedefinition) for why that can differ from one parent to another. A ref is refused by the compiler: it carries no parent. Fetch its record first, or use `query.getDefinition(ref)`.

```ts
import { getAttributeRules } from '@dialecte/core/utils'

const rules = getAttributeRules({
	dialecteConfig,
	record: root, // the Root record
	attributeName: 'ext:root',
})
// {
//   isKnownElement: true,
//   isDefined: true,
//   isRequired: false,
//   isIdentityField: false,
//   fixed: undefined,         // an XSD `fixed` would take precedence over `default`
//   default: '2',
//   namespace: { prefix: 'ext', uri: 'http://dialecte.dev/XML/DEV-EXT' },
// }
```

Note that the `attributeName` is the **canonical** name — bare local for a default-namespace attribute (`root`, `aA`), `prefix:local` for any other (`ext:root`, `ext:cA`). See [Attribute namespaces](/guide/development/helpers#attribute-namespaces).

**`AttributeRules`**

| Field             | Type                     | Meaning                                                            |
| ----------------- | ------------------------ | ------------------------------------------------------------------ |
| `isKnownElement`  | `boolean`                | The tag is a known dialecte element with a definition              |
| `isDefined`       | `boolean`                | The attribute is declared in the element's schema                  |
| `isRequired`      | `boolean`                | The attribute is required by the schema                            |
| `isIdentityField` | `boolean`                | The attribute participates in a `key`/`unique` identity constraint |
| `fixed`           | `string \| undefined`    | XSD `fixed` value, if any (takes precedence over `default`)        |
| `default`         | `string \| undefined`    | Schema `default` value, if any                                     |
| `namespace`       | `Namespace \| undefined` | Declared namespace — absent for a default-namespace attribute      |

An unknown element or attribute returns the type with the booleans `false` and the value fields `undefined`, so callers can branch without extra guards.

### `resolveDefinition`

A schema may declare one tag several ways - with different content under different parents, or in different namespaces. Suppose the test schema declared `AAA_1` twice: under `AA_1` with a required `aAAA_1` and its `AAAA_*` children, under `AA_2` as a bare text with no attribute. The generated definition keeps the **union** at the tag level (`DEFINITION.AAA_1`), lenient where the two differ, and each declaration under its number (`DEFINITION.AAA_1.declarations['1']`, `['2']`). A parent says which one it holds, per namespace: `DEFINITION.AA_2.children.details.AAA_1.declarations` is `{ '<uri>': ['2'] }`. `resolveDefinition` is the one rule every reader of the definition follows:

```ts
import { resolveDefinition } from '@dialecte/core/utils'

resolveDefinition({ dialecteConfig, record: aaa1UnderAa2 }) // an AAA_1 whose parent is an AA_2
// → declaration 2: no attribute, a text
resolveDefinition({ dialecteConfig, record: aaa1UnderAa1 }) // an AAA_1 whose parent is an AA_1
// → declaration 1: `aAAA_1` required, the `AAAA_*` children
resolveDefinition({ dialecteConfig, record: root }) // parent: null
// → the global declaration of the record's namespace
```

A record is its tag's element only in a namespace the definition declares that tag in: one whose namespace is given and is none of them - a vendor `v:B`, `ext:B` where only the default namespace declares `B`, an element reset by `xmlns=""` - resolves to `undefined`, as a tag the definition does not know, and so do `admittedXsiTypes` (`[]`), `isXsiTypeAdmitted` and `getAttributeRules` (`isKnownElement: false`). The check is by namespace URI, never by prefix. A record without a namespace yet (created) takes the only namespace its parent holds it in. A parent whose wildcard admits the record gives the global declaration of its namespace; a parent that leaves the choice to the particle the record matches gives the tag level. The parent is read at its own tag level, unless the caller passes its resolved definition (`parentDefinition`) - a top-down walk does, and decides the rare tags whose parent is itself declared several ways - or its record (`parentRecord`): a parent record that is not its tag's element (vendor content) holds the record through a wildcard, so the record takes the global declaration of its namespace. `parentDefinition` wins when both are given; `admittedXsiTypes` and `isXsiTypeAdmitted` take the same fields. `query.getDefinition` passes the parent record for a tag declared several ways, and import passes the open parent. The identity constraints, `nillable` and the `variants` are the declaration's: the union carries them only where every declaration agrees.

It takes a record because the record carries its parent. A ref does not, and passing one would silently read the union, so the compiler refuses it: `query.getDefinition(ref)` fetches the record first (staged → cache → store) and resolves from it.

Then `xsi:type`: when the record names a type its declaration lists in `variants` - any declaration of the tag, where the parent leaves the declaration open - the attributes, children, content model and text are the type's (`dialecteConfig.types`, the `TYPES` the generator writes beside `DEFINITION`); the identity fields and constraints stay the element's. Naming the declared type itself (`type`) gives the declaration as it is. A tag declared one way, without `xsi:type`, resolves to its tag level itself; anything else is built once and returned as the same object afterwards.

### `xsi:type` values

A document writes an `xsi:type` value as a qualified name - `Block`, `plc:Block`, `abc:Block` may all name the same type. Core stores one form of it, on import and on every write (`addChild`, `update`, a hook's change): the local name for a type in the dialecte's default namespace, the dialecte's prefix and the local name for a type in another namespace it declares.

| Document or author writes                                     | Stored        |
| ------------------------------------------------------------- | ------------- |
| `Block`, `p:Block` (`p` bound to the default namespace)       | `Block`       |
| `e:tSquare` (`e` bound to the ext namespace), `{uri}tSquare`  | `ext:tSquare` |
| `q:Block` (`q` bound nowhere), a namespace the dialecte lacks | as written    |

Import reads the prefix with the namespaces in scope at the element, an ancestor's bindings included. The value keeps what XML says it means, whoever writes it - a file or code: an unprefixed name is in the default namespace, so `tTriangle` where only `ext:tTriangle` exists stays `tTriangle` and validation reports it. Export declares the prefix the value uses, and when an element in another namespace re-binds it where the value stands, writes the value with a prefix bound to its namespace there.

```ts
import {
	admittedXsiTypes,
	canonicalXsiType,
	isXsiTypeAdmitted,
	resolveXsiType,
} from '@dialecte/core/utils'

resolveXsiType({ dialecteConfig, record }) // { clark: '{uri}tSquare', namespace: 'uri', local: 'tSquare' }
admittedXsiTypes({ dialecteConfig, record }) // the Clark names it may name: its declared type (unless abstract), its variants
isXsiTypeAdmitted({ dialecteConfig, record, typeName }) // those, or a built-in derived from a built-in declared type
canonicalXsiType({ dialecteConfig, value: 'e:tSquare', namespaceOf }) // 'ext:tSquare' - the stored form of a written value
```

`resolveXsiType` returns `undefined` without `xsi:type` or when its prefix is bound nowhere. `canonicalXsiType` reads the value with `namespaceOf`, a `NamespaceLookup` (`(prefix: string) => string | undefined`) giving the namespace bound to a prefix where the value stands, and returns the value as written when the lookup cannot read it.

Writes check the type an element names (`addChild`, `ensureChild`, a clone, an `update` that touches `xsi:type`); import never refuses, validation reports a document as it is:

| Write                                                                                                                                                                                             | Refused with                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| an element whose declared type is abstract, without `xsi:type`                                                                                                                                    | `XSI_TYPE_REQUIRED` (`D3009`)              |
| a type `isXsiTypeAdmitted` refuses - neither the declared one (when not abstract), nor one of its variants, nor a built-in derived from a built-in declared type - or a prefix bound nowhere      | `XSI_TYPE_NOT_ADMITTED` (`D3010`)          |
| an update naming another type while attributes or children the new type does not admit remain - clear the attributes in the same update, delete the children first; the error's `meta` names them | `XSI_TYPE_CHANGE_LEAVES_CONTENT` (`D3011`) |

A built-in XSD type is judged like any other: refused on an element of a complex type, admitted under a built-in declared type when derived from it (`xs:integer` under `xs:decimal`), and on an element of no type (`anyType`). An update that leaves `xsi:type` alone is never refused for it, so an imported record naming a type it may not take can still be edited. A fixed value is judged on the type the record names once updated.

Filters (`findByAttributes`, `findDescendants`, `getTree` `where`, `omit`, `ensureChild`) compare `xsi:type` as the type it names: `{ 'xsi:type': 'tSquare' }`, `{ 'xsi:type': 'ext:tSquare' }` and the Clark name each find what they name, a record stored by an earlier core with the document's own prefix included.

#### The types of an element that may take another type

A dialecte generated by `@dialecte/create` types such an element as a union on `'xsi:type'`: its own attributes (none for an abstract type) and one member per type it may take, each naming its literal - the stored form above. Every member lists every key of the union, one it does not have as `?: undefined`, so:

- `AttributesOf<Config, 'Shape'>` is every attribute any member has, and a record of one element stays assignable to a record of any.
- A read narrows on `'xsi:type'`: `const attributes = await query.getAttributes(shape)`, then `if (attributes['xsi:type'] === 'tSquare') attributes.side` - the check is the guard, there is no other.
- A filter names no type unless it wants one: `{ side: '2' }` finds any member having `side`; `{ 'xsi:type': 'tSquare', side: '2' }` only squares; `{ 'xsi:type': 'tCircle', side: '2' }` is refused (`side` is no attribute of `tCircle`), and so is a type the element may not take. `'xsi:type'` takes several types too (`['tSquare', 'tCircle']`), or a variable holding one of several.
- A write names one member: an abstract type's element is written with its `'xsi:type'` and that type's attributes (`attributes` is required on `addChild`); a concrete one may omit `'xsi:type'` and write its own attributes, while an attribute only a variant has means naming that variant.

The types offer the stored literals only. Another form of the same type - a Clark name, a prefix the document binds - is resolved by the runtime as above; written as a literal it is a compile error, by design (the literal is what a narrowed read sees).

An element without any attribute types its value object as `{}`, which TypeScript lets take any object: a key no element has is not refused at compile time there - validation reports it. Closing it would also refuse payloads typed over several elements at once (a generic helper's), which read as having no key either.

The same rule holds at the type level, additively: `AttributesValueObjectOf<Config, 'AAA_1'>` is the tag-level object exactly as before, and `AttributesValueObjectOf<Config, 'AAA_1', 'AA_2'>` - a parent named - is the object declared under `AA_2`, read from `ATTRIBUTES.byParent`, the second axis of the one attributes constant a dialecte generates (`byTag` is the table every consumer had; both are skeletons - one key per attribute name, typed - and what an attribute is lives in `DEFINITION`). `addChild` and `ensureChild` already know the parent, so `tx.addChild(aa2, { tagName: 'AAA_1', attributes: { aAAA_1: 'x' } })` is refused by the compiler. A dialecte package exposes the same through its namespace: `<Name>.AttributesOf<'AAA_1', 'AA_2'>`.

### Definition shape

What `@dialecte/create` writes in `definition.generated.ts`, and what `resolveDefinition` reads. `DEFINITION` maps each tag to its `ElementDefinition`; `TYPES`, passed as `DialecteConfig.types`, maps each named type (Clark name) to a `ContentDefinition`.

| Field                                   | On                                | Holds                                                                                                                                                                                                  |
| --------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tag`, `parents`                        | `ElementDefinition`               | The tag and every element that may hold it                                                                                                                                                             |
| `declarations`                          | `ElementDefinition`               | For a tag declared several ways, each way under its number; the tag level keeps only what every way agrees on                                                                                          |
| `namespace`, `global`, `nillable`       | a declaration                     | Its namespace; whether the schema declares it globally; whether it may be `xsi:nil`                                                                                                                    |
| `type`, `variants`, `abstractType`      | a declaration                     | Its declared type when named (Clark name); the types an instance may name with `xsi:type` instead (keys of `TYPES`); whether the declared type is abstract, so an instance must name a variant         |
| `constraints`                           | a declaration                     | Its identity constraints: `kind` (`unique` / `key` / `keyref`), `name`, `namespace`, `refer: { name, namespace }` for a keyref, `selector` and `fields` as paths of namespaced name tests              |
| `attributes.sequence`, `.details`       | any content (`ContentDefinition`) | The attribute names in order, and per name `required`, `default`, `fixed`, `namespace`, `type` (a `DataType`, absent for a plain string)                                                               |
| `attributes.any`                        | any content                       | The attribute wildcard: `namespace` (the namespaces it admits, `''` = none) or `notNamespace` (those it excludes), with `processContents`                                                              |
| `attributes.identityFields`             | any content                       | The attributes that take part in a `key` / `unique`                                                                                                                                                    |
| `children.sequence`, `.any`, `.details` | any content                       | Every element it may hold (its variants' included); `true` when a wildcard admits others; per child declared several ways, `declarations`: the ways it holds it, per namespace                         |
| `contentModel`                          | any content                       | The particles as the schema wrote them: `sequence` / `choice` / `all` groups, `element` particles with `name`, `namespace` (absent in the holder's), `declaration` (the way held), and `any` wildcards |
| `textContent`                           | any content                       | `type`, `default`, `fixed` of the text, when the element has one                                                                                                                                       |

### `resolveSchemaAttributeValue`

The schema value to inject for an **absent** attribute, per the requested view. Derived entirely from `getAttributeRules`, so read, export, and compare share one source of truth. The store is [faithful](/io/#schema-value-materialization) — it never fills defaults — so this resolver is what turns the stored form into an effective or export view. A stored value always wins and is handled by the caller before this is consulted. It takes the same `record` as [`getAttributeRules`](#getattributerules).

The `defaults` mode selects the view (`AttributeDefaults = 'none' | 'optional' | 'required'`):

| `defaults`   | Returns for an absent attribute                                                   | View                   |
| ------------ | --------------------------------------------------------------------------------- | ---------------------- |
| `'none'`     | `undefined` — inject nothing                                                      | faithful / stored-only |
| `'optional'` | `fixed`, else a non-empty `default`, else `undefined`                             | read (effective) view  |
| `'required'` | for a `required` or `fixed` attribute: `fixed ?? default ?? ''`; else `undefined` | XSD / export view      |

```ts
import { resolveSchemaAttributeValue } from '@dialecte/core/utils'

// A required attribute with no schema default:
resolveSchemaAttributeValue({
	dialecteConfig,
	record: aa1, // an AA_1 record
	attributeName: 'aAA_1',
	defaults: 'optional',
})
// → undefined  (read view does not fabricate it)
resolveSchemaAttributeValue({
	dialecteConfig,
	record: aa1, // an AA_1 record
	attributeName: 'aAA_1',
	defaults: 'required',
})
// → ''         (export view materializes it for XSD validity)
```

This resolver backs the [`defaults` option](/api/query#schema-defaults-the-defaults-option) on `getAttribute` / `getAttributes` (read, default `'optional'`) and the export serializer (`'required'`).

### `isSchemaDefaultValue`

Whether a value equals the attribute's schema default, for **compare**: matches the `fixed` value if any, else the `default` (an empty-string default included). Compare sites drop attributes for which this is true, so an authored default-equal value and an absent attribute fold to the same thing. It takes the same `record` as [`getAttributeRules`](#getattributerules).

```ts
import { isSchemaDefaultValue } from '@dialecte/core/utils'

isSchemaDefaultValue({
	dialecteConfig,
	record: bbb1, // a BBB_1 record
	attributeName: 'bBBB_1',
	value: 'false',
})
// → true   ('false' is the schema default)
isSchemaDefaultValue({
	dialecteConfig,
	record: bbb1, // a BBB_1 record
	attributeName: 'bBBB_1',
	value: 'true',
})
// → false
```

### `extractLocalName`

Strips a namespace prefix from an attribute (or element) name, returning the local part.

```ts
import { extractLocalName } from '@dialecte/core/utils'

extractLocalName('ext:cAA_1') // 'cAA_1'
extractLocalName('ext:root') // 'root'
extractLocalName('aA') // 'aA'
```

### `resolveNamespaceByPrefix`

Looks up a namespace declared in the config by its prefix. Returns `undefined` for an empty or unknown prefix — consumers cannot extend `config.namespaces`, so an unknown prefix is a caller error (see `UNKNOWN_NAMESPACE_PREFIX` in [State & Errors](/guide/development/state-and-errors#error-catalog)).

```ts
import { resolveNamespaceByPrefix } from '@dialecte/core/utils'

resolveNamespaceByPrefix(dialecteConfig, 'ext')
// → { prefix: 'ext', uri: 'http://dialecte.dev/XML/DEV-EXT' }
resolveNamespaceByPrefix(dialecteConfig, 'unknown')
// → undefined
```

### `resolveNamespaceByScope`

Resolves a namespace **scope** string to its full `Namespace`. A scope is normally a `config.namespaces` **key** (e.g. `ext`); as a fallback it is matched against declared prefixes. This is what lets an authored attribute's `namespace` be a scope string instead of a `{ prefix, uri }` object.

```ts
import { resolveNamespaceByScope } from '@dialecte/core/utils'

resolveNamespaceByScope(dialecteConfig, 'ext')
// → { prefix: 'ext', uri: 'http://dialecte.dev/XML/DEV-EXT' }
```

### `resolvePrefixByNamespaceScope`

Resolves a namespace scope string to its XML **prefix**. A config key maps to its declared prefix; an unknown string is treated as a raw prefix, so callers can target custom namespaces. Backs the `namespace` scoping on `getAttribute` / `getAttributes`.

```ts
import { resolvePrefixByNamespaceScope } from '@dialecte/core/utils'

resolvePrefixByNamespaceScope(dialecteConfig, 'ext') // → 'ext'
```

### `isNamespaceAllowedByWildcard`

Whether a wildcard admits a namespace: the namespaces it lists (`namespace`), or every one it does not exclude (`notNamespace`). `''` is "no namespace". No wildcard admits nothing. This is what `standardizeRecord` and `assertValidXml` ask before keeping or reporting an attribute the element does not declare.

```ts
import { isNamespaceAllowedByWildcard } from '@dialecte/core/utils'

const wildcard = definition.attributes.any // { namespace?: string[]; notNamespace?: string[]; processContents }

isNamespaceAllowedByWildcard({ wildcard, namespaceUri: 'http://example.com/x' })
isNamespaceAllowedByWildcard({ wildcard, namespaceUri: '' }) // an attribute in no namespace
isNamespaceAllowedByWildcard({ wildcard: undefined, namespaceUri: '' }) // → false
```

### `compareQualifiedAttributes`

A stable comparator for attributes that fall outside an element's schema `sequence` (namespaced extras and `xmlns` declarations). Sorts by namespace URI, then name — so two records carrying the same attribute set compare equal regardless of parse/clone/update order.

```ts
import { compareQualifiedAttributes } from '@dialecte/core/utils'

attributes.sort(compareQualifiedAttributes)
```

### `orderAttributesBySequence`

Puts an element's attributes into canonical order: schema-`sequence` attributes first (in sequence order), then everything else sorted deterministically via `compareQualifiedAttributes`. Never drops attributes — reorders only — so it is safe to re-apply after an `afterStandardizedRecord` hook that added or moved attributes.

```ts
import { orderAttributesBySequence } from '@dialecte/core/utils'

const ordered = orderAttributesBySequence(record.attributes, definition.attributes.sequence)
```

---

## Datatypes

An attribute's or a text's facets live in its `type`, a `DataType`: an XSD built-in (`{ builtin, facets? }`), a list of one (`{ list, facets? }`) or a union of several (`{ union, facets? }`). Patterns are stored one list per derivation level, as JavaScript sources written for the `u` flag.

### `enumeratedValues`

The values a datatype enumerates: its own enumeration, else those its union members enumerate (a member restricted by a pattern alone enumerates none). A qualified name's values are written `{uri}local`. `[]` for `undefined` or a datatype without enumeration.

```ts
import { enumeratedValues } from '@dialecte/core/utils'

enumeratedValues(definition.attributes.details.aA?.type) // readonly string[]
```

### `valuePatterns`

The patterns of a datatype's own levels, one `RegExp` per level: each anchored to the whole value, compiled with the `u` flag, the level's patterns joined as alternatives - once per level, the same `RegExp` is returned on the next call. A value is valid when it matches every one. `[]` without patterns.

```ts
import { valuePatterns } from '@dialecte/core/utils'

const patterns = valuePatterns(definition.attributes.details.aA?.type) // readonly RegExp[]
const isValid = patterns.every((pattern) => pattern.test(value))
```

### `validateValue`

Whether a value is one its `DataType` admits - built-in, list, union and every facet, compared in value space. Returns a `ValueIssue` or `undefined`. See [Validation](/guide/development/validation).

```ts
import { validateValue } from '@dialecte/core/utils'

validateValue({ value: '1.234', type: definition.attributes.details.aAAAA_2.type })
// { reason: 'digits', actual: '1.234', expected: 2, facet: 'fractionDigits' }
```

---

## Child ordering

### `orderByConfigSequence`

Orders a parent's child nodes by the config-declared child `sequence`. Generic over node type (anything with a `tagName`, and a `namespace` when the node is a record), so the same logic serves XML building, the streaming export and `TreeRecord` post-processing. A parent with no declared sequence, or one that is not its tag's element (`parentNamespaceUri` a namespace the definition does not declare its tag in: vendor content), returns its input unchanged. A parent whose content model holds no wildcard orders by tag, namespaces ignored: refs and records give one order. Under a parent with a wildcard, given the dialecte's `definition`, a child is a declared child - placed in the sequence - when it carries no namespace or one the parent holds its tag in. Every other child is undeclared content (an unknown tag, a homonym in another namespace, an `xmlns=""` element) and takes a wildcard's place by its own namespace (a node without one: its declared tag's): before the declared child that follows the wildcard (after that child's group when the model declares it before the wildcard too), or after them all for a trailing one; with several wildcards, the first admitting it with room left (its `maxOccurs` times those of the groups holding it). Content no wildcard admits - or every child outside the sequence, without `definition` - is appended last (relative order preserved). Pure — no side effects.

```ts
import { orderByConfigSequence } from '@dialecte/core/utils'

const ordered = orderByConfigSequence({
	parentTagName: 'Root',
	children, // e.g. [{ tagName: 'C' }, { tagName: 'A' }, { tagName: 'B' }]
	childrenConfig: dialecteConfig.children,
	definition: dialecteConfig.definition, // optional: undeclared content at the wildcard admitting it
	parentNamespaceUri: parent.namespace.uri, // optional: a vendor parent keeps its children's order
})
// → reordered to the parent's declared sequence, e.g. ['A', 'B', 'C']
```

### `childOccurrences`

How often each child may appear under an element, from its resolved definition: one entry per child in
`children.sequence` order, `{ min, max }` with `max` undefined when unbounded. A choice makes its alternatives
optional, a repeated group multiplies what it holds, and a child the content model does not name (an element
without one, or a child only a variant holds) is optional and unbounded. Resolve first, so a declaration chosen
by the parent or a type named with `xsi:type` is the one read.

```ts
import { childOccurrences, resolveDefinition } from '@dialecte/core/utils'

const definition = resolveDefinition({ dialecteConfig, record })
childOccurrences({ definition }) // e.g. { AA_1: { min: 1, max: 1 }, AA_2: { min: 0, max: 2 } }
```

### `requiredChoices`

The choices an element's content model requires, which `childOccurrences` reads as optional children (a choice
keeps the widest of its branches): each one reached through required groups only, with how many times it is
taken (`min`, the groups' own minimum occurrences multiplied) and its `branches` in order. A branch gives how
often it holds each child, counted as `childOccurrences` counts them, and the choices it requires in turn when it
is taken. An optional choice, or a required one inside an optional group, is not listed. Use it to build a valid
element: take one branch of every required choice.

```ts
import { requiredChoices, resolveDefinition } from '@dialecte/core/utils'

const definition = resolveDefinition({ dialecteConfig, record })
requiredChoices({ definition })
// e.g. [{ min: 1, branches: [{ children: { X: { min: 1, max: 1 } }, choices: [] }, { children: { Y: { min: 1, max: 1 } }, choices: [] }] }]
```

---

## Assertions

### `invariant`

Guard that throws a structured `DialecteError` when a condition is falsy, narrowing the value for TypeScript (`asserts condition`). Documented in full — with `throwDialecteError` and the error catalog — under [State & Errors](/guide/development/state-and-errors#invariant).

```ts
import { invariant } from '@dialecte/core/utils'

invariant(record, { detail: `record ${ref.tagName}#${ref.id} not found` })
// record is non-nullable below
```

---

## Browser

### `saveToDisk`

Saves a `Blob` to disk using the native File System Access API when available (Chrome/Edge) and falling back to a hidden-anchor download (Safari/Firefox). Browser-only — relies on `window`/`document`/`URL`. `project.export` and `project.exportBlob` save through the same dialog-then-write steps, the dialog asked before the work when they can.

```ts
import { saveToDisk } from '@dialecte/core/utils'

const outcome = await saveToDisk({
	data: new Blob([xmlString], { type: 'application/xml' }),
	filename: 'export.xml',
	pickerType: { description: 'XML file', accept: { 'application/xml': ['.xml'] } },
})
```

It answers where the file went (`SaveOutcome`): `written` to the file chosen, `downloaded` through the anchor download, or `cancelled` when the user cancels the picker (`AbortError`), nothing written. A picker refused because the user's gesture lapsed (`SecurityError`, `NotAllowedError`: work awaited before the save) falls back to the anchor download; any other failure of the picker or the write is thrown.

### `openSaveTarget`

Asks where a file will be saved before it is made: the save dialog needs the user's gesture, which lapses after a few seconds. Open it at the click, do the long work, then write there; a cancelled target lets you skip the work.

```ts
import { openSaveTarget } from '@dialecte/core/utils'

const target = await openSaveTarget({ filename: 'bay.ssd' })
if (target.outcome === 'cancelled') return
// ... build the document ...
const { saved } = await project.export({ documentId, download: { target } })
```

The target says where the file will go: `written` (the file chosen), `downloaded` (no dialog in the browser, or one refused for a lapsed gesture) or `cancelled` (nothing to write to).

The browser may create the chosen file, empty, as the dialog closes. When the work is then refused or fails, give the target up with `discard()`: it removes that file while it is empty (`FileSystemFileHandle.remove()`, where the browser has it; elsewhere nothing happens). A picked file that holds content, an existing one the user chose to replace, is never removed. Every target has it, so a cleanup needs no check of the outcome:

```ts
const target = await openSaveTarget({ filename: 'bay.isd' })
if (target.outcome === 'cancelled') return
try {
	const { saved } = await project.export({ documentId, download: { target } })
} catch (error) {
	await target.discard()
	throw error
}
```

- A download or a cancelled target has nothing to remove: `discard()` does nothing.
- Once a write succeeded, `discard()` does nothing: the saved file is the user's, so a cleanup that always discards never deletes it. A `discard()` during a write waits for it; two at once settle together; a second one does nothing.
- A write to a file or download target after a `discard()` is refused with `SAVE_TARGET_DISCARDED` (D7032), nothing written; a cancelled target still answers `cancelled`.
- A file already gone counts as removed; any other failure to remove it is thrown, and the next `discard()` tries again.
- An export that opened its own dialog (`download: true` or `{ filename }`) discards it when it fails, where the browser can, then throws the export's failure (a removal that fails then is not reported); a `{ target }` you passed stays yours to discard.

## XML formatting

### `formatXml`

Formats an XML string to a canonical, readable shape: one structural tag per line, indented by depth, with pure-text leaves kept inline (`<Name ...>text</Name>`). **NON-VALIDATING** and tolerant of `${...}` template interpolations (treated as opaque characters), which is why it is used on XML embedded in JS/TS template literals — a real XML parser silently mis-parses a whole-attribute interpolation like `${templateUuid}` and drops the element. Only the insignificant whitespace _between_ elements is rewritten - XML whitespace: space, tab, carriage return, line feed; a no-break space or a byte order mark is text -; attribute and leaf text are preserved verbatim, and mixed text + element content is emitted untouched. Idempotent. Options: `indent` (default `'\t'`), `baseIndent` (default `''`).

```ts
import { formatXml } from '@dialecte/core/utils'

formatXml('<A ${id}="1"><B ${id}="2">t</B></A>')
// <A ${id}="1">
// 	<B ${id}="2">t</B>
// </A>
```

### `formatEmbeddedXml`

Reformats every XML snippet embedded in a JS/TS source string — a template literal preceded by a `/* xml */` marker comment — with `formatXml`, re-indented under the marker's own line with the closing backtick aligned to the statement. The rest of the source is untouched.

It backs the **`dialecte-xmlfmt` bin**, so a consuming package needs no wrapper script:

```jsonc
// package.json
"scripts": {
	"format:xml": "dialecte-xmlfmt 'src/**/*.test.ts'",
	"format:xml:check": "dialecte-xmlfmt --check 'src/**/*.test.ts'"
}
```

## Deterministic ids

### `createSeededRandomUuid`

A stand-in for `crypto.randomUUID` whose ids follow from a seed: the same seed gives the same sequence, every id in the layout of a version 4 UUID. Install it before a script runs and two runs mint the same ids - what `dialecte run` and the test runner's `act` do. No vitest needed. Not for ids that must be unguessable.

```ts
import { createSeededRandomUuid } from '@dialecte/core/utils'

crypto.randomUUID = createSeededRandomUuid({ seed: 1 })
crypto.randomUUID() // the same id on every run with seed 1
```
