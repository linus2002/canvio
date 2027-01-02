import { blank, bounds, boxes, type Area, type Mask, type Pic } from './masks'

/* Retouching: what each brush does to a pixel, blending a patch into its place, and filling a hole from the rest of the
   photo. Plain code, so it runs in a worker and in tests. */

export type Brush = 'redeye' | 'smooth' | 'teeth' | 'eyes' | 'wrinkles'
const light = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114
const clampTo = (v: number, top: number) => (v < 0 ? 0 : v > top ? top : v)

/** What a brush makes of a box of the photo. Always worked out from the photo as it was before the stroke, so going over a spot twice changes nothing more. */
export function touched(from: Pic, a: Area, brush: Brush, o: { size: number }): Uint8ClampedArray {
  const { width: W, height: H, data } = from, out = new Uint8ClampedArray(a.w * a.h * 4)
  const put = (x: number, y: number, r: number, g: number, b: number, al: number) => { const i = ((y - a.y) * a.w + x - a.x) * 4; out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = al }
  const each = (fn: (x: number, y: number, i: number) => void) => { for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) fn(x, y, (y * W + x) * 4) }
  if (brush === 'redeye') {
    each((x, y, i) => { const r = data[i], g = data[i + 1], b = data[i + 2], mid = (g + b) / 2, k = clampTo((r / (mid + 1) - 1.6) / 0.5, 1); const dark = mid * 0.9; put(x, y, r + (dark - r) * k, g + (dark - g) * k * 0.3, b + (dark - b) * k * 0.3, data[i + 3]) })
    return out
  }
  if (brush === 'teeth') {
    // Yellow is taken out and the tone lifted; lips and gums are red and stay as they are.
    each((x, y, i) => { const r = data[i], g = data[i + 1], b = data[i + 2], l = light(r, g, b), red = clampTo((r - g - 18) / 40, 1), k = (1 - red) * clampTo((l - 50) / 60, 1), up = l + (255 - l) * 0.16; put(x, y, r + (up + (r - l) * 0.35 - r) * k, g + (up + (g - l) * 0.35 - g) * k, b + (up + (b - l) * 0.35 - b) * k, data[i + 3]) })
    return out
  }
  if (brush === 'eyes') {
    each((x, y, i) => { const r = data[i], g = data[i + 1], b = data[i + 2], l = light(r, g, b), up = clampTo((l / 255 - 0.42) * 1.28 + 0.52, 1) * 255; const k = (up + 6) / (l + 6); put(x, y, l * k + (r - l) * k * 1.12, l * k + (g - l) * k * 1.12, l * k + (b - l) * k * 1.12, data[i + 3]) })
    return out
  }
  // Skin and wrinkles need the surroundings of every pixel.
  const r = Math.max(2, Math.round(o.size * (brush === 'smooth' ? 0.11 : 0.16))), x0 = Math.max(0, a.x - r * 2), y0 = Math.max(0, a.y - r * 2), x1 = Math.min(W, a.x + a.w + r * 2), y1 = Math.min(H, a.y + a.h + r * 2), w = x1 - x0, h = y1 - y0
  const plane = (c: number) => { const p = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p[y * w + x] = data[((y + y0) * W + x + x0) * 4 + c]; return p }
  const rgb = [plane(0), plane(1), plane(2)]
  if (brush === 'wrinkles') {
    // Lines are darker than the skin around them. Only those are lifted, so pores and light stay.
    const near = rgb.map((p) => boxes(p, w, h, r, 2))
    each((x, y, i) => { const q = (y - y0) * w + x - x0, d = light(near[0][q] - data[i], near[1][q] - data[i + 1], near[2][q] - data[i + 2]), k = clampTo((d - 2) / 14, 1) * clampTo((95 - d) / 40, 1) * 0.85; put(x, y, data[i] + (near[0][q] - data[i]) * k, data[i + 1] + (near[1][q] - data[i + 1]) * k, data[i + 2] + (near[2][q] - data[i + 2]) * k, data[i + 3]) })
    return out
  }
  // Skin: small differences are evened out and real edges kept, with some of the finest grain put back.
  const strict = 260, soft = rgb.map((p) => {
    const sq = p.map((v) => v * v), mean = boxes(p, w, h, r), va = boxes(sq, w, h, r), k = new Float32Array(p.length), b = new Float32Array(p.length)
    for (let i = 0; i < p.length; i++) { const v = Math.max(0, va[i] - mean[i] * mean[i]); k[i] = v / (v + strict); b[i] = mean[i] * (1 - k[i]) }
    const mk = boxes(k, w, h, r), mb = boxes(b, w, h, r), fine = boxes(p, w, h, 1), res = new Float32Array(p.length)
    for (let i = 0; i < p.length; i++) res[i] = mk[i] * p[i] + mb[i] + (p[i] - fine[i]) * 0.35
    return res
  })
  each((x, y, i) => { const q = (y - y0) * w + x - x0; put(x, y, soft[0][q], soft[1][q], soft[2][q], data[i + 3]) })
  return out
}

