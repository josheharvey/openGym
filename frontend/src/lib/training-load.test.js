import { describe, expect, it } from 'vitest'
import { EXDB } from './exercises.ts'
import { MUSCLES, musclesOf } from './muscles.ts'
import { fatigueOf } from './recovery.ts'
import { isoOf } from './format.ts'
import { trainingLoadOf } from './training-load.js'

const NOW = new Date(2026, 0, 28, 12).getTime()
const TODAY = isoOf(new Date(NOW))
const SINGLE = EXDB.find(ex => ex.bp !== 'cardio' && Object.keys(musclesOf(ex)).length === 1 && Object.values(musclesOf(ex))[0] === 1 && Object.keys(musclesOf(ex)).every(slug => MUSCLES.includes(slug)))
if (!SINGLE) throw new Error('training-load tests require a single-muscle catalogue exercise')
const SLUG = Object.keys(musclesOf(SINGLE))[0]

const zones = loadPoints => ({
  version: 1,
  method: 'weighted-zone-minutes-v1',
  source: 'ah',
  maxHr: 180,
  sampleCount: 20,
  coverageSeconds: 300,
  zoneSeconds: [60, 60, 60, 60, 60],
  loadBandSeconds: [0, 60, 60, 60, 60, 60],
  loadPoints,
})
const dateAt = daysAgo => {
  const date = new Date(NOW)
  date.setDate(date.getDate() - daysAgo)
  return isoOf(date)
}
const workout = (day, { entry = false, load = null } = {}) => {
  const start = new Date(day + 'T10:00:00').getTime()
  return {
    id: `${day}-${entry ? 'lift' : 'cardio'}-${load ?? 'none'}`,
    d: day,
    start,
    end: start + 30 * 60_000,
    entries: entry ? [{ id: SINGLE.id, sets: [{ done: true, w: 80, r: 8 }] }] : [],
    ...(load === null ? {} : { hr: { zones: zones(load) } }),
  }
}

describe('parallel training-load domains', () => {
  it('keeps cardiovascular points and per-muscle effective sets separate on a mixed day', () => {
    const lift = workout(TODAY, { entry: true })
    const cardio = workout(TODAY, { load: 12 })
    const secondCardio = workout(TODAY, { load: 3 })
    const result = trainingLoadOf([lift, cardio, secondCardio], NOW)
    const day = result.byDay[TODAY]

    expect(day.cardiovascular).toMatchObject({ loadPoints: 15, workouts: 2 })
    expect(day.muscular.workouts).toBe(1)
    expect(day.muscular.effectiveSetsByMuscle[SLUG]).toBeCloseTo(1, 10)
    expect(result.recovery.muscleFatigue[SLUG]).toBeGreaterThan(0)
    expect(result).not.toHaveProperty('combinedScore')
    expect(result.windows['7d'].cardiovascular.loadPoints).toBe(15)
    expect(result.windows['7d'].muscular.effectiveSetsByMuscle[SLUG]).toBeCloseTo(1, 10)
  })

  it('lets a measured run contribute to both cardiovascular and local muscular load', () => {
    const run = workout(TODAY, { load: 9 })
    run.entries = [{ id: '0685', target: { mode: 'cardio' }, sets: [{ min: 60, done: true }] }]
    const result = trainingLoadOf([run], NOW)

    expect(result.byDay[TODAY].cardiovascular.loadPoints).toBe(9)
    expect(result.byDay[TODAY].muscular.workouts).toBe(1)
    expect(result.byDay[TODAY].muscular.effectiveSetsByMuscle.quadriceps).toBeGreaterThan(0)
  })

  it('does not turn missing heart-rate data into zero cardiovascular load', () => {
    const lift = workout(TODAY, { entry: true })
    const result = trainingLoadOf([lift], NOW)

    expect(result.byDay[TODAY].cardiovascular.loadPoints).toBeNull()
    expect(result.windows['7d'].cardiovascular.loadPoints).toBeNull()
    expect(result.byDay[TODAY].muscular.effectiveSetsByMuscle[SLUG]).toBeCloseTo(1, 10)
  })

  it('does not feed cardiovascular-only workouts into the muscular fatigue model', () => {
    const cardio = workout(TODAY, { load: 18 })
    const result = trainingLoadOf([cardio], NOW)

    expect(result.byDay[TODAY].cardiovascular.loadPoints).toBe(18)
    expect(result.byDay[TODAY].muscular.workouts).toBe(0)
    expect(result.byDay[TODAY].muscular.effectiveSetsByMuscle).toEqual(Object.fromEntries(MUSCLES.map(slug => [slug, 0])))
    expect(result.recovery.muscleFatigue).toEqual(fatigueOf([], NOW))
  })

  it('aggregates seven- and 28-day cardiovascular and muscular histories independently', () => {
    const recentLift = workout(dateAt(1), { entry: true })
    const recentCardio = workout(dateAt(1), { load: 3 })
    const weekCardio = workout(dateAt(6), { load: 5 })
    const monthCardio = workout(dateAt(20), { load: 7 })
    const oldCardio = workout(dateAt(30), { load: 11 })
    const result = trainingLoadOf([recentLift, recentCardio, weekCardio, monthCardio, oldCardio], NOW)

    expect(result.windows['7d'].cardiovascular).toMatchObject({ loadPoints: 8, workouts: 2, days: 2 })
    expect(result.windows['28d'].cardiovascular).toMatchObject({ loadPoints: 15, workouts: 3, days: 3 })
    expect(result.windows['7d'].muscular.workouts).toBe(1)
    expect(result.windows['28d'].muscular.workouts).toBe(1)
    expect(result.byDay[dateAt(30)]).toBeUndefined()
  })

  it('adds imported sport activity stimuli to that day’s muscular lane only', () => {
    const timestamp = NOW - 60 * 60_000
    const result = trainingLoadOf([], NOW, {
      activities: [{ timestamp, sets: { quadriceps: 2, calves: 1 } }],
    })

    expect(result.byDay[TODAY].muscular.activities).toBe(1)
    expect(result.byDay[TODAY].muscular.effectiveSetsByMuscle.quadriceps).toBe(2)
    expect(result.byDay[TODAY].muscular.effectiveSetsByMuscle.calves).toBe(1)
    expect(result.byDay[TODAY].cardiovascular.loadPoints).toBeNull()
  })

  it('can omit recovery maps when a view only needs load history', () => {
    const result = trainingLoadOf([], NOW, { includeRecovery: false })
    expect(result.recovery).toBeNull()
  })
})
