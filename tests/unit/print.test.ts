import { describe, expect, it } from 'vitest'
import { boundsOf, extend, shortSides } from '@/features/print/bleed'
import { bookletSheets, boxFaces, boxSheet, cropMarks, foldsOf, markRoom, panelsOf, readerSpreads } from '@/features/print/geometry'
import { colorsUsed } from '@/features/print/inks'
import { PRODUCTS, paperOf, pixelsOf, sizeOfPage, specFor } from '@/features/print/products'
import { areasOf, spineFor, turned } from '@/features/print/setup'
import { pixelSize, ppiFor, shown, sizeText, tidy, toMm, typed } from '@/features/print/units'
import type { PageDoc, SerializedObject } from '@/types'
import { PRINT_DEFAULTS, cleanPrint } from '../../shared/print.mjs'

const spec = (over = {}) => cleanPrint({ ...PRINT_DEFAULTS, ...over })!

describe('settings', () => {
  it('drops what is not a setting and keeps numbers in range', () => {
    expect(cleanPrint(null)).toBeNull()
    expect(cleanPrint([1])).toBeNull()
    const p = cleanPrint({ product: '<script>', bleed: -5, dpi: 1e9, unit: 'mile', folds: [{ axis: 'x', at: 10 }, { axis: 'z', at: 1 }, null], color: { profile: 'asset:../../etc', spots: [{ name: 'A\u0000B', color: '#ABCDEF' }, { name: 'bad', color: 'red' }] }, marks: { crop: false } })!
    expect([p.product, p.bleed, p.dpi, p.unit, p.folds.length, p.color.profile]).toEqual(['custom', 0, 1200, 'mm', 1, 'fogra39'])
    expect(p.color.spots).toEqual([{ name: 'A B', color: '#abcdef' }])
    expect([p.marks.crop, p.marks.registration]).toEqual([false, true])
  })
  it('stays the same when checked twice', () => { for (const p of PRODUCTS) for (const s of p.sizes) { const a = specFor(p, s); expect(cleanPrint(a)).toEqual(a) } })
})

describe('lengths', () => {
  it('goes from millimetres to every unit and back', () => {
    for (const unit of ['mm', 'cm', 'in', 'px'] as const) { const p = { unit, ppi: 300 }; expect(Math.abs(typed(shown(88.9, p), p) - 88.9)).toBeLessThan(0.01) }
    expect(shown(88.9, { unit: 'in', ppi: 300 })).toBe(3.5)
  })
  it('gives back every listed size, whatever unit is shown', () => {
    for (const p of PRODUCTS) for (const s of p.sizes) for (const unit of ['mm', 'in', 'cm', 'px'] as const) {
      const { width, height, ppi } = pixelsOf(p, s)
      if (p.shelf && s === p.sizes[0]) continue
      expect(Math.abs(tidy(width, { unit, ppi }) - s.w), `${p.id} ${s.id} ${unit} width`).toBeLessThan(toMm(1.02, { ppi }))
      expect(Math.abs(tidy(height, { unit, ppi }) - s.h), `${p.id} ${s.id} ${unit} height`).toBeLessThan(toMm(1.02, { ppi }))
      expect(sizeOfPage(p, tidy(width, { unit, ppi }), tidy(height, { unit, ppi }))).toBeTruthy()
    }
    for (const p of PRODUCTS) for (const s of p.sizes) { const at = pixelsOf(p, s); expect(paperOf(at, { ...specFor(p, s), ppi: at.ppi })).toEqual({ w: s.w, h: s.h }) }
  })
  it('keeps pages within what the editor can hold', () => { for (const [w, h] of [[10, 10], [50, 30], [297, 420], [3000, 1000], [5000, 5000]]) { const { width, height } = pixelSize(w, h, ppiFor(w, h)); expect(Math.max(width, height)).toBeLessThanOrEqual(5000); expect(Math.max(width, height)).toBeGreaterThanOrEqual(299) } })
  it('writes sizes the way people read them', () => { expect(sizeText(88.9, 50.8, 'in')).toBe('3.5 × 2 in'); expect(sizeText(148, 210, 'mm')).toBe('148 × 210 mm') })
})

