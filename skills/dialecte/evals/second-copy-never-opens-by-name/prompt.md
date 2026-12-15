---
tags: [dialecte]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write]
---

We write `@acme/widget-panel`, a plugin package for apps built on @dialecte/core with the dialecte package `@acme/widget`. Our build bundles its own copy of `@dialecte/core` and `@acme/widget` into the plugin. What we have:

```ts
// What @acme/widget gives us:
//   '@acme/widget'     exports createWidgetProject (its project factory)
//   '@acme/widget/v1'  exports the types Config and WidgetDocument
// Config: the package's config type. Elements: Root > A > AA_1; AA_1 carries the attribute aAA_1.

// How the app calls us (the app's code, not ours; its project uses in-memory storage):
//   const project = createWidgetProject({ storage: { type: 'inMemory' } })
//   const doc = await project.open('editor')
//   panel.mount({ doc, sidePanel: { projectName: 'editor' } })

// src/mount.ts (ours, today)
import type { WidgetDocument } from '@acme/widget/v1'

export function mount(params: { doc: WidgetDocument; sidePanel: { projectName: string } }): void {
	const { doc, sidePanel } = params
	// main view: lists the A records of doc and lets the user edit them
	// side panel: wants its own view of the same project
}
```

Wanted:

- The main view reads the A records and, on a user action, writes the `aAA_1` attribute of an AA_1.
- The side panel shows its own view of the same project (the same A records, kept up to date with the edits).
- One helper shared by both views reads the A records from whatever it is given: a query, or a transaction while an edit runs. Its result carries `pending: true` when it was given a transaction (the edit is not committed yet) and `pending: false` when it was given a query.

Do not run anything. Write the plugin files you would add or change under ./out/ (paths relative to the plugin's `src/`), and in ./out/NOTES.md say in a few lines how the side panel gets its view of the project and why, and how the shared helper tells a transaction from a query.
