import { useMemo, useState } from 'react'
import { t, tn } from '../lib/i18n.js'
import { fmtDate, fmtNum, isoOf } from '../lib/format.ts'
import { MUSCLES, MUSCLE_NAME } from '../lib/muscles.ts'
import { activityStimuli } from '../lib/activities.js'
import { trainingLoadOf } from '../lib/training-load.js'
import { StackBar } from './StatBars.jsx'
import { Segmented } from './ui.jsx'
import './TrainingLoadCard.css'

const WINDOWS = [
  { value: '7d', label: '7D' },
  { value: '28d', label: '28D' },
]
const ZONE_COLORS = ['var(--blue)', 'var(--teal)', 'var(--green)', 'var(--orange)', 'var(--red)']
const ZONE_LABELS = ['Zone 1', 'Zone 2', 'Zone 3', 'Zone 4', 'Zone 5']

function daysInWindow(now, count, byDay) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now)
    date.setHours(12, 0, 0, 0)
    date.setDate(date.getDate() - count + index + 1)
    const day = isoOf(date)
    return { day, row: byDay[day] || null }
  })
}

function topMuscles(values, limit = 3) {
  return MUSCLES
    .map(slug => ({ slug, value: Number(values?.[slug]) || 0 }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value || MUSCLES.indexOf(a.slug) - MUSCLES.indexOf(b.slug))
    .slice(0, limit)
}

function MuscleRows({ values }) {
  const rows = topMuscles(values, 6)
  if (!rows.length) return <p className="small muted tl-empty">{t('No muscular load recorded in this period.')}</p>
  const top = Math.max(1, ...rows.map(row => row.value))
  return <div className="tl-muscle-rows" data-training-load-muscles>
    {rows.map(({ slug, value }) => <div className="tl-muscle-row" key={slug} data-training-load-muscle={slug}
      role="group" aria-label={`${t(MUSCLE_NAME[slug] || slug)}: ${fmtNum(value)} ${t('effective sets')}`}>
      <span className="tl-muscle-name">{t(MUSCLE_NAME[slug] || slug)}</span>
      <span className="tl-muscle-track" aria-hidden="true"><i style={{ width: `${Math.min(1, value / top) * 100}%` }} /></span>
      <span className="tl-muscle-value">{fmtNum(value)}</span>
    </div>)}
  </div>
}

export default function TrainingLoadCard({ S, now = Date.now(), bodyweightKg = null }) {
  const [windowKey, setWindowKey] = useState('7d')
  // Recovery decays with time, but a minute is more precision than this historical dashboard needs.
  const asOf = Math.floor(Number(now) / 60000) * 60000
  const activities = useMemo(() => activityStimuli(S, asOf), [S.activities, S.activityRecovery, asOf])
  const report = useMemo(() => trainingLoadOf(S.workouts || [], asOf, {
    bodyweightKg,
    unit: S.unit,
    activities,
    includeRecovery: false,
  }), [S.workouts, S.unit, asOf, bodyweightKg, activities])

  const count = windowKey === '28d' ? 28 : 7
  const daily = useMemo(() => report ? daysInWindow(asOf, count, report.byDay) : [], [report, asOf, count])
  if (!report || !Object.keys(report.byDay).length) return null
  const summary = report.windows[windowKey]
  const activeDays = daily.filter(({ row }) => row && (
    row.cardiovascular.loadPoints !== null || row.muscular.workouts > 0 || row.muscular.activities > 0
  )).reverse()
  const cardio = summary.cardiovascular
  const muscular = summary.muscular
  const cardioHasData = cardio.loadPoints !== null
  const maxCardio = Math.max(1, ...daily.map(({ row }) => Number(row?.cardiovascular.loadPoints) || 0))
  const cardioLabel = daily.map(({ day, row }) => {
    const points = row?.cardiovascular.loadPoints
    return `${fmtDate(day, true)}: ${points == null ? t('No recorded heart-rate load') : `${fmtNum(points)} ${t('points')}`}`
  }).join('; ')
  const zoneTotal = cardio.zoneSeconds.reduce((sum, seconds) => sum + seconds, 0)
  const zoneParts = cardio.zoneSeconds.map((seconds, index) => ({
    key: `zone-${index + 1}`,
    label: t(ZONE_LABELS[index]),
    n: seconds,
    share: zoneTotal > 0 ? seconds / zoneTotal : 0,
    color: ZONE_COLORS[index],
  }))
  const workoutMeta = [
    cardio.workouts ? tn('{0} workout', '{0} workouts', cardio.workouts) : null,
    cardio.coverageSeconds > 0 ? t('{0} min HR coverage', fmtNum(Math.round(cardio.coverageSeconds / 60))) : null,
  ].filter(Boolean).join(' · ')
  const muscleMeta = [
    muscular.workouts ? tn('{0} workout', '{0} workouts', muscular.workouts) : null,
    muscular.activities ? tn('{0} sport activity', '{0} sport activities', muscular.activities) : null,
  ].filter(Boolean).join(' · ')

  return <div className="card tl-card" data-training-load>
    <div className="row between tl-head">
      <div className="tl-heading">
        <h2>{t('Training load')}</h2>
        <p className="small muted">{t('Cardiovascular and muscular load, tracked separately.')}</p>
      </div>
      <div data-training-load-period>
        <Segmented className="seg-inline tl-period" value={windowKey} onChange={setWindowKey} options={WINDOWS} of={t('Training load')} />
      </div>
    </div>

    <div className="tl-domains">
      <section className="tl-domain" data-training-load-cardio>
        <div className="tl-domain-top">
          <span className="tl-domain-name">{t('Cardiovascular')}</span>
          <strong className="tl-domain-value" data-training-load-cardio-value>
            {cardioHasData ? fmtNum(cardio.loadPoints) : '–'} <small>{t('points')}</small>
          </strong>
        </div>
        <div className="small muted tl-domain-meta">
          {cardioHasData ? workoutMeta : t('No recorded heart-rate zone data.')}
        </div>
        <div className="tl-bars" role="img" aria-label={t('Daily cardiovascular load: {0}', cardioLabel)} data-training-load-cardio-bars>
          {daily.map(({ day, row }) => {
            const points = row?.cardiovascular.loadPoints
            const missing = points == null
            return <span className="tl-bar-slot" key={day} title={`${fmtDate(day, true)}: ${missing ? t('No HR data') : `${fmtNum(points)} ${t('points')}`}`}>
              <i className={'tl-bar' + (missing ? ' missing' : '')}
                style={{ '--tl-height': missing ? 0 : Math.max(0.025, points / maxCardio) }} aria-hidden="true" />
            </span>
          })}
        </div>
        <div className="tl-axis small muted"><span>{fmtDate(daily[0].day, true)}</span><span>{fmtDate(daily.at(-1).day, true)}</span></div>
        {zoneTotal > 0 && <div className="tl-zones" data-training-load-zones>
          <div className="small muted tl-zone-title">{t('Time in heart-rate zones')}</div>
          <StackBar parts={zoneParts} ariaLabel={t('Heart-rate zone distribution')}
            fmtValue={part => `${fmtNum(Math.round(part.n / 60))} min`} />
        </div>}
      </section>

      <section className="tl-domain" data-training-load-muscular>
        <div className="tl-domain-top">
          <span className="tl-domain-name">{t('Muscular')}</span>
          <strong className="tl-domain-value" data-training-load-muscular-value>
            {muscular.workouts + muscular.activities} <small>{t('sessions')}</small>
          </strong>
        </div>
        <div className="small muted tl-domain-meta">
          {muscleMeta || t('No muscular load recorded in this period.')}
        </div>
        <div className="small muted tl-zone-title">{t('Effective sets by muscle group')}</div>
        <MuscleRows values={muscular.effectiveSetsByMuscle} />
      </section>
    </div>

    {activeDays.length > 0 && <details className="tl-daily" data-training-load-daily>
      <summary><span>{t('Daily breakdown')}</span><span className="small muted">{tn('{0} active day', '{0} active days', activeDays.length)}</span></summary>
      <div className="tl-day-list">
        {activeDays.map(({ day, row }) => {
          const load = row.cardiovascular.loadPoints
          const muscles = topMuscles(row.muscular.effectiveSetsByMuscle, 3)
          return <div className="tl-day-row" key={day}>
            <time className="tl-day-date" dateTime={day}>{fmtDate(day, true)}</time>
            <span className="tl-day-cardio">{load == null ? t('No HR data') : `${fmtNum(load)} ${t('pts')}`}</span>
            <span className="tl-day-muscles">
              {muscles.length
                ? muscles.map(item => `${t(MUSCLE_NAME[item.slug] || item.slug)} ${fmtNum(item.value)}`).join(' · ')
                : t('No muscular load')}
            </span>
          </div>
        })}
      </div>
    </details>}

    <p className="small dim tl-footnote">{t('Cardiovascular points and muscular effective sets use different units and are not added together.')}</p>
  </div>
}
