import { SINGLE_COPY_ALLOW } from './single-copy-guard.fixtures.constants'
import { assertSingleCopySafe } from './single-copy-guard/assert-single-copy-safe'
import { SOURCE_SCAN_TIMEOUT_MS } from './test-timing.constants'

import { describe, expect, it } from 'vitest'

// The sources the package builds: the same exclusions as `tsconfig.build.json`.
const SOURCES = import.meta.glob<string>(
	[
		'/src/**/*.ts',
		'!/src/**/*.test.ts',
		'!/src/**/*.script.ts',
		'!/src/**/*.script.*.ts',
		'!/src/**/*.fixtures.ts',
		'!/src/**/*.fixtures.*.ts',
		'!/src/**/*.copies.modules*.ts',
		'!/src/**/*.test-modules.*.ts',
		'!/src/test/**/*.worker.ts',
		'!/src/**/__tests__/**',
		'!/src/test/fixtures/scripts/**',
		'!/src/store/contract/**',
		'!/src/store/sqlite/bench/**',
		'!/src/project/io/bench/**',
		'!/src/validation/conformance/**',
	],
	{ query: '?raw', import: 'default', eager: true },
)

describe('the single-copy guard on core itself', () => {
	it(
		"core's sources → no Symbol(, instanceof of a core class or prototype assignment outside the allow-list",
		() => {
			expect(() =>
				assertSingleCopySafe({
					sources: Object.entries(SOURCES).map(([path, text]) => ({ path, text })),
					// core reaches itself through `@/` and its own relative paths, which no rule reads as an import
					// of core: an `instanceof` of its own class is the check of one copy, not a second copy
					coreImports: { packages: ['@dialecte/core'], relativeRoots: [] },
					allow: SINGLE_COPY_ALLOW,
				}),
			).not.toThrow()
		},
		SOURCE_SCAN_TIMEOUT_MS,
	)
})
