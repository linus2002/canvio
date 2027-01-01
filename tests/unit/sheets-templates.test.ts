import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { seedSheets } from '@shared/sheets.mjs'
import { TEMPLATES } from '@/features/sheets/templates'
import { isError } from '@/features/sheets/engine/values'
import { differences } from '@/features/sheets/files/open'
import { readXlsx } from '@/features/sheets/files/readXlsx'
import { writeXlsx } from '@/features/sheets/files/writeXlsx'
import { Model } from '@/features/sheets/model'
import { readChart } from '@/features/sheets/plot'

const out = process.env.SHEET_OUT
describe('spreadsheet templates', () => {
  it('has all fourteen', () => { expect(TEMPLATES).toHaveLength(14); expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(14) })
  it.each(TEMPLATES.map((t) => [t.name, t] as const))('%s works out, passes its own checks and survives Excel', async (_n, t) => {
    const made = t.make(), m = new Model(seedSheets({ title: t.name, width: 1, height: 1, sheets: made.sheets }))
    let formulas = 0
    for (const v of m.views.values()) {
      const u = v.calc.used()
      for (let r = 0; r <= u.r; r++) for (let c = 0; c <= u.c; c++) { const x = v.value(r, c); if (v.calc.cell(r, c)?.formula) formulas++; expect([v.name, r + 1, c + 1, isError(x) ? x.code : 'ok']).toEqual([v.name, r + 1, c + 1, 'ok']); if (x !== null && x !== '') expect([v.name, r + 1, c + 1, x, v.refuses(r, c, x)]).toEqual([v.name, r + 1, c + 1, x, null]) }
      for (const c of v.charts.values()) { const p = readChart(v, c); expect(p.series.length).toBeGreaterThan(0); expect(p.series.every((s) => s.values.some((x) => x !== null && x !== 0))).toBe(true) }
    }
    expect(formulas).toBeGreaterThan(5)
    const { bytes, notes } = writeXlsx(m, t.name), back = readXlsx(bytes)
    if (out) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/t-${t.id}.xlsx`, bytes) }
    expect(notes).toEqual([]); expect(back.warnings).toEqual([]); expect(await differences(back)).toEqual([])
    expect(back.sheets.reduce((n, s) => n + Object.keys(s.charts).length, 0)).toBe(made.sheets.reduce((n, s) => n + Object.keys(s.charts).length, 0))
  })
})
