import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'

import { TEST_ENTRY_COMPILE_TIMEOUT_MS } from '@/test/test-timing.constants'

const EXTEND_FOLDER = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const PACKAGE_ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')

/** The modules and aliases every case file types against; they hold no assertion of their own. */
const SHARED_FIXTURES = [
	'extend.types.test-modules.constants.ts',
	'extend.types.test-modules.types.ts',
] as const

/** One fixture file per case: an unmet `expectTypeOf` or an unused `@ts-expect-error` in it is a diagnostic. */
const CASE_FIXTURES = {
	1: 'extend.types.test-modules.case-1.ts',
	2: 'extend.types.test-modules.case-2.ts',
	3: 'extend.types.test-modules.case-3.ts',
	4: 'extend.types.test-modules.case-4.ts',
	5: 'extend.types.test-modules.case-5.ts',
	6: 'extend.types.test-modules.case-6.ts',
} as const

/** The program of the six case fixtures, built at the first case that needs it and read by every case of the file. */
let program: ts.Program | undefined

function compileFixtures(): ts.Program {
	if (program) return program
	const config = ts.readConfigFile(`${PACKAGE_ROOT}/tsconfig.vitest.json`, ts.sys.readFile)
	const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, PACKAGE_ROOT)
	program = ts.createProgram({
		rootNames: Object.values(CASE_FIXTURES).map((file) => `${EXTEND_FOLDER}/${file}`),
		options: { ...parsed.options, noEmit: true, composite: false, incremental: false },
	})
	return program
}

afterAll(function releaseProgram() {
	program = undefined
})

/** The diagnostics of the named fixture files, one readable `file:line TScode message` string each. */
function diagnosticsOf(params: { files: readonly string[] }): string[] {
	const compiled = compileFixtures()
	return params.files.flatMap(function diagnosticsOfFile(file) {
		const source = compiled.getSourceFile(`${EXTEND_FOLDER}/${file}`)
		if (!source) return [`${file}: not part of the program`]
		return [
			...compiled.getSyntacticDiagnostics(source),
			...compiled.getSemanticDiagnostics(source),
		].map(function describeDiagnostic(diagnostic) {
			const line = diagnostic.file
				? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1
				: 0
			const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')
			return `${file}:${line} TS${diagnostic.code} ${message}`
		})
	})
}

describe('local extension typing', () => {
	it(
		"a local verb's query → core verbs, the base group and both local modules typed",
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[1]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'doc.extend(LOCAL_MODULES).query.ports.describeAll → its params and inferred answer, not any',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[2]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a local transaction verb typed ExtendedTransaction → tx sees the query and transaction groups of every module',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[3]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module function typed with the local ExtendedDocument → compiles (self-reference)',
		() => {
			// the shared files are read too: the cycle of the modules and their aliases resolves on this compiler
			expect(diagnosticsOf({ files: [CASE_FIXTURES[4], ...SHARED_FIXTURES] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'extend chained twice → assignable to ExtendedDocument<Config, LocalModules>',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[5]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a wrong argument or an unknown group → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[6]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)
})
