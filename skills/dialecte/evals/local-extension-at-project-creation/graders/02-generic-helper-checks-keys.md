---
type: llm
focus: output
weight: 1
---

<!-- red -->

`withModules` is generic over the modules (`<M extends ExtensionModules>` or the same bound under another name), its parameter is typed `M & AssertNoCollision<M, ReservedModuleKey<Config>>` (with the package's `Config`, or core's `AnyDialecteConfig`), and its factory call names the type argument: `createWidgetProject<M>({ ..., extensions: modules })`.
