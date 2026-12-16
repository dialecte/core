import {
	STORE_TEXT_INVALID_XML_CASES,
	STORE_TEXT_KEPT_CASES,
} from './store-contract.text.kept.cases'
import { STORE_TEXT_KEY_CASES } from './store-contract.text.keys.cases'

import type { StoreContractGroups } from './store-contract.types'

export const STORE_TEXT_CONTRACT: StoreContractGroups = {
	'text kept as written': STORE_TEXT_KEPT_CASES,
	'a key that is not well-formed names nothing': STORE_TEXT_KEY_CASES,
	'a character XML does not allow is never imported nor exported': STORE_TEXT_INVALID_XML_CASES,
}
