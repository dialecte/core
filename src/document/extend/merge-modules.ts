import { reservedModuleKeys } from './reserved-keys'

import { mergeExtensions } from '@/helpers'
import { invariant } from '@/utils'

import type { ExtensionModules } from '@/document'

/**
 * Merges base and custom modules like `mergeExtensions`, after refusing a module key that names a Query or
 * Transaction member (`EXTENSION_NAME_RESERVED`).
 *
 * @intent merge extension modules, refusing a key that would overwrite a member
 */
export function mergeModules(params: {
	base?: ExtensionModules
	custom?: ExtensionModules
}): ReturnType<typeof mergeExtensions> {
	const reserved = reservedModuleKeys()
	for (const key of [...Object.keys(params.base ?? {}), ...Object.keys(params.custom ?? {})]) {
		invariant(!reserved.has(key), {
			key: 'EXTENSION_NAME_RESERVED',
			detail: `Module key "${key}" names a Query or Transaction member`,
		})
	}
	return mergeExtensions({ base: params.base, custom: params.custom })
}
