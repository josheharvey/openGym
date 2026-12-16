# Cardiovascular strain foundation

This is the first data layer for cardiovascular strain. It deliberately does not replace the
existing muscle-fatigue model and does not attempt to reproduce WHOOP's proprietary score.

## Inputs and zone definitions

- Heart-rate samples come through the existing Health Connect / Apple Health `readHeartRate`
  integration. The existing **Read heart rate** permission switch remains the user's opt-in.
- Age is derived from the profile's birth year, using the same 10-100 age bounds as the Watch.
- Maximum heart rate uses Tanaka: `208 - 0.7 × age`, matching WatchCore and Wear OS.
- Five display zones match the Watch: below 60%, 60-70%, 70-80%, 80-90%, and 90%+ of max HR.
- A sample contributes until the next sample, capped at 30 seconds. Long gaps are not treated as
  continuous measured effort. Only samples between the workout's start and end are used.

## Weighted load

The load is an explainable weighted-zone-minute total, not a proprietary readiness or strain score.
The Watch's first display zone includes very low readings during rests, so load splits that zone at
50% of max HR:

| Heart-rate band | Weight per minute |
| --- | ---: |
| Below 50% | 0 |
| 50-60% | 1 |
| 60-70% | 2 |
| 70-80% | 3 |
| 80-90% | 4 |
| 90%+ | 5 |

`loadPoints = Σ (seconds in band ÷ 60 × band weight)`.

## Persistence and privacy

The aggregate is stored at `workout.hr.zones`: version, method, source, max HR, sample count,
coverage, five display-zone durations, six load-band durations, and load points. Raw HR samples are
not copied into the workout. If a workout already has Watch-measured average/max HR or per-set HR,
those readings are preserved; this layer only adds the zone aggregate.

For an Apple Watch workout that already has `hr.src === 'watch'`, the existing health-read pass now
still reads samples when zone metrics are missing and a valid birth year is available. It does not
replace the Watch's own session or set readings. If the user has not enabled **Read heart rate**, or
has not supplied a valid birth year, the workout remains without a calculated cardio load.

The existing read pass still examines only workouts completed in the last 24 hours. This first
layer does not backfill earlier weeks or attach heart-rate samples to imported external activities,
so historical trends will fill forward as new workouts are recorded. A separate, deliberate history
and activity pass can be added later without changing this workout-level data contract.

`cardioLoadByDay()` provides the daily aggregation for the next dashboard layer. This patch does not
yet add a dashboard, combined strain score, readiness score, or changes to muscle fatigue.
