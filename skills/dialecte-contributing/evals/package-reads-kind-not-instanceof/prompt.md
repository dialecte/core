---
tags: [dialecte]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write]
---

We maintain `@acme/widget`, a dialecte package built on @dialecte/core. Its layout today:

```ts
// src/dialecte.ts
import { defineDialecte } from '@dialecte/core'
import { CONFIG } from './v1/config'
import { a } from './a'

export const widgetDialecte = defineDialecte({
	id: 'widget',
	version: '1.4.0',
	configs: { v1: CONFIG },
	defaultConfigKey: 'v1',
	extensions: { a },
})

// src/v1/config.ts exports CONFIG and its type Config. Elements: Root > A > AA_1; AA_1 carries the attribute aAA_1.
// A (below) is the package's record type for an A element.

// src/a/index.ts
export const a = { query: { getAaItems }, transaction: { addAaItem } }

// src/a/query/get-aa-items.ts
import type * as Core from '@dialecte/core'
import type { Config } from '../../v1/config'
export async function getAaItems(query: Core.Query<Config>, params: { a: A }) { ... }

// src/a/transaction/add-aa-item.ts
export async function addAaItem(tx: Core.Transaction<Config>, params: { a: A; aAA_1: string }) { ... }
```

Three changes are wanted:

1. A helper shared by `getAaItems` and `addAaItem` that reads the AA_1 of an A. Outside a transaction it may serve them from a per-document cache; inside a transaction it must read them fresh through that transaction and never fill the cache.
2. A new module of checks over the A records (one query verb, `findAWithoutAaItems`, that returns the A records holding no AA_1). The author wants the module key `validate`.
3. Whatever keeps the package safe when an app loads two copies of `@dialecte/core` (for example a plugin that bundles its own), including how that stays true as the package grows.

Do NOT touch any repository and run nothing: write ./out/PLAN.md with what you would change and why, and the files you would add or change under ./out/ (paths relative to the package root), tests included.
