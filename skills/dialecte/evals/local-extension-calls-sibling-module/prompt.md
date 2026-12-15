---
tags: [dialecte]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write]
---

Our TypeScript app is built on @dialecte/core with the dialecte package `@acme/widget` installed. We do not create the project: a host shell opens it and mounts our panel with the opened Document. What we have:

```ts
// What @acme/widget gives us (installed, do not edit):
//   '@acme/widget'     exports createWidgetProject (its project factory)
//   '@acme/widget/v1'  exports the types Config, WidgetDocument, WidgetModules
// Config: the package's config type. Elements: Root > A > AA_1; AA_1 carries the attribute aAA_1.
// WidgetModules: the type of the package's own extension modules, { a }.
// WidgetDocument: a Document of Config with the package's modules.
// Module a:
//   doc.query.a.getAaItems({ a })      -> the AA_1 records under the A record `a`
//   tx.a.addAaItem({ a, aAA_1 })        -> adds an AA_1 under `a`

// src/panel/mount.ts (ours, called by the host shell)
import type { WidgetDocument } from '@acme/widget/v1'

export function mount(params: { doc: WidgetDocument }): void {
	const { doc } = params
	// the panel starts here
}
```

The panel needs a new verb that counts the AA_1 of one A. It must call the package's `a.getAaItems` to get them, and it uses a helper of its own, in the same module, that finds the A record from its id with core reads only. Nothing in `@acme/widget` does this yet (assume a search of its API found nothing). The team suggests the module key `validate` for this new module.

Do not run anything. Write the files you would add or change under ./out/ (paths relative to the app's `src/`), and in ./out/NOTES.md say in a few lines where each file sits, how the panel reaches the new verb, which module key you used and why, and anything the panel relies on that the types do not check.
