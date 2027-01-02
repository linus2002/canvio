import { LEVEL_RATE } from './loudness'

/* Finds out how two recordings of the same moment belong together, by what can be heard in both. */

/** Changes in loudness say more than loudness itself: another microphone is louder, but a clap is a clap. */
function rises(l: Float32Array): Float32Array {
  const out = new Float32Array(l.length)
  let sum = 0
  for (let i = 1; i < l.length; i++) { out[i] = Math.max(0, Math.log10(l[i] + 0.003) - Math.log10(l[i - 1] + 0.003)); sum += out[i] }
  const mean = sum / Math.max(1, l.length)
  for (let i = 0; i < out.length; i++) out[i] -= mean
  return out
}

/**
 * Seconds to add to a moment of `b` to get the same moment of `a`, or null when they do not clearly match.
 * It only answers when one fit is far better than every other one.
 */
export function offsetBetween(a: Float32Array, b: Float32Array): number | null {
  const x = rises(a), y = rises(b), least = Math.round(Math.min(3 * LEVEL_RATE, Math.min(a.length, b.length) / 2))
  if (least < LEVEL_RATE) return null
  const energy = (l: Float32Array) => { const s = new Float64Array(l.length + 1); for (let i = 0; i < l.length; i++) s[i + 1] = s[i] + l[i] * l[i]; return s }, ex = energy(x), ey = energy(y)
  const score = new Float32Array(x.length + y.length)
  let best = -1, top = 0
  for (let by = least - y.length; by <= x.length - least; by++) {
    const from = Math.max(0, by), to = Math.min(x.length, by + y.length)
    let sum = 0
    for (let i = from; i < to; i++) sum += x[i] * y[i - by]
    const power = Math.sqrt((ex[to] - ex[from]) * (ey[to - by] - ey[from - by])), s = power > 1e-6 ? sum / power : 0
    score[by + y.length] = s
    if (s > top) { top = s; best = by + y.length }
  }
  if (best < 0 || top < 0.35) return null
  let second = 0
  for (let i = 0; i < score.length; i++) if (Math.abs(i - best) > LEVEL_RATE / 5 && score[i] > second) second = score[i]
  if (top < second * 1.25) return null
  // Between two measurements, where the top of the curve really is.
  const l = score[best - 1] ?? 0, r = score[best + 1] ?? 0, bend = l - 2 * top + r
  return (best - y.length + (bend < 0 ? (l - r) / (2 * bend) : 0)) / LEVEL_RATE
}
