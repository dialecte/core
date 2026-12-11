import type { AnyRawRecord } from '@/types'

/** A frame's children in written order, with the records already read for them from the first, or the missing one. */
export type FrameChildren =
	| {
			childRefs: AnyRawRecord['children']
			/** The children read while ordering, from the first, `[]` when none were kept */
			chunk: AnyRawRecord[]
			missing?: undefined
	  }
	| { missing: AnyRawRecord['children'][number] }
