import { assertSingleCopySafe } from './assert-single-copy-safe'

import { describe, expect, it } from 'vitest'

import type { SingleCopyAllowEntry } from './assert-single-copy-safe.types'

const CORE_IMPORTS = { packages: ['@dialecte/core'], relativeRoots: [] }

/** The message the guard refuses with for one whole file, or `undefined` when it passes. */
function refusalOf(params: {
	text: string
	allow?: readonly SingleCopyAllowEntry[]
}): string | undefined {
	try {
		assertSingleCopySafe({
			sources: [{ path: 'src/probe.ts', text: params.text }],
			coreImports: CORE_IMPORTS,
			allow: params.allow,
		})
		return undefined
	} catch (thrown) {
		return thrown instanceof Error ? thrown.message : String(thrown)
	}
}

const ALLOW_SYMBOL: SingleCopyAllowEntry = {
	file: 'src/probe.ts',
	rule: 'symbol',
	match: "Symbol('first')",
	reason: 'a sentinel thrown and caught inside one module',
}

describe('assertSingleCopySafe', () => {
	it('a source holding instanceof Transaction imported by name → refused, naming the file and line', () => {
		const text = [
			"import { Transaction } from '@dialecte/core'",
			'',
			'export function isTx(value: unknown) {',
			'\treturn value instanceof Transaction',
			'}',
		].join('\n')
		expect(refusalOf({ text })).toContain('src/probe.ts:4')
	})

	it('a source holding instanceof Transaction imported under an alias (as Tx) → refused', () => {
		const text = [
			"import { Transaction as Tx } from '@dialecte/core'",
			'export const check = (value: unknown) => value instanceof Tx',
		].join('\n')
		expect(refusalOf({ text })).toContain('src/probe.ts:2')
	})

	it('a source holding instanceof Transaction read as C.Transaction from a namespace import → refused', () => {
		const text = [
			"import * as C from '@dialecte/core'",
			'export const check = (value: unknown) => value instanceof C.Transaction',
		].join('\n')
		expect(refusalOf({ text })).toContain('src/probe.ts:2')
	})

	it('an instanceof of a class the file does not import from core → passed', () => {
		const text = [
			"import { Transaction } from './local-transaction'",
			'export const check = (value: unknown) => value instanceof Transaction',
			'export const again = (value: unknown) => value instanceof Map',
		].join('\n')
		expect(refusalOf({ text })).toBeUndefined()
	})

	it('a source holding Symbol( → refused', () => {
		const text = "export const KEY = Symbol('probe')"
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('a source holding Symbol.for( → passed', () => {
		const text = "export const KEY = Symbol.for('probe')"
		expect(refusalOf({ text })).toBeUndefined()
	})

	it('a prototype assignment → refused', () => {
		const text = ['class Probe {}', 'Probe.prototype.extra = function extra() {}'].join('\n')
		expect(refusalOf({ text })).toContain('src/probe.ts:2')
	})

	it('Object.defineProperty on a prototype → refused', () => {
		const text = "Object.defineProperty(Probe.prototype, 'extra', { value: 1 })"
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('Reflect.set on a prototype → refused', () => {
		const text = "Reflect.set(Probe.prototype, 'extra', 1)"
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('Object.setPrototypeOf on a prototype → refused', () => {
		const text = 'Object.setPrototypeOf(Probe.prototype, Other.prototype)'
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('an allow entry with no reason → refused', () => {
		const text = "export const KEY = Symbol('first')"
		const refusal = refusalOf({ text, allow: [{ ...ALLOW_SYMBOL, reason: '  ' }] })
		expect(refusal).toContain('reason')
	})

	it('an allow entry matching nothing → refused', () => {
		const text = 'export const KEY = 1'
		const refusal = refusalOf({ text, allow: [ALLOW_SYMBOL] })
		expect(refusal).toContain("Symbol('first')")
	})

	it('a finding inside a comment or a string literal → not flagged', () => {
		const text = [
			"import { Transaction } from '@dialecte/core'",
			"// Symbol('line comment') and Probe.prototype.x = 1",
			'/**',
			" * A block comment over lines holding Symbol('block') and value instanceof Transaction",
			' */',
			'export const TEXT = "Symbol(\'string\')"',
			"export const TEMPLATE = `Symbol('template') ${1 + 1}`",
			'export const REGEX = /Symbol()probe/',
			"export const KEY = Symbol('code')",
		].join('\n')
		const refusal = refusalOf({ text })
		// only the code line after the comments, strings and the regex is refused: nothing before it is flagged
		expect(refusal).toContain('src/probe.ts:9')
		expect(refusal).not.toMatch(/src\/probe\.ts:[1-8]\b/)
	})

	it('Symbol( as the end of another name or as a member → passed', () => {
		const text = [
			"export const made = createSymbol('probe')",
			"export const member = api.Symbol('probe')",
		].join('\n')
		expect(refusalOf({ text })).toBeUndefined()
	})

	it('a finding with an allow entry (file, rule, match, reason) → passed; a second finding in the same file → refused', () => {
		const first = "export const FIRST = Symbol('first')"
		const second = "export const SECOND = Symbol('second')"
		expect(refusalOf({ text: first, allow: [ALLOW_SYMBOL] })).toBeUndefined()
		const refusal = refusalOf({ text: `${first}\n${second}`, allow: [ALLOW_SYMBOL] })
		expect(refusal).toContain('src/probe.ts:2')
		expect(refusal).not.toContain('src/probe.ts:1')
	})

	it('a Symbol( inside the ${} body of a template → refused', () => {
		const text = "export const LABEL = `value ${Symbol('probe').description}`"
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('instanceof of a class imported from a core subpath → refused', () => {
		const text = [
			"import { Transaction } from '@dialecte/core/test'",
			'export const check = (value: unknown) => value instanceof Transaction',
		].join('\n')
		expect(refusalOf({ text })).toContain('src/probe.ts:2')
	})

	it('classNames given → the default classes are ignored and the named class is refused', () => {
		const text = [
			"import { Transaction, Probe } from '@dialecte/core'",
			'export const first = (value: unknown) => value instanceof Transaction',
			'export const second = (value: unknown) => value instanceof Probe',
		].join('\n')
		const refusal = (() => {
			try {
				assertSingleCopySafe({
					sources: [{ path: 'src/probe.ts', text }],
					coreImports: CORE_IMPORTS,
					classNames: ['Probe'],
				})
				return undefined
			} catch (thrown) {
				return thrown instanceof Error ? thrown.message : String(thrown)
			}
		})()
		expect(refusal).toContain('src/probe.ts:3')
		expect(refusal).not.toContain('src/probe.ts:2')
	})

	it('Object.assign on a prototype → refused', () => {
		const text = 'Object.assign(Probe.prototype, { extra: 1 })'
		expect(refusalOf({ text })).toContain('src/probe.ts:1')
	})

	it('an allow entry of another rule or another file → the finding is still refused', () => {
		const text = "export const FIRST = Symbol('first')"
		expect(refusalOf({ text, allow: [{ ...ALLOW_SYMBOL, rule: 'prototype' }] })).toContain(
			'src/probe.ts:1',
		)
		expect(refusalOf({ text, allow: [{ ...ALLOW_SYMBOL, file: 'src/other.ts' }] })).toContain(
			'src/probe.ts:1',
		)
	})
})
