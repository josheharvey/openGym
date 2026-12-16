// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import TrainingLoadCard from './TrainingLoadCard.jsx'
import { EXDB } from '../lib/exercises.ts'
import { MUSCLES, musclesOf } from '../lib/muscles.ts'
import { isoOf } from '../lib/format.ts'

const NOW = new Date(2026, 11, 16, 12).getTime()
const SINGLE = EXDB.find(ex => ex.bp !== 'cardio'
  && Object.keys(musclesOf(ex)).length === 1
  && Object.values(musclesOf(ex))[0] === 1
  && Object.keys(musclesOf(ex)).every(slug => MUSCLES.includes(slug)))
if (!SINGLE) throw new Error('training-load card tests require a single-muscle exercise')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  if (root) act(() => root.unmount())
  container?.remove()
  root = container = null
})

function workout({ heartRate = true } = {}) {
  return {
    id: 'mixed-session',
    d: isoOf(new Date(NOW)),
    start: NOW - 60 * 60 * 1000,
    entries: [{
      id: SINGLE.id,
      target: { mode: 'reps', sets: 1, reps: 8 },
      sets: [{ done: true, w: 80, r: 8 }],
    }],
    ...(heartRate ? { hr: { zones: {
      version: 1,
      method: 'weighted-zone-minutes-v1',
      loadPoints: 12,
      coverageSeconds: 300,
      zoneSeconds: [60, 60, 60, 60, 60],
      loadBandSeconds: [0, 60, 60, 60, 60, 60],
    } } } : {}),
  }
}

function mount(workouts) {
  const S = { workouts, activities: {}, activityRecovery: true, unit: 'kg' }
  act(() => root.render(<TrainingLoadCard S={S} now={NOW} />))
}

describe('TrainingLoadCard', () => {
  it('shows cardiovascular points and muscle-specific load in separate domains', () => {
    mount([workout()])
    expect(container.querySelector('[data-training-load]')).not.toBeNull()
    expect(container.querySelector('[data-training-load-cardio-value]').textContent).toContain('12')
    expect(container.querySelector('[data-training-load-muscles] [data-training-load-muscle]')).not.toBeNull()
    expect(container.querySelector('[data-training-load-zones]')).not.toBeNull()
    expect(container.textContent).toContain('Cardiovascular')
    expect(container.textContent).toContain('Muscular')
    expect(container.textContent).toContain('Daily breakdown')
  })

  it('does not present missing heart-rate data as zero cardiovascular load', () => {
    mount([workout({ heartRate: false })])
    expect(container.querySelector('[data-training-load-cardio-value]').textContent).toContain('–')
    expect(container.querySelector('[data-training-load-cardio]').textContent).toContain('No recorded heart-rate zone data.')
    expect(container.querySelector('[data-training-load-muscles] [data-training-load-muscle]')).not.toBeNull()
  })

  it('switches between seven and 28 calendar days', () => {
    mount([workout()])
    expect(container.querySelectorAll('[data-training-load-cardio-bars] .tl-bar-slot')).toHaveLength(7)
    const option = [...container.querySelectorAll('[data-training-load-period] button')].find(button => button.textContent.includes('28D'))
    expect(option).toBeTruthy()
    act(() => option.click())
    expect(container.querySelectorAll('[data-training-load-cardio-bars] .tl-bar-slot')).toHaveLength(28)
  })
})
