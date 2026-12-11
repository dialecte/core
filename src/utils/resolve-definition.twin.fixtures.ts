import { DEFAULT_URI, EXT_URI } from './is-child-admitted.fixtures.constants'

import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AnyDialecteConfig, ElementDefinition } from '@/types'

const CCC_1 = TEST_DIALECTE_CONFIG.definition.CCC_1
/** The type of A's `aA` (a pattern): an existing test type, so the two declarations of Twin judge `aCCC_1` apart. */
const OTHER_TYPE = TEST_DIALECTE_CONFIG.definition.A.attributes.details.aA.type

/**
 * The test dialecte with a tag `Twin` declared two ways - locally in the default namespace (a copy of CCC_1) and
 * globally in the ext namespace, whose `aCCC_1` is of another type - and a tag `P`, with no wildcard, that holds Twin
 * in the default namespace only. A Twin under a vendor homonym of P is wildcard content: its own namespace's global
 * declaration applies, not P's.
 */
export function twinConfig(): AnyDialecteConfig {
	const local = { ...CCC_1, tag: 'Twin', namespace: { prefix: '', uri: DEFAULT_URI } }
	const global = {
		...CCC_1,
		tag: 'Twin',
		namespace: { prefix: 'ext', uri: EXT_URI },
		global: true as const,
		attributes: {
			...CCC_1.attributes,
			details: {
				...CCC_1.attributes.details,
				aCCC_1: { ...CCC_1.attributes.details.aCCC_1, type: OTHER_TYPE },
			},
		},
	}
	const twin = { ...local, declarations: { '0': local, '1': global } }
	const holder = {
		...TEST_DIALECTE_CONFIG.definition.CC_1,
		tag: 'P',
		children: {
			sequence: ['Twin'],
			details: { Twin: { declarations: { [DEFAULT_URI]: ['0'] } } },
		},
		contentModel: {
			kind: 'sequence',
			minOccurs: 1,
			maxOccurs: 1,
			particles: [{ kind: 'element', name: 'Twin' }],
		},
	}
	return {
		...TEST_DIALECTE_CONFIG,
		definition: {
			...TEST_DIALECTE_CONFIG.definition,
			Twin: twin as unknown as ElementDefinition,
			P: holder as unknown as ElementDefinition,
		},
	} as unknown as AnyDialecteConfig
}