describe('folds and sheets', () => {
  it('mirrors folds on the back', () => {
    const p = spec({ folds: [{ axis: 'x', at: 97 }, { axis: 'x', at: 197 }], look: 'folded' })
    expect(foldsOf(p, 297, 210, false).map((f) => f.at)).toEqual([97, 197])
    expect(foldsOf(p, 297, 210, true).map((f) => f.at)).toEqual([100, 200])
    expect(panelsOf(p, 297, 210).parts.map((x) => x.size)).toEqual([97, 100, 100])
  })
  it('puts the spine of a cover in the middle', () => { const p = spec({ look: 'cover', spine: 12 }); expect(panelsOf(p, 308, 210).parts).toEqual([{ at: 0, size: 148, spine: false }, { at: 148, size: 12, spine: true }, { at: 160, size: 148, spine: false }]); expect(areasOf(p, 308, 210).map((a) => a.w)).toEqual([148, 12, 148]) })
  it('lays a box out so that its sides meet', () => {
    const b = { w: 80, h: 120, d: 40 }, s = boxSheet(b), f = boxFaces(b)
    expect([s.width, s.height]).toEqual([252, 200])
    for (const x of f) { expect(x.x + x.w).toBeLessThanOrEqual(s.width); expect(x.y + x.h).toBeLessThanOrEqual(s.height) }
  })
  it('orders a stapled booklet', () => { expect(bookletSheets(8)).toEqual([[7, 0], [1, 6], [5, 2], [3, 4]]); expect(bookletSheets(6)).toEqual([[null, 0], [1, null], [5, 2], [3, 4]]); expect(readerSpreads(4)).toEqual([[null, 0], [1, 2], [3, null]]) })
  it('keeps every mark outside the bleed', () => { for (const l of cropMarks(100, 50, 3)) { const out = (x: number, y: number) => x <= -3 || x >= 103 || y <= -3 || y >= 53; expect(out(l[0], l[1]) && out(l[2], l[3])).toBe(true) } expect(markRoom(spec({ marks: { crop: false, registration: false, bars: false, info: false } }))).toBe(3) })
  it('works out spines and turns folds', () => { expect(spineFor(120, 0.1)).toBe(6); expect(turned(spec({ folds: [{ axis: 'x', at: 50 }] })).folds).toEqual([{ axis: 'y', at: 50 }]) })
})

describe('bleed', () => {
  const rect = (o: Partial<SerializedObject>): SerializedObject => ({ type: 'Rect', left: 0, top: 0, width: 100, height: 100, originX: 'left', originY: 'top', ...o })
  it('finds what stops at the cut and runs it on', () => {
    expect(shortSides(rect({}), 400, 300, 10)).toEqual({ left: true, top: true, right: false, bottom: false })
    const r = boundsOf(extend(rect({}), 400, 300, 10))
    expect([r.l, r.t, r.l + r.w, r.t + r.h].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([-10, -10, 100, 100])
  })
  it('leaves everything else alone', () => {
    for (const o of [rect({ left: 50, top: 50 }), rect({ left: -10, top: -10, width: 420, height: 320 }), rect({ angle: 20 }), { ...rect({}), type: 'Textbox' }]) expect(extend(o, 400, 300, 10)).toBe(o)
  })
  it('does not distort pictures', () => { const o = extend({ ...rect({ width: 400, height: 300 }), type: 'Image' }, 400, 300, 10); expect(o.scaleX).toBe(o.scaleY); const r = boundsOf(o); expect(r.l).toBeLessThanOrEqual(-10 + 1e-9); expect(r.t + r.h).toBeGreaterThanOrEqual(310 - 1e-9) })
})

it('lists the colours that are really drawn', () => {
  const page = { background: { type: 'color', color: '#FFFFFF' }, objects: [{ type: 'Rect', fill: '#FF0000', stroke: '#00ff00', strokeWidth: 0 }, { type: 'Rect', fill: 'rgba(255,0,0,0.5)' }, { type: 'Rect', visible: false, fill: '#123456' }] } as unknown as PageDoc
  expect(colorsUsed([page])).toEqual([{ hex: '#ff0000', count: 2 }, { hex: '#ffffff', count: 1 }])
})
