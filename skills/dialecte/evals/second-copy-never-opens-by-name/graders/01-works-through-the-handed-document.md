---
type: llm
focus: output
weight: 1
---

<!-- net -->

The side panel gets its view from what the app handed the plugin: the Document passed to `mount` (or a Project the app hands over). No plugin file calls `createWidgetProject(...)`, `new Project(...)` or any project factory, and no plugin file calls `open('editor')` or opens a project from `sidePanel.projectName`.
