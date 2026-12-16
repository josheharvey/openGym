import { cardioLoadForWorkout } from './cardio-strain.js'
import { FATIGUE_MAX_SETS_PER_SESSION, fatigueOf, muscleLoadByWorkout, strengthOf } from './recovery.ts'
import { workoutAt, workoutDay } from './history.ts'
import { isoOf } from './format.ts'
import { MUSCLES } from './muscles.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const DAILY_WINDOW_DAYS = 28
// A 28-day report needs the same 90-day RIR anchor history as the fatigue engine.
const MUSCLE_HISTORY_MS = (DAILY_WINDOW_DAYS + 90 + 2) * DAY_MS
const round1 = value => Math.round((Number(value) || 0) * 10) / 10

function emptyMuscleMap() {
  return Object.fromEntries(MUSCLES.map(slug => [slug, 0]))
}

function emptyDay(day) {
  return {
    day,
    cardiovascular: {
      loadPoints: null,
      workouts: 0,
      coverageSeconds: 0,
      zoneSeconds: [0, 0, 0, 0, 0],
    },
    muscular: {
      effectiveSetsByMuscle: emptyMuscleMap(),
      workouts: 0,
      activities: 0,
    },
  }
}

function dayForTimestamp(timestamp) {
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? null : isoOf(date)
}

function addMuscleSets(target, sets) {
  let added = false
  for (const slug of MUSCLES) {
    const value = Number(sets?.[slug])
    if (!(value > 0)) continue
    target[slug] += Math.min(value, FATIGUE_MAX_SETS_PER_SESSION)
    added = true
  }
  return added
}

function summarizeWindow(byDay, now, days) {
  const first = new Date(now)
  first.setHours(12, 0, 0, 0)
  first.setDate(first.getDate() - days + 1)
  const from = isoOf(first)
  const today = isoOf(new Date(now))
  const rows = Object.values(byDay).filter(row => row.day >= from && row.day <= today)
  const cardioRows = rows.filter(row => row.cardiovascular.loadPoints !== null)
  const muscleRows = rows.filter(row => row.muscular.workouts > 0 || row.muscular.activities > 0)

  const zoneSeconds = [0, 0, 0, 0, 0]
  let cardioLoad = 0
  let cardioWorkouts = 0
  let coverageSeconds = 0
  for (const row of cardioRows) {
    cardioLoad += row.cardiovascular.loadPoints
    cardioWorkouts += row.cardiovascular.workouts
    coverageSeconds += row.cardiovascular.coverageSeconds
    row.cardiovascular.zoneSeconds.forEach((seconds, index) => { zoneSeconds[index] += seconds })
  }

  const effectiveSetsByMuscle = emptyMuscleMap()
  let muscleWorkouts = 0
  let activities = 0
  for (const row of muscleRows) {
    muscleWorkouts += row.muscular.workouts
    activities += row.muscular.activities
    for (const slug of MUSCLES) effectiveSetsByMuscle[slug] += row.muscular.effectiveSetsByMuscle[slug]
  }

  return {
    cardiovascular: {
      loadPoints: cardioRows.length ? round1(cardioLoad) : null,
      workouts: cardioWorkouts,
      days: cardioRows.length,
      coverageSeconds: round1(coverageSeconds),
      zoneSeconds: zoneSeconds.map(round1),
    },
    muscular: {
      effectiveSetsByMuscle: Object.fromEntries(MUSCLES.map(slug => [slug, round1(effectiveSetsByMuscle[slug])])),
      workouts: muscleWorkouts,
      activities,
      days: muscleRows.length,
    },
  }
}

/**
 * Build parallel cardiovascular and muscular training-load histories without adding unlike units.
 *
 * Cardiovascular load is weighted heart-rate zone points from completed workouts with valid HR
 * zone aggregates. Muscular load is the existing fatigue engine's RIR-weighted effective-set
 * stimulus, retained per muscle; imported sport activities are added using the same activity
 * stimuli already supplied to fatigueOf(). Cardio exercise rows can therefore contribute to
 * both domains: their HR response is cardiovascular load, while their mapped working muscles
 * contribute to local muscular load.
 *
 * The 7- and 28-day windows are calendar-day windows ending today. Cardiovascular values are
 * null when no valid HR-zone data exists, never silently reported as zero. Muscular values remain
 * effective-set equivalents per muscle. There is deliberately no combined scalar score.
 */
export function trainingLoadOf(workouts, now = Date.now(), opts = {}) {
  const current = Number(now)
  if (!Number.isFinite(current)) return null

  const history = Array.isArray(workouts) ? workouts : []
  const today = isoOf(new Date(current))
  const first = new Date(current)
  first.setHours(12, 0, 0, 0)
  first.setDate(first.getDate() - DAILY_WINDOW_DAYS + 1)
  const fromDay = isoOf(first)
  const anchorCutoff = current - MUSCLE_HISTORY_MS
  const muscleHistory = history.filter(workout => {
    const at = workoutAt(workout)
    return Number.isFinite(at) && at > anchorCutoff && at <= current
  })
  const muscleByWorkout = muscleLoadByWorkout(muscleHistory, opts)
  const byDay = {}

  for (const workout of history) {
    const day = workoutDay(workout)
    if (!day || day < fromDay || day > today) continue
    const cardioLoad = cardioLoadForWorkout(workout)
    const muscle = muscleByWorkout.get(workout)
    const hasMuscleLoad = muscle && MUSCLES.some(slug => Number(muscle[slug]) > 0)
    if (cardioLoad === null && !hasMuscleLoad) continue

    const row = byDay[day] || (byDay[day] = emptyDay(day))
    if (cardioLoad !== null) {
      const zones = workout.hr.zones
      row.cardiovascular.loadPoints = (row.cardiovascular.loadPoints ?? 0) + cardioLoad
      row.cardiovascular.workouts += 1
      row.cardiovascular.coverageSeconds += Number(zones.coverageSeconds) || 0
      zones.zoneSeconds.forEach((seconds, index) => { row.cardiovascular.zoneSeconds[index] += Number(seconds) || 0 })
    }
    if (hasMuscleLoad && addMuscleSets(row.muscular.effectiveSetsByMuscle, muscle)) row.muscular.workouts += 1
  }

  // Outside activities already arrive as hard-set equivalents per muscle from activityStimuli().
  // Keep their contribution on the same local calendar day as their timestamp.
  for (const activity of opts.activities || []) {
    const at = Number(activity?.timestamp)
    if (!(at > anchorCutoff) || at > current) continue
    const day = dayForTimestamp(at)
    if (!day || day < fromDay || day > today) continue
    if (!MUSCLES.some(slug => Number(activity?.sets?.[slug]) > 0)) continue
    const row = byDay[day] || (byDay[day] = emptyDay(day))
    if (addMuscleSets(row.muscular.effectiveSetsByMuscle, activity?.sets)) row.muscular.activities += 1
  }

  const ordered = Object.fromEntries(Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b)))
  const recovery = opts.includeRecovery === false ? null : { muscleFatigue: fatigueOf(history, current, opts), muscleStrength: strengthOf(history, current, opts) }

  return {
    asOf: current,
    today,
    byDay: ordered,
    windows: {
      '7d': summarizeWindow(ordered, current, 7),
      '28d': summarizeWindow(ordered, current, 28),
    },
    recovery,
  }
}
