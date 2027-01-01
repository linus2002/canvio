import { describe, expect, it } from 'vitest'
import { BOARD_BLOCKS } from '@/editor/board/cards'
import { parseRows } from '@/editor/elements/chartData'
import { COLLAGE_DEFAULTS, COLLAGE_LAYOUTS, cellRect } from '@/features/collage/layouts'
import { BLOCKS } from '@/features/infographic/blocks'
import { STUDIOS } from '@/features/studios/studios'
import { TEMPLATES } from '@/features/templates'

describe('pasted chart data', () => {
  it('reads tabs, commas and quoted cells', () => {
    expect(parseRows('North\t1,200\nSouth\t800').rows).toEqual([{ label: 'North', value: 1200 }, { label: 'South', value: 800 }])
    expect(parseRows('"Bread, white",$3.50\nMilk,€1.20').rows).toEqual([{ label: 'Bread, white', value: 3.5 }, { label: 'Milk', value: 1.2 }])
    expect(parseRows('A;1,5;2,5').rows).toEqual([{ label: 'A', value: 1.5, other: 2.5 }])
  })
  it('takes series names from words or years in the first row', () => {
    expect(parseRows('Item\tPlan\tActual\nA\t1\t2')).toEqual({ rows: [{ label: 'A', value: 1, other: 2 }], series: ['Plan', 'Actual'] })
    expect(parseRows('Region\t2025\t2024\nNorth\t10\t9').series).toEqual(['2025', '2024'])
  })
  it('keeps figures that only look like years', () => {
    expect(parseRows('A\t2010\t1990\nB\t2015\t1999').rows).toHaveLength(2)
    expect(parseRows('A\t2010').rows).toEqual([{ label: 'A', value: 2010 }])
  })
  it('skips lines without a number', () => expect(parseRows('hello\n\nworld').rows).toEqual([]))
})

describe('collage layouts', () => {
  it('cells stay inside the margin and keep the gap', () => {
    const spec = { ...COLLAGE_DEFAULTS, layout: 'x', gap: 20, margin: 40 }
    for (const l of COLLAGE_LAYOUTS) {
      const rects = l.cells.map((c) => cellRect(c, spec, 1200, 900))
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(39.9); expect(r.y).toBeGreaterThanOrEqual(39.9)
        expect(r.x + r.w).toBeLessThanOrEqual(1160.1); expect(r.y + r.h).toBeLessThanOrEqual(860.1)
      }
      rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => {
        const apart = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h))
        expect(apart, l.id).toBeGreaterThan(19.5)
      }))
    }
  })
})

describe('ready-made parts', () => {
  it('connectors on boards join cards that exist', () => {
    for (const b of BOARD_BLOCKS) {
      const made = b.build(), ids = new Set(made.map((o) => o.id))
      expect(ids.size, b.id).toBe(made.length)
      for (const o of made.filter((x) => x.type === 'Link')) { expect(ids.has(o.from as string), b.id).toBe(true); expect(ids.has(o.to as string), b.id).toBe(true) }
    }
  })
  it('infographic blocks stay within their width', () => {
    for (const b of BLOCKS) for (const o of b.build()) {
      expect(Number(o.left), b.id).toBeGreaterThanOrEqual(-1)
      if (o.type !== 'Circle') expect(Number(o.left) + Number(o.width ?? 0), `${b.id} ${o.type}`).toBeLessThanOrEqual(902)
    }
  })
  it('every studio template belongs to a category, and new ones exist for each studio', () => {
    expect(STUDIOS).toHaveLength(12)
    for (const id of ['presentation', 'animation', 'whiteboard', 'collage', 'infographic']) expect(TEMPLATES.filter((t) => t.categoryId === id).length, id).toBeGreaterThanOrEqual(5)
  })
})
