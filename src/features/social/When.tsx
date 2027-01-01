import { useEffect, useState } from 'react'
import { EVERY, isZone, nextTime, type Repeat } from '../../../shared/social.mjs'
import { NumberField, Toggle } from '@/components/ui'
import { cx } from '@/utils'
import { Label, Pick } from './parts'
import { allZones, browserZone, dayName, firstWeekday, fromFields, showMoment, showRepeat, toFields, zoneName } from './time'

export interface Timing { publishAt: number | null; zone: string; repeat: Repeat | null }

/** Date, time, time zone and repetition. Half-typed values stay in the fields until they make a time. */
export function WhenFields({ value, onChange, disabled, repeats = true }: { value: Timing; onChange: (t: Timing) => void; disabled?: boolean; repeats?: boolean }) {
  const { publishAt, zone, repeat } = value, given = publishAt ? toFields(publishAt, zone) : { date: '', time: '' }
  const [f, setF] = useState(given), [zoneText, setZoneText] = useState(zone), key = `${publishAt}|${zone}`
  useEffect(() => { if (publishAt) setF(toFields(publishAt, zone)); else setF((x) => (x.date && x.time ? { date: '', time: '' } : x)); setZoneText(zone) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const put = (next: typeof f) => { setF(next); const at = fromFields(next.date, next.time, zone); if (at) onChange({ ...value, publishAt: at }); else if (publishAt && !next.date && !next.time) onChange({ ...value, publishAt: null }) }
  // Another zone keeps what the clock says, because that is what someone typed.
  const setZone = (z: string) => { setZoneText(z); if (isZone(z) && z !== zone) onChange({ ...value, zone: z, publishAt: publishAt ? fromFields(given.date, given.time, z) : null }) }
  const day = publishAt ? new Date(`${given.date}T00:00:00Z`).getUTCDay() : 1, setRepeat = (r: Repeat | null) => onChange({ ...value, repeat: r })
  const coming = repeat && publishAt ? [1, 2, 3].reduce<number[]>((l) => { const n = nextTime(l.at(-1) ?? publishAt, zone, repeat); return n ? [...l, n] : l }, []) : []
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1.6fr]">
        <Label text="Date"><input type="date" className="field h-9 font-normal" disabled={disabled} value={f.date} onChange={(e) => put({ ...f, date: e.target.value, time: f.time || '09:00' })} /></Label>
        <Label text="Time"><input type="time" className="field h-9 font-normal" disabled={disabled} value={f.time} onChange={(e) => put({ ...f, time: e.target.value })} /></Label>
        <Label text="Time zone"><input list="social-zones" className="field h-9 font-normal" disabled={disabled} value={zoneText} onChange={(e) => setZone(e.target.value.replaceAll(' ', '_'))} onBlur={() => setZoneText(zone)} /></Label>
        <datalist id="social-zones">{allZones().map((z) => <option key={z} value={z} />)}</datalist>
      </div>
      {publishAt && zone !== browserZone() && <p className="text-xs text-soft">That is {showMoment(publishAt, browserZone())} where you are ({zoneName(browserZone())}).</p>}
      {publishAt && publishAt < Date.now() && !disabled && <p role="alert" className="text-[13px] text-danger">This time has passed. Choose a later one.</p>}
      {repeats && publishAt && (
        <>
          <Toggle label="Repeat this post" hint="A copy goes out each time, with the same content" checked={!!repeat} onChange={(on) => !disabled && setRepeat(on ? { every: 'week', interval: 1, days: [day], until: null } : null)} />
          {repeat && (
            <div className="space-y-3 rounded-lg bg-ground p-3.5">
              <div className="flex flex-wrap items-end gap-3"><NumberField label="Every" className="w-20" value={repeat.interval} min={1} max={52} onCommit={(n) => setRepeat({ ...repeat, interval: Math.round(n) })} /><Pick label="Unit of time" value={repeat.every} disabled={disabled} onChange={(e) => setRepeat({ every: e as Repeat['every'], interval: repeat.interval, until: repeat.until, ...(e === 'week' ? { days: [day] } : {}) })} options={EVERY.map((e) => [e, repeat.interval > 1 ? `${e}s` : e])} /><Label text="Last day (optional)"><input type="date" className="field h-9 font-normal" min={given.date} value={repeat.until ? toFields(repeat.until, zone).date : ''} onChange={(e) => setRepeat({ ...repeat, until: e.target.value ? fromFields(e.target.value, '23:59', zone) : null })} /></Label></div>
              {repeat.every === 'week' && <div role="group" aria-label="Days of the week" className="flex flex-wrap gap-1.5">{[0, 1, 2, 3, 4, 5, 6].map((i) => (i + firstWeekday()) % 7).map((d) => { const on = repeat.days?.includes(d); return <button key={d} type="button" aria-pressed={on} aria-label={dayName(d)} onClick={() => { const days = on ? repeat.days!.filter((x) => x !== d) : [...(repeat.days ?? []), d]; if (days.length) setRepeat({ ...repeat, days }) }} className={cx('size-9 rounded-full border text-[13px]', on ? 'border-brand bg-brand font-medium text-white' : 'border-field bg-white hover:bg-brand-tint')}>{dayName(d).slice(0, 2)}</button> })}</div>}
              <p className="text-[13px] text-soft">{showRepeat(repeat, zone)}. {coming.length ? `After the first: ${coming.map((x) => showMoment(x, zone)).join('; ')}.` : 'It goes out once, because the last day comes before the next time.'}</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
