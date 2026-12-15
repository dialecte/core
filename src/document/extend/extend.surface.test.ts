import { describe, expect, it } from 'vitest'

import * as helpersEntry from '@/helpers'
import * as indexEntry from '@/index'
import * as sqliteEntry from '@/sqlite'
import * as testEntry from '@/test'
import * as utilsEntry from '@/utils'

// The Document binds the modules of a registry itself: no function binds modules by hand.
describe('the extension binding surface', () => {
	it('the public entries → export no bindExtensions', () => {
		const entries = [indexEntry, testEntry, utilsEntry, helpersEntry, sqliteEntry]
		const exported = entries.flatMap(function namesOf(entry) {
			return Object.keys(entry)
		})

		expect(exported.filter((name) => name === 'bindExtensions')).toEqual([])
	})

	it('the types BoundExtensionMap, OmitFirstArg and BoundGroup → still exported', () => {
		const types: [
			import('@/index').BoundExtensionMap<{}> | undefined,
			import('@/index').OmitFirstArg<(first: string, second: number) => void> | undefined,
			import('@/index').BoundGroup<{}> | undefined,
		] = [undefined, undefined, undefined]

		expect(types).toEqual([undefined, undefined, undefined])
	})
})
