import type { VideoPoint } from '@/types'

/* How loud things are over time. Pure arithmetic, used by the preview, the export and the timeline. */

/** Measurements of a file per second. Each is the loudest moment of its twentieth of a second or so, from 0 to 1. */
export const LEVEL_RATE = 50
/** Loudness by library file. Null means the file makes no sound. */
export type Levels = ReadonlyMap<string, Float32Array | null>

/** The volume line at a moment of the file. It runs straight from point to point, and level before the first and after the last. */
export function lineAt(points: VideoPoint[] | undefined, at: number): number {
  if (!points?.length) return 1
  const i = points.findIndex((p) => p.at > at)
  if (i === 0) return points[0].v
  if (i < 0) return points.at(-1)!.v
  const a = points[i - 1], b = points[i]
  return a.v + ((b.v - a.v) * (at - a.at)) / (b.at - a.at)
}
export const putPoint = (points: VideoPoint[] | undefined, p: VideoPoint): VideoPoint[] => [...(points ?? []).filter((x) => Math.abs(x.at - p.at) > 0.02), p].sort((a, b) => a.at - b.at)

/** An outline of how loud a stretch of a file is, for a drawing that is `columns` wide and runs from 0 to 2 in height. */
export function waveShape(levels: Float32Array, from: number, to: number, columns: number, volume: number, points?: VideoPoint[], /** The moment of the file at a share of the way, when it does not go evenly. */ along?: (share: number) => number): string {
  const top: number[] = [], even = ((to - from) * LEVEL_RATE) / columns
  for (let i = 0; i < columns; i++) {
    const a = along ? along(i / columns) * LEVEL_RATE : from * LEVEL_RATE + i * even, step = along ? along((i + 1) / columns) * LEVEL_RATE - a : even
    let m = 0
    for (let k = Math.max(0, Math.floor(a)); k < Math.max(a + step, Math.floor(a) + 1) && k < levels.length; k++) if (levels[k] > m) m = levels[k]
    top.push(Math.min(1, Math.max(0.02, m * volume * lineAt(points, a / LEVEL_RATE))))
  }
  const at = (v: number) => v.toFixed(2)
  return `M0 1${top.map((v, i) => `L${i} ${at(1 - v)}L${i + 1} ${at(1 - v)}`).join('')}L${columns} 1${top.map((v, i) => [v, i] as const).reverse().map(([v, i]) => `L${i + 1} ${at(1 + v)}L${i} ${at(1 + v)}`).join('')}Z`
}

interface Voice { assetId: string; start: number; end: number; in: number; speed: number; at?: (t: number) => number; gain: (t: number) => number }
const STEP = 0.05, HEARD = 0.03, GAP = 0.7, DOWN = 0.25, UP = 0.6

/** Says from 0 to 1 how much something is being heard, moving gently. Short pauses between words count as speech. */
export function presence(voices: Voice[], levels: Levels, total: number): (t: number) => number {
  const n = Math.ceil(total / STEP) + 2, p = new Float32Array(n)
  for (const v of voices) {
    const l = levels.get(v.assetId)
    if (!l) continue
    for (let i = Math.max(0, Math.floor(v.start / STEP)); i < n && i * STEP < v.end; i++) {
      const t = i * STEP
      if (t < v.start || p[i]) continue
      const a = (v.at?.(t) ?? v.in + (t - v.start) * v.speed) * LEVEL_RATE, b = v.at ? Math.max(a + 1e-6, v.at(t + STEP) * LEVEL_RATE) : a + STEP * v.speed * LEVEL_RATE
      let top = 0
      for (let k = Math.max(0, Math.floor(a)); k < b && k < l.length; k++) if (l[k] > top) top = l[k]
      if (top * v.gain(t) > HEARD) p[i] = 1
    }
  }
  let last = -Infinity
  for (let i = 0; i < n; i++) if (p[i] === 1) { if (i - last > 1 && (i - last) * STEP <= GAP) p.fill(1, last, i); last = i }
  for (let i = 1; i < n; i++) p[i] = Math.max(p[i], p[i - 1] - STEP / UP)
  // It starts going down just before the voice, so the first word is clear.
  for (let i = n - 2; i >= 0; i--) p[i] = Math.max(p[i], p[i + 1] - STEP / DOWN)
  return (t) => { const x = Math.max(0, t / STEP), i = Math.floor(x), a = p[Math.min(i, n - 1)], b = p[Math.min(i + 1, n - 1)]; return a + (b - a) * (x - i) }
}

/* Keeping the mix from clipping */

export const BLOCK = 64
const CEILING = 0.98, BEFORE = 5, AFTER = 120
/** How many blocks around a stretch decide its loudness. */
export const REACH = Math.max(BEFORE, AFTER)
/**
 * Turns loud moments down smoothly instead of cutting their tops off. `peaks` holds the loudest sample of each block, with REACH
 * extra blocks on both sides. Gives the loudness at the edge of every block in between, or null when nothing is too loud.
 */
export function limit(peaks: Float32Array): Float32Array | null {
  if (!peaks.some((p) => p > CEILING)) return null
  const n = peaks.length, env = new Float32Array(n).fill(1)
  for (let b = 0; b < n; b++) {
    if (peaks[b] <= CEILING) continue
    const need = CEILING / peaks[b]
    for (let k = -BEFORE; k <= AFTER; k++) {
      const at = b + k
      if (at < 0 || at >= n) continue
      const v = need + (1 - need) * (k < 0 ? -k / BEFORE : k / AFTER)
      if (v < env[at]) env[at] = v
    }
  }
  const count = n - REACH * 2, out = new Float32Array(count + 1)
  // The lower of two neighbours at their edge keeps the line between two edges under what each block needs.
  for (let i = 0; i <= count; i++) out[i] = Math.min(env[REACH + i - 1], env[Math.min(n - 1, REACH + i)])
  return out
}
