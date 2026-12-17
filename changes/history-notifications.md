### Fixed

- Document subscribers now receive updated Undo/Redo availability when notified of a commit, undo or redo from another Project instance.
- Failed history reads are reported without suppressing document-change notifications; availability flags retain their last-known values.
- A foreign change wakes document subscribers even while its history availability read is pending.
- A successful history read updates Undo/Redo availability even when a newer change's read is pending or fails; an older answer cannot replace a newer applied one.
- An undo or redo whose history read fails still notifies local document subscribers.
- A committed transaction is broadcast once even when its subsequent history read fails; a prepared commit remains settled.
