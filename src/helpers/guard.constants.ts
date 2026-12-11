/** The keys of a raw record, each record type's required keys (no more, no less). */
export const RAW_RECORD_KEYS = [
	'id',
	'tagName',
	'namespace',
	'attributes',
	'children',
	'parent',
	'value',
] as const
export const TRACKED_RECORD_KEYS = [...RAW_RECORD_KEYS, 'status'] as const
export const TREE_RECORD_KEYS = [...TRACKED_RECORD_KEYS, 'tree'] as const
