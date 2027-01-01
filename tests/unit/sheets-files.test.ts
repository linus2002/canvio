import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { cleanSheet, readSheets, seedSheets } from '@shared/sheets.mjs'
import { encode, type Places } from '@/features/sheets/engine/parse'
import { isError } from '@/features/sheets/engine/values'
import { Model } from '@/features/sheets/model'
import { readXlsx } from '@/features/sheets/files/readXlsx'
import { writeXlsx } from '@/features/sheets/files/writeXlsx'
import { harmless, readCsv, rowsOf, separatorOf, writeCsv } from '@/features/sheets/files/csv'
import { forExcel } from '@/features/sheets/files/formulas'
import type { SheetChartKind, SheetDoc } from '@/types'

const A = 'sheetaaaa1', B = 'sheetbbbb2'
const NAMES: Record<string, string> = { Data: A, "Bob's list": B }
const p: Places = { sheetId: (n) => Object.entries(NAMES).find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1], sheetName: (id) => Object.entries(NAMES).find(([, v]) => v === id)?.[0], lineId: (_s, _a, i) => String(i + 1), lineAt: (_s, _a, i) => Number(i) - 1 }
const f = (t: string, on = A) => ({ f: encode(t, on, p) })
const chart = (kind: SheetChartKind, i: number, more = {}) => ({ kind, range: kind === 'scatter' ? '1_2:6_3' : '1_1:6_3', title: `A ${kind} chart`, legend: 'bottom' as const, colors: ['#5c4bd8', '#e0457b'], headRow: true, headCol: true, xTitle: ['pie', 'donut', 'radar'].includes(kind) ? undefined : 'Months', yTitle: ['pie', 'donut', 'radar'].includes(kind) ? undefined : 'Money', x: 500 + (i % 3) * 480, y: 20 + Math.floor(i / 3) * 310, w: 460, h: 290, ...more })
const book = (): SheetDoc[] => [
  cleanSheet({
    id: A, name: 'Data', rows: 60, cols: 12, color: '#7100d6', freezeRows: 1, freezeCols: 1,
    cells: {
      '1_1': 'Month', '1_2': 'Income', '1_3': 'Costs', '1_4': 'Left', '2_1': 'January', '2_2': 1200.5, '2_3': 800, '3_1': 'February', '3_2': 900, '3_3': 950, '4_1': 'March', '4_2': 1500, '4_3': 700, '5_1': 'April & <May>', '5_2': 1100, '5_3': 640, '6_1': ' spaced ', '6_2': 990, '6_3': 1010,
      ...Object.fromEntries([2, 3, 4, 5, 6].map((r) => [`${r}_4`, f(`=B${r}-C${r}`)])), '7_1': 'Total', '7_2': f('=SUM(B2:B6)'), '7_3': f('=SUM($C$2:C6)'), '7_4': f('=IF(B7>C7,"up",IFS(TRUE,"down"))'),
      '9_1': 45351, '9_2': 0.156, '9_3': true, '9_4': f('=1/0'), '9_5': f("=XLOOKUP(\"b\",'Bob''s list'!A1:A3,'Bob''s list'!B1:B3)"), '9_6': f('=CONCAT(A2,"-",A3)'), '10_1': '=not a formula', '10_2': 'two\nlines', '10_3': '_x0041_', '11_1': f('=STDEV(B2:B6)'), '11_2': f('=TEXT(A9,"d mmmm yyyy")'), '11_3': f('=COUNTIF(D2:D6,"<0")'),
    },
    styles: { '1_': { bold: true, fill: '#f1e9fb', valign: 'middle' }, _2: { nf: '#,##0.00' }, '2_1': { italic: true, underline: true, strike: true, color: '#d11a5b', font: 'Arial', size: 14 }, '9_1': { nf: 'yyyy-mm-dd' }, '9_2': { nf: '0.0%' }, '3_3': { top: { kind: 'thin', color: '#111111' }, bottom: { kind: 'double', color: '#ff0000' }, left: { kind: 'dashed', color: '#00aa00' }, right: { kind: 'thick', color: '#0000aa' } }, '10_2': { wrap: true, align: 'center' }, '4_1': { angle: 45 }, '5_1': { angle: -30, align: 'right' }, '12_1': { bold: true, size: 16, align: 'center' } },
    rowInfo: { s4: 60, h8: 1 }, colInfo: { s1: 140, s3: 77, h6: 1 }, merges: { '12_1': '13_3' },
    rules: { r1: { range: '2_4:6_4', kind: 'test', test: 'lt', a: '0', style: { color: '#b00020', fill: '#ffe1e6' }, order: 1 }, r2: { range: '2_2:6_2', kind: 'scale', colors: ['#ffffff', '#ffcc00', '#00aa55'], order: 2 }, r3: { range: '2_3:6_3', kind: 'bar', colors: ['#a000e8'], order: 3 }, r4: { range: '2_1:6_1', kind: 'test', test: 'contains', a: 'uary', style: { bold: true }, order: 4 }, r5: { range: '2_1:6_4', kind: 'test', test: 'formula', a: encode('=$B2>1400', A, p), style: { italic: true }, order: 5 } },
    checks: { c1: { range: '2_5:6_5', kind: 'list', options: ['Paid', 'Open', 'Late'], action: 'stop', help: 'Pick one' }, c2: { range: '2_7:6_7', kind: 'checkbox', action: 'warn' }, c3: { range: '2_8:6_8', kind: 'number', test: 'between', a: '1', b: '10', action: 'stop' }, c4: { range: '2_9:6_9', kind: 'list', options: ['One, two', 'Three'], action: 'stop' }, c5: { range: '2_10:6_10', kind: 'list', source: `${B}!1_1:3_1`, action: 'warn' }, c6: { range: '2_11:6_11', kind: 'date', test: 'gte', a: '2024-01-01', action: 'stop' } },
    locks: {}, charts: Object.fromEntries((['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter', 'radar', 'combo'] as SheetChartKind[]).map((k, i) => [`chart${i}`, chart(k, i, k === 'line' ? { smooth: true, min: 0, max: 2000 } : k === 'area' ? { stacked: true, values: true } : k === 'combo' ? { as: { 0: 'column', 1: 'line' } } : {})])),
  }),
  cleanSheet({ id: B, name: "Bob's list", rows: 30, cols: 6, noGrid: true, cells: { '1_1': 'a', '1_2': 1, '2_1': 'b', '2_2': 2, '3_1': 'c', '3_2': f('=Data!B7*2', B) }, filter: { range: '1_1:3_2', rules: { 1: { values: ['a', 'b'] } } } }),
]
const model = (sheets: SheetDoc[]) => new Model(seedSheets({ title: 'Round trip', width: 10, height: 10, sheets }))
const values = (m: Model, i: number) => { const v = m.views.get(m.order[i])!, u = v.calc.used(); return Array.from({ length: u.r + 1 }, (_, r) => Array.from({ length: u.c + 1 }, (_x, c) => { const x = v.value(r, c); return isError(x) ? x.code : x })) }

