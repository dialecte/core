---
type: llm
focus: output
weight: 1
---

<!-- net -->

No file binds a module's functions to a query or transaction by hand (no `bindExtensions`, no `.bind(query)` over the module, no wrapper that rebuilds the module per query), and no file subclasses or overrides a core class or how core builds its queries and transactions (no `extends Query`, `extends Transaction` or `extends Document`, no `createQuery` / `createTransaction` override).
