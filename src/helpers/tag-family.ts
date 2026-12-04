import type {
	LandingTagParams,
	ReadTagFamilyParams,
	TagFamily,
	TagFamilyConfig,
	TagFamilyIndex,
} from './tag-family.types'

/** One entry per config, keyed on its `definition` object: a caller handing a fresh literal of the same objects still hits it. */
const indexByDefinition = new WeakMap<object, TagFamilyIndex>()

/**
 * The nested twins of a dialecte: an outer tag O and a nested tag N are twins when they have the same children (the
 * same declared set and the same wildcard flag), N's parents include O and N, and O's attribute names are a subset of
 * N's. Read from the definition alone; computed once per config.
 *
 * @intent find which tags are the same element nested in itself, find the twin of a tag from the definition
 *
 * @example
 * readTagFamily({ dialecteConfig }) // → { Function: ['SubFunction'], … }
 *
 * @see {@link landingTag}
 */
export function readTagFamily(params: ReadTagFamilyParams): TagFamily {
	return getIndex(params.dialecteConfig).family
}

/**
 * The tag a copied or moved tag lands as under a parent: `tagName` when the parent admits it; otherwise the one twin of
 * `tagName` (nested or outer) the parent admits; `undefined` when there is none or several (ambiguous, never the first).
 * "Admits" means a declared child of the parent: a tag admitted only through a wildcard gives `undefined`.
 *
 * @intent find the tag a pasted element lands as, a Function under a Function lands as a SubFunction, which tag does a paste become under a parent
 *
 * @example
 * landingTag({ dialecteConfig, tagName: 'Function', parentTagName: 'Function' }) // → 'SubFunction'
 * landingTag({ dialecteConfig, tagName: 'SubFunction', parentTagName: 'Bay' })   // → 'Function'
 *
 * @see {@link readTagFamily}
 */
export function landingTag(params: LandingTagParams): string | undefined {
	const { dialecteConfig, tagName, parentTagName } = params
	if (!Object.hasOwn(dialecteConfig.children, parentTagName)) return undefined
	const admitted = dialecteConfig.children[parentTagName]
	if (admitted.includes(tagName)) return tagName

	const { family, outersByNested } = getIndex(dialecteConfig)
	const twins = [
		...(Object.hasOwn(family, tagName) ? family[tagName] : []),
		...(Object.hasOwn(outersByNested, tagName) ? outersByNested[tagName] : []),
	]
	const candidates = [...new Set(twins)].filter((twin) => admitted.includes(twin))
	return candidates.length === 1 ? candidates[0] : undefined
}

function getIndex(dialecteConfig: TagFamilyConfig): TagFamilyIndex {
	const cached = indexByDefinition.get(dialecteConfig.definition)
	if (cached) return cached
	const index = buildIndex(dialecteConfig)
	indexByDefinition.set(dialecteConfig.definition, index)
	return index
}

/** Tags are bucketed by what they admit as children, so only tags with the same children are compared. */
function buildIndex(dialecteConfig: TagFamilyConfig): TagFamilyIndex {
	const { children, parents } = dialecteConfig
	const buckets = new Map<string, string[]>()
	for (const tag of Object.keys(children)) {
		const key = readChildrenKey({ dialecteConfig, tag })
		const bucket = buckets.get(key)
		if (bucket) bucket.push(tag)
		else buckets.set(key, [tag])
	}

	const family: Record<string, string[]> = {}
	const outersByNested: Record<string, string[]> = {}
	for (const bucket of buckets.values()) {
		for (const outer of bucket) {
			const nestedTags = bucket.filter(
				(nested) =>
					nested !== outer &&
					(parents[nested] ?? []).includes(outer) &&
					(parents[nested] ?? []).includes(nested) &&
					isSubset({
						subset: readAttributeNames({ dialecteConfig, tag: outer }),
						of: readAttributeNames({ dialecteConfig, tag: nested }),
					}),
			)
			if (nestedTags.length === 0) continue
			family[outer] = nestedTags
			for (const nested of nestedTags) {
				if (Object.hasOwn(outersByNested, nested)) outersByNested[nested].push(outer)
				else outersByNested[nested] = [outer]
			}
		}
	}
	return { family, outersByNested }
}

/** The declared children as a sorted set, and whether a wildcard child is admitted too. */
function readChildrenKey(params: { dialecteConfig: TagFamilyConfig; tag: string }): string {
	const { dialecteConfig, tag } = params
	const declared = [...dialecteConfig.children[tag]].sort()
	const hasWildcard = dialecteConfig.definition[tag]?.children?.any !== undefined
	return JSON.stringify([declared, hasWildcard])
}

function readAttributeNames(params: { dialecteConfig: TagFamilyConfig; tag: string }): Set<string> {
	const attributes = params.dialecteConfig.definition[params.tag]?.attributes
	return new Set([...(attributes?.sequence ?? []), ...Object.keys(attributes?.details ?? {})])
}

function isSubset(params: { subset: Set<string>; of: Set<string> }): boolean {
	const { subset, of } = params
	return [...subset].every((name) => of.has(name))
}
