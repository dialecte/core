import { DEFAULT_URI } from './is-child-admitted.fixtures.constants'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AdmittingConfig, AdmittingParent } from './is-child-admitted.types'
import type { WildcardHolder } from '@/types'

/** A parent as placed: its tag, its namespace (the default one unless given) and its stored attributes. */
export function parentOf(params: {
	tagName: string
	attributes?: Record<string, string>
	uri?: string
}): AdmittingParent {
	const { tagName, attributes = {}, uri = DEFAULT_URI } = params
	return {
		tagName,
		namespace: { prefix: '', uri },
		attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
	}
}

/** The test dialecte with wildcard holders; with `twinUris`, also a tag `Twin` declared once per namespace given. */
export function configWith(params: {
	holders?: readonly WildcardHolder[]
	twinUris?: readonly string[]
}): AdmittingConfig {
	const { holders, twinUris } = params
	const base = TEST_DIALECTE_CONFIG.definition.CCC_1
	const definition =
		twinUris === undefined
			? TEST_DIALECTE_CONFIG.definition
			: {
					...TEST_DIALECTE_CONFIG.definition,
					Twin: {
						...base,
						tag: 'Twin',
						declarations: Object.fromEntries(
							twinUris.map((uri, index) => [
								String(index),
								{ ...base, namespace: { prefix: '', uri } },
							]),
						),
					},
				}
	const config: AdmittingConfig = {
		...TEST_DIALECTE_CONFIG,
		definition,
		...(holders === undefined ? {} : { wildcardHolders: holders }),
	}
	return config
}