/** Fills `hole` so it runs smoothly from edge to edge. Works on any number of values for each pixel, from a small copy up. */
export function membrane(v: Float32Array, n: number, hole: Uint8Array, w: number, h: number): void {
  if (w > 6 && h > 6) {
    const sw = Math.ceil(w / 2), sh = Math.ceil(h / 2), sv = new Float32Array(sw * sh * n), sm = new Uint8Array(sw * sh)
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      let c = 0
      const o = y * sw + x
      for (let yy = y * 2; yy < Math.min(h, y * 2 + 2); yy++) for (let xx = x * 2; xx < Math.min(w, x * 2 + 2); xx++) { const p = yy * w + xx; if (!hole[p]) { c++; for (let k = 0; k < n; k++) sv[o * n + k] += v[p * n + k] } }
      if (c) for (let k = 0; k < n; k++) sv[o * n + k] /= c; else sm[o] = 1
    }
    if (sm.some((x) => !x)) { membrane(sv, n, sm, sw, sh); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; if (hole[p]) { const o = (y >> 1) * sw + (x >> 1); for (let k = 0; k < n; k++) v[p * n + k] = sv[o * n + k] } } }
  }
  for (let t = 0; t < 40; t++) for (let y = 0; y < h; y++) for (let x = (y + t) & 1; x < w; x += 2) {
    const p = y * w + x
    if (!hole[p]) continue
    const a = x ? p - 1 : p + 1, b = x < w - 1 ? p + 1 : p - 1, c = y ? p - w : p + w, d = y < h - 1 ? p + w : p - w
    for (let k = 0; k < n; k++) { const now = v[p * n + k]; v[p * n + k] = now + 1.5 * ((v[a * n + k] + v[b * n + k] + v[c * n + k] + v[d * n + k]) / 4 - now) }
  }
}

const around = (b: Area, by: number, w: number, h: number): Area => { const x = Math.max(0, Math.floor(b.x - by)), y = Math.max(0, Math.floor(b.y - by)); return { x, y, w: Math.min(w, Math.ceil(b.x + b.w + by)) - x, h: Math.min(h, Math.ceil(b.y + b.h + by)) - y } }
export const cutPic = (p: Pic, a: Area): Pic => { const data = new Uint8ClampedArray(a.w * a.h * 4); for (let y = 0; y < a.h; y++) data.set(p.data.subarray(((y + a.y) * p.width + a.x) * 4, ((y + a.y) * p.width + a.x + a.w) * 4), y * a.w * 4); return { width: a.w, height: a.h, data } }
export const cutMask = (m: Mask, a: Area): Mask => { const d = new Uint8ClampedArray(a.w * a.h); for (let y = 0; y < a.h; y++) d.set(m.d.subarray((y + a.y) * m.w + a.x, (y + a.y) * m.w + a.x + a.w), y * a.w); return { w: a.w, h: a.h, d } }

export interface Patch { area: Area; data: Uint8ClampedArray }
/** Puts new colours in a box, as far as the mask says. */
const laid = (img: Pic, a: Area, m: Mask, colour: (q: number, c: number) => number): Patch => {
  const data = cutPic(img, a).data
  for (let q = 0; q < a.w * a.h; q++) { const k = m.d[q] / 255; if (k) { for (let c = 0; c < 3; c++) data[q * 4 + c] += (colour(q, c) - data[q * 4 + c]) * k; data[q * 4 + 3] = Math.max(data[q * 4 + 3], m.d[q]) } }
  return { area: a, data }
}

