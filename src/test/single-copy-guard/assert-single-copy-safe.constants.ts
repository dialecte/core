/** The classes whose identity a second copy of core changes. */
export const DEFAULT_CLASS_NAMES = ['Query', 'Transaction', 'Document', 'Project'] as const

export const SYMBOL_CALL = /(?<![.\w$])Symbol\s*\(/
export const INSTANCEOF_OPERAND =
	/\binstanceof\s+([A-Za-z_$][\w$]*)(?:\s*\.\s*([A-Za-z_$][\w$]*))?/g
export const PROTOTYPE_ASSIGNMENT = /\.prototype\b(?:\s*\.\s*[\w$]+|\s*\[[^\]]*\])?\s*=(?!=)/
export const PROTOTYPE_CALL =
	/\b(?:Object\s*\.\s*(?:defineProperty|defineProperties|assign|setPrototypeOf)|Reflect\s*\.\s*(?:set|defineProperty))\s*\(\s*[^,)]*\.prototype\b/
export const NAMED_IMPORT = /\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2/g
export const NAMESPACE_IMPORT =
	/\bimport\s+(?:type\s+)?\*\s*as\s+([A-Za-z_$][\w$]*)\s+from\s*(['"])([^'"]+)\2/g
export const REGEX_PRECEDING_CHARACTERS = '(,=:[!&|?{};+-*%<>~^'
