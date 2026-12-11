import { mergeModules } from './merge-modules'

import type {
	ExtensionModules,
	ExtensionsRegistry,
	MergeRegistry,
	MergedExtensions,
} from '@/document'

/**
 * The registry of a document with `modules` added: its base registry (read back as modules) merged with them by the
 * rule a project applies at creation, so a same-named method of one module key raises `EXTENSION_METHOD_COLLISION`.
 * Neither argument is changed.
 *
 * @intent add extension modules to a registry that already holds some
 */
export function mergeRegistry<
	GenericBase extends ExtensionsRegistry,
	GenericAdded extends ExtensionModules,
>(params: {
	base: GenericBase | undefined
	modules: GenericAdded
}): MergeRegistry<GenericBase, MergedExtensions<GenericAdded>> {
	const { base, modules } = params
	const baseModules: Record<string, { query?: object; transaction?: object }> = {}

	for (const [key, group] of Object.entries(base?.query ?? {})) {
		baseModules[key] = { ...baseModules[key], query: group }
	}
	for (const [key, group] of Object.entries(base?.transaction ?? {})) {
		baseModules[key] = { ...baseModules[key], transaction: group }
	}

	return mergeModules({
		base: baseModules as ExtensionModules,
		custom: modules,
	}) as unknown as MergeRegistry<GenericBase, MergedExtensions<GenericAdded>>
}
