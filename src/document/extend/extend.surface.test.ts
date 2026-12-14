import { describe, expect, it } from 'vitest'

describe('the extension binding surface', () => {
	it('the types BoundExtensionMap, OmitFirstArg and BoundGroup → still exported', () => {
		const types: [
			import('@/index').BoundExtensionMap<{}> | undefined,
			import('@/index').OmitFirstArg<(first: string, second: number) => void> | undefined,
			import('@/index').BoundGroup<{}> | undefined,
		] = [undefined, undefined, undefined]

		expect(types).toEqual([undefined, undefined, undefined])
	})
})
