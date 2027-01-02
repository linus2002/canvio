import { describe, expect, it } from 'vitest'
import { Key, defaultsOf } from '@/editor/images/specs'
import { turned } from '@/features/video/clipTools'
import { isGraded } from '@/features/video/grade'
import { GREEN, colorAround, edgeColor, keyOf } from '@/features/video/keying'
import { clipToOverlay, overlayToClip } from '@/features/video/rows'
import type { VideoClip } from '@/types'

const paint = (w: number, h: number, at: (x: number, y: number) => number[]) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...at(x, y), 255].slice(0, 4), (y * w + x) * 4); return { data, width: w, height: h } }
const keyed = (rgb: number[], key = keyOf('#00b140')) => { const p = paint(1, 1, () => rgb), v = { ...defaultsOf(Key), on: 1, keyColor: key.color, tolerance: key.tolerance, softness: key.softness, spill: key.spill }; Key.cpu(p as never, { ...v, ...Key.derive?.(v as never) } as never); return [...p.data] }

describe('green screen', () => {
  it('finds the colour around a person', () => expect(edgeColor(paint(60, 40, (x, y) => (x > 20 && x < 40 && y > 10 ? [200, 140, 110] : [10, 176, 66])))).toBe('#0ab042'))
  it('finds blue as well', () => expect(edgeColor(paint(40, 40, () => [20, 60, 220]))).toBe('#143cdc'))
  it('says so when the edge has no colour', () => { expect(edgeColor(paint(40, 40, () => [120, 122, 119]))).toBeNull(); expect(keyOf(null).color).toBe(GREEN) })
  it('averages what was picked', () => expect(colorAround(paint(5, 5, (x) => (x % 2 ? [0, 200, 0] : [0, 100, 0])))).toBe('#008c00'))
  it('takes the screen away, in light and in shade', () => { expect(keyed([0, 177, 64])[3]).toBe(0); expect(keyed([0, 120, 43])[3]).toBeLessThan(20) })
  it('leaves skin, white and black alone', () => { for (const c of [[205, 150, 125], [255, 255, 255], [12, 12, 12], [200, 30, 40], [40, 60, 200]]) expect(keyed(c)[3]).toBe(255) })
  it('takes the green glow off a face', () => { const [r, g, b, a] = keyed([180, 190, 130]); expect(a).toBeGreaterThan(200); expect(g).toBeLessThan(190); expect(r + b).toBeGreaterThan(280) })
  it('a stronger setting takes more', () => { const pale = [110, 190, 130]; expect(keyed(pale, { ...keyOf('#00b140'), tolerance: 0.9 })[3]).toBeLessThan(keyed(pale, { ...keyOf('#00b140'), tolerance: 0.1 })[3]) })
})

describe('the look of a clip', () => {
  it('counts only what changes something', () => { expect(isGraded({})).toBe(false); expect(isGraded({ adjust: { brightness: 0 } })).toBe(false); expect(isGraded({ adjust: { brightness: 0.2 } })).toBe(true); expect(isGraded({ look: 'noir' })).toBe(true) })
  it('goes along to another track and back', () => {
    const c: VideoClip = { id: 'a', kind: 'video', assetId: 'f', name: 'Film', in: 1, out: 4, sourceDuration: 9, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, look: 'noir', lookAmount: 0.5, adjust: { contrast: 0.3 }, key: keyOf('#00b140'), reversed: { assetId: 'g', in: 2, out: 5, sourceDuration: 20 } }
    const back = overlayToClip(clipToOverlay(c, 3, 1))!
    for (const k of ['look', 'lookAmount', 'adjust', 'key', 'reversed', 'in', 'out'] as const) expect(back[k]).toEqual(c[k])
  })
})

describe('running backwards', () => {
  it('a trimmed copy goes back to the same moments', () => {
    // Seconds 4 to 10 of the original. In the copy, its seconds 1 to 3 are 9 to 7 of the original.
    expect(turned({ from: 1, to: 3 }, { in: 4, out: 10 })).toEqual({ in: 7, out: 9 })
    expect(turned(((t) => ({ from: t.in, to: t.out }))(turned({ from: 1, to: 3 }, { in: 4, out: 10 })), { in: 4, out: 10 })).toEqual({ in: 1, out: 3 })
  })
})
