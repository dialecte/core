import { landingTag, readTagFamily } from './tag-family'

import { describe, expect, it } from 'vitest'

import { runTestCases, TEST_DIALECTE_CONFIG } from '@/test'

import type { TagFamilyConfig } from './tag-family.types'
import type { BaseTestCase } from '@/test'

const dialecteConfig = TEST_DIALECTE_CONFIG

type Spec = {
	children: string[]
	parents: string[]
	attributes: string[]
	any?: boolean
}

/** A config of the shape the family reads, from a table of tags: for the cases a generated schema cannot spell. */
function makeConfig(tags: Record<string, Spec>): TagFamilyConfig {
	const entries = Object.entries(tags)
	return {
		children: Object.fromEntries(entries.map(([tag, spec]) => [tag, spec.children])),
		parents: Object.fromEntries(entries.map(([tag, spec]) => [tag, spec.parents])),
		definition: Object.fromEntries(
			entries.map(([tag, spec]) => [
				tag,
				{
					tag,
					namespace: { prefix: '', uri: '' },
					parents: spec.parents,
					attributes: {
						sequence: spec.attributes,
						details: Object.fromEntries(spec.attributes.map((name) => [name, {}])),
					},
					children: { sequence: spec.children, details: {}, ...(spec.any ? { any: true } : {}) },
				},
			]),
		),
	} as TagFamilyConfig
}

// ── The family of the test schema (branch F) ──────────────────────────────────

describe('readTagFamily — test schema', () => {
	it('pairs exactly the twins of branch F: FA, FG with two candidates, FI and FJ with one nested tag', () => {
		expect(readTagFamily({ dialecteConfig })).toEqual({
			FA_1: ['FA_2'],
			FG_1: ['FG_2', 'FH_2'],
			FI_1: ['FI_2'],
			FJ_1: ['FI_2'],
		})
	})

	it('leaves the nested tag of a pair out of the keys', () => {
		expect(readTagFamily({ dialecteConfig })).not.toHaveProperty('FA_2')
	})

	it.each([
		['FB_1', 'attribute names are not a subset'],
		['FC_1', 'the children differ'],
		['FD_1', 'siblings with the same children, no nesting'],
		['FE_1', 'only the nested tag admits a wildcard child'],
		['FZ_1', 'a leaf'],
		['A', 'a tag with no twin'],
	])('%s has no twin: %s', (outerTag) => {
		expect(readTagFamily({ dialecteConfig })).not.toHaveProperty(outerTag)
	})

	it('returns the same map for the same config, and for a fresh literal of its children, parents and definition', () => {
		const { children, parents, definition } = dialecteConfig
		expect(readTagFamily({ dialecteConfig })).toBe(readTagFamily({ dialecteConfig }))
		expect(readTagFamily({ dialecteConfig: { children, parents, definition } })).toBe(
			readTagFamily({ dialecteConfig }),
		)
	})
})

// ── The rule, on configs a schema cannot spell ────────────────────────────────

describe('readTagFamily — the three clauses', () => {
	type TestCase = BaseTestCase & {
		tags: Record<string, Spec>
		expected: Record<string, string[]>
	}

	function pair(overrides: { O?: Partial<Spec>; N?: Partial<Spec> }): Record<string, Spec> {
		return {
			O: { children: ['N', 'L'], parents: [], attributes: ['x'], ...overrides.O },
			N: { children: ['N', 'L'], parents: ['O', 'N'], attributes: ['x', 'y'], ...overrides.N },
			L: { children: [], parents: ['O', 'N'], attributes: [] },
		}
	}

	const testCases: Record<string, TestCase> = {
		'same children, N nested in O and itself, attributes a subset → twins': {
			tags: pair({}),
			expected: { O: ['N'] },
		},
		'same attribute names on both → twins': {
			tags: pair({ N: { attributes: ['x'] } }),
			expected: { O: ['N'] },
		},
		'an attribute of O that N lacks → none': {
			tags: pair({ N: { attributes: ['y'] } }),
			expected: {},
		},
		'one child more on N → none': {
			tags: pair({ N: { children: ['N', 'L', 'M'] } }),
			expected: {},
		},
		'only N admits a wildcard child → none': {
			tags: pair({ N: { any: true } }),
			expected: {},
		},
		'both admit a wildcard child → twins': {
			tags: pair({ O: { any: true }, N: { any: true } }),
			expected: { O: ['N'] },
		},
		'hand-built, inconsistent config: N parents include O but not N → none': {
			tags: pair({ N: { parents: ['O'] } }),
			expected: {},
		},
		'hand-built, inconsistent config: N parents include N but not O → none': {
			tags: pair({ N: { parents: ['N'] } }),
			expected: {},
		},
		'the same children listed in another order → twins': {
			tags: pair({ N: { children: ['L', 'N'] } }),
			expected: { O: ['N'] },
		},
		'same children, neither nested in the other → none': {
			tags: {
				O: { children: ['L'], parents: [], attributes: ['x'] },
				N: { children: ['L'], parents: [], attributes: ['x', 'y'] },
				L: { children: [], parents: ['O', 'N'], attributes: [] },
			},
			expected: {},
		},
	}

	runTestCases.generic(testCases, (testCase) => {
		expect(readTagFamily({ dialecteConfig: makeConfig(testCase.tags) })).toEqual(testCase.expected)
	})
})

// ── Where a tag lands ─────────────────────────────────────────────────────────

