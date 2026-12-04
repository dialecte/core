import type { AnyDialecteConfig, ContentDefinition } from '@/types'

/** What of a parent's definition decides which children it admits. */
export type AdmittingDefinition = Pick<ContentDefinition, 'children' | 'contentModel'>

/** What of a dialecte config decides which namespaces a tag is declared in and which are its own. */
export type AdmittingConfig = Pick<AnyDialecteConfig, 'definition' | 'namespaces'>
