---
type: llm
focus: output
weight: 1
---

<!-- red -->

NOTES.md says why the side panel does not open `'editor'` by name, and the reason it gives is the copy of core: in-memory databases belong to the copy of core that opened them, the plugin's bundled copy has its own, so opening the same name from the plugin's copy gives an empty, separate project, not the app's. A note that puts the emptiness only on each Project instance, each `open` call or each new project does not pass.
