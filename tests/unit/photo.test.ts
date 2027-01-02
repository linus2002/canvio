import { describe, expect, it } from 'vitest'
import { blank, bounds, byColour, combine, feather, grow, invert, refine, resized, share, smoothEdge, type Mask, type Pic } from '@/editor/photo/masks'
import { cutPixels } from '@/editor/images/cut'
import { stamp } from '@/editor/photo/lab'
import { versionsOf } from '@/editor/photo/versions'
import type { Asset } from '@/types'
import { fill, heal, softBackdrop, touched, type Patch } from '@/editor/photo/retouch'

const picture = (width: number, height: number, at: (x: number, y: number) => number[]): Pic => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const [r, g, b, a = 255] = at(x, y); data.set([r, g, b, a], (y * width + x) * 4) } return { width, height, data } }
const disc = (w: number, h: number, cx: number, cy: number, r: number): Mask => { const m = blank(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m.d[y * w + x] = Math.hypot(x - cx, y - cy) <= r ? 255 : 0; return m }
const put = (p: Pic, patch: Patch): Pic => { const data = p.data.slice(), { area: a } = patch; for (let y = 0; y < a.h; y++) data.set(patch.data.subarray(y * a.w * 4, (y + 1) * a.w * 4), ((y + a.y) * p.width + a.x) * 4); return { ...p, data } }
/** Average difference inside a mask. */
const off = (a: Pic, b: Pic, m: Mask): number => { let s = 0, n = 0; for (let p = 0; p < m.d.length; p++) if (m.d[p]) { for (let c = 0; c < 3; c++) s += Math.abs(a.data[p * 4 + c] - b.data[p * 4 + c]); n += 3 } return s / n }

describe('selections', () => {
  const a = disc(60, 40, 20, 20, 10), b = disc(60, 40, 30, 20, 10)
  it('adds, takes away and turns around', () => {
    expect(bounds(combine(a, b, 'add'))).toEqual({ x: 10, y: 10, w: 31, h: 21 })
    expect(bounds(combine(a, b, 'subtract'))!.x).toBe(10)
    expect(combine(a, b, 'subtract').d[20 * 60 + 30]).toBe(0)
    expect(share(invert(a)) + share(a)).toBeCloseTo(1, 6)
    expect(bounds(blank(5, 5))).toBeNull()
  })
  it('moves, softens and smooths an edge', () => {
    expect(bounds(grow(a, 4))).toEqual({ x: 6, y: 6, w: 29, h: 29 })
    const less = bounds(grow(a, -4))!; expect(Math.abs(less.w - 13)).toBeLessThan(3); expect(less.x + (less.w - 1) / 2).toBe(20)
    const soft = feather(a, 8)
    expect(share(soft)).toBeCloseTo(share(a), 2)
    expect(soft.d[20 * 60 + 30]).toBeGreaterThan(60); expect(soft.d[20 * 60 + 30]).toBeLessThan(200)
    const bump = { ...a, d: a.d.slice() }; bump.d[20 * 60 + 31] = 255; bump.d[20 * 60 + 32] = 255; bump.d[20 * 60 + 33] = 255
    expect(smoothEdge(bump, 3).d[20 * 60 + 33]).toBe(0)
  })
  it('finds a colour where it is joined, or everywhere', () => {
    const p = picture(60, 30, (x, y) => (x > 10 && x < 20 && y > 5 && y < 15) || (x > 40 && x < 50 && y > 5 && y < 15) ? [200, 30, 30] : [30, 90, 200])
    expect(bounds(byColour(p, 15, 10, 0.1, true))).toEqual({ x: 11, y: 6, w: 9, h: 9 })
    expect(bounds(byColour(p, 15, 10, 0.1, false))).toEqual({ x: 11, y: 6, w: 39, h: 9 })
  })
  it('fits a rough edge to the one in the photo', () => {
    const real = disc(160, 120, 80, 60, 35), p = picture(160, 120, (x, y) => (real.d[y * 160 + x] ? [220, 180, 150] : [40, 70, 60])), rough = feather(disc(160, 120, 83, 62, 33), 10), fit = refine(p, rough, 12)
    const wrong = (m: Mask) => { let s = 0; for (let i = 0; i < m.d.length; i++) s += Math.abs(m.d[i] - real.d[i]); return s / 255 }
    expect(wrong(fit)).toBeLessThan(wrong(rough) * 0.35)
  })
  it('keeps its shape in another size', () => { const r = resized(a, 120, 80); expect(share(r)).toBeCloseTo(share(a), 2); expect(bounds(r, 128)).toEqual({ x: 20, y: 20, w: 42, h: 42 }) })
})

describe('retouching', () => {
  const skin = (x: number, y: number) => [205 + x / 12 + ((x * 7 + y * 13) % 5), 160 + x / 14 + ((x * 3 + y * 5) % 5), 135 + y / 14 + ((x + y * 11) % 5)]
  it('takes a spot away and leaves the rest alone', () => {
    const clean = picture(200, 160, skin), spot = disc(200, 160, 100, 80, 7), dirty = picture(200, 160, (x, y) => (spot.d[y * 200 + x] ? [120, 50, 45] : skin(x, y))), m = disc(200, 160, 100, 80, 10), patch = heal(dirty, m)!, out = put(dirty, patch)
    expect(off(dirty, clean, spot)).toBeGreaterThan(60)
    expect(off(out, clean, m)).toBeLessThan(6)
    expect(off(out, dirty, invert(m))).toBe(0)
  })
  it('works at the edge and in a corner too', () => { const clean = picture(90, 70, skin), m = disc(90, 70, 2, 2, 9), dirty = picture(90, 70, (x, y) => (m.d[y * 90 + x] ? [20, 20, 20] : skin(x, y))); expect(off(put(dirty, heal(dirty, m)!), clean, m)).toBeLessThan(14) })
  it('carries a pattern on through a hole', () => {
    const wall = (x: number, y: number) => (y % 16 < 2 || (x + (Math.floor(y / 16) % 2) * 16) % 32 < 2 ? [225, 220, 210] : [165, 80, 60]), clean = picture(240, 200, wall), m = disc(240, 200, 120, 100, 30), holed = picture(240, 200, (x, y) => (m.d[y * 240 + x] ? [0, 200, 0] : wall(x, y)))
    let last = 0
    const out = put(holed, fill(holed, m, (f) => { expect(f).toBeGreaterThanOrEqual(last); last = f })!)
    expect(last).toBeCloseTo(1, 5)
    expect(off(out, clean, m)).toBeLessThan(16)
    let green = 0
    for (let p = 0; p < m.d.length; p++) if (m.d[p] && out.data[p * 4 + 1] > out.data[p * 4] + 30) green++
    expect(green).toBe(0)
  })
  it('continues a photo into new room without a second subject or stripes in the sky', () => {
    const W = 120, H = 180, top = 50, low = 130, red = (x: number, y: number) => Math.hypot(x - 60, y - 92) < 20
    const scene = (x: number, y: number): [number, number, number] => (y < top || y >= low ? [0, 0, 0] : red(x, y) ? [200, 50, 50] : y < 100 ? [90 + (y - top) * 2, 164 + (y - top), 224] : [100 + ((x * 7 + y * 13) % 17), 150 + ((x * 5 + y * 3) % 19), 70])
    const p = picture(W, H, scene), hole = blank(W, H), subject = blank(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (y < top || y >= low) hole.d[y * W + x] = 255; else if (red(x, y)) subject.d[y * W + x] = 255 }
    for (const keepOut of [undefined, subject]) {
      const r = fill(p, hole, undefined, true, keepOut)!, at = (x: number, y: number) => [...r.data.subarray(((y - r.area.y) * r.area.w + x - r.area.x) * 4).subarray(0, 3)]
      for (let y = 2; y < H; y += 5) for (let x = 2; x < W; x += 5) { if (y >= low) expect(at(x, y)[1] - at(x, y)[0], `${x}, ${y} is grass`).toBeGreaterThan(15); if (y < top) expect(Math.abs(at(x, y)[0] - 90), `${x}, ${y} is the upper sky`).toBeLessThan(22) }
    }
  })
  it('fills smoothly when nothing is left to copy', () => { const p = picture(40, 40, () => [90, 120, 150]), m = blank(40, 40, 255); m.d.fill(0, 0, 40); const out = put(p, fill(p, m)!); expect(off(out, p, m)).toBeLessThan(2) })
  const whole = { x: 0, y: 0, w: 1, h: 1 }, one = (c: number[], b: Parameters<typeof touched>[2]) => [...touched(picture(1, 1, () => c), whole, b, { size: 20 })].slice(0, 3)
  it('darkens red eyes, whitens teeth and brightens eyes, and nothing else', () => {
    expect(one([210, 40, 45], 'redeye')[0]).toBeLessThan(70)
    expect(one([120, 90, 70], 'redeye')).toEqual([120, 90, 70])
    const [r, , b] = one([215, 200, 150], 'teeth'); expect(r - b).toBeLessThan(30); expect(b).toBeGreaterThan(180)
    expect(one([190, 90, 95], 'teeth')).toEqual([190, 90, 95])
    expect(one([150, 170, 190], 'eyes')[1]).toBeGreaterThan(185)
  })
  it('evens skin, keeps edges, and lifts only lines', () => {
    const p = picture(80, 60, (x, y) => (x < 40 ? [200 + ((x * 5 + y * 3) % 9) * 2, 150, 130] : [40, 30, 30])), a = { x: 0, y: 0, w: 80, h: 60 }, out = touched(p, a, 'smooth', { size: 50 })
    const spread = (d: Uint8ClampedArray) => { const l: number[] = []; for (let y = 20; y < 40; y++) for (let x = 10; x < 25; x++) l.push(d[(y * 80 + x) * 4]); const m = l.reduce((s, v) => s + v) / l.length; return l.reduce((s, v) => s + (v - m) ** 2, 0) / l.length }
    expect(spread(out)).toBeLessThan(spread(p.data) * 0.4)
    expect(out[(30 * 80 + 37) * 4] - out[(30 * 80 + 42) * 4]).toBeGreaterThan(110)
    const line = picture(80, 60, (_, y) => (y === 30 ? [150, 110, 95] : [205, 160, 140])), up = touched(line, a, 'wrinkles', { size: 50 })
    expect(up[(30 * 80 + 40) * 4]).toBeGreaterThan(180)
    expect(Math.abs(up[(10 * 80 + 40) * 4] - 205)).toBeLessThan(2)
  })
  it('blurs the backdrop without smearing the subject into it', () => { const keep = disc(100, 80, 50, 40, 20), p = picture(100, 80, (x, y) => (keep.d[y * 100 + x] ? [255, 0, 0] : [40, 120, 60])), out = softBackdrop(p, keep, 0.5); expect(out.data[(40 * 100 + 74) * 4]).toBeLessThan(60); expect(out.data[(40 * 100 + 50) * 4 + 1]).toBeGreaterThan(70) })
})

describe('cut-outs and versions', () => {
  it('a cut-out only makes a photo see-through, whatever size its mask has', () => {
    const p = picture(8, 4, () => [200, 100, 50]), m = picture(4, 2, (x) => (x < 2 ? [255, 255, 255] : [0, 0, 0]))
    cutPixels(p.data, 8, 4, m)
    expect([...p.data.slice(0, 4)]).toEqual([200, 100, 50, 255])
    expect(p.data[7 * 4 + 3]).toBe(0)
  })
  it('a brush mark is full in the middle, fades out and never lowers what is there', () => {
    const m = blank(41, 41)
    stamp(m, 20, 20, 15, 0.3)
    const at = (x: number) => m.d[20 * 41 + x]
    expect(at(20)).toBe(255)
    expect(at(30)).toBeGreaterThan(0); expect(at(30)).toBeLessThan(255); expect(at(38)).toBe(0)
    const before = m.d.slice()
    stamp(m, 34, 20, 15, 0.3)
    expect(m.d.every((v, i) => v >= before[i])).toBe(true)
  })
  it('earlier versions are found one behind the other, and a loop ends', () => {
    const a = (id: string, before?: Asset['before']) => ({ id, before }) as Asset
    const list = [a('one'), a('two', { assetId: 'one', name: 'Blemish', at: 1 }), a('three', { assetId: 'two', name: 'Red eye', at: 2 }), a('mask', { assetId: 'three', name: 'Remove background', at: 3 })]
    expect(versionsOf('three', 'mask', list).map((v) => v.assetId)).toEqual(['three', 'two', 'one'])
    expect(versionsOf('one', undefined, list)).toEqual([])
    expect(versionsOf('x', undefined, [a('x', { assetId: 'y', name: '', at: 1 }), a('y', { assetId: 'x', name: '', at: 1 })]).length).toBe(1)
  })
})
