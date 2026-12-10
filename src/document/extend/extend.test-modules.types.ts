import type { AnyRawRecord } from '@/types'

/** What a verb of the extend modules is given to name an element. */
export type ElementRef = { tagName: string; id: string }

/** The query a verb of the extend modules receives: the one core read it calls. */
export type ModuleQuery = {
	getRecordsByTagName: (tagName: string) => Promise<AnyRawRecord[]>
}

/** The transaction a verb of the extend modules receives: the one core write it calls. */
export type ModuleTransaction = {
	addChild: (
		ref: ElementRef,
		child: { tagName: string; attributes: Record<string, string> },
	) => Promise<unknown>
}

/** The groups a view's `query.<module>` and `tx.<module>` hold for the `counting` module. */
export type CountingGroups = {
	countChildren: () => Promise<number>
	addChild: (params: { ref: ElementRef; value: string }) => Promise<unknown>
}

/** A view's query side for the `counting` and `second` modules, as a test reads it. */
export type CountingQuery = {
	counting?: Pick<CountingGroups, 'countChildren'>
	second?: { noop: () => Promise<void> }
	probe?: { readTwice?: unknown; countChildren?: () => Promise<number> }
}

/** A transaction (or prepared transaction) of a view, as a test reads it. */
export type CountingTransaction = {
	counting?: CountingGroups
}
