### Fixed

- Document subscribers now receive updated Undo/Redo availability when notified of a commit, undo or redo from another Project instance.
- Failed history reads are reported without suppressing document-change notifications; availability flags retain their last-known values.
- A foreign change wakes document subscribers even while its history availability read is pending.
- A failed history refresh cannot let an older answer roll Undo/Redo availability back past a newer commit.
