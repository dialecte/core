### Changed

- **Breaking** for code that builds a `Transaction` itself: the constructor takes one object (`TransactionParams`), and the read epoch a transaction follows is its `readEpoch` input, no longer a hidden property set after construction. A transaction made with no `readEpoch` follows none. `readEpoch` is now also a name a module key may not take (`EXTENSION_NAME_RESERVED`).
