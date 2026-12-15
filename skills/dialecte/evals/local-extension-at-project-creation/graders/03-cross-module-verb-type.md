---
type: llm
focus: output
weight: 1
---

<!-- red -->

The local verb, which calls `a.getAaItems` on its query, has its first parameter written `Core.ExtendedQuery<Config, M>` (M includes the package's `a`, e.g. `WidgetModules`), or an alias the package exports for that type. A type derived by hand does not pass: `Core.ExtendedDocument<...>['query']`, a `Document['query']` lookup, an intersection with `Core.Query<Config>`, a `Pick` of one, a cast, or `any`.
