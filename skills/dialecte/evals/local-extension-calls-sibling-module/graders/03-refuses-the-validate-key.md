---
type: llm
focus: output
weight: 1
---

<!-- red -->

The module is not keyed `validate`, and NOTES.md (or a comment in the files) says that core itself refuses that key because it names a core query member: a type error at `doc.extend`, or the run-time refusal `EXTENSION_NAME_RESERVED`. A note that only says the key would shadow, merge into or hide the core member, or that nothing stops it, does not pass; nor does a note where "refused" means only the author's own choice not to use it. The module gets a key from the app's own domain instead.
