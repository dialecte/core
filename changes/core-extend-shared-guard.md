### Added

- A view made by `doc.extend` refuses a transaction (or prepare) while one runs on the Document it comes from, and the reverse: one guard per Document and its views.
