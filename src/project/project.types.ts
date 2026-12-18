import type { StoreVersion } from '@/store'

export type HistoryReadState = {
	issued: number
	applied: number
	version?: StoreVersion
}