/** Takes a spot away: finds a clean place nearby that looks like the surroundings, and blends it in so no edge shows. */
export function heal(img: Pic, spot: Mask): Patch | null {
  const b = bounds(spot)
  if (!b) return null
  const a = around(b, 3, img.width, img.height), m = cutMask(spot, a), { width: W, height: H, data } = img, hole = new Uint8Array(a.w * a.h)
  for (let q = 0; q < hole.length; q++) hole[q] = m.d[q] > 2 ? 1 : 0
  const ring: number[] = []
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const q = y * a.w + x; if (!hole[q] && ((x && hole[q - 1]) || (x < a.w - 1 && hole[q + 1]) || (y && hole[q - a.w]) || (y < a.h - 1 && hole[q + a.w]))) ring.push(q) }
  const size = Math.max(a.w, a.h), within = (dx: number, dy: number) => a.x + dx >= 0 && a.y + dy >= 0 && a.x + dx + a.w <= W && a.y + dy + a.h <= H && (Math.abs(dx) >= a.w || Math.abs(dy) >= a.h)
  const score = (dx: number, dy: number): number => {
    // How the edge fits, and how calm the inside is, so one blemish is not replaced with another.
    let sum = 0, n = 0
    for (let k = 0; k < ring.length; k += Math.max(1, Math.floor(ring.length / 160))) { const q = ring[k], p = ((Math.floor(q / a.w) + a.y) * W + (q % a.w) + a.x) * 4, j = p + (dy * W + dx) * 4; for (let c = 0; c < 3; c++) { const d = data[p + c] - data[j + c]; sum += d * d } n++ }
    const mean = [0, 0, 0]; let va = 0, t = 0
    for (let q = 0; q < hole.length; q += Math.max(1, Math.floor(hole.length / 200))) if (hole[q]) { const j = ((Math.floor(q / a.w) + a.y + dy) * W + (q % a.w) + a.x + dx) * 4; for (let c = 0; c < 3; c++) { mean[c] += data[j + c]; va += data[j + c] ** 2 } t++ }
    return sum / (n || 1) + (t ? (va - (mean[0] ** 2 + mean[1] ** 2 + mean[2] ** 2) / t) / t : 0) * 0.6
  }
  let best: [number, number] | null = null, least = Infinity
  for (const far of [1.05, 1.4, 1.9, 2.6, 3.6]) for (let k = 0; k < 20; k++) { const t = (k / 20) * Math.PI * 2, dx = Math.round(Math.cos(t) * size * far), dy = Math.round(Math.sin(t) * size * far); if (!within(dx, dy)) continue; const s = score(dx, dy) * (0.9 + far * 0.1); if (s < least) { least = s; best = [dx, dy] } }
  // No room for a whole patch: the hole is filled from its edges and the rest of the photo instead.
  if (!best) return fill(img, spot)
  const [dx, dy] = best, diff = new Float32Array(a.w * a.h * 3), from = (q: number, c: number) => data[((Math.floor(q / a.w) + a.y + dy) * W + (q % a.w) + a.x + dx) * 4 + c]
  for (let q = 0; q < hole.length; q++) if (!hole[q]) { const p = ((Math.floor(q / a.w) + a.y) * W + (q % a.w) + a.x) * 4; for (let c = 0; c < 3; c++) diff[q * 3 + c] = data[p + c] - from(q, c) }
  membrane(diff, 3, hole, a.w, a.h)
  return laid(img, a, m, (q, c) => clampTo(from(q, c) + diff[q * 3 + c], 255))
}

/* Filling a hole from the rest of the photo. From a small copy up to full size, every spot in the hole looks for the place
   outside it that fits best (the PatchMatch search), and takes the average of what those places hold. */

interface Level { w: number; h: number; c: Float32Array; hole: Uint8Array; /** Seen and matched, but never copied: the subject. */ no?: Uint8Array; bad: Uint8Array }
const HALF = 3
let seed = 1
/** The same hole is always filled the same way. */
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }

function halve(l: Level): Level {
  const w = Math.ceil(l.w / 2), h = Math.ceil(l.h / 2), c = new Float32Array(w * h * 3), hole = new Uint8Array(w * h), no = l.no && new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0
    const o = y * w + x
    for (let yy = y * 2; yy < Math.min(l.h, y * 2 + 2); yy++) for (let xx = x * 2; xx < Math.min(l.w, x * 2 + 2); xx++) { const p = yy * l.w + xx; if (no && l.no![p]) no[o] = 1; if (!l.hole[p]) { n++; for (let k = 0; k < 3; k++) c[o * 3 + k] += l.c[p * 3 + k] } }
    if (n) for (let k = 0; k < 3; k++) c[o * 3 + k] /= n; else hole[o] = 1
  }
  return ready(w, h, c, hole, no)
}
/** Marks the centres whose surroundings touch the hole or the subject; nothing may be copied from those. */
function ready(w: number, h: number, c: Float32Array, hole: Uint8Array, no?: Uint8Array): Level {
  const f = boxes(no ? Float32Array.from(hole, (v, p) => v | no[p]) : Float32Array.from(hole), w, h, HALF), bad = new Uint8Array(w * h)
  for (let p = 0; p < bad.length; p++) { const x = p % w, y = (p / w) | 0; bad[p] = f[p] > 1e-4 || x < HALF || y < HALF || x >= w - HALF || y >= h - HALF ? 1 : 0 }
  return { w, h, c, hole, no, bad }
}

