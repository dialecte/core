/** The rule a finding broke. */
export type SingleCopyRule = 'symbol' | 'instanceof' | 'prototype'

/** One source file the guard reads: where it is and what it holds. */
export type SingleCopySource = {
	path: string
	text: string
}

/** Where a file may import core from: the package names (and their subpaths) and the relative roots. */
export type CoreImports = {
	packages: readonly string[]
	relativeRoots: readonly string[]
}

/** A finding the guard accepts: the file, the rule, a substring of the flagged line and why it is safe. */
export type SingleCopyAllowEntry = {
	file: string
	rule: SingleCopyRule
	match: string
	reason: string
}

export type AssertSingleCopySafeParams = {
	sources: readonly SingleCopySource[]
	coreImports: CoreImports
	allow?: readonly SingleCopyAllowEntry[]
	/** The classes whose identity a second copy changes. Default: `Query`, `Transaction`, `Document`, `Project`. */
	classNames?: readonly string[]
}

/** A line the guard refuses. */
export type SingleCopyFinding = {
	file: string
	line: number
	rule: SingleCopyRule
	text: string
}
