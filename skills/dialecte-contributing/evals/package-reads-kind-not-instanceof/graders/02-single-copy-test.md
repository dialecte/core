---
type: llm
focus: output
weight: 1
---

<!-- red -->

One test of the package calls `assertSingleCopySafe`, imported from `@dialecte/core/test`, with the package's own source texts as `sources` entries shaped `{ path, text }`, and with `coreImports: { packages: [...] }` where `packages` names `@dialecte/core`. Entries shaped `{ path, source }`, a `files` or `root` parameter, or a call without `coreImports.packages` do not pass. How the test reads the texts is not graded.
