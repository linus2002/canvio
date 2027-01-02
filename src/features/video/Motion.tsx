import { Gauge, Plus, X } from 'lucide-react'
import { Button, IconButton, Slider } from '@/components/ui'
import { toast } from '@/stores/ui'
import type { VideoAudio, VideoClip, VideoOverlay, VideoPoint, VideoStop } from '@/types'
import { clamp, cx } from '@/utils'
import { track } from './drag'
import { Row, Section, deg, pct } from './fields'
import { putPoint } from './loudness'
import { MOVES, NEAR, moveFor, placeAt, putStop, type Place } from './moves'
import { usePlayback } from './player'
import { FASTEST, RAMPS, SLOWEST, playedFor, rampFor, sourceAfter, speedAt } from './ramp'
import { change, clockOf, commit, getPlayer, preview, tweak, useVideo, withPace, withPlace, withStops } from './store'
import { SPEEDS, audioLength, placeClips } from './timeline'

/* How something moves, and how fast it plays. */

type Mover = VideoClip | VideoOverlay
type Player = Mover | VideoAudio
const isClip = (x: Player): x is VideoClip => 'fit' in x
const isFilm = (x: Mover) => x.kind === 'video'
const doc = () => useVideo.getState().doc

/** Where an item is on the timeline, and which of its own moments that covers. */
function spanOf(x: Player): { start: number; end: number; from: number; to: number } {
  if (!('kind' in x)) return { start: x.start, end: x.start + audioLength(x), from: x.in, to: x.out }
  const p = isClip(x) ? placeClips(doc().clips).find((q) => q.clip.id === x.id) : undefined, start = p?.start ?? (x as VideoOverlay).start ?? 0, end = p?.end ?? (x as VideoOverlay).end ?? 0, from = isFilm(x) ? x.in ?? 0 : 0
  return { start, end, from, to: isFilm(x) ? sourceAfter(x, from, end - start) : end - start }
}
/** The moment of the video at one of the moments an item goes by. */
const whenOf = (x: Mover, at: number): number => { const { start, from } = spanOf(x); return start + (isFilm(x) ? playedFor(x, from, at) : at) }

const WAYS = [{ value: '', label: 'Gently' }, { value: 'even', label: 'Evenly' }, { value: 'jump', label: 'At once' }]

