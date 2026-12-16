import { describe, expect, it } from 'vitest'
import {
  ageForBirthYear,
  cardioLoadByDay,
  cardioLoadForWorkout,
  cardioMetricsFromSamples,
  hasCardioMetrics,
} from './cardio-strain.js'

const NOW = new Date(2026, 0, 1, 12).getTime()
const START = new Date(2026, 0, 1, 10).getTime()

describe('cardiovascular strain foundation', () => {
  it('uses Tanaka max HR and the same five zone boundaries as the Watch', () => {
    const samples = [
      [START, 80],
      [START + 10_000, 90],
      [START + 20_000, 108],
      [START + 30_000, 126],
      [START + 40_000, 144],
      [START + 50_000, 162],
      [START + 60_000, 162],
    ]
    const result = cardioMetricsFromSamples(samples, {
      start: START, end: START + 60_000, birthYear: 1986, now: NOW, source: 'ah',
    })

    expect(result).toMatchObject({
      version: 1,
      method: 'weighted-zone-minutes-v1',
      source: 'ah',
      maxHr: 180,
      sampleCount: 7,
      coverageSeconds: 60,
      zoneSeconds: [20, 10, 10, 10, 10],
      loadBandSeconds: [10, 10, 10, 10, 10, 10],
      loadPoints: 2.5,
    })
  })

  it('caps a long sample gap at 30 seconds rather than inventing coverage', () => {
    const result = cardioMetricsFromSamples([
      [START, 180],
      [START + 120_000, 180],
    ], { start: START, end: START + 120_000, birthYear: 1986, now: NOW })

    expect(result.coverageSeconds).toBe(30)
    expect(result.zoneSeconds).toEqual([0, 0, 0, 0, 30])
    expect(result.loadPoints).toBe(2.5)
  })

  it('requires a valid birth year and at least two in-workout readings', () => {
    expect(ageForBirthYear(1986, NOW)).toBe(40)
    expect(ageForBirthYear(null, NOW)).toBeNull()
    expect(ageForBirthYear(2020, NOW)).toBeNull()
    expect(cardioMetricsFromSamples([[START, 120], [START + 1_000, 120]], {
      start: START, end: START + 1_000, now: NOW,
    })).toBeNull()
    expect(cardioMetricsFromSamples([[START - 1_000, 120]], {
      start: START, end: START + 1_000, birthYear: 1986, now: NOW,
    })).toBeNull()
  })

  it('exposes per-workout load and sums it by workout day', () => {
    const metrics = cardioMetricsFromSamples([
      [START, 144], [START + 30_000, 144], [START + 60_000, 144],
    ], { start: START, end: START + 60_000, birthYear: 1986, now: NOW })
    const first = { d: '2026-01-01', hr: { zones: metrics } }
    const second = { d: '2026-01-01', hr: { zones: { ...metrics, loadPoints: 8 } } }
    const noData = { d: '2026-01-01' }

    expect(hasCardioMetrics(first)).toBe(true)
    expect(cardioLoadForWorkout(first)).toBe(4)
    expect(cardioLoadForWorkout(noData)).toBeNull()
    expect(cardioLoadByDay([first, second, noData])).toEqual({ '2026-01-01': 12 })
  })
})
