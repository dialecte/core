import type { AnyRawRecord } from '@/types'

/** What a verb of these modules is given to read a record: only the shape the verbs call. */
export type ElementRef = { tagName: string; id: string }

/** The query a verb of these modules receives: the core read it calls, a base group and its own module. */
export type ModuleQuery = {
	getRecord: (ref: ElementRef) => Promise<AnyRawRecord | undefined>
	probe: { readTwice: (ref: ElementRef) => Promise<(AnyRawRecord | undefined)[]> }
	labels: { readTwice: (ref: ElementRef) => Promise<(AnyRawRecord | undefined)[]> }
}

/** A query kept by a verb that then threw, and the read it had started. */
export type KeptQuery = { query: ModuleQuery; started: Promise<AnyRawRecord | undefined> }