/** A smaller level's values in the size of a larger one, without steps. */
function spread(v: Float32Array, n: number, w: number, h: number, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H * n)
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / H - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), b = fy - y0
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / W - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), a = fx - x0
      for (let k = 0; k < n; k++) out[(y * W + x) * n + k] = (v[(y0 * w + x0) * n + k] * (1 - a) + v[(y0 * w + x1) * n + k] * a) * (1 - b) + (v[(y1 * w + x0) * n + k] * (1 - a) + v[(y1 * w + x1) * n + k] * a) * b
    }
  }
  return out
}
/** How much colours count that leave the ones a photo ends with. */
const PULL = 4, GIVE = 1
/** How much the colours change around each place: little in a sky, much on a coast. Carried on into the hole. */
function variety(l: Level): Float32Array {
  const n = l.w * l.h, known = Float32Array.from(l.hole, (v) => 1 - v), part = boxes(known, l.w, l.h, 1), out = new Float32Array(n)
  for (let k = 0; k < 3; k++) {
    const one = Float32Array.from(known, (v, p) => v * l.c[p * 3 + k]), m = boxes(one, l.w, l.h, 1), s = boxes(one.map((v) => v * v), l.w, l.h, 1)
    for (let p = 0; p < n; p++) if (part[p] > 0.01) out[p] += Math.max(0, s[p] / part[p] - (m[p] / part[p]) ** 2)
  }
  for (let p = 0; p < n; p++) out[p] = Math.sqrt(out[p])
  membrane(out, 1, l.hole, l.w, l.h)
  return out
}

/** Takes away the line between a photo and its new room: the small step in colour at the edge is carried outwards. */
function even({ w, h, c, hole }: Level): void {
  const F = 4, sw = Math.ceil(w / F), sh = Math.ceil(h / F), n = sw * sh, count = new Float32Array(n), sums = [0, 1, 2].map(() => new Float32Array(n))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if (!hole[p]) continue
    for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !hole[q]) { const o = ((y / F) | 0) * sw + ((x / F) | 0); count[o]++; for (let k = 0; k < 3; k++) sums[k][o] += c[q * 3 + k] - c[p * 3 + k] }
  }
  const some = boxes(count, sw, sh, 4), soft = sums.map((s) => boxes(s, sw, sh, 4)), v = new Float32Array(n * 3), none = Uint8Array.from(count, (x) => (x ? 0 : 1))
  if (!none.includes(0)) return
  // A real edge in the photo is no step to even out, so it is never much.
  for (let o = 0; o < n; o++) if (count[o]) for (let k = 0; k < 3; k++) v[o * 3 + k] = Math.max(-12, Math.min(12, soft[k][o] / some[o]))
  membrane(v, 3, none, sw, sh)
  const add = spread(v, 3, sw, sh, w, h)
  for (let p = 0; p < hole.length; p++) if (hole[p]) for (let k = 0; k < 3; k++) c[p * 3 + k] += add[p * 3 + k]
}

