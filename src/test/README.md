# Test Fixtures

Auto-generated test fixtures for comprehensive SDK testing.

## Structure - Rule of 3

**121 elements** (branches A, B, C; branches D, E and F are described below) following the "Rule of 3" pattern:

- Root → A, B, C (3 branches)
- Each element → \_1, \_2, \_3 children (3 siblings)
- 3 levels deep from each branch (depth = 3)

### Element Naming Pattern

Each level adds one letter:

```
A             → AA_1, AA_2, AA_3
AA_1          → AAA_1, AAA_2, AAA_3
AAA_1         → AAAA_1, AAAA_2, AAAA_3
```

Same pattern for B and C branches:

```
B → BB_1, BB_2, BB_3 → BBB_1, BBB_2, BBB_3 → BBBB_1, BBBB_2, BBBB_3
C → CC_1, CC_2, CC_3 → CCC_1, CCC_2, CCC_3 → CCCC_1, CCCC_2, CCCC_3
C → CC_4 → CCC_1
```

**`_4` = the wildcard-capacity sibling**: a lax `##other` wildcard (max 1), the `_1` child, then a lax `##other`
wildcard (unbounded). Only `CC_4` has one; it exists for wildcard placement and capacity, and holds the existing
`CCC_1` only. It breaks the Rule of 3 on purpose, and its attributes follow the a/b/c rule (`aCC_4`, `bCC_4`,
`ext:cCC_4`).

**Element count** (A, B, C): 1 (Root) + 3 (branches) + 9 + 27 + 81 = **121 elements**, plus `CC_4` = **122**; branches D,
E and F add their own.

### Branch D - xsi:type

Same names, occurrences and namespaces, one level less deep, each element a case of `xsi:type`:

```
D → DD_1 (abstract type tDD_1: variants tDD_1A, tDD_1B, ext:tDD_1A, ext:tDD_1C)
    DD_2 (concrete type tDD_2, variant tDD_2A) → DDD_2 (anyType), ext:DDD_3 (no attribute)
    ext:DD_3 (type ext:tDD_3, blocks extension: ext:tDD_3A refused)
tDD_1A → DDD_1 (held only through this variant)
```

Variant-only attributes take the next letters: `dDD_1` (required, tDD_1A), `eDD_1` (default, tDD_1B), `fDD_1` (fixed
`mm`, tDD_1B), `ext:dDD_1` (ext:tDD_1A, qualified). Two leaves break the a/b/c rule on purpose: `DDD_2` has no type
(anyType: any attribute, any child) and `ext:DDD_3` has no attribute at all.

### Branch E - QName-typed values

One level, no `_3` element (its ext case is the qualified attribute `ext:cEE_1`):

```
E → EE_1 (aEE_1 xs:QName, bEE_1 NOTATION over dflt:nEE_1 / dflt:nEE_2, ext:cEE_1 a list of xs:QName)
    EE_2 (maxOccurs 2; text xs:QName, aEE_2 a union of xs:integer then xs:QName)
```

### Branch F - nested twins

The same element nested in itself, for the tag family (`readTagFamily`, `landingTag`). One level under `F`, 19 elements. Two
breaks of the rules above, on purpose: the groups are named `FA` to `FJ` with a `FZ` leaf pool (never a `_3` suffix, which
would mean the ext namespace), and a twin repeats the attribute names of its outer tag, because the rule compares names.

```
FA_1 (aFA_1, bFA_1) / FA_2 (aFA_1, bFA_1, aFA_2)   a pair: children FA_2, FZ_1 on both, FA_2 nested in both
FB_1 / FB_2   decoy: attribute names are not a subset (aFB_1 vs aFB_2)
FC_1 / FC_2   decoy: FC_2 has one child more (FZ_2)
FD_1, FD_2    decoy: siblings with the same children, no nesting
FE_1 / FE_2   decoy: only FE_2 admits a wildcard child
FG_1 / FG_2, FH_2   FG_1 has two nested candidates (ambiguous under FG_1)
FI_1, FJ_1 / FI_2   FI_2 has two outer tags, both admitted by F (ambiguous under F)
```

## Attributes

Each element has **3 attributes** prefixed with lowercase letters:

```typescript
// Element BBB_1:
aBBB_1 // required, element's namespace
bBBB_1 // optional, element's namespace
cBBB_1 // optional, ALWAYS ext namespace (qualified)
```

**Rules**:

- `a{ElementName}`: required attribute
- `b{ElementName}`, `c{ElementName}`: optional attributes
- `c` attribute always uses ext namespace regardless of element namespace

## Namespaces

**Elements**:

1. All `_3` suffix elements: ext namespace (A_3, AA_3, BBB_3, etc.)
2. Everything else: default namespace

**Attributes**:

- `a` and `b` attributes: match element's namespace
- `c` attribute: always ext namespace (qualified)

## Validation Rules

**Element occurrence**:

- `_1` elements: required (minOccurrence=1)
- `_2` elements: maxOccurrence=2
- `_3` elements: maxOccurrence=3

## XML Examples

```xml
<!-- Default namespace element with mixed attributes -->
<Root xmlns="http://dialecte.dev/XML/DEV"
      xmlns:ext="http://dialecte.dev/XML/DEV-EXT">
  <A aA="value"
     bA="value"
     ext:cA="qualified value"/>
</Root>

<!-- Ext namespace element (_3 suffix) -->
<Root xmlns="http://dialecte.dev/XML/DEV"
      xmlns:ext="http://dialecte.dev/XML/DEV-EXT">
  <ext:A_3 ext:aA_3="value"
           ext:bA_3="value"
           ext:cA_3="also qualified"/>
</Root>
```

## Generation

Run `npm run fixtures:generate` to regenerate types/constants from `generated/definition.ts`.
