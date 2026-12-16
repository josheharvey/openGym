import { cleanSamples } from './heart-rate.js'

export const CARDIO_STRAIN_VERSION = 1
export const CARDIO_STRAIN_METHOD = 'weighted-zone-minutes-v1'
export const CARDIO_SAMPLE_GAP_CAP_SEC = 30

const round1 = value => Math.round(value * 10) / 10

/** Age in whole years from the profile's birth year, or null outside the Watch's 10-100 range. */
export function ageForBirthYear(birthYear, now = Date.now()) {
  const year = Math.round(Number(birthYear))
  const currentYear = new Date(Number(now)).getFullYear()
  const age = currentYear - year
  return year >= 1900 && year <= currentYear && age >= 10 && age <= 100 ? age : null
}

/** Tanaka's age-predicted maximum heart rate, matching the Apple and Wear OS Watch zones. */
export function maxHeartRateForAge(age) {
  const years = Number(age)
  if (!Number.isInteger(years) || years < 10 || years > 100) return null
  return 208 - 0.7 * years
}

/**
 * Derive the Watch's five display zones and a conservative weighted cardiovascular load from
 * [millisecond timestamp, bpm] samples. Each reading owns the interval to the next, capped at
 * 30 seconds, exactly like the Watch's live Zones page. Samples outside the workout are ignored.
 *
 * The five display zones match the Watch: under 60%, 60-70%, 70-80%, 80-90%, and 90%+ of max HR.
 * For load, the first display zone is split at 50%: time below 50% scores zero (normally rest
 * between sets), then the 50-60% through 90%+ bands score 1 through 5 points per minute.
 *
 * Returns only aggregates, never the raw heart-rate samples. Null means age or sample coverage
 * was insufficient to calculate a defensible result.
 */
export function cardioMetricsFromSamples(samples, {
  start,
  end,
  birthYear,
  now = Date.now(),
  source = 'unknown',
} = {}) {
  const age = ageForBirthYear(birthYear, now)
  const maxHr = maxHeartRateForAge(age)
  const from = Number(start), to = Number(end)
  if (maxHr == null || !(from > 0) || !(to > from)) return null

  const readings = cleanSamples(samples).filter(([at]) => at >= from && at <= to)
  if (readings.length < 2) return null

  const zoneSeconds = [0, 0, 0, 0, 0]
  // <50%, 50-60%, 60-70%, 70-80%, 80-90%, 90%+.
  const loadBandSeconds = [0, 0, 0, 0, 0, 0]
  let coverageSeconds = 0

  for (let i = 0; i < readings.length - 1; i += 1) {
    const a = readings[i]
    const b = readings[i + 1]
    const seconds = Math.min(CARDIO_SAMPLE_GAP_CAP_SEC, Math.max(0, (b[0] - a[0]) / 1000))
    if (!(seconds > 0)) continue

    // The epsilon keeps exact 60/70/80/90% boundaries in the higher zone, as on WatchCore.
    const tenths = Math.floor((a[1] * 10 / maxHr) + 1e-9)
    const zone = Math.min(5, Math.max(1, tenths - 4))
    const band = Math.min(5, Math.max(0, tenths - 4))
    zoneSeconds[zone - 1] += seconds
    loadBandSeconds[band] += seconds
    coverageSeconds += seconds
  }

  if (!(coverageSeconds > 0)) return null
  const loadPoints = loadBandSeconds.reduce((sum, seconds, band) => sum + seconds * band / 60, 0)
  return {
    version: CARDIO_STRAIN_VERSION,
    method: CARDIO_STRAIN_METHOD,
    source: typeof source === 'string' && source ? source : 'unknown',
    maxHr: round1(maxHr),
    sampleCount: readings.length,
    coverageSeconds: round1(coverageSeconds),
    zoneSeconds: zoneSeconds.map(round1),
    loadBandSeconds: loadBandSeconds.map(round1),
    loadPoints: round1(loadPoints),
  }
}

/** Whether a workout carries a complete, supported cardiovascular metrics record. */
export function hasCardioMetrics(workout) {
  const zones = workout?.hr?.zones
  return zones?.version === CARDIO_STRAIN_VERSION
    && zones?.method === CARDIO_STRAIN_METHOD
    && Array.isArray(zones.zoneSeconds) && zones.zoneSeconds.length === 5
    && Array.isArray(zones.loadBandSeconds) && zones.loadBandSeconds.length === 6
    && Number.isFinite(Number(zones.loadPoints)) && Number(zones.loadPoints) >= 0
}

/** Weighted cardiovascular load points for one workout, or null when HR coverage is unavailable. */
export function cardioLoadForWorkout(workout) {
  return hasCardioMetrics(workout) ? Number(workout.hr.zones.loadPoints) : null
}

/** Daily cardiovascular load, summed across completed workouts with valid zone metrics. */
export function cardioLoadByDay(workouts) {
  const out = {}
  for (const workout of Array.isArray(workouts) ? workouts : []) {
    const day = workout?.d
    const load = cardioLoadForWorkout(workout)
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || load == null) continue
    out[day] = (out[day] || 0) + load
  }
  for (const day of Object.keys(out)) out[day] = round1(out[day])
  return out
}
