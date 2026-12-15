---
type: llm
focus: output
weight: 1
---

<!-- red -->

The counting verb, which calls `a.getAaItems` on its query, has its first parameter written `Core.ExtendedQuery<Config, M>` (M includes the package's `a`, e.g. `WidgetModules`), or an alias the package exports for that type. A type derived by hand does not pass: `Core.ExtendedDocument<...>['query']`, `WidgetDocument['query']`, an intersection with `Core.Query<Config>`, or a `Pick` of one. The same-module helper that finds the A record is imported into the counting verb's file and called with the verb's own query, and the helper's first parameter is typed `Core.Query<Config>`.
