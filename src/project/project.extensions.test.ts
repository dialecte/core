import { Project } from './project'

import { describe, expect, it } from 'vitest'

import { modulesKeyed, thrownBy } from '@/document/extend/reserved-keys.test-modules.constants'
import { toDialecteError } from '@/errors'
import { TEST_DIALECTE_CONFIG } from '@/test'

import type { AnyDialecteConfig } from '@/types'

// A Project merges its extension modules when it is made: a module key naming a query or transaction member is refused there.
describe('a Project made with extension modules', () => {
	it('a Project made with a custom module keyed validate → the construction refuses EXTENSION_NAME_RESERVED', () => {
		const thrown = thrownBy(function makeProject() {
			return new Project({
				configs: { default: TEST_DIALECTE_CONFIG as AnyDialecteConfig },
				storage: { type: 'inMemory' },
				extensions: { custom: modulesKeyed('validate') },
			})
		})

		expect(toDialecteError(thrown)?.key).toBe('EXTENSION_NAME_RESERVED')
	})
})
