import type { AnyDialecteConfig } from '@/types'

/**
 * What the tag family reads of a dialecte config: who nests in whom (`children`, `parents`) and what each tag declares
 * (`definition`: its attribute names and whether it admits a wildcard child). No tag name is written anywhere.
 */
export type TagFamilyConfig = Pick<AnyDialecteConfig, 'children' | 'parents' | 'definition'>

/**
 * Nested twins by outer tag: `{ Function: ['SubFunction'] }`. Only a tag that has a twin is a key; the nested tags follow
 * the order of `children`.
 */
export type TagFamily = Readonly<Record<string, readonly string[]>>

export type ReadTagFamilyParams = {
	dialecteConfig: TagFamilyConfig
}

export type LandingTagParams = {
	dialecteConfig: TagFamilyConfig
	/** The tag that is copied or moved. */
	tagName: string
	/** The tag it lands under. */
	parentTagName: string
}

/** The family and its reverse (nested tag → its outer tags), built together and kept per config. */
export type TagFamilyIndex = {
	family: TagFamily
	outersByNested: Readonly<Record<string, readonly string[]>>
}