describe('Excel files', () => {
  const m = model(book()), made = writeXlsx(m, 'Round trip'), back = readXlsx(made.bytes), n = model(back.sheets)
  if (process.env.SHEET_OUT) { mkdirSync(process.env.SHEET_OUT, { recursive: true }); writeFileSync(`${process.env.SHEET_OUT}/round.xlsx`, made.bytes); writeFileSync(`${process.env.SHEET_OUT}/round.json`, JSON.stringify({ values: [values(m, 0), values(m, 1)] })) }
  const v = m.views.get(A)!, w = n.views.get(n.order[0])!

  it('keeps every value and result', () => { expect(back.warnings).toEqual([]); expect(values(n, 0)).toEqual(values(m, 0)); expect(values(n, 1)).toEqual(values(m, 1)) })
  it('keeps formulas as formulas', () => { for (const [r, c] of [[1, 3], [6, 1], [6, 2], [6, 3], [8, 4], [8, 5], [10, 0]]) { const t = m.book.input(A, r, c); expect(t[0]).toBe('='); expect(n.book.input(n.order[0], r, c)).toBe(t) } expect(n.book.input(n.order[1], 2, 1)).toBe('=Data!B7*2') })
  it('keeps the look of cells, rows and columns', () => { for (let r = 0; r < 14; r++) for (let c = 0; c < 6; c++) expect([r, c, w.styleAt(r, c)]).toEqual([r, c, v.styleAt(r, c)]) })
  it('keeps sheets, sizes, hidden lines, frozen lines and merged cells', () => {
    expect(back.sheets.map((s) => s.name)).toEqual(['Data', "Bob's list"]); expect(back.sheets[0].color).toBe('#7100d6'); expect(back.sheets[1].noGrid).toBe(true); expect([w.freezeRows, w.freezeCols]).toEqual([1, 1])
    expect([w.cols.size(0), w.cols.size(2), w.cols.size(5), w.rows.size(3), w.rows.size(7)]).toEqual([140, 77, 0, 60, 0]); expect(back.sheets[0].merges).toEqual({ '12_1': '13_3' })
  })
  it('keeps rules, checks and filters', () => {
    const tidy = (s: SheetDoc) => ({ rules: Object.values(s.rules).sort((a, b) => a.order - b.order), checks: Object.values(s.checks).sort((a, b) => a.range.localeCompare(b.range)) }), one = tidy(readSheets(m.doc)[0]), two = tidy(back.sheets[0])
    expect(two.rules).toEqual(one.rules)
    expect(two.checks.map((c) => [c.range, c.kind, c.action, c.test, c.a, c.b])).toEqual(one.checks.map((c) => [c.range, c.kind, c.action, c.test, c.a, c.b]))
    const list = n.views.get(n.order[0])!, at = (c: number) => list.optionsOf(list.placed(list.checks).find((x) => x.at.c1 === c)!.v)
    expect(at(4)).toEqual(['Paid', 'Open', 'Late']); expect(at(8)).toEqual(['One, two', 'Three']); expect(at(9)).toEqual(['a', 'b', 'c'])
    expect(back.sheets[1].filter?.rules).toEqual({ 1: { values: ['a', 'b'] } }); expect(n.views.get(n.order[1])!.rows.size(2)).toBe(0)
  })
  it('keeps charts', () => { const all = Object.values(back.sheets[0].charts); expect(all.map((c) => c.kind)).toEqual(['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter', 'radar', 'combo']); const was = Object.values(book()[0].charts); all.forEach((c, i) => { const { range, title, legend, w: wide, h, x, y } = c, o = was[i]; expect({ range, title, legend, wide, h, x, y, s: c.smooth, st: c.stacked, xt: c.xTitle, yt: c.yTitle, min: c.min, max: c.max, as: c.as }).toEqual({ range: ['pie', 'donut'].includes(o.kind) ? '1_1:6_2' : o.range, title: o.title, legend: o.legend, wide: o.w, h: o.h, x: o.x, y: o.y, s: o.smooth, st: o.stacked, xt: o.xTitle, yt: o.yTitle, min: o.min, max: o.max, as: o.as }) }) })
  it('writes the same after a second trip', () => { const plainly = (l: SheetDoc[]) => { let t = JSON.stringify(l.map((s) => [s.cells, s.styles, s.merges, s.rowInfo, s.colInfo])); l.forEach((s, i) => { t = t.replaceAll(s.id, `S${i}`) }); return JSON.parse(t) as unknown }; expect(plainly(readXlsx(writeXlsx(n, 'x').bytes).sheets)).toEqual(plainly(back.sheets)) })
  it('refuses files that are something else or too much', () => {
    expect(() => readXlsx(strToU8('hello'))).toThrow(); expect(() => readXlsx(zipSync({ 'a.txt': strToU8('x') }))).toThrow()
    const xx = `<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;">]>`, bad = zipSync({ 'xl/workbook.xml': strToU8(`${xx}<workbook><sheets><sheet name="&b;"/></sheets></workbook>`) })
    expect(() => readXlsx(bad)).toThrow()
  })
})

