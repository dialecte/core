import { mergeModules } from './merge-modules'
import { modulesKeyed, QUERY_ONLY_MODULE, thrownBy } from './reserved-keys.test-modules.constants'

import { describe, expect, it } from 'vitest'

import { toDialecteError } from '@/errors'

// `mergeModules` is the one chokepoint of creation and `extend`: it refuses a reserved key before any merge.
describe('mergeModules', () => {
	it('a module keyed any at project creation → EXTENSION_NAME_RESERVED', () => {
		const thrown = thrownBy(() => mergeModules({ custom: modulesKeyed('any') }))

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})

	it('a module with only a query group keyed addChild (a Transaction verb) → EXTENSION_NAME_RESERVED', () => {
		const thrown = thrownBy(() => mergeModules({ custom: { addChild: QUERY_ONLY_MODULE } }))

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})
})
