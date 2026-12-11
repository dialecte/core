import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AdmittingDefinition } from './is-child-admitted.types'
import type { WildcardHolder } from '@/types'

export const DEFAULT_URI = TEST_DIALECTE_CONFIG.namespaces.default.uri
export const EXT_URI = TEST_DIALECTE_CONFIG.namespaces.ext.uri
export const DEV_URI = TEST_DIALECTE_CONFIG.namespaces.dev.uri
export const VENDOR_URI = 'http://vendor.example/elements'

/** A holder of the ext namespace on CC_2 while its bCC_2 is "h", and the same on "k". */
export const HOLDER_H: WildcardHolder = {
	tagName: 'CC_2',
	namespace: TEST_DIALECTE_CONFIG.namespaces.ext,
	when: { attribute: 'bCC_2', value: 'h' },
}
export const HOLDER_K: WildcardHolder = { ...HOLDER_H, when: { attribute: 'bCC_2', value: 'k' } }
/** A holder of the ext namespace on CC_2 while its qualified ext:cCC_2 is "h". */
export const QUALIFIED_HOLDER: WildcardHolder = {
	...HOLDER_H,
	when: { attribute: 'ext:cCC_2', value: 'h' },
}

// CC_2 and FE_2: an ##other wildcard; CC_2 declares CCC_1, CCC_2 and CCC_3 (ext). DDD_2: anyType. A: no wildcard.
// B lists BB_3 (ext); BB_3 lists B only among its parents.
export const WILDCARD_PARENT: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.CC_2
export const OTHER_WILDCARD_PARENT: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.FE_2
export const ANY_TYPE_PARENT: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.DDD_2
export const PLAIN_PARENT: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.A
export const LISTED_PARENT: AdmittingDefinition = TEST_DIALECTE_CONFIG.definition.B

/** An ##other wildcard inside a choice wrapper. */
export const CHOICE_WRAPPED: AdmittingDefinition = {
	children: { sequence: ['CCC_1'], any: true, details: {} },
	contentModel: {
		kind: 'sequence',
		particles: [
			{
				kind: 'choice',
				particles: [
					{ kind: 'element', name: 'CCC_1' },
					{ kind: 'any', notNamespace: ['', DEFAULT_URI], processContents: 'lax' },
				],
			},
		],
	},
}

/** A wildcard admitting the ext namespace only. */
export const EXT_ONLY_PARENT: AdmittingDefinition = {
	children: { sequence: [], any: true, details: {} },
	contentModel: {
		kind: 'sequence',
		particles: [{ kind: 'any', namespace: [EXT_URI], processContents: 'lax' }],
	},
}

/** A wildcard whose namespace list names the parent's own (default) namespace. */
export const OWN_LIST_PARENT: AdmittingDefinition = {
	children: { sequence: [], any: true, details: {} },
	contentModel: {
		kind: 'sequence',
		particles: [{ kind: 'any', namespace: [DEFAULT_URI], processContents: 'lax' }],
	},
}

/** A parent that holds `Twin` in the default namespace only, beside an ##other wildcard. */
export const TWIN_HOLDER: AdmittingDefinition = {
	children: {
		sequence: ['Twin'],
		any: true,
		details: { Twin: { declarations: { [DEFAULT_URI]: ['0'] } } },
	},
	contentModel: {
		kind: 'sequence',
		particles: [
			{ kind: 'element', name: 'Twin', declaration: '0' },
			{ kind: 'any', notNamespace: ['', DEFAULT_URI], processContents: 'lax' },
		],
	},
}
