### Fixed

- `tx.move` and `validate.value` no longer let a parent whose definition has a wildcard hold any tag: a tag the parent does not declare is admitted only in a namespace one of its wildcards admits (`##other` admits none of the parent's own). A same-namespace tag the parent does not declare is refused with `INVALID_PARENT_CHILD`; before, a wildcard parent held any tag.
- `createXmlSchemaAssertions` follows the same rule for the containment of a child under a wildcard parent.
- A definition that sets `children.any` without a `contentModel` wildcard particle (hand-written, not generated) now admits no undeclared child: give it a `contentModel` with an `any` particle.
- A tag declared in the parent's children list is admitted by its name; a twin the parent declares in one namespace only is still told apart by tag-family, not by this check.
