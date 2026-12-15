import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'

import { TEST_ENTRY_COMPILE_TIMEOUT_MS } from '@/test/test-timing.constants'

const EXTEND_FOLDER = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const PACKAGE_ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')

/** One fixture file per case: an unmet `expectTypeOf` or an unused `@ts-expect-error` in it is a diagnostic. */
const CASE_FIXTURES = {
	1: 'extend.collision.types.test-modules.case-1.ts',
	2: 'extend.collision.types.test-modules.case-2.ts',
	3: 'extend.collision.types.test-modules.case-3.ts',
	4: 'extend.collision.types.test-modules.case-4.ts',
	5: 'extend.collision.types.test-modules.case-5.ts',
	6: 'extend.collision.types.test-inline.case-6.ts',
	7: 'extend.collision.types.test-inline.case-7.ts',
	8: 'extend.collision.types.test-modules.case-8.ts',
	9: 'extend.collision.types.test-modules.case-9.ts',
	10: 'extend.collision.types.test-modules.case-10.ts',
	11: 'extend.collision.types.test-modules.case-11.ts',
} as const

/**
 * The two cases that hold on the lot base are written here, as source text laid in the folder under the name above: a
 * fixture file added by this lot does not exist on the base, where they must run.
 */
const INLINE_FIXTURES: Record<string, string> = {
	[CASE_FIXTURES[6]]: `import { LOCAL_MODULES } from './extend.types.test-modules.constants'

import { expectTypeOf } from 'vitest'

import type { HandedDocument } from './extend.types.test-modules.types'

declare const handed: HandedDocument

/** Modules keyed labels and ports are typed as before: no diagnostic, the answer inferred. */
export async function accepted() {
	const doc = handed.extend(LOCAL_MODULES)
	const answer = await doc.query.ports.describeAll({ refs: [] })
	expectTypeOf(answer).toEqualTypeOf<{ lines: string[]; root: string }>()
	expectTypeOf(doc.query.labels.describe).toBeFunction()
}
`,
	[CASE_FIXTURES[7]]: `import type { HandedDocument } from './extend.types.test-modules.types'
import type { ExtensionModule } from '@/document'

declare const handed: HandedDocument
declare const wide: Record<string, ExtensionModule>

/** A module record keyed by a wide string cannot be checked key by key: it is accepted. */
export function accepted() {
	return handed.extend(wide)
}
`,
}

/** The program of the eleven case fixtures, built at the first case that needs it and read by every case of the file. */
let program: ts.Program | undefined

function compileFixtures(): ts.Program {
	if (program) return program
	const config = ts.readConfigFile(`${PACKAGE_ROOT}/tsconfig.vitest.json`, ts.sys.readFile)
	const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, PACKAGE_ROOT)
	const options = { ...parsed.options, noEmit: true, composite: false, incremental: false }
	const host = ts.createCompilerHost(options)
	function inlineText(path: string) {
		return Object.entries(INLINE_FIXTURES).find(
			([file]) => `${EXTEND_FOLDER}/${file}` === path,
		)?.[1]
	}
	const { fileExists, readFile, getSourceFile } = host
	host.fileExists = (path) => inlineText(path) !== undefined || fileExists(path)
	host.readFile = (path) => inlineText(path) ?? readFile(path)
	host.getSourceFile = function sourceOf(path, languageVersion, onError) {
		const text = inlineText(path)
		return text === undefined
			? getSourceFile(path, languageVersion, onError)
			: ts.createSourceFile(path, text, languageVersion)
	}
	program = ts.createProgram({
		rootNames: Object.values(CASE_FIXTURES).map((file) => `${EXTEND_FOLDER}/${file}`),
		options,
		host,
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

describe('a reserved module key at compile time', () => {
	it(
		'a module keyed getRecord handed to extend → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[1]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module keyed kind or any (members that are not verbs) → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[2]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module keyed toString (an Object.prototype name) → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[3]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module with only a query group keyed addChild (a Transaction verb) → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[4]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'extend chained, the second call keyed like a member → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[5]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module keyed labels or ports → typed as before',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[6]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a module record keyed by a wide string → accepted',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[7]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'the refusal names the key → the key is in the error type, beside a labels key that is not refused',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[8]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a project factory given a module keyed like a member → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[9]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'defineDialecte given a module keyed like a member → a type error',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[10]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)

	it(
		'a function generic over its modules, with the recipe parameter → compiles',
		() => {
			expect(diagnosticsOf({ files: [CASE_FIXTURES[11]] })).toEqual([])
		},
		TEST_ENTRY_COMPILE_TIMEOUT_MS,
	)
})
