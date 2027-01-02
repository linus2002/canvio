import type { VideoPoint } from '@/types'
import { lineAt } from './loudness'

/* Speed that changes along the way. Points are moments of the file with a speed, and it goes evenly from one to the next.
   Everything is worked out exactly, so picture and sound cannot drift apart. */

export interface Paced { speed?: number; ramp?: VideoPoint[] }
export const SLOWEST = 0.1, FASTEST = 8

export const speedAt = (x: Paced, at: number): number => (x.ramp?.length ? lineAt(x.ramp, at) : x.speed ?? 1)

/** Seconds it takes to play the file from one moment to a later one. Negative when `to` comes first. */
export function playedFor(x: Paced, from: number, to: number): number {
  if (!x.ramp?.length) return (to - from) / (x.speed ?? 1)
  if (to < from) return -playedFor(x, to, from)
  const stops = [from, ...x.ramp.map((p) => p.at).filter((t) => t > from && t < to), to]
  let sum = 0
  for (let i = 1; i < stops.length; i++) {
    const a = speedAt(x, stops[i - 1]), b = speedAt(x, stops[i]), d = stops[i] - stops[i - 1]
    sum += Math.abs(b - a) < 1e-6 ? d / a : (d * Math.log(b / a)) / (b - a)
  }
  return sum
}

/** The moment of the file that is reached after playing for `t` seconds from `from`. */
export function sourceAfter(x: Paced, from: number, t: number): number {
  if (!x.ramp?.length) return from + t * (x.speed ?? 1)
  const way = t < 0 ? -1 : 1, next = way > 0 ? x.ramp.map((p) => p.at).filter((p) => p > from) : x.ramp.map((p) => p.at).filter((p) => p < from).reverse()
  let at = from, left = Math.abs(t)
  for (const stop of next) {
    const a = speedAt(x, at), b = speedAt(x, stop), d = Math.abs(stop - at), k = (b - a) / d, takes = Math.abs(b - a) < 1e-6 ? d / a : Math.log(b / a) / k
    if (takes >= left) return at + way * (Math.abs(b - a) < 1e-6 ? left * a : (a / k) * (Math.exp(k * left) - 1))
    at = stop
    left -= takes
  }
  return at + way * left * speedAt(x, at)
}

/** Ready-made changes. Places run from 0 to 1 over the part that is used. */
export const RAMPS: { id: string; label: string; points: [number, number][] }[] = [
  { id: 'faster', label: 'Gets faster', points: [[0, 1], [1, 3]] },
  { id: 'slower', label: 'Gets slower', points: [[0, 1], [1, 0.35]] },
  { id: 'moment', label: 'Slow in the middle', points: [[0.25, 1], [0.4, 0.3], [0.6, 0.3], [0.75, 1]] },
  { id: 'hero', label: 'Fast, slow, fast', points: [[0.2, 3], [0.4, 0.4], [0.6, 0.4], [0.8, 3]] },
  { id: 'skip', label: 'Fast in the middle', points: [[0.15, 1], [0.35, 4], [0.65, 4], [0.85, 1]] },
]
export const rampFor = (id: string, from: number, to: number): VideoPoint[] => RAMPS.find((r) => r.id === id)!.points.map(([p, v]) => ({ at: from + (to - from) * p, v }))
