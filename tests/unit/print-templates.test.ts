import { describe, expect, it } from 'vitest'
import { PRODUCTS, product } from '@/features/print/products'
import { printGroups, TEMPLATES } from '@/features/templates'
import { PRINT_GROUPS } from '@/features/templates/types'

const print = TEMPLATES.filter((t) => product(t.categoryId))

describe('print templates', () => {
  it('has one for every product and every group', () => {
    expect(PRODUCTS.filter((p) => !print.some((t) => t.categoryId === p.id)).map((p) => p.id)).toEqual([])
    expect(PRINT_GROUPS.filter((g) => !print.some((t) => printGroups(t).includes(g)))).toEqual([])
    expect(print.filter((t) => !printGroups(t).length).map((t) => t.id)).toEqual([])
  })
  it('gives each its own id, and pages in the shape of the product', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length)
    for (const t of print) { const pages = t.build(); expect(pages.length, t.id).toBeGreaterThan(0); for (const p of pages) expect(p.objects.length, `${t.id} ${p.name}`).toBeGreaterThan(0) }
  })
  it('makes booklets in sheets of four pages', () => {
    for (const id of ['booklet', 'magazine', 'catalog']) for (const t of print.filter((x) => x.categoryId === id)) expect(t.build().length % 4, t.id).toBe(0)
  })
  it('puts the days of a month under the right weekday', () => {
    const jan = print.find((t) => t.id === 'cal-year')!.build()[1], year = Number(jan.objects.find((o) => /^20\d\d$/.test(String(o.text)))!.text)
    const head = jan.objects.filter((o) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].includes(String(o.text))), first = jan.objects.find((o) => o.text === '1')!
    expect(head.find((o) => o.left === first.left)!.text).toBe(new Date(year, 0, 1).toLocaleDateString('en-US', { weekday: 'short' }))
  })
})
