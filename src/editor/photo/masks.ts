/* Selections and cut-outs: one number from 0 to 255 for every pixel, 255 being fully in. Plain code, so it runs in a
   worker and in tests. */

export interface Mask { w: number; h: number; d: Uint8ClampedArray }
export interface Pic { width: number; height: number; data: Uint8ClampedArray }
export interface Area { x: number; y: number; w: number; h: number }
export type How = 'new' | 'add' | 'subtract'

export const blank = (w: number, h: number, v = 0): Mask => { const d = new Uint8ClampedArray(w * h); if (v) d.fill(v); return { w, h, d } }
export const copy = (m: Mask): Mask => ({ ...m, d: m.d.slice() })

export function combine(a: Mask | null, b: Mask, how: How): Mask {
  if (how === 'new' || !a) return how === 'subtract' ? (a ? copy(a) : invert(b)) : b
  const d = new Uint8ClampedArray(a.d.length)
  if (how === 'add') for (let i = 0; i < d.length; i++) d[i] = a.d[i] > b.d[i] ? a.d[i] : b.d[i]
  else for (let i = 0; i < d.length; i++) { const k = 255 - b.d[i]; d[i] = a.d[i] < k ? a.d[i] : k }
  return { ...a, d }
}
export function invert(m: Mask): Mask { const d = new Uint8ClampedArray(m.d.length); for (let i = 0; i < d.length; i++) d[i] = 255 - m.d[i]; return { ...m, d } }

/** The smallest box around everything that is in, or nothing. */
export function bounds(m: Mask, from = 8): Area | null {
  let l = m.w, t = -1, r = -1, b = -1
  for (let y = 0; y < m.h; y++) {
    const row = y * m.w
    let first = -1, last = -1
    for (let x = 0; x < m.w; x++) if (m.d[row + x] >= from) { if (first < 0) first = x; last = x }
    if (first < 0) continue
    if (t < 0) t = y
    b = y
    if (first < l) l = first
    if (last > r) r = last
  }
  return t < 0 ? null : { x: l, y: t, w: r - l + 1, h: b - t + 1 }
}
export const share = (m: Mask): number => { let n = 0; for (const v of m.d) n += v; return n / (m.d.length * 255) }

/** A running average along rows, then columns. Three in a row are close to a real Gaussian blur. */
export function boxes(src: Float32Array, w: number, h: number, r: number, times = 1): Float32Array {
  let a = src, b = new Float32Array(src.length)
  for (let n = 0; n < times; n++) {
    for (let y = 0; y < h; y++) {
      const o = y * w
      let sum = a[o] * (r + 1)
      for (let x = 1; x <= r; x++) sum += a[o + Math.min(w - 1, x)]
      for (let x = 0; x < w; x++) { b[o + x] = sum / (r * 2 + 1); sum += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)] }
    }
    const c = n === 0 ? new Float32Array(src.length) : a
    // Whole rows at a time, which is much kinder to memory than walking down each column.
    const sums = new Float32Array(w)
    for (let y = -r; y <= r; y++) { const o = Math.min(h - 1, Math.max(0, y)) * w; for (let x = 0; x < w; x++) sums[x] += b[o + x] }
    for (let y = 0; y < h; y++) {
      const o = y * w, next = Math.min(h - 1, y + r + 1) * w, gone = Math.max(0, y - r) * w
      for (let x = 0; x < w; x++) { c[o + x] = sums[x] / (r * 2 + 1); sums[x] += b[next + x] - b[gone + x] }
    }
    a = c
  }
  return a
}
const floats = (d: Uint8ClampedArray) => Float32Array.from(d)

export function feather(m: Mask, px: number): Mask {
  const r = Math.round(px / 2)
  return r < 1 ? copy(m) : { ...m, d: new Uint8ClampedArray(boxes(floats(m.d), m.w, m.h, r, 3)) }
}

