import type { VideoKey } from '@/types'

/* Finds the colour of a green screen. Nothing here needs the page. */

export const KEY_START = { tolerance: 0.35, softness: 0.15, spill: 0.5 }
/** A usual green, for when the picture itself gives no answer. */
export const GREEN = '#00b140'

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** The strong colour that covers most of the edge of a picture, or null when the edge is grey or has no main colour. */
export function edgeColor({ data, width, height }: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }): string | null {
  const rim = Math.max(1, Math.round(Math.min(width, height) * 0.08)), bins = new Map<number, [number, number, number, number]>()
  let seen = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // The lower edge is left out: that is where people stand.
    if (y >= rim && x >= rim && x < width - rim) continue
    const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]
    seen++
    if (data[i + 3] < 128 || Math.max(r, g, b) - Math.min(r, g, b) < 40) continue
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b), hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 4
    const key = Math.round(hue) % 24, bin = bins.get(key) ?? [0, 0, 0, 0]
    bin[0]++; bin[1] += r; bin[2] += g; bin[3] += b
    bins.set(key, bin)
  }
  const best = [...bins.values()].sort((a, b) => b[0] - a[0])[0]
  return best && best[0] > seen * 0.2 ? hex(best[1] / best[0], best[2] / best[0], best[3] / best[0]) : null
}

/** The colour around a point, averaged so that noise in the footage does not decide. */
export function colorAround({ data, width, height }: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }): string {
  let r = 0, g = 0, b = 0
  const n = width * height
  for (let i = 0; i < n * 4; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2] }
  return hex(r / n, g / n, b / n)
}

export const keyOf = (color: string | null): VideoKey => ({ color: color ?? GREEN, ...KEY_START })
