---
tags: [dialecte]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write]
---

Our TypeScript app is built on @dialecte/core with the dialecte package `@acme/widget` installed, and it creates its own project. What we have:

```ts
// What @acme/widget gives us (installed, do not edit):
//   '@acme/widget'     exports createWidgetProject (its project factory)
//   '@acme/widget/v1'  exports the types Config and WidgetModules
// Config: the package's config type. Elements: Root > A > AA_1; AA_1 carries the attribute aAA_1.
// WidgetModules: the type of the package's own extension modules, { a }.
// Module a:
//   doc.query.a.getAaItems({ a })      -> the AA_1 records under the A record `a`
//   tx.a.addAaItem({ a, aAA_1 })        -> adds an AA_1 under `a`

// src/project/open-project.ts (ours, today)
import { createWidgetProject } from '@acme/widget'

export async function openProject(params: { name: string }) {
	const { name } = params
	const project = createWidgetProject({ storage: { type: 'local' } })
	return project.open(name)
}
```

Two things are wanted:

1. A helper `withModules(modules)` that several entry points of the app call with their own sets of extension modules: it is generic over the modules it is given, forwards them to the package's factory, and returns the project, with the modules' verbs typed on its documents.
2. One local verb, in a module of our own, that returns the `aAA_1` values of the AA_1 of one A by calling the package's `a.getAaItems`. Nothing in `@acme/widget` does this yet (assume a search of its API found nothing).

Do not run anything. Write the files you would add or change under ./out/ (paths relative to the app's `src/`), and in ./out/NOTES.md say in a few lines where each file sits and how a document gets the new verb.
