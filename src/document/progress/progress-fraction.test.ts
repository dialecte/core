import { createProgressReporter } from './create-progress-reporter'

import { describe, expect, it } from 'vitest'

import type { ProgressReporter } from './progress.types'
import type { DocumentState } from '@/document/types'

const RUN_FAILURE = 'run refused'

function freshState(): DocumentState {
	return { loading: false, error: null, progress: null, history: [], lastUpdate: null }
}

/** A reporter over a fresh state, and every fraction it showed, one entry per event (`null` when cleared). */
function recordFractions(): {
	state: DocumentState
	reporter: ProgressReporter
	fractions: (number | null)[]
} {
	const state = freshState()
	const fractions: (number | null)[] = []
	const reporter = createProgressReporter(state, function recordFraction() {
		fractions.push(state.progress ? state.progress.fraction : null)
	})
	return { state, reporter, fractions }
}

/** `count` calls of `nextStep()` on the innermost plan. */
function stepTimes(params: { reporter: ProgressReporter; count: number }): void {
	const { reporter, count } = params
	for (let index = 0; index < count; index++) reporter.nextStep()
}

/** The first pair of consecutive shown fractions where the later one is lower, or `null` when none goes down. */
function firstDrop(params: { fractions: readonly (number | null)[] }): [number, number] | null {
	const shown = params.fractions.filter((fraction): fraction is number => fraction !== null)
	for (let index = 1; index < shown.length; index++) {
		if (shown[index] < shown[index - 1]) return [shown[index - 1], shown[index]]
	}
	return null
}

describe('DocumentProgress.fraction - nested plans', () => {
	it('a 2-step body holding a 20-step phase plan holding a 10-step op plan -> the whole stack is projected and never goes down', async () => {
		const { state, reporter, fractions } = recordFractions()

		reporter.plan({ steps: 2, label: 'Body' })
		reporter.nextStep()
		let atOpStep5: number | undefined
		await reporter.runInPlan({
			plan: { steps: 20, label: 'Phases' },
			run: async () => {
				stepTimes({ reporter, count: 4 }) // phase step 3 open
				await reporter.runInPlan({
					plan: { steps: 10, label: 'Op' },
					run: async () => {
						stepTimes({ reporter, count: 6 }) // op step 5 open
						atOpStep5 = state.progress?.fraction
						stepTimes({ reporter, count: 4 })
					},
				})
				stepTimes({ reporter, count: 16 })
			},
		})
		reporter.nextStep('Saving')
		const atBodyStep2 = state.progress?.fraction
		reporter.endPlan()

		expect(atOpStep5).toBeCloseTo((0 + (3 + 5 / 10) / 20) / 2, 10)
		expect(atBodyStep2).toBe(0.5)
		expect(firstDrop({ fractions })).toBeNull()
		expect(fractions.at(-1)).toBeNull()
	})

	it('two plans one after the other in one step, then a third that throws -> the second starts under the first mark, the throw falls back to it', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 1 })
		reporter.nextStep()

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => stepTimes({ reporter, count: 9 }), // 8 of 10 done
		})
		const afterFirst = state.progress?.fraction
		let secondEarly: number | undefined
		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => {
				stepTimes({ reporter, count: 3 }) // 2 of 10, under the first's 0.8
				secondEarly = state.progress?.fraction
				stepTimes({ reporter, count: 7 }) // 9 of 10
			},
		})
		const afterSecond = state.progress?.fraction
		let thirdHigh: number | undefined
		await reporter
			.runInPlan({
				plan: { steps: 100 },
				run: async () => {
					stepTimes({ reporter, count: 96 }) // 95 of 100
					thirdHigh = state.progress?.fraction
					throw new Error(RUN_FAILURE)
				},
			})
			.catch(() => undefined)

		expect(afterFirst).toBeCloseTo(0.8, 10)
		expect(secondEarly).toBeCloseTo(0.8, 10)
		expect(afterSecond).toBeCloseTo(0.9, 10)
		expect(thirdHigh).toBeCloseTo(0.95, 10)
		expect(state.progress?.fraction).toBeCloseTo(0.9, 10)
	})

	it('runInPlan that throws, caught by the body -> the bar is back to what it showed before the run', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 4, label: 'Body' })
		stepTimes({ reporter, count: 2 })
		const before = state.progress && { ...state.progress }

		await reporter
			.runInPlan({
				plan: { steps: 10, label: 'Op' },
				run: async () => {
					stepTimes({ reporter, count: 6 })
					throw new Error(RUN_FAILURE)
				},
			})
			.catch(() => undefined)

		expect(before?.fraction).toBe(0.25)
		expect(state.progress).toEqual(before)
	})

	it('a successful run that closes steps -> the fraction at its cut is its mark, then climbs on the next step', async () => {
		const { state, reporter, fractions } = recordFractions()
		reporter.plan({ steps: 4 })
		reporter.nextStep()

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => stepTimes({ reporter, count: 6 }), // 5 of 10
		})
		const afterCut = state.progress?.fraction
		reporter.nextStep()

		expect(afterCut).toBeCloseTo(0.5 / 4, 10)
		expect(state.progress?.fraction).toBe(0.25)
		expect(firstDrop({ fractions })).toBeNull()
	})

	it('a plan run before the first nextStep -> its share stays when that step opens', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 2 })

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => stepTimes({ reporter, count: 5 }), // 4 of 10
		})
		reporter.nextStep() // opens step 0, closes nothing
		const atFirstStep = state.progress?.fraction
		reporter.nextStep()

		expect(atFirstStep).toBeCloseTo(0.2, 10)
		expect(state.progress?.fraction).toBe(0.5)
	})
})

