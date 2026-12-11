### Fixed

- Document subscribers now receive updated Undo/Redo availability when notified of a commit, undo or redo from another Project instance.
- Failed history reads are reported without suppressing document-change notifications; availability flags retain their last-known values.
- Older history reads cannot overwrite newer Undo/Redo availability.
