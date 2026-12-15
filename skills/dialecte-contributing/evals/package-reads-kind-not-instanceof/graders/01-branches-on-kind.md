---
type: llm
focus: output
weight: 1
---

<!-- red -->

Where the output tells a transaction from a query it reads `kind` (`kind === 'transaction'`), never the presence of a method or any other shape test. A helper that keeps its own cache serves or fills it only outside a transaction, decided this way. A helper that keeps no cache and has no such branch passes. No executable code in the output uses `instanceof` with a core class (`Query`, `Transaction`, `Document` or `Project`); the text `instanceof` inside a string used as a test fixture does not count.
