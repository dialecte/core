import {
	DEFAULT_CLASS_NAMES,
	SYMBOL_CALL,
	INSTANCEOF_OPERAND,
	PROTOTYPE_ASSIGNMENT,
	PROTOTYPE_CALL,
	NAMED_IMPORT,
	NAMESPACE_IMPORT,
	REGEX_PRECEDING_CHARACTERS,
} from './assert-single-copy-safe.constants'

import type {
	AssertSingleCopySafeParams,
	CoreImports,
	SingleCopyAllowEntry,
	SingleCopyFinding,
	SingleCopySource,
} from './assert-single-copy-safe.types'

/**
 * Replaces everything a rule must not read with spaces, keeping every newline and offset: comments (a block comment
 * carries its state across lines), string literals, regular expression literals and the text of a template, whose
 * `${}` bodies stay code. With `keepStrings`, string literals and template text are kept (to read import paths).
 */
function blankSource(params: { text: string; keepStrings: boolean }): string {
	const { text, keepStrings } = params
	const output = text.split('')
	const templateDepths: number[] = []
	let braceDepth = 0
	let index = 0
	let previousSignificant = ''

	function blankRange(range: { from: number; to: number }): void {
		for (let position = range.from; position < range.to; position++) {
			if (output[position] !== '\n') output[position] = ' '
		}
	}

	function blankText(range: { from: number; to: number }): void {
		if (!keepStrings) blankRange(range)
	}

	function skipTemplateText(): void {
		const from = index
		while (index < text.length) {
			const character = text[index]
			if (character === '\\') {
				index += 2
				continue
			}
			if (character === '`') {
				blankText({ from, to: index })
				index++
				previousSignificant = '`'
				return
			}
			if (character === '$' && text[index + 1] === '{') {
				blankText({ from, to: index })
				index += 2
				templateDepths.push(braceDepth)
				braceDepth++
				previousSignificant = '{'
				return
			}
			index++
		}
		blankText({ from, to: text.length })
	}

	while (index < text.length) {
		const character = text[index]
		const next = text[index + 1]
		if (character === '/' && next === '/') {
			const from = index
			while (index < text.length && text[index] !== '\n') index++
			blankRange({ from, to: index })
			continue
		}
		if (character === '/' && next === '*') {
			const from = index
			const close = text.indexOf('*/', index + 2)
			index = close === -1 ? text.length : close + 2
			blankRange({ from, to: index })
			continue
		}
		if (character === '"' || character === "'") {
			const from = index + 1
			index++
			while (index < text.length && text[index] !== character && text[index] !== '\n') {
				index += text[index] === '\\' ? 2 : 1
			}
			blankText({ from, to: Math.min(index, text.length) })
			if (text[index] === character) index++
			previousSignificant = character
			continue
		}
		if (character === '`') {
			index++
			skipTemplateText()
			continue
		}
		if (character === '/' && isRegexStart({ previous: previousSignificant })) {
			const from = index + 1
			index++
			let inClass = false
			while (index < text.length && text[index] !== '\n') {
				const current = text[index]
				if (current === '\\') {
					index += 2
					continue
				}
				if (current === '[') inClass = true
				else if (current === ']') inClass = false
				else if (current === '/' && !inClass) break
				index++
			}
			blankText({ from, to: Math.min(index, text.length) })
			if (text[index] === '/') index++
			previousSignificant = '/'
			continue
		}
		if (character === '{') braceDepth++
		if (character === '}') {
			braceDepth--
			if (templateDepths.length > 0 && templateDepths[templateDepths.length - 1] === braceDepth) {
				templateDepths.pop()
				index++
				skipTemplateText()
				continue
			}
		}
		if (!/\s/.test(character)) previousSignificant = character
		index++
	}
	return output.join('')
}

/** Whether a `/` after this significant character starts a regular expression rather than a division. */
function isRegexStart(params: { previous: string }): boolean {
	return params.previous === '' || REGEX_PRECEDING_CHARACTERS.includes(params.previous)
}

function isCorePath(params: { path: string; coreImports: CoreImports }): boolean {
	const { path, coreImports } = params
	const isPackage = coreImports.packages.some(
		(name) => path === name || path.startsWith(`${name}/`),
	)
	const isRelativeRoot = coreImports.relativeRoots.some((root) => path.startsWith(root))
	return isPackage || isRelativeRoot
}