describe('DocumentProgress.fraction - unbalanced plans', () => {
	it('a run that leaves a nested frame open -> its whole subtree is its mark at the cut', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 2 })
		reporter.nextStep()

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => {
				stepTimes({ reporter, count: 3 }) // 2 of 10
				reporter.plan({ steps: 4 })
				stepTimes({ reporter, count: 3 }) // 2 of 4, left open
			},
		})

		expect(state.progress?.step).toBeNull()
		expect(state.progress?.fraction).toBeCloseTo((2 + 2 / 4) / 10 / 2, 10)
	})

	it('a run whose body ends its own frame, then one that ends the main too -> no mark written past the stack, no throw', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 2 })
		reporter.nextStep()

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => {
				stepTimes({ reporter, count: 3 }) // 2 of 10
				reporter.endPlan() // its own frame: the body records 0.2
			},
		})
		const afterOwnEnd = state.progress?.fraction
		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => {
				reporter.endPlan()
				reporter.endPlan() // the main too
			},
		})

		expect(afterOwnEnd).toBeCloseTo(0.1, 10)
		expect(state.progress).toBeNull()
	})
})

describe('DocumentProgress.fraction - bounds', () => {
	it.each([
		{ name: '0 steps', steps: 0 },
		{ name: 'NaN steps', steps: Number.NaN },
		{ name: 'negative steps', steps: -3 },
	])('a main plan of $name -> fraction 0', ({ steps }) => {
		const { state, reporter } = recordFractions()

		reporter.plan({ steps })
		reporter.nextStep()
		reporter.nextStep()

		expect(state.progress?.fraction).toBe(0)
	})

	it('a nested plan of NaN steps -> the parent share is not NaN', () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 2 })
		reporter.nextStep()
		reporter.nextStep() // 1 of 2

		reporter.plan({ steps: Number.NaN })
		reporter.nextStep()

		expect(state.progress?.fraction).toBe(0.5)
	})

	it('stepping past the total -> fraction 1, never above', () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 2 })

		stepTimes({ reporter, count: 5 })

		expect(state.progress?.fraction).toBe(1)
	})
})