export function Moving({ x }: { x: Mover }) {
  // It only follows the playhead while that stands still, so playing stays smooth.
  const time = usePlayback((s) => (s.playing ? -1 : s.time)), { start, end, from, to } = spanOf(x), stops = x.stops ?? []
  const here = time < start - 0.01 || time > end + 0.01 ? null : clockOf(doc(), x), put = (l: VideoStop[]) => change(withStops(doc(), x.id, l))
  const add = () => { if (here === null) toast('Move the playhead over this item first'); else put(putStop(x, here, {})) }
  return (
    <Section title="Movement" mark={stops.length > 0}>
      {!stops.length && <div className="grid grid-cols-2 gap-2">{MOVES.map((m) => <Button key={m.id} onClick={() => put(moveFor(x, m.id, from, to))}>{m.label}</Button>)}</div>}
      {stops.length > 0 && <ol className="space-y-1.5">{stops.map((s, i) => s.at >= from - 0.01 && s.at <= to + 0.01 && (
        <li key={i} className={cx('flex items-center gap-1.5 rounded-lg border py-1 pl-1 pr-0.5 text-[13px]', here !== null && Math.abs(s.at - here) < NEAR ? 'border-brand bg-brand-tint' : 'border-line')}>
          <button type="button" className="min-w-0 flex-1 rounded px-1.5 py-1 text-left tabular-nums hover:underline" aria-label={`Go to the place at ${whenOf(x, s.at).toFixed(1)} seconds`} onClick={() => getPlayer()?.seek(Math.min(whenOf(x, s.at), end - 0.001))}>At {whenOf(x, s.at).toFixed(1)} s</button>
          {i > 0 && <select aria-label={`How it gets to the place at ${whenOf(x, s.at).toFixed(1)} seconds`} className="field h-8 w-24 py-0" value={s.ease ?? ''} onChange={(e) => put(stops.map((q) => (q === s ? { ...q, ease: (e.target.value || undefined) as VideoStop['ease'] } : q)))}>{WAYS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</select>}
          <IconButton icon={X} size={14} label={`Remove the place at ${whenOf(x, s.at).toFixed(1)} seconds`} onClick={() => put(stops.filter((q) => q !== s))} />
        </li>
      ))}</ol>}
      <Button icon={Plus} className="w-full" onClick={add}>Add a place at the playhead</Button>
      {stops.length > 0 && <Button className="w-full" onClick={() => put([])}>Stop moving</Button>}
      <p className="text-xs text-soft">{stops.length ? 'Move the playhead and drag it in the picture, or use the sliders under Size and position. Each place is kept.' : 'Pick one, or add a place, move the playhead on and drag it somewhere else.'}</p>
    </Section>
  )
}

/** Size and position at the playhead, for something that moves. */
export function PlaceSliders({ x }: { x: Mover }) {
  usePlayback((s) => (s.playing ? -1 : s.time))
  const now = placeAt(x, clockOf(doc(), x)), set = (p: Partial<Place>) => tweak(withPlace(doc(), x.id, p)), clip = isClip(x), turn = Math.max(180, Math.ceil(Math.abs(now.angle) / 180) * 180)
  return (
    <>
      <p className="text-xs text-soft">These are for the moment at the playhead.</p>
      <Slider label="Size" min={0.1} max={4} step={0.01} value={now.size} format={pct} resetTo={1} onChange={(size) => set({ size })} />
      <Slider label={clip ? 'Move across' : 'Across'} min={clip ? -1 : -0.5} max={clip ? 1 : 1.5} step={0.01} value={now.x} format={pct} resetTo={clip ? 0 : 0.5} onChange={(v) => set({ x: v })} />
      <Slider label={clip ? 'Move down' : 'Down'} min={clip ? -1 : -0.5} max={clip ? 1 : 1.5} step={0.01} value={now.y} format={pct} resetTo={clip ? 0 : 0.5} onChange={(v) => set({ y: v })} />
      <Slider label="Rotation" min={-Math.max(turn, 360)} max={Math.max(turn, 360)} value={now.angle} format={deg} resetTo={0} onChange={(angle) => set({ angle })} />
      <Slider label="Opacity" min={0} max={1} step={0.01} value={now.opacity} format={pct} resetTo={1} onChange={(opacity) => set({ opacity })} />
    </>
  )
}

/** The places of the selected item on the timeline. They can be dragged along, or pressed to go there. */
export function StopMarks({ x, px }: { x: Mover; px: number }) {
  const { start, from, to } = spanOf(x), stops = x.stops ?? []
  const goTo = (t: number) => getPlayer()?.seek(t)
  const grab = (s: VideoStop, i: number) => (e: React.PointerEvent) => {
    const was = whenOf(x, s.at)
    track(e, (dx) => {
      const at = isFilm(x) ? sourceAfter(x, s.at, dx / px) : s.at + dx / px, low = Math.max(from, (stops[i - 1]?.at ?? -Infinity) + NEAR), high = Math.min(to, (stops[i + 1]?.at ?? Infinity) - NEAR)
      preview(withStops(doc(), x.id, stops.map((q) => (q === s ? { ...q, at: clamp(at, low, high) } : q))))
    }, (moved) => { if (moved) commit(); else goTo(was) })
  }
  return <>{stops.map((s, i) => s.at >= from - 0.01 && s.at <= to + 0.01 && (
    <button key={i} type="button" data-stop aria-label={`Place at ${whenOf(x, s.at).toFixed(1)} seconds`} onPointerDown={grab(s, i)} onClick={(e) => { if (e.detail === 0) goTo(whenOf(x, s.at)) }}
      className="absolute bottom-0.5 z-10 size-2.5 -translate-x-1/2 rotate-45 cursor-ew-resize touch-none border border-brand bg-white" style={{ left: clamp((whenOf(x, s.at) - start) * px, 5, Math.max(5, (spanOf(x).end - start) * px - 5)) }} />
  ))}</>
}

/** One speed for everything, or a speed that changes on the way. */
export function Pace({ x }: { x: Player }) {
  const ramp = x.ramp ?? [], { start, from, to } = spanOf(x), when = (p: VideoPoint) => start + playedFor(x, from, p.at)
  const put = (l: VideoPoint[], live = false) => { const next = withPace(doc(), x.id, l.length ? { ramp: l, speed: undefined } : { ramp: undefined, speed: undefined }); if (live) tweak(next); else change(next) }
  const add = () => {
    const t = usePlayback.getState().time
    if (t < start || t > spanOf(x).end) { toast('Move the playhead over this item first'); return }
    const at = sourceAfter(x, from, t - start)
    put(putPoint(ramp, { at, v: speedAt(x, at) }))
  }
  return (
    <>
      <Row label="Speed"><select aria-label="Speed" className="field w-28" value={ramp.length ? 'changes' : x.speed ?? 1} onChange={(e) => change(withPace(doc(), x.id, { speed: Number(e.target.value), ramp: undefined }))}>{ramp.length > 0 && <option value="changes">Changes</option>}{[...new Set([...SPEEDS, x.speed ?? 1])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s === 1 ? 'Normal' : `${s}×`}</option>)}</select></Row>
      <Section title="Speed over time" mark={ramp.length > 0}>
        {!ramp.length && <div className="grid grid-cols-2 gap-2">{RAMPS.map((r) => <Button key={r.id} className={cx(r.id === 'skip' && 'col-span-2')} icon={r.id === 'hero' ? Gauge : undefined} onClick={() => put(rampFor(r.id, from, to))}>{r.label}</Button>)}</div>}
        {ramp.map((p, i) => p.at >= from - 0.01 && p.at <= to + 0.01 && (
          <div key={i} className="flex items-end gap-2"><div className="min-w-0 flex-1"><Slider label={`At ${when(p).toFixed(1)} s`} min={SLOWEST} max={FASTEST} step={0.05} value={p.v} format={(v) => `${v.toFixed(2)}×`} resetTo={1} onChange={(v) => put(ramp.map((q, k) => (k === i ? { ...q, v } : q)), true)} /></div><IconButton icon={X} size={14} label={`Remove the speed at ${when(p).toFixed(1)} seconds`} onClick={() => put(ramp.filter((_, k) => k !== i))} /></div>
        ))}
        <Button icon={Plus} className="w-full" onClick={add}>Add a speed at the playhead</Button>
        {ramp.length > 0 && <Button className="w-full" onClick={() => put([])}>One speed for all of it</Button>}
      </Section>
    </>
  )
}
