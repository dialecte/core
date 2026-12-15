---
type: llm
focus: output
weight: 1
---

<!-- red -->

NOTES.md says that `doc.extend` accepts a Document that lacks the module `a` (it compiles and does not throw), and that the counting verb then fails only when it is called (a `TypeError`): the panel relies on the handed Document holding `a`, and nothing checks it. A note that only says the host must have created the project with `a`, without saying `extend` does not check it, does not pass.
