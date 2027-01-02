import { useEffect, useMemo } from 'react'
import type { VideoPoint } from '@/types'
import { clamp, cx } from '@/utils'
import { track } from './drag'
import { useLevels, wantLevels } from './levels'
import { lineAt, putPoint, waveShape } from './loudness'
import { playedFor, sourceAfter, type Paced } from './ramp'

/* What can be seen of sound on the timeline: how loud it is, and the line its volume follows. */

/** Shows nothing until the file was measured, or when it makes no sound. */
export function Wave({ assetId, from, to, width, volume, points, pace, className }: { pace?: Paced; assetId: string; /** The stretch of the file, in its own seconds. */ from: number; to: number; width: number; volume: number; points?: VideoPoint[]; className?: string }) {
  const levels = useLevels((s) => s.map.get(assetId)), columns = clamp(Math.ceil(width / 2), 1, 3000)
  useEffect(() => wantLevels([assetId]), [assetId])
  const ramp = pace?.ramp
  const shape = useMemo(() => { const long = ramp ? playedFor({ ramp }, from, to) : 0; return levels ? waveShape(levels, from, to, columns, volume, points, ramp && ((k) => sourceAfter({ ramp }, from, k * long))) : '' }, [levels, from, to, columns, volume, points, ramp])
  return shape ? <svg aria-hidden data-wave viewBox={`0 0 ${columns} 2`} preserveAspectRatio="none" className={cx('pointer-events-none absolute inset-x-0 bottom-0 w-full', className)}><path d={shape} fill="currentColor" /></svg> : null
}

/** The highest a point can go: twice as loud. */
export const LOUDEST = 2
interface LineProps { points: VideoPoint[]; from: number; to: number; pace: Paced; px: number; onChange: (points: VideoPoint[]) => void; onDone: () => void }

/** Points can be dragged up, down and along. Pulling the line itself makes a new one. */
export function VolumeLine({ points, from, to, pace, px, onChange, onDone }: LineProps) {
  const width = playedFor(pace, from, to) * px, x = (at: number) => playedFor(pace, from, at) * px, y = (v: number) => (1 - v / LOUDEST) * 100
  const inside = points.filter((p) => p.at >= from && p.at <= to)
  const path = [{ at: from, v: lineAt(points, from) }, ...inside, { at: to, v: lineAt(points, to) }].map((p) => `${x(p.at)},${y(p.v)}`).join(' ')
  /** Moves one point, never past its neighbours. */
  const move = (list: VideoPoint[], i: number, at: number, v: number) => onChange(list.map((p, k) => (k === i ? { at: clamp(at, Math.max(from, (list[i - 1]?.at ?? -Infinity) + 0.03), Math.min(to, (list[i + 1]?.at ?? Infinity) - 0.03)), v: clamp(v, 0, LOUDEST) } : p)))
  const grab = (e: React.PointerEvent, list: VideoPoint[], i: number, tall: number) => {
    const was = list[i], top = e.clientY
    track(e, (dx, m) => move(list, i, sourceAfter(pace, was.at, dx / px), Math.round((was.v - ((m.clientY - top) / tall) * LOUDEST) * 50) / 50), onDone)
  }
  const pull = (e: React.PointerEvent<SVGElement>) => {
    const r = e.currentTarget.closest('svg')!.getBoundingClientRect(), at = clamp(sourceAfter(pace, from, (e.clientX - r.left) / px), from, to), list = putPoint(points, { at, v: lineAt(points, at) })
    onChange(list)
    grab(e, list, list.findIndex((p) => p.at === at), r.height)
  }
  const press = (i: number) => (e: React.KeyboardEvent) => {
    const p = points[i], up = e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowDown' ? -0.05 : 0, along = e.key === 'ArrowRight' ? 0.1 : e.key === 'ArrowLeft' ? -0.1 : 0, gone = e.key === 'Delete' || e.key === 'Backspace'
    if (!up && !along && !gone) return
    e.preventDefault(); e.stopPropagation()
    if (gone) onChange(points.filter((_, k) => k !== i)); else move(points, i, sourceAfter(pace, p.at, along), p.v + up)
    onDone()
  }
  return (
    <div className="absolute inset-0">
      <svg viewBox={`0 0 ${Math.max(1, width)} 100`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible">
        <polyline points={path} fill="none" stroke="var(--color-brand)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <polyline data-volume-line points={path} fill="none" stroke="transparent" strokeWidth={9} vectorEffect="non-scaling-stroke" className="cursor-copy touch-none [pointer-events:stroke]" onPointerDown={pull} />
      </svg>
      {points.map((p, i) => p.at >= from && p.at <= to && (
        <span key={i} role="slider" tabIndex={0} data-point aria-label={`Volume ${playedFor(pace, from, p.at).toFixed(1)} seconds in`} aria-valuemin={0} aria-valuemax={LOUDEST * 100} aria-valuenow={Math.round(p.v * 100)} aria-valuetext={`${Math.round(p.v * 100)}%`}
          onPointerDown={(e) => grab(e, points, i, e.currentTarget.parentElement!.getBoundingClientRect().height)} onKeyDown={press(i)}
          className="absolute z-10 size-3 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border-2 border-brand bg-white" style={{ left: x(p.at), top: `${y(p.v)}%` }} />
      ))}
    </div>
  )
}