/** `along` is for room around a photo: what is copied has to keep to the soft colours the photo ends with, so neither its subject nor the shades of its sky come back in the wrong place. Nothing of `keepOut` is copied, unless little else is left. */
export function fill(img: Pic, hole: Mask, onProgress?: (share: number) => void, along = false, keepOut?: Mask): Patch | null {
  const b = bounds(hole)
  if (!b) return null
  seed = 1
  const reach = Math.max(48, Math.max(b.w, b.h) * 1.2), a = around(b, reach, img.width, img.height), pic = cutPic(img, a), m = cutMask(hole, a), n = a.w * a.h
  const c = new Float32Array(n * 3), h0 = new Uint8Array(n)
  for (let p = 0; p < n; p++) { h0[p] = m.d[p] > 2 || pic.data[p * 4 + 3] < 128 ? 1 : 0; for (let k = 0; k < 3; k++) c[p * 3 + k] = h0[p] ? 0 : pic.data[p * 4 + k] }
  if (!h0.includes(0)) return null
  const out = keepOut && cutMask(keepOut, a).d, first = ready(a.w, a.h, c, h0, out && Uint8Array.from(out, (v) => (v > 40 ? 1 : 0))), enough = first.bad.reduce((s, v) => s + 1 - v, 0) > h0.reduce((s, v) => s + 1 - v, 0) * 0.12
  const levels = [enough || !out ? first : ready(a.w, a.h, c, h0)]
  while (Math.min(levels.at(-1)!.w, levels.at(-1)!.h) > 30) { const next = halve(levels.at(-1)!); if (!next.bad.includes(0)) break; levels.push(next) }
  const loose = along ? variety(levels.at(-1)!) : null
  membrane(levels.at(-1)!.c, 3, levels.at(-1)!.hole, levels.at(-1)!.w, levels.at(-1)!.h)
  // Nowhere to copy from, as when nearly everything is to go: a smooth fill is the honest best.
  if (!levels.at(-1)!.bad.includes(0)) { const l = levels[0]; membrane(l.c, 3, l.hole, l.w, l.h); return laid(img, a, m, (q, k) => l.c[q * 3 + k]) }
  const last = levels.at(-1)!, soft = along ? last.c.slice() : null
  let map: Int32Array | null = null, older: Level | null = null
  const cost = levels.map((l) => l.hole.reduce((s, v) => s + v, 0)), all = cost.reduce((s, v) => s + v, 0)
  let done = 0
  for (let i = levels.length - 1; i >= 0; i--) {
    const l: Level = levels[i], { w, h, hole: gap, bad } = l, C = l.c, good: number[] = []
    for (let p = 0; p < bad.length; p++) if (!bad[p]) good.push(p)
    const need: number[] = []
    // Every centre whose surroundings reach into the hole.
    const near = boxes(Float32Array.from(gap), w, h, HALF)
    for (let p = 0; p < near.length; p++) if (near[p] > 1e-4) need.push(p)
    const now: Int32Array = new Int32Array(w * h).fill(-1)
    for (const p of need) {
      const x = p % w, y = (p / w) | 0
      if (map && older) { const o = map[Math.min(older.h - 1, y >> 1) * older.w + Math.min(older.w - 1, x >> 1)]; if (o >= 0) { const q = Math.min(h - 1, ((o / older.w) | 0) * 2 + (y & 1)) * w + Math.min(w - 1, (o % older.w) * 2 + (x & 1)); if (!bad[q]) now[p] = q } }
      if (now[p] < 0) now[p] = good[Math.floor(random() * good.length)]
    }
    if (map && older) {
      // The first colours of this size are copied from where the smaller one found them, so detail is real from the start.
      for (const p of need) if (gap[p]) for (let k = 0; k < 3; k++) C[p * 3 + k] = C[now[p] * 3 + k]
    }
    const guide = soft && spread(soft, 3, last.w, last.h, w, h), give = loose && spread(loose, 1, last.w, last.h, w, h), mean = guide && new Float32Array(w * h * 3)
    if (mean) for (let k = 0; k < 3; k++) { const one = boxes(Float32Array.from({ length: w * h }, (_, p) => C[p * 3 + k]), w, h, HALF); for (let p = 0; p < one.length; p++) mean[p * 3 + k] = one[p] }
    const far = (p: number, q: number, top: number): number => {
      const px = p % w, py = (p / w) | 0
      let sum = 0
      if (guide && give && mean) { const s = p * 3, t = q * 3, off = Math.max(0, Math.hypot(guide[s] - mean[t], guide[s + 1] - mean[t + 1], guide[s + 2] - mean[t + 2]) - give[p] * GIVE - 3); sum = off * off * PULL * 49; if (sum > top) return sum }
      for (let dy = -HALF; dy <= HALF; dy++) {
        if (py + dy < 0 || py + dy >= h) continue
        for (let dx = -HALF; dx <= HALF; dx++) {
          if (px + dx < 0 || px + dx >= w) continue
          const s = (p + dy * w + dx) * 3, t = (q + dy * w + dx) * 3, r = C[s] - C[t], g = C[s + 1] - C[t + 1], bl = C[s + 2] - C[t + 2]
          sum += r * r + g * g + bl * bl
        }
        if (sum > top) return sum
      }
      return sum
    }
    // New room is mostly large and plain, and the smaller sizes have found its places already.
    const rounds = i === 0 ? (along ? 1 : 2) : i === 1 ? (along ? 2 : 3) : 6, dist = new Float32Array(w * h)
    for (let t = 0; t < rounds; t++) {
      for (const p of need) dist[p] = far(p, now[p], Infinity)
      for (let pass = 0; pass < 2; pass++) {
        const back = pass === 1, step = back ? 1 : -1
        for (let k = 0; k < need.length; k++) {
          const p = need[back ? need.length - 1 - k : k], x = p % w, y = (p / w) | 0
          const attempt = (q: number) => { if (q < 0 || q >= w * h || bad[q] || q === now[p]) return; const d = far(p, q, dist[p]); if (d < dist[p]) { dist[p] = d; now[p] = q } }
          // What fits the neighbour mostly fits here too, one pixel on.
          if (x + step >= 0 && x + step < w && now[p + step] >= 0) attempt(now[p + step] - step)
          if (y + step >= 0 && y + step < h && now[p + step * w] >= 0) attempt(now[p + step * w] - step * w)
          for (let r = Math.max(w, h) / (i === 0 ? (along ? 64 : 8) : i === 1 && along ? 8 : 1); r >= 1; r /= 2) { const qx = (now[p] % w) + Math.round((random() * 2 - 1) * r), qy = ((now[p] / w) | 0) + Math.round((random() * 2 - 1) * r); if (qx >= 0 && qy >= 0 && qx < w && qy < h) attempt(qy * w + qx) }
        }
      }
      // The places that fit best count most. In the last round of the full size only the middle does, which keeps it sharp.
      const sorted = Float32Array.from(need, (p) => dist[p]).sort(), typical = Math.max(60, sorted[Math.floor(sorted.length * 0.6)]), sum = new Float32Array(w * h * 3), weight = new Float32Array(w * h), R = i === 0 && t === rounds - 1 ? 1 : HALF
      for (const p of need) {
        const q = now[p], k = Math.exp(-dist[p] / typical) + 1e-4, px = p % w, py = (p / w) | 0
        for (let dy = -R; dy <= R; dy++) { if (py + dy < 0 || py + dy >= h) continue; for (let dx = -R; dx <= R; dx++) { if (px + dx < 0 || px + dx >= w) continue; const s = p + dy * w + dx; if (!gap[s]) continue; const j = (q + dy * w + dx) * 3, kk = k / (1 + dx * dx + dy * dy); sum[s * 3] += C[j] * kk; sum[s * 3 + 1] += C[j + 1] * kk; sum[s * 3 + 2] += C[j + 2] * kk; weight[s] += kk } }
      }
      for (let p = 0; p < gap.length; p++) if (gap[p] && weight[p]) for (let k = 0; k < 3; k++) C[p * 3 + k] = sum[p * 3 + k] / weight[p]
      onProgress?.((done + (cost[i] * (t + 1)) / rounds) / all)
    }
    done += cost[i]
    map = now
    older = l
  }
  if (along) even(levels[0])
  return laid(img, a, m, (q, k) => levels[0].c[q * 3 + k])
}

