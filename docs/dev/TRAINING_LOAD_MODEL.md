# Parallel training-load model

Phase 2 joins the cardiovascular strain foundation to the existing muscular recovery engine as
parallel domains. It intentionally does not add their values together or invent a single combined
score.

## Cardiovascular domain

- Reads the versioned `workout.hr.zones` aggregate produced by the Phase 1 heart-rate pipeline.
- Reports weighted-zone load points, measured workout count, sample coverage and five zone durations.
- Missing HR-zone data is represented as `null` load, not zero load. A zero score is reserved for a
  workout with valid measurements that genuinely accrued no weighted points.

## Muscular domain

- Reuses the existing recovery engine's session stimulus calculation: exercise muscle weights,
  completed sets, RIR/RPE quality weighting, 90-day capacity anchors, drop sets, warm-up rules and
  cardio-row duration scaling.
- Reports effective-set equivalents separately for each muscle. It does not sum all muscle groups
  into a headline number because a compound set legitimately contributes to multiple muscles.
- Outside activities use the same per-muscle hard-set equivalents already passed to `fatigueOf()`.
- The existing current fatigue and retained-strength maps are returned unchanged as recovery outputs.

## Time windows

The daily history covers the latest 28 local calendar days. Seven-day and 28-day summaries aggregate
each domain independently. The muscular calculation keeps 90 days of preceding workout history for
RIR anchors, plus a small date-boundary margin, so the recent session scores match the established
recovery model. The existing `fatigueOf()` function continues to own its 30-day stimulus scan and
120-day information pool.

## Contract

`trainingLoadOf(workouts, now, opts)` returns:

- `byDay[YYYY-MM-DD].cardiovascular`: load points, valid-HR workout count, coverage and zone seconds.
- `byDay[YYYY-MM-DD].muscular`: effective sets per muscle, lifting-workout count and activity count.
- `windows['7d']` and `windows['28d']`: the same independent aggregates over calendar windows.
- `recovery.muscleFatigue` and `recovery.muscleStrength`: the existing per-muscle recovery outputs.

A workout can contribute to both domains. For example, a run can produce cardiovascular load from
its measured HR zones and local muscular load for its working muscles. Those measurements retain
their own units and meanings throughout.
