import { describe, expect, it } from 'vitest'
import { PATTERNS, patternSvg } from '@/editor/background/patterns'
import { coverCrop, dragCrop } from '@/editor/background/place'
import { marginInset, safeInset } from '@/editor/canvas/areas'
import { History } from '@/editor/canvas/history'
import { evenSpacing } from '@/editor/canvas/snapping'
import { FRAME_SHAPES, SHAPES, shapeGroup } from '@/editor/elements/shapes'
import { formatPages, parsePages } from '@/editor/export/pageRange'
import { sharpenPixels } from '@/editor/images/AdjustFilter'
import { layoutArc } from '@/editor/text/arc'

const box = (left: number, top = 0, width = 10, height = 10) => ({ left, top, width, height })

describe('equal spacing', () => {
  it('centres an element between two neighbours', () => {
    const hit = evenSpacing(box(44), [box(0), box(90)], 'x', 6)
    expect(hit?.shift).toBe(1)
    expect(hit?.gaps).toEqual([[10, 45], [55, 90]])
  })
  it('continues the gap of a row, on either side', () => {
    expect(evenSpacing(box(62), [box(0), box(30)], 'x', 6)?.shift).toBe(-2)
    expect(evenSpacing(box(3), [box(30), box(60)], 'x', 6)?.shift).toBe(-3)
  })
  it('ignores elements outside the row', () => expect(evenSpacing(box(44), [box(0, 200), box(90, 200)], 'x', 6)).toBeNull())
})

describe('history of repeated changes', () => {
  it('joins a quick run with the same tag into one step', () => {
    const h = new History('a')
    h.push('b', 'notes', 0); h.push('c', 'notes', 500); h.push('d', 'notes', 900)
    expect([h.undo(), h.canUndo, h.redo()]).toEqual(['a', false, 'd'])
  })
  it('keeps separate steps after a pause, another tag or an undo', () => {
    const h = new History('a')
    h.push('b', 'notes', 0); h.push('c', 'notes', 5000); h.push('d', 'name', 5100)
    expect([h.undo(), h.undo(), h.undo()]).toEqual(['c', 'b', 'a'])
  })
})

describe('background placement', () => {
  it('covers the page and keeps proportions', () => {
    const c = coverCrop(400, 200, 100, 100)
    expect([c.width, c.height, c.cropX, c.scale]).toEqual([200, 200, 100, 0.5])
  })
  it('follows the pointer, and stops at the edge of the picture', () => {
    expect(dragCrop(400, 200, 100, 100, {}, 50, 0)).toEqual({ x: 0, y: 0.5 })
    expect(dragCrop(400, 200, 100, 100, {}, -25, 30)).toEqual({ x: 0.75, y: 0.5 })
  })
  it('draws every pattern with the chosen colours', () => {
    for (const p of PATTERNS) {
      const svg = patternSvg(p.id, p.colors.map((_, i) => `#0000${i}${i}`), 10, 200, 100)
      expect(svg).toContain('#000000')
      expect(svg).toContain('#000011')
    }
  })
})

describe('margins and safe areas', () => {
  it('measures margins from the short side', () => expect(marginInset(1000, 500, 10)).toEqual({ left: 50, top: 50, right: 50, bottom: 50 }))
  it('leaves room for app buttons on phone screens, but not on long infographics', () => {
    expect(safeInset('instagram-story', 1080, 1920).bottom).toBeCloseTo(345.6)
    expect(safeInset('infographic', 1000, 2500).bottom).toBe(50)
  })
})

describe('page ranges', () => {
  it('reads what people type', () => {
    expect(parsePages('1-3, 5', 6)).toEqual([0, 1, 2, 4])
    expect(parsePages('2 - 3', 6)).toEqual([1, 2])
    expect(parsePages('4 2', 6)).toEqual([1, 3])
    expect(parsePages('3-1,2', 6)).toEqual([0, 1, 2])
  })
  it('refuses pages that are not there and unfinished ranges', () => {
    for (const bad of ['', '0', '7', '1-9', 'a', '2-']) expect(parsePages(bad, 6)).toBeNull()
  })
  it('writes the shortest form', () => expect(formatPages([4, 0, 1, 2])).toBe('1-3, 5'))
})

describe('curved text', () => {
  const line = { widths: [10, 10, 10, 10], total: 40, base: 0, ascent: 8, descent: 2 }
  it('raises the middle for a positive curve and lowers it for a negative one', () => {
    const [up] = layoutArc([line], 40, 'center').chars, [down] = layoutArc([line], -40, 'center').chars
    expect(up[1].y).toBeLessThan(up[0].y)
    expect(down[1].y).toBeGreaterThan(down[0].y)
    expect(up[0].angle).toBeCloseTo(-up[3].angle)
  })
  it('stays inside the box it reports', () => {
    const { chars, width, height } = layoutArc([line, { ...line, base: 12 }], 100, 'left')
    for (const c of chars.flat()) { expect(Math.abs(c.x)).toBeLessThanOrEqual(width / 2); expect(Math.abs(c.y)).toBeLessThanOrEqual(height / 2) }
  })
})

describe('sharpening', () => {
  it('widens the step at an edge and leaves flat areas alone', () => {
    const data = new Uint8ClampedArray(Array.from({ length: 9 * 9 }, (_, i) => { const v = i % 9 < 4 ? 100 : 150; return [v, v, v, 255] }).flat())
    sharpenPixels(data, 9, 9, 0.5)
    const at = (x: number) => data[(4 * 9 + x) * 4]
    expect([at(0), at(8)]).toEqual([100, 150])
    expect(at(3)).toBeLessThan(100)
    expect(at(4)).toBeGreaterThan(150)
  })
})

describe('shape library', () => {
  it('has unique names, and every frame uses a real shape', () => {
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length)
    for (const f of FRAME_SHAPES) expect(SHAPES.some((s) => s.id === f)).toBe(true)
    for (const g of ['basic', 'geometric', 'arrow']) expect(SHAPES.filter((s) => shapeGroup(s.id) === g).length).toBeGreaterThan(4)
  })
})
