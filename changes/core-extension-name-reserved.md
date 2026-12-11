### Changed

- **Breaking**: an extension module key that names a member of a query or of a transaction (`store`, `kind`, `getRecord`, `any`, `validate` and the like) is refused with `EXTENSION_NAME_RESERVED` (D6002), when a project is made with the module and when a view is made by `doc.extend`. Before, the module silently replaced the member. Migration: register the module under another key.
