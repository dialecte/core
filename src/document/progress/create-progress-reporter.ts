import type { DocumentProgress, PlanFrame, PlanInput, ProgressReporter } from './progress.types'
import type { DocumentState } from '@/document/types'

/**
 * Real reporter — sole writer of `DocumentState.progress`. Transaction owns one
 * instance per transaction; extensions reach it via `tx.progress`.
 *
 * Model: a STACK of plans. `plan()` pushes a frame (child of the current innermost,
 * or the main when the stack is empty); `nextStep()` advances the innermost frame
 * (close-previous — `current` = COMPLETED steps); `endPlan()` pops; `runInPlan()` pushes a frame, runs its
 * body and cuts the stack back to the depth before it, on success and on a throw. `DocumentState.progress` is
 * projected from the stack: the main (stack[0]) gives `current`/`total`, the deepest frame the `step` sub-bar and the
 * caption, and the whole stack the `fraction`. A nested plan that ends normally leaves its share as its parent's
 * `filled` mark, so the fraction does not fall back when it ends; one cut by a throw leaves nothing.
 *
 * `signalStateChange(terminal)` is fired after every mutation so a subscriber (the
 * owning Document's reactive registry) can react. `terminal` is `true` only for the
 * final frame of an operation (an `endPlan()` or a `runInPlan()` cut that empties the stack, or
 * `forceClear()`), letting the UI flush it synchronously instead of coalescing it away.
 */
// dialecte-allow argument-mutation: the reporter is the sole writer of `DocumentState.progress`, its whole job
export function createProgressReporter(
	state: DocumentState,
	signalStateChange: (terminal: boolean) => void = () => {},
): ProgressReporter {
	const stack: PlanFrame[] = []

	function render(): void {
		state.progress = projectProgress(stack)
	}

	// Cut the stack back to `depth`: a run's frame and any a nested op left open above it, in one event. Nothing to
	// cut, nothing told. `keepShare`: the run ended normally, so its share stays as its parent's mark.
	function cutTo(params: { depth: number; keepShare: boolean }): void {
		const { depth, keepShare } = params
		if (stack.length <= depth) return
		if (keepShare) recordEndedShare({ stack, depth })
		stack.length = depth
		render()
		signalStateChange(depth === 0)
	}

	const reporter: ProgressReporter = {
		plan(plan) {
			stack.push(newFrame({ plan }))
			render()
			signalStateChange(false)
		},

		nextStep(label) {
			const frame = stack.at(-1)
			if (!frame) return
			if (frame.open) {
				frame.current++ // close the previous step
				frame.filled = 0 // what its nested plans filled is counted in `current` now
			}
			frame.open = true
			if (label !== undefined) frame.label = label
			render()
			signalStateChange(false)
		},

		endPlan() {
			if (stack.length === 0) return
			recordEndedShare({ stack, depth: stack.length - 1 })
			stack.pop()
			const terminal = stack.length === 0
			render()
			signalStateChange(terminal)
		},

		async runInPlan<GenericResult>(params: {
			plan: PlanInput
			run: () => Promise<GenericResult>
		}): Promise<GenericResult> {
			const depthBefore = stack.length
			reporter.plan(params.plan)
			let ended = false
			try {
				const result = await params.run()
				ended = true
				return result
			} finally {
				cutTo({ depth: depthBefore, keepShare: ended })
			}
		},

		forceClear() {
			stack.length = 0
			state.progress = null
			signalStateChange(true)
		},
	}

	return reporter
}

/**
 * Project the plan stack onto `DocumentProgress`: the main frame gives `current`/`total`, the deepest the caption and
 * the sub-bar, the whole stack the `fraction`.
 */
function projectProgress(stack: readonly PlanFrame[]): DocumentProgress {
	if (stack.length === 0) return null
	const main = stack[0]
	const deepest = stack[stack.length - 1]
	return {
		current: main.current,
		total: main.total,
		label: deepest.label || main.label,
		step: stack.length > 1 ? { current: deepest.current, total: deepest.total } : null,
		fraction: stackShare({ frames: stack }),
	}
}

/**
 * A plan that ends normally - the frames from `depth` up, popped or cut - leaves its share as the mark of the step its
 * parent runs: the parent's `filled` never goes down until that step closes. Nothing to record when the ended plan was
 * the main, or when the stack is already at or below `depth` (a body that ended its own frame).
 */
function recordEndedShare(params: { stack: PlanFrame[]; depth: number }): void {
	const { stack, depth } = params
	if (depth === 0 || stack.length <= depth) return
	const parent = stack[depth - 1]
	parent.filled = Math.max(parent.filled, stackShare({ frames: stack.slice(depth) }))
}

/** The share (0..1) of a run of nested frames, folded from the deepest up: each fills the step of the one below it. */
function stackShare(params: { frames: readonly PlanFrame[] }): number {
	return params.frames.reduceRight(function foldFrame(childShare, frame) {
		return frameShare({ frame, childShare })
	}, 0)
}

/**
 * One frame's share (0..1): its closed steps plus the step it runs, filled by its nested plan or its mark, whichever is
 * higher, each step weighed by the frame's weights (1 each without). A frame with no positive total (0, negative or
 * NaN steps) reads 0.
 */
function frameShare(params: { frame: PlanFrame; childShare: number }): number {
	const { frame, childShare } = params
	const running = Math.max(frame.filled, childShare)
	if (!frame.weights) {
		if (!(frame.total > 0)) return 0
		return clampShare((Math.min(frame.current, frame.total) + running) / frame.total)
	}
	const { weights } = frame
	let closed = 0
	let whole = 0
	for (let index = 0; index < weights.length; index++) {
		if (index < frame.current) closed += weights[index]
		whole += weights[index]
	}
	const runningWeight = frame.current < weights.length ? weights[frame.current] : 0
	return clampShare((closed + runningWeight * running) / whole)
}

/** A fresh frame for `plan`, its weights checked. */
function newFrame(params: { plan: PlanInput }): PlanFrame {
	const { steps, label, weights } = params.plan
	return {
		current: 0,
		total: steps,
		label: label ?? '',
		open: false,
		filled: 0,
		weights: weights ? checkedWeights({ steps, weights }) : null,
	}
}

/** A share kept in 0..1, NaN read as 0. */
function clampShare(share: number): number {
	if (Number.isNaN(share)) return 0
	return Math.min(1, Math.max(0, share))
}

/** The weights of a plan as given, refused unless one finite weight >= 0 per step, with a finite sum above 0. */
function checkedWeights(params: { steps: number; weights: readonly number[] }): readonly number[] {
	const { steps, weights } = params
	const sum = weights.reduce(function addWeight(total, weight) {
		return total + weight
	}, 0)
	const valid =
		weights.length === steps &&
		weights.every(function isWeight(weight) {
			return Number.isFinite(weight) && weight >= 0
		}) &&
		sum > 0 &&
		Number.isFinite(sum)
	if (!valid) {
		throw new Error(
			`progress plan weights [${weights.join(', ')}] for ${steps} steps: one finite weight >= 0 per step, with a finite sum above 0`,
		)
	}
	return [...weights]
}