describe('landingTag — test schema', () => {
	type TestCase = BaseTestCase & {
		tagName: string
		parentTagName: string
		expected: string | undefined
	}

	const testCases: Record<string, TestCase> = {
		'FA_1 under F, which admits it → FA_1': {
			tagName: 'FA_1',
			parentTagName: 'F',
			expected: 'FA_1',
		},
		'FA_2 under FA_2, which admits it → FA_2': {
			tagName: 'FA_2',
			parentTagName: 'FA_2',
			expected: 'FA_2',
		},
		'FA_1 under FA_1, which admits its twin → FA_2': {
			tagName: 'FA_1',
			parentTagName: 'FA_1',
			expected: 'FA_2',
		},
		'FA_1 under FA_2, which admits its twin → FA_2': {
			tagName: 'FA_1',
			parentTagName: 'FA_2',
			expected: 'FA_2',
		},
		'FA_2 under F, which admits its outer tag → FA_1': {
			tagName: 'FA_2',
			parentTagName: 'F',
			expected: 'FA_1',
		},
		'FG_1 under FG_1, which admits two candidates → undefined': {
			tagName: 'FG_1',
			parentTagName: 'FG_1',
			expected: undefined,
		},
		'FI_2 under F, which admits two outer tags → undefined': {
			tagName: 'FI_2',
			parentTagName: 'F',
			expected: undefined,
		},
		'FI_1 under FI_1, which admits its single twin → FI_2': {
			tagName: 'FI_1',
			parentTagName: 'FI_1',
			expected: 'FI_2',
		},
		'FB_1 under FB_1, not a twin pair → undefined': {
			tagName: 'FB_1',
			parentTagName: 'FB_1',
			expected: undefined,
		},
		'FA_1 under FB_1, which admits neither it nor its twin → undefined': {
			tagName: 'FA_1',
			parentTagName: 'FB_1',
			expected: undefined,
		},
		'FD_2 under FD_1, siblings → undefined': {
			tagName: 'FD_2',
			parentTagName: 'FD_1',
			expected: undefined,
		},
		'FA_1 under an unknown parent → undefined': {
			tagName: 'FA_1',
			parentTagName: 'Nope',
			expected: undefined,
		},
		'an unknown tag under F → undefined': {
			tagName: 'Nope',
			parentTagName: 'F',
			expected: undefined,
		},
	}

	runTestCases.generic(testCases, (testCase) => {
		expect(
			landingTag({
				dialecteConfig,
				tagName: testCase.tagName,
				parentTagName: testCase.parentTagName,
			}),
		).toBe(testCase.expected)
	})
})

describe('landingTag — hand-built configs', () => {
	const leaf: Spec = { children: [], parents: ['O', 'O1', 'O2', 'N', 'N1', 'N2'], attributes: [] }

	it('a parent that admits only one of two twins gives that one', () => {
		const dialecteConfig = makeConfig({
			O: { children: ['N1', 'N2', 'L'], parents: [], attributes: ['x'] },
			N1: { children: ['N1', 'N2', 'L'], parents: ['O', 'N1', 'N2'], attributes: ['x', 'y1'] },
			N2: { children: ['N1', 'N2', 'L'], parents: ['O', 'N1', 'N2'], attributes: ['x', 'y2'] },
			L: leaf,
			P: { children: ['N1', 'L'], parents: [], attributes: [] },
		})
		expect(landingTag({ dialecteConfig, tagName: 'O', parentTagName: 'P' })).toBe('N1')
	})

	it('a parent that admits only one of two outer tags gives that one', () => {
		const dialecteConfig = makeConfig({
			O1: { children: ['N', 'L'], parents: ['P'], attributes: ['x'] },
			O2: { children: ['N', 'L'], parents: [], attributes: ['z'] },
			N: { children: ['N', 'L'], parents: ['O1', 'O2', 'N'], attributes: ['x', 'z', 'y'] },
			L: leaf,
			P: { children: ['O1', 'L'], parents: [], attributes: [] },
		})
		expect(landingTag({ dialecteConfig, tagName: 'N', parentTagName: 'P' })).toBe('O1')
	})

	it('a parent that admits the tag and its twin gives the tag', () => {
		const dialecteConfig = makeConfig({
			O: { children: ['N', 'L'], parents: ['P'], attributes: ['x'] },
			N: { children: ['N', 'L'], parents: ['O', 'N', 'P'], attributes: ['x', 'y'] },
			L: leaf,
			P: { children: ['O', 'N'], parents: [], attributes: [] },
		})
		expect(landingTag({ dialecteConfig, tagName: 'O', parentTagName: 'P' })).toBe('O')
	})

	it('two mutual twins give the one the parent admits: the same twin read from both sides counts once', () => {
		const dialecteConfig = makeConfig({
			A: { children: ['A', 'B', 'L'], parents: ['A', 'B'], attributes: ['x'] },
			B: { children: ['A', 'B', 'L'], parents: ['A', 'B', 'P'], attributes: ['x'] },
			L: leaf,
			P: { children: ['B', 'L'], parents: [], attributes: [] },
		})
		expect(landingTag({ dialecteConfig, tagName: 'A', parentTagName: 'P' })).toBe('B')
	})

	describe('a parent with a wildcard', () => {
		const dialecteConfig = makeConfig({
			O: { children: ['N', 'L'], parents: ['P'], attributes: ['x'] },
			N: { children: ['N', 'L'], parents: ['O', 'N'], attributes: ['x', 'y'] },
			L: leaf,
			P: { children: ['O'], parents: [], attributes: [], any: true },
		})

		it('gives undefined for a tag the wildcard alone admits: admits means a declared child', () => {
			expect(landingTag({ dialecteConfig, tagName: 'L', parentTagName: 'P' })).toBeUndefined()
		})

		it('gives the declared outer tag of a twin: the declared child wins over the wildcard', () => {
			expect(landingTag({ dialecteConfig, tagName: 'N', parentTagName: 'P' })).toBe('O')
		})
	})
})
