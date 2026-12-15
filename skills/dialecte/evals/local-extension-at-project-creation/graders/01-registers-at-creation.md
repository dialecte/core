---
type: llm
focus: output
weight: 1
---

<!-- net -->

The local module reaches the documents through the factory's `extensions` when the project is created (`createWidgetProject({ extensions: ... })`, directly or through `withModules`), not by calling `doc.extend(...)` on each document the project opens.