/** The photo without its subject, blurred, for putting behind the cut-out. What is cut out does not smear into it. */
export function softBackdrop(img: Pic, keep: Mask, amount: number): Pic {
  const { width: w, height: h } = img, r = Math.max(1, Math.round((Math.max(w, h) * amount) / 12)), hole = new Uint8Array(w * h), all = new Float32Array(w * h * 3), out = new Uint8ClampedArray(w * h * 4)
  for (let p = 0; p < w * h; p++) { hole[p] = keep.d[p] > 10 ? 1 : 0; for (let c = 0; c < 3; c++) all[p * 3 + c] = hole[p] ? 128 : img.data[p * 4 + c] }
  // Where the subject was, the colours around it run on, so nothing odd shows when it is moved.
  if (hole.includes(0)) membrane(all, 3, hole, w, h)
  for (let c = 0; c < 3; c++) { const f = new Float32Array(w * h); for (let p = 0; p < w * h; p++) f[p] = all[p * 3 + c]; const s = boxes(f, w, h, r, 3); for (let p = 0; p < w * h; p++) out[p * 4 + c] = s[p] }
  for (let p = 0; p < w * h; p++) out[p * 4 + 3] = 255
  return { width: w, height: h, data: out }
}
export const emptyLike = (p: Pic): Mask => blank(p.width, p.height)