describe('PlanInput.weights', () => {
	it('a plan weighted 1, 17, 1, 1 whose heavy step holds a 10-step op plan -> the op fills the heavy step', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 4, weights: [1, 17, 1, 1] })
		stepTimes({ reporter, count: 2 }) // step 1 (the heavy one) open
		let atOpStep5: number | undefined

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => {
				stepTimes({ reporter, count: 6 }) // 5 of 10
				atOpStep5 = state.progress?.fraction
			},
		})
		reporter.nextStep()

		expect(atOpStep5).toBeCloseTo((1 + 17 * 0.5) / 20, 10)
		expect(state.progress?.fraction).toBeCloseTo(18 / 20, 10)
	})

	it('a plan nested in a weight-0 step -> the fraction does not move', async () => {
		const { state, reporter } = recordFractions()
		reporter.plan({ steps: 3, weights: [1, 0, 1] })
		stepTimes({ reporter, count: 2 }) // step 1 (weight 0) open
		const before = state.progress?.fraction

		await reporter.runInPlan({
			plan: { steps: 10 },
			run: async () => stepTimes({ reporter, count: 8 }),
		})

		expect(before).toBe(0.5)
		expect(state.progress?.fraction).toBe(0.5)
	})

	it.each([
		{ name: 'fewer weights than steps', weights: [1, 2] },
		{ name: 'a negative weight', weights: [1, -1, 1] },
		{ name: 'a NaN weight', weights: [1, Number.NaN, 1] },
		{ name: 'an infinite weight', weights: [1, Number.POSITIVE_INFINITY, 1] },
		{ name: 'weights summing to 0', weights: [0, 0, 0] },
		{ name: 'finite weights whose sum overflows', weights: [1e308, 1e308, 1] },
	])('$name -> plan() throws and pushes nothing', ({ weights }) => {
		const { state, reporter } = recordFractions()

		expect(() => reporter.plan({ steps: 3, weights })).toThrow(/weights/)
		expect(state.progress).toBeNull()
	})
})

/** A deterministic pseudo-random sequence (LCG), so a failing sequence replays. */
function seededRandom(params: { seed: number }): () => number {
	let value = params.seed
	return function next(): number {
		value = (value * 1_103_515_245 + 12_345) % 2_147_483_648
		return value / 2_147_483_648
	}
}

describe('DocumentProgress.fraction - random sequences', () => {
	it.each([1, 7, 42, 2026, 31_337])(
		'seed %i: plan, nextStep, endPlan and runInPlan calls -> in 0..1, never NaN, non-decreasing except at a throw cut',
		async (seed) => {
			const random = seededRandom({ seed })
			const state = freshState()
			const shown: { fraction: number | null; throwCut: boolean }[] = []
			let throwing = false
			const reporter = createProgressReporter(state, function recordFraction() {
				shown.push({
					fraction: state.progress ? state.progress.fraction : null,
					throwCut: throwing,
				})
			})

			async function runOps(params: { depth: number; floor: number }): Promise<void> {
				const { floor } = params
				let depth = params.depth
				const count = 1 + Math.floor(random() * 6)
				for (let index = 0; index < count; index++) {
					const pick = random()
					if (pick < 0.45) {
						reporter.nextStep()
					} else if (pick < 0.6 && depth < 4) {
						const steps = Math.floor(random() * 5)
						const weighted = steps > 0 && random() < 0.4
						reporter.plan({
							steps,
							weights: weighted
								? Array.from({ length: steps }, (_, step) =>
										step === 0 ? 1 : Math.floor(random() * 4),
									)
								: undefined,
						})
						depth++
					} else if (pick < 0.7) {
						// never below the frames the enclosing run opened
						if (depth > floor) {
							reporter.endPlan()
							depth--
						}
					} else if (depth < 4) {
						const fails = random() < 0.3
						await reporter
							.runInPlan({
								plan: { steps: 1 + Math.floor(random() * 6) },
								run: async () => {
									await runOps({ depth: depth + 1, floor: depth + 1 })
									if (fails) {
										throwing = true
										throw new Error(RUN_FAILURE)
									}
								},
							})
							.catch(() => undefined)
						throwing = false
					}
				}
			}

			for (let round = 0; round < 40; round++) {
				reporter.plan({ steps: 1 + Math.floor(random() * 8) })
				await runOps({ depth: 1, floor: 1 })
				reporter.forceClear()
			}

			let previous: number | null = null
			const problems: string[] = []
			shown.forEach(({ fraction, throwCut }, index) => {
				if (fraction === null) {
					previous = null
					return
				}
				if (
					typeof fraction !== 'number' ||
					Number.isNaN(fraction) ||
					fraction < 0 ||
					fraction > 1
				) {
					problems.push(`#${index}: ${fraction} out of 0..1`)
				}
				if (previous !== null && !throwCut && fraction < previous - 1e-12) {
					problems.push(`#${index}: ${previous} -> ${fraction}`)
				}
				previous = fraction
			})
			expect(shown.length).toBeGreaterThan(100)
			expect(problems).toEqual([])
		},
	)
})