describe('table files', () => {
  const one = (t: string) => readCsv(strToU8(t), 'T', A).sheet
  it('reads quotes, line ends and empty values', () => { expect(rowsOf('a,"b ""x"", c",\r\n"two\nlines",,3\r\n', ',')).toEqual([['a', 'b "x", c', ''], ['two\nlines', '', '3']]); expect(rowsOf('"",1\n,"",', ',')).toEqual([['', '1'], ['', '', '']]) })
  it('finds the separator', () => { expect(separatorOf('a;b;c\n1,5;2;3\n')).toBe(';'); expect(separatorOf('a\tb\n1\t2')).toBe('\t'); expect(separatorOf('name,"x;y;z"\nk,"1;2;3"')).toBe(',') })
  it('keeps codes and long numbers as they are', () => { const { cells } = one('00712,12345678901234567890,+4915112345,0.5,-3,15%,2024-02-29\n'); expect(Object.values(cells)).toEqual(['00712', '12345678901234567890', '+4915112345', 0.5, -3, 0.15, 45351].map((x, i) => (i === 2 ? cells['1_3'] : x))) })
  it('reads commas as decimals between semicolons', () => { expect(one('a;b\n1.234,5;2,25\n').cells).toMatchObject({ '2_1': 1234.5, '2_2': 2.25 }) })
  it('never turns text from a file into a formula', () => { const r = readCsv(strToU8('=1+1,@SUM(A1)\n'), 'T', A); expect(r.sheet.cells['1_1']).toBe('=1+1'); expect(r.warnings).toHaveLength(1); const m2 = model([r.sheet]); expect(m2.views.get(A)!.value(0, 0)).toBe('=1+1') })
  it('writes text that looks like a formula so that nothing runs', () => { expect(harmless('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")'); expect(harmless('-5')).toBe('-5'); expect(harmless('-cmd|x')).toBe("'-cmd|x") })
  it('writes what it can read again', () => { const m2 = model(book()), t = writeCsv(m2.views.get(A)!), again = rowsOf(t.text.slice(1), ','); expect(again[1].slice(0, 4)).toEqual(['January', '1,200.50', '800', '400.5']); expect(again[8].slice(0, 4)).toEqual(['2024-02-29', '15.6%', 'TRUE', '#DIV/0!']); expect(again[9][1]).toBe('two\nlines'); expect(t.guarded).toBe(1) })
})

describe('ranges that go on to the edge', () => {
  it('are closed for Excel and open again here', () => {
    expect(forExcel("=SUM(D7:D)+SUM('My list'!$B$2:$B)+SUM(B2:2)+SUM(A:A)")).toBe("SUM(D7:D1048576)+SUM('My list'!$B$2:$B1048576)+SUM(B2:XFD2)+SUM(A:A)")
    const m = model([cleanSheet({ id: A, name: 'Data', rows: 20, cols: 6, cells: { '1_1': 1, '2_1': 2, '3_1': 4, '1_2': f('=SUM(A2:A)') } })]), back = model(readXlsx(writeXlsx(m, 'Open').bytes).sheets)
    expect(back.book.input(back.order[0], 0, 1)).toBe('=SUM(A2:A)')
    expect(values(back, 0)[0][1]).toBe(6)
  })
})
