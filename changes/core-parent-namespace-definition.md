### Changed

- **Breaking** - a record in a namespace its tag is not declared in (a vendor homonym `v:B`, a dialecte-namespace homonym `ext:B` where only the default namespace declares `B`, an element reset by `xmlns=""`) is an element the definition does not know. `query.getDefinition`, `resolveDefinition`, `admittedXsiTypes`, `isXsiTypeAdmitted` and `getAttributeRules` (`isKnownElement` false) answer for it as for an unknown tag, by namespace URI, never by prefix. Export injects none of the tag's `fixed` or `required` attributes into it. Import keeps such a record in a dialecte namespace verbatim, without `afterStandardizedRecord`, as it already kept a foreign-namespace one. `tx.addChild`, `tx.ensureChild` and `tx.move` refuse every child under it (`INVALID_PARENT_CHILD`), a known child and vendor content alike, a reorder within it included, as under an unknown vendor element. The test helpers' `assertValidXml` judges no attribute or child of such an element; its namespace is still reported.
- Migration: place known children under the dialecte's own element, not a homonym of another namespace; read a vendor element's attributes as stored.

### Fixed

- `tx.ensureChild` and `tx.any.ensureChild` match only existing children in the namespace the new child would take: a vendor `v:CCC_2` beside no `CCC_2` no longer answers `ensureChild(CCC_2)`. An id held by a child of another namespace is refused with `INVALID_PARENT_CHILD`, never returned or created twice.
- An `xsi:type` update on an element the definition does not know no longer reports its children as left content.
