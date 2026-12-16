# Training-load dashboard

The Stats overview dashboard presents the Phase 1 and Phase 2 data as two parallel domains.
It does not calculate or display a combined score.

## Cardiovascular

- Daily weighted heart-rate zone points over the selected 7- or 28-calendar-day window.
- Valid-HR workout count and measured sample-coverage minutes.
- Time distribution across the same five heart-rate display zones used by the Watch.
- A day without a valid zone aggregate is labelled as missing HR data, not zero load.

## Muscular

- Effective-set equivalents by muscle group, reusing the existing recovery engine's per-workout
  stimulus calculation and its 90-day RIR anchors.
- Strength workouts and imported sport activities are counted separately.
- The daily breakdown lists the leading muscle contributions for each active day.
- Values are kept per muscle; a compound set can contribute to more than one muscle and is not
  collapsed into a misleading total.

## Performance

The card asks `trainingLoadOf()` to omit its optional recovery maps because the Stats page already
renders the existing muscle fatigue and strength views. This avoids repeating those calculations
while retaining the same muscular-load history and aggregation.
