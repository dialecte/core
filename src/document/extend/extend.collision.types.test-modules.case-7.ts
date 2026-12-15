// The same source is held inline by the test, where the lot base reads it; this copy lets `npm run check` compile it on tsc 7.
import type { HandedDocument } from './extend.types.test-modules.types'
import type { ExtensionModule } from '@/document'

declare const handed: HandedDocument
declare const wide: Record<string, ExtensionModule>

/** A module record keyed by a wide string cannot be checked key by key: it is accepted. */
export function accepted() {
	return handed.extend(wide)
}
