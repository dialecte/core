import { formValueTarget } from './form-value'

import { describe, expect, it } from 'vitest'

import { TEST_DIALECTE_CONFIG } from '@/test'
import { twinConfig } from '@/utils/resolve-definition.twin.fixtures'

import type { FormValueParent } from './validate-value.types'

const VENDOR = { prefix: 'v', uri: 'http://vendor.example/elements' }

/** A vendor parent under FE_2's wildcard: `B` (a homonym of B) or `Y` (a tag the definition does not know). */
function vendorParent(params: { tagName: string }): FormValueParent {
	return {
		id: `v-${params.tagName}`,
		tagName: params.tagName,
		namespace: VENDOR,
		attributes: [],
		parent: { id: 'fe2', tagName: 'FE_2' },
	}
}

describe('formValueTarget - a child under a vendor homonym is judged as under an unknown vendor element', () => {
	it('aBB_1 of a BB_1 under v:B → the same target as under v:Y, unjudged as today', () => {
		function targetUnder(tagName: string) {
			return formValueTarget({
				dialecteConfig: TEST_DIALECTE_CONFIG,
				parent: vendorParent({ tagName }),
				tagName: 'BB_1',
				attribute: 'aBB_1',
			})
		}
		expect({ underB: targetUnder('B'), kindUnderY: targetUnder('Y').kind }).toEqual({
			underB: targetUnder('Y'),
			kindUnderY: 'unjudged',
		})
	})
})

describe('formValueTarget - a child declared several ways under a vendor homonym of its parent', () => {
	it('aCCC_1 of an ext Twin under v:P → judged by the global ext declaration, not by P', () => {
		const dialecteConfig = twinConfig()
		const target = formValueTarget({
			dialecteConfig,
			parent: { ...vendorParent({ tagName: 'P' }), parent: { id: 'cc2', tagName: 'CC_2' } },
			tagName: 'Twin',
			namespace: TEST_DIALECTE_CONFIG.namespaces.ext,
			attribute: 'aCCC_1',
		})
		expect(target).toEqual({
			kind: 'datatype',
			type: TEST_DIALECTE_CONFIG.definition.A.attributes.details.aA.type,
		})
	})
})
