import { makeDocument } from '../../contract/store-contract.fixtures'
import { clientOf, openMessage, removePoolDirectory, startEngineWorker } from './runtime.fixtures'
import { ENGINE_WORKER_CASE_TIMEOUT_MS } from './runtime.fixtures.constants'

import { afterEach, vi } from 'vitest'

export function installWorkerTestHooks() {
	const cleanups: (() => Promise<void> | void)[] = []
	vi.setConfig({ testTimeout: ENGINE_WORKER_CASE_TIMEOUT_MS })
	afterEach(async function cleanUpEngineWorkerTest() {
		for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
	})

	function registerCleanup(cleanup: () => Promise<void> | void): void {
		cleanups.push(cleanup)
	}

	function engineWorker(params: {
		project: string
		url?: string
	}): ReturnType<typeof startEngineWorker> {
		const started = startEngineWorker({ url: params.url })
		registerCleanup(started.end)
		registerCleanup(() => removePoolDirectory({ project: params.project }))
		return started
	}

	async function closedPoolWithDocument(params: { project: string }): Promise<void> {
		const { control, end } = engineWorker({ project: params.project })
		await control.request({ message: openMessage(params), expect: 'opened' })
		const engine = await clientOf({ control, clientId: 'writer' })
		await engine.registerDocument(makeDocument())
		await control.request({ message: { type: 'close' }, expect: 'closed' })
		end()
	}

	return { cleanups, registerCleanup, engineWorker, closedPoolWithDocument }
}
