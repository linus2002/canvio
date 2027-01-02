import type { TintMode } from '@/types'

/* Surfaces for the texture and grain effects. They are worked out here, always the same way, so nothing has to be
   downloaded and a photo looks the same on every computer. Every tile but the light leak meets itself at the edges. */

export interface Tile { id: string; name: string; size: number; mode: TintMode; /** How often it repeats along the longest side. Zero stretches it over the photo. */ times: number; /** Four numbers for each point, made once. */ pixels: () => Uint8ClampedArray }

/** Evenly spread numbers that are the same every time. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

/** Soft clouds: several sizes of smoothed noise on top of each other, each wrapping around. */
function clouds(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  for (let o = 0, n = cells, amp = 0.5; o < octaves; o++, n *= 2, amp /= 2) {
    const roll = dice(seed + o), grid = Float32Array.from({ length: n * n }, roll), step = n / size
    for (let y = 0; y < size; y++) {
      const gy = y * step, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy), a = (y0 % n) * n, b = ((y0 + 1) % n) * n
      for (let x = 0; x < size; x++) {
        const gx = x * step, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), l = x0 % n, r = (x0 + 1) % n
        const top = grid[a + l] + (grid[a + r] - grid[a + l]) * sx, low = grid[b + l] + (grid[b + r] - grid[b + l]) * sx
        out[y * size + x] += (top + (low - top) * sy) * amp
      }
    }
  }
  return out
}

const grey = (size: number, value: (x: number, y: number, i: number) => number): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(size * size * 4)
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = value(x, y, i) * 255; d[i * 4 + 3] = 255 }
  return d
}
/** Marks that are drawn: each is a soft dot, and anything that runs over an edge comes back on the other side. */
function dots(size: number, plot: (put: (x: number, y: number, r: number, v: number) => void, roll: () => number) => void, seed: number): Uint8ClampedArray {
  const v = new Float32Array(size * size)
  plot((cx, cy, r, k) => {
    const n = Math.ceil(r) + 1
    for (let y = Math.floor(cy) - n; y <= cy + n; y++) for (let x = Math.floor(cx) - n; x <= cx + n; x++) { const i = ((y % size) + size) % size * size + ((x % size) + size) % size; v[i] = Math.max(v[i], k * Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x - cx, y - cy)))) }
  }, dice(seed))
  return grey(size, (_x, _y, i) => v[i])
}
const once = (make: () => Uint8ClampedArray) => { let made: Uint8ClampedArray | undefined; return () => (made ??= make()) }
const S = 1024

export const NOISE: Tile = {
  id: 'noise', name: 'Noise', size: 512, mode: 'normal', times: 0,
  pixels: once(() => { const roll = dice(7), d = new Uint8ClampedArray(512 * 512 * 4); for (let i = 0; i < d.length; i += 4) { for (let c = 0; c < 3; c++) d[i + c] = (0.5 + (roll() + roll() - 1) * 0.5) * 255; d[i + 3] = 255 } return d }),
}

export const TEXTURES: Tile[] = [
  { id: 'paper', name: 'Paper', size: S, mode: 'overlay', times: 2, pixels: once(() => { const a = clouds(S, 8, 7, 11), b = clouds(S, 128, 3, 23); return grey(S, (_x, _y, i) => 0.5 + (a[i] - 0.5) * 0.55 + (b[i] - 0.44) * 0.75) }) },
  { id: 'canvas', name: 'Canvas', size: S, mode: 'overlay', times: 3, pixels: once(() => { const a = clouds(S, 64, 4, 31); return grey(S, (x, y, i) => { const over = (Math.floor(x / 16) + Math.floor(y / 16)) % 2, w = Math.sin(((over ? x : y) % 16) / 16 * Math.PI); return 0.24 + w * 0.42 + (a[i] - 0.47) * 0.35 }) }) },
  { id: 'concrete', name: 'Concrete', size: S, mode: 'overlay', times: 1.5, pixels: once(() => { const a = clouds(S, 4, 8, 41), b = clouds(S, 32, 5, 47); return grey(S, (_x, _y, i) => 0.5 + (a[i] - 0.5) * 1.1 - Math.max(0, b[i] - 0.62) * 2.6) }) },
  { id: 'dust', name: 'Dust', size: S, mode: 'screen', times: 2, pixels: once(() => dots(S, (put, roll) => { for (let i = 0; i < 900; i++) put(roll() * S, roll() * S, 0.4 + roll() ** 4 * 4, 0.25 + roll() * 0.7); for (let i = 0; i < 26; i++) { let x = roll() * S, y = roll() * S, a = roll() * 6.28; for (let j = 0, n = 30 + roll() * 60; j < n; j++) { put(x, y, 0.7, 0.55); a += (roll() - 0.5) * 0.35; x += Math.cos(a); y += Math.sin(a) } } }, 53)) },
  { id: 'scratches', name: 'Scratches', size: S, mode: 'screen', times: 2, pixels: once(() => dots(S, (put, roll) => { for (let i = 0; i < 46; i++) { let x = roll() * S, y = roll() * S; const lean = (roll() - 0.5) * 0.12, v = 0.2 + roll() * 0.6; for (let j = 0, n = 80 + roll() * 700; j < n; j++) { if (roll() > 0.06) put(x, y, 0.5, v * (0.5 + roll() * 0.5)); x += lean + (roll() - 0.5) * 0.3; y++ } } }, 61)) },
  { id: 'halftone', name: 'Print dots', size: S, mode: 'overlay', times: 4, pixels: once(() => grey(S, (x, y) => 0.5 + 0.42 * Math.sin((x / S) * Math.PI * 64) * Math.sin((y / S) * Math.PI * 64))) },
  { id: 'leak', name: 'Light leak', size: 512, mode: 'screen', times: 0, pixels: once(() => { const a = clouds(512, 3, 3, 71), d = new Uint8ClampedArray(512 * 512 * 4); for (let y = 0, i = 0; y < 512; y++) for (let x = 0; x < 512; x++, i++) { const u = x / 512, v = y / 512, s = Math.max(0, 1 - Math.hypot((u - 1.02) * 1.5, v - 0.25) * 1.25) ** 1.4 + Math.max(0, 1 - Math.hypot(u + 0.06, (v - 0.95) * 1.3) * 2) ** 1.6 * 0.7, k = s * (0.55 + a[i] * 0.9); d[i * 4] = 255 * Math.min(1, k * 1.15); d[i * 4 + 1] = 255 * Math.min(1, k * k * 0.62); d[i * 4 + 2] = 255 * Math.min(1, k * k * k * 0.3); d[i * 4 + 3] = 255 } return d }) },
]

const made = new Map<string, HTMLCanvasElement | OffscreenCanvas>()
/** A tile as a picture, for the graphics card. */
export function bitmap(t: Tile): HTMLCanvasElement | OffscreenCanvas {
  let c = made.get(t.id)
  // The export worker has no page to make a canvas with.
  if (!c) { c = typeof document === 'undefined' ? new OffscreenCanvas(t.size, t.size) : document.createElement('canvas'); c.width = c.height = t.size; (c.getContext('2d') as CanvasRenderingContext2D).putImageData(new ImageData(new Uint8ClampedArray(t.pixels()), t.size, t.size), 0, 0); made.set(t.id, c) }
  return c
}
