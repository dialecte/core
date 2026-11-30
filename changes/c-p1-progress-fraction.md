### Added

- `DocumentProgress.fraction`: the share of the whole plan stack done, 0..1, so one bar shows every nested plan (a body plan, a weighted phase plan inside it, the op plans inside a phase, the commit). Each nested plan fills the step of its parent it runs in. The fraction never goes down while plans step and end normally; a plan cut by a throw gives its share back. `fraction` is required: code that builds `DocumentProgress` values itself (test fakes) must add it.
- `PlanInput.weights`: one weight per step (each finite and not negative, with a finite sum above 0), the share of the plan's `fraction` a step fills; without it every step weighs 1. `plan()` throws on weights that break this rule.

### Changed

- The storage kinds version 19 shape also records `PlanInput.weights` (one storage kinds change for this release).