/** The largest (or smallest) value within `r` along one line, in the same time for any `r`. */
function extreme(src: Uint8ClampedArray, out: Uint8ClampedArray, n: number, start: number, step: number, r: number, most: boolean): void {
  const queue = new Int32Array(n + 1)
  let head = 0, tail = 0, next = 0
  for (let i = 0; i < n; i++) {
    for (; next < n && next <= i + r; next++) {
      const v = src[start + next * step]
      while (tail > head) { const q = src[start + queue[tail - 1] * step]; if (most ? q <= v : q >= v) tail--; else break }
      queue[tail++] = next
    }
    while (queue[head] < i - r) head++
    out[start + i * step] = src[start + queue[head] * step]
  }
}
/** Moves the edge out by some pixels, or in when negative. */
export function grow(m: Mask, px: number): Mask {
  const r = Math.round(Math.abs(px))
  if (!r) return copy(m)
  // Along rows, columns and both diagonals, which together make eight even sides: close to a circle.
  const { w, h } = m, slant = Math.round(r * 0.293), straight = r - slant * 2, more = px > 0
  let a: Uint8ClampedArray = m.d, b: Uint8ClampedArray = new Uint8ClampedArray(a.length)
  const pass = (run: (from: Uint8ClampedArray, to: Uint8ClampedArray) => void) => { run(a, b); const used = a; a = b; b = used === m.d ? new Uint8ClampedArray(used.length) : used }
  if (straight) { pass((f, t) => { for (let y = 0; y < h; y++) extreme(f, t, w, y * w, 1, straight, more) }); pass((f, t) => { for (let x = 0; x < w; x++) extreme(f, t, h, x, w, straight, more) }) }
  if (slant) for (const way of [1, -1]) pass((f, t) => {
    // Every slanted line starts on the top row or on the side it leans away from.
    for (let k = 0; k < w + h - 1; k++) { const x = way === 1 ? Math.max(0, k - h + 1) : Math.min(w - 1, k), y = way === 1 ? Math.max(0, h - 1 - k) : Math.max(0, k - w + 1); extreme(f, t, Math.min(h - y, way === 1 ? w - x : x + 1), y * w + x, w + way, slant, more) }
  })
  return { ...m, d: a }
}
/** Takes the steps and small bumps out of an edge without making it soft. */
export function smoothEdge(m: Mask, px: number): Mask {
  const r = Math.max(1, Math.round(px)), f = boxes(floats(m.d), m.w, m.h, r, 2), d = new Uint8ClampedArray(f.length), k = Math.max(2, r * 1.2)
  for (let i = 0; i < d.length; i++) d[i] = (f[i] - 127.5) * k + 127.5
  return { ...m, d }
}

/** How far two colours are apart, from 0 to about 1, weighed roughly as the eye does. */
const apart = (r: number, g: number, b: number, R: number, G: number, B: number) => { const m = (r + R) / 2, x = r - R, y = g - G, z = b - B; return Math.sqrt((2 + m / 256) * x * x + 4 * y * y + (2 + (255 - m) / 256) * z * z) / 765 }

/** Everything in the colour of one spot. `joined` stops where the colour does; otherwise the whole picture is searched. */
export function byColour(img: Pic, x: number, y: number, tolerance: number, joined: boolean): Mask {
  const { width: w, height: h, data } = img, m = blank(w, h), cx = Math.min(w - 1, Math.max(0, Math.round(x))), cy = Math.min(h - 1, Math.max(0, Math.round(y)))
  let R = 0, G = 0, B = 0, n = 0
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const px = cx + dx, py = cy + dy; if (px < 0 || py < 0 || px >= w || py >= h) continue; const i = (py * w + px) * 4; R += data[i]; G += data[i + 1]; B += data[i + 2]; n++ }
  R /= n; G /= n; B /= n
  const limit = Math.max(0.004, tolerance), soft = limit * 1.25
  const value = (p: number) => { const i = p * 4, d = apart(data[i], data[i + 1], data[i + 2], R, G, B); return d <= limit ? 255 : d >= soft ? 0 : (255 * (soft - d)) / (soft - limit) }
  if (!joined) { for (let p = 0; p < w * h; p++) m.d[p] = value(p); return m }
  const seen = new Uint8Array(w * h), stack = [cy * w + cx]
  while (stack.length) {
    const p = stack.pop()!
    if (seen[p]) continue
    const row = Math.floor(p / w) * w
    let l = p, r = p
    while (l > row && !seen[l - 1] && value(l - 1) >= 128) l--
    while (r < row + w - 1 && !seen[r + 1] && value(r + 1) >= 128) r++
    for (let q = l; q <= r; q++) {
      seen[q] = 1; m.d[q] = value(q)
      for (const next of [q - w, q + w]) if (next >= 0 && next < w * h && !seen[next]) { const v = value(next); if (v >= 128) stack.push(next); else if (v > m.d[next]) m.d[next] = v }
    }
  }
  return m
}

/**
 * Fits an edge to what is in the photo, so hair and fur come out as strands and not as a blob. This is a guided filter:
 * around every pixel it finds how the mask follows from the colours, on a small copy, and applies that in full size.
 */