/** The local names under which a file holds a core class, and its core namespace imports. */
function readCoreImports(params: {
	text: string
	coreImports: CoreImports
	classNames: readonly string[]
}): { locals: Set<string>; namespaces: Set<string> } {
	const { text, coreImports, classNames } = params
	const readable = blankSource({ text, keepStrings: true })
	const locals = new Set<string>()
	const namespaces = new Set<string>()
	for (const match of readable.matchAll(NAMED_IMPORT)) {
		if (!isCorePath({ path: match[3], coreImports })) continue
		for (const specifier of match[1].split(',')) {
			const [imported, local] = specifier
				.trim()
				.replace(/^type\s+/, '')
				.split(/\s+as\s+/)
			if (imported && classNames.includes(imported)) locals.add(local ?? imported)
		}
	}
	for (const match of readable.matchAll(NAMESPACE_IMPORT)) {
		if (isCorePath({ path: match[3], coreImports })) namespaces.add(match[1])
	}
	return { locals, namespaces }
}

function findInSource(params: {
	source: SingleCopySource
	coreImports: CoreImports
	classNames: readonly string[]
}): SingleCopyFinding[] {
	const { source, coreImports, classNames } = params
	const { locals, namespaces } = readCoreImports({ text: source.text, coreImports, classNames })
	const blanked = blankSource({ text: source.text, keepStrings: false }).split('\n')
	const original = source.text.split('\n')
	const findings: SingleCopyFinding[] = []
	blanked.forEach(function scanLine(line, lineIndex) {
		function found(rule: SingleCopyFinding['rule']) {
			findings.push({
				file: source.path,
				line: lineIndex + 1,
				rule,
				text: (original[lineIndex] ?? '').trim(),
			})
		}
		if (SYMBOL_CALL.test(line)) found('symbol')
		for (const match of line.matchAll(INSTANCEOF_OPERAND)) {
			const [, first, second] = match
			const isLocalClass = second === undefined && locals.has(first)
			const isNamespaceClass =
				second !== undefined && namespaces.has(first) && classNames.includes(second)
			if (isLocalClass || isNamespaceClass) found('instanceof')
		}
		if (PROTOTYPE_ASSIGNMENT.test(line) || PROTOTYPE_CALL.test(line)) found('prototype')
	})
	return findings
}

function describeFinding(finding: SingleCopyFinding): string {
	return `${finding.file}:${finding.line} ${finding.rule}: ${finding.text}`
}

function isAllowed(params: { finding: SingleCopyFinding; entry: SingleCopyAllowEntry }): boolean {
	const { finding, entry } = params
	return (
		entry.file === finding.file && entry.rule === finding.rule && finding.text.includes(entry.match)
	)
}

/**
 * Refuses source code a second copy of core would break, naming each file and line: a `Symbol(` call (not
 * `Symbol.for(`), an `instanceof` of a core class the file imports (`classNames`, by name, alias or namespace), and a
 * write to a prototype. Comments, strings and regular expression literals are not read. `allow` accepts a finding by
 * file, rule and a substring of its line, with a reason; an entry with no reason, or matching nothing, is refused.
 *
 * Reads text only: a local barrel that re-exports a core class is not followed (a stated limit), and the sources are
 * given by the caller, so it runs in a browser build too. `coreImports.packages` names the packages (and their
 * subpaths) core is imported from, `relativeRoots` the relative path prefixes that reach core's own code.
 *
 * @intent refuse source code that a second copy of core would break
 */
export function assertSingleCopySafe(params: AssertSingleCopySafeParams): void {
	const { sources, coreImports, allow = [], classNames = DEFAULT_CLASS_NAMES } = params
	const problems: string[] = []
	for (const entry of allow) {
		if (entry.reason.trim() === '') {
			problems.push(`allow entry without a reason: ${entry.file} ${entry.rule} "${entry.match}"`)
		}
	}
	const findings = sources.flatMap((source) => findInSource({ source, coreImports, classNames }))
	const used = new Set<SingleCopyAllowEntry>()
	for (const finding of findings) {
		const entry = allow.find((candidate) => isAllowed({ finding, entry: candidate }))
		if (entry) used.add(entry)
		else problems.push(describeFinding(finding))
	}
	for (const entry of allow) {
		if (!used.has(entry)) {
			problems.push(`allow entry matches nothing: ${entry.file} ${entry.rule} "${entry.match}"`)
		}
	}
	if (problems.length > 0) {
		throw new Error(`single-copy guard refused:\n${problems.map((line) => `  ${line}`).join('\n')}`)
	}
}
