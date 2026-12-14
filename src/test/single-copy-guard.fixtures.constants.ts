import type { SingleCopyAllowEntry } from './single-copy-guard/assert-single-copy-safe.types'

/** The findings core's own scan accepts, each with the reason it is safe across two copies. */
export const SINGLE_COPY_ALLOW: readonly SingleCopyAllowEntry[] = [
	{
		file: '/src/xml/inspect-xml.ts',
		rule: 'symbol',
		match: 'earlyExit',
		reason:
			'a sentinel thrown and caught inside one call of one function: it never crosses a copy boundary',
	},
	{
		file: '/src/store/sqlite/served/wire/wire-values.ts',
		rule: 'symbol',
		match: 'Symbol(text)',
		reason:
			'a stand-in symbol rebuilt from the wire, with the description it carried: never compared across copies',
	},
]
