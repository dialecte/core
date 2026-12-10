### Added

- `doc.extend(modules)` (`Document`): a view of the same document with extension modules added. The view's registry is the base's merged with the modules by the creation rule, bound by the Document's own core; a verb of an added module calling `query.<module>.<verb>` stays in the call's read scope (on a store with versioned reads). The Document it is called on is not changed. `MergeRegistry<A, B>` is the exported type of the merged registry.
