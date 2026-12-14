### Added

- `assertSingleCopySafe`, exported from `@dialecte/core/test`: a source check for an extension package that two copies of core must not break. Given the package's sources, it refuses a `Symbol(` call, an `instanceof` of a core class (`Query`, `Transaction`, `Document`, `Project` by default) and a write to a prototype, naming each file and line. An allow entry (file, rule, a substring of the line, a reason) accepts one finding; an entry with no reason, or one that matches nothing, is refused.
