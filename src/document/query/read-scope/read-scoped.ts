import type { Query } from '../main'
import type { ReadScope, ReadScoped } from './read-scope.types'
import type { AnyDialecteConfig } from '@/types'

/**
 * A new, empty read scope of a document, dated at its read epoch now.
 *
 * @internal opened by the Document for each scoped query it builds
 */
export function openScope(params: { documentId: string; epochOf: () => number }): ReadScope {
	const { documentId, epochOf } = params
	return {
		documentId,
		epoch: epochOf(),
		version: undefined,
		records: new Map(),
		tagAnswers: new Map(),
		attributeAnswers: new Map(),
		documentAnswer: undefined,
		closed: false,
		epochOf,
	}
}

/**
 * What `run` answers, `close` called once it settled: at once for a plain answer or a throw, when the promise
 * settles for a thenable answer (resolved or rejected).
 *
 * @internal closes a scoped call's read scope
 */
export function closeWhenSettled<GenericResult>(params: {
	run: () => GenericResult
	close: () => void
}): GenericResult {
	const { run, close } = params
	let result: GenericResult
	try {
		result = run()
	} catch (thrown) {
		close()
		throw thrown
	}
	if (!isThenable(result)) {
		close()
		return result
	}
	return result.then(
		function closeOnAnswer(value) {
			close()
			return value
		},
		function closeOnFailure(thrown: unknown) {
			close()
			throw thrown
		},
	) as GenericResult
}

/** Whether `value` is a promise-like answer, settled later. */
function isThenable(value: unknown): value is PromiseLike<unknown> {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as { then?: unknown }).then === 'function'
	)
}

/**
 * The private `readScoped` of `query`, bound to it: runs a call on the query its read scope gives.
 *
 * @internal core's module binder reaches the private member through this function; exported from no entry
 */
export function readScopedOf<GenericConfig extends AnyDialecteConfig>(params: {
	query: Query<GenericConfig>
}): ReadScoped<GenericConfig> {
	const { query } = params
	return query['readScoped'].bind(query) as ReadScoped<GenericConfig>
}
