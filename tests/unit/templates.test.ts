import { describe, expect, it } from 'vitest'
import { CATEGORIES, category } from '@/features/templates/categories'
import { EMPTY_QUERY, searchTemplates, TEMPLATES } from '@/features/templates'

describe('template library', () => {
  it('has the twenty categories, each with a usable size', () => {
    expect(CATEGORIES).toHaveLength(20)
    CATEGORIES.forEach((c) => expect(Math.min(c.width, c.height)).toBeGreaterThan(0))
  })
  it('has a template for every category that opens in the page editor', () => {
    const covered = new Set(TEMPLATES.map((t) => t.categoryId))
    expect(CATEGORIES.map((c) => c.id).filter((id) => !covered.has(id)).sort()).toEqual(['custom', 'tiktok'])
  })
  it('has unique ids, and pages with content that starts on the page', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length)
    for (const t of TEMPLATES) {
      const { width, height } = category(t.categoryId)
      for (const p of t.build()) {
        expect(p.objects.length, t.id).toBeGreaterThan(0)
        for (const o of p.objects as { type: string; left: number; top: number }[]) if (/text/i.test(o.type)) expect(o.left >= 0 && o.left < width && o.top >= 0 && o.top < height, `${t.id}: ${JSON.stringify(o)}`).toBe(true)
      }
    }
  })
  it('gives every build its own ids, so two copies never collide', () => {
    const ids = [...TEMPLATES[0].build(), ...TEMPLATES[0].build()].flatMap((p) => [p.id, ...p.objects.map((o) => o.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('combines filters', () => {
    const r = searchTemplates({ ...EMPTY_QUERY, orientation: 'portrait', tier: 'free' })
    expect(r.length).toBeGreaterThan(0)
    r.forEach((t) => { const c = category(t.categoryId); expect(t.tier === 'free' && c.height > c.width).toBe(true) })
    expect(searchTemplates({ ...EMPTY_QUERY, text: 'coffee zebra' })).toEqual([])
    expect(searchTemplates({ ...EMPTY_QUERY, favorites: [] })).toEqual([])
  })
  it('orders by use and by date', () => {
    const last = TEMPLATES.at(-1)!
    expect(searchTemplates({ ...EMPTY_QUERY, sort: 'popular' }, { [last.id]: 3 })[0].id).toBe(last.id)
    const added = searchTemplates({ ...EMPTY_QUERY, sort: 'recent' }).map((t) => t.added)
    expect(added).toEqual([...added].sort((a, b) => b - a))
  })
})
