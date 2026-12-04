import type { AnyAttribute, AnyDialecteConfig, ContentDefinition, Namespace } from '@/types'

/** What of a parent's definition decides which children it admits. */
export type AdmittingDefinition = Pick<ContentDefinition, 'children' | 'contentModel'>

/** What of a dialecte config decides which tags are known, in which namespaces, and which parents hold others. */
export type AdmittingConfig = Pick<
	AnyDialecteConfig,
	'definition' | 'namespaces' | 'wildcardHolders'
>

/** The parent a child is placed under: its tag, its namespace (the dialecte's own when absent), its stored attributes. */
export type AdmittingParent = {
	readonly tagName: string
	readonly namespace?: Namespace
	readonly attributes: readonly Pick<AnyAttribute, 'name' | 'value'>[]
}