export function refine(img: Pic, m: Mask, radius: number, strict = 1e-4): Mask {
  const { width: w, height: h, data } = img, s = Math.max(1, Math.ceil(Math.max(w, h) / 900)), sw = Math.ceil(w / s), sh = Math.ceil(h / s), n = sw * sh, r = Math.max(1, Math.round(radius / s))
  const plane = () => new Float32Array(n), I = [plane(), plane(), plane()], p = plane(), wide = m.w / w, tall = m.h / h
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    // The average of each small block.
    let R = 0, G = 0, B = 0, P = 0, c = 0
    for (let yy = y * s; yy < Math.min(h, (y + 1) * s); yy++) for (let xx = x * s; xx < Math.min(w, (x + 1) * s); xx++) { const i = (yy * w + xx) * 4; R += data[i]; G += data[i + 1]; B += data[i + 2]; P += m.d[Math.min(m.h - 1, Math.floor(yy * tall)) * m.w + Math.min(m.w - 1, Math.floor(xx * wide))]; c++ }
    const o = y * sw + x
    I[0][o] = R / c / 255; I[1][o] = G / c / 255; I[2][o] = B / c / 255; p[o] = P / c / 255
  }
  const mean = (f: Float32Array) => boxes(f, sw, sh, r), times = (a: Float32Array, b: Float32Array) => { const o = plane(); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o }
  const mI = I.map(mean)
  const pairs = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].map(([a, b]) => { const q = mean(times(I[a], I[b])); for (let i = 0; i < n; i++) q[i] -= mI[a][i] * mI[b][i]; return q })
  const a = [plane(), plane(), plane()], b = plane()
  // Each round starts from the edge the one before found, so a rough start is pulled onto the real edge.
  for (let round = 0; round < 3; round++) {
  if (round) { const fa = a.map(mean), fb = mean(b); for (let i = 0; i < n; i++) p[i] = Math.min(1, Math.max(0, (fa[0][i] * I[0][i] + fa[1][i] * I[1][i] + fa[2][i] * I[2][i] + fb[i] - 0.5) * 1.3 + 0.5)) }
  const mp = mean(p), mIp = I.map((c) => mean(times(c, p)))
  for (let i = 0; i < n; i++) {
    const rr = pairs[0][i] + strict, rg = pairs[1][i], rb = pairs[2][i], gg = pairs[3][i] + strict, gb = pairs[4][i], bb = pairs[5][i] + strict
    const A = gg * bb - gb * gb, B = gb * rb - rg * bb, C = rg * gb - gg * rb, D = rr * bb - rb * rb, E = rb * rg - rr * gb, F = rr * gg - rg * rg, det = rr * A + rg * B + rb * C
    const x = mIp[0][i] - mI[0][i] * mp[i], y = mIp[1][i] - mI[1][i] * mp[i], z = mIp[2][i] - mI[2][i] * mp[i]
    a[0][i] = (A * x + B * y + C * z) / det; a[1][i] = (B * x + D * y + E * z) / det; a[2][i] = (C * x + E * y + F * z) / det
    b[i] = mp[i] - a[0][i] * mI[0][i] - a[1][i] * mI[1][i] - a[2][i] * mI[2][i]
  }
  }
  const fa = a.map(mean), fb = mean(b), out = blank(w, h)
  for (let y = 0; y < h; y++) {
    const v = Math.min(sh - 1, Math.max(0, (y + 0.5) / s - 0.5)), y0 = Math.floor(v), y1 = Math.min(sh - 1, y0 + 1), ty = v - y0
    for (let x = 0; x < w; x++) {
      const u = Math.min(sw - 1, Math.max(0, (x + 0.5) / s - 0.5)), x0 = Math.floor(u), x1 = Math.min(sw - 1, x0 + 1), tx = u - x0, i = (y * w + x) * 4
      const k00 = (1 - tx) * (1 - ty), k10 = tx * (1 - ty), k01 = (1 - tx) * ty, k11 = tx * ty, p00 = y0 * sw + x0, p10 = y0 * sw + x1, p01 = y1 * sw + x0, p11 = y1 * sw + x1
      const q = (f: Float32Array) => f[p00] * k00 + f[p10] * k10 + f[p01] * k01 + f[p11] * k11
      out.d[y * w + x] = (q(fa[0]) * data[i] + q(fa[1]) * data[i + 1] + q(fa[2]) * data[i + 2] + q(fb) * 255 - 127.5) * 1.12 + 127.5
    }
  }
  return out
}

/** The same mask for a photo of another size. */
export function resized(m: Mask, w: number, h: number): Mask {
  if (m.w === w && m.h === h) return m
  const out = blank(w, h)
  for (let y = 0; y < h; y++) {
    const v = Math.min(m.h - 1, Math.max(0, ((y + 0.5) * m.h) / h - 0.5)), y0 = Math.floor(v), y1 = Math.min(m.h - 1, y0 + 1), ty = v - y0
    for (let x = 0; x < w; x++) { const u = Math.min(m.w - 1, Math.max(0, ((x + 0.5) * m.w) / w - 0.5)), x0 = Math.floor(u), x1 = Math.min(m.w - 1, x0 + 1), tx = u - x0; out.d[y * w + x] = (m.d[y0 * m.w + x0] * (1 - tx) + m.d[y0 * m.w + x1] * tx) * (1 - ty) + (m.d[y1 * m.w + x0] * (1 - tx) + m.d[y1 * m.w + x1] * tx) * ty }
  }
  return out
}
