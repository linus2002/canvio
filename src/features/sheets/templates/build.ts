import { cleanSheet } from '@shared/sheets.mjs'
import type { CellCheck, CellContent, CellRule, CellStyle, SheetChart, SheetDoc, WorkbookDoc } from '@/types'
import { uid } from '@/utils'
import { colIndex, encode, readBox, type Places } from '../engine/parse'

/* A small way to write templates down: cells as they would be typed, by their usual names. */

export type In = string | number | boolean | null
export const DEEP = '#4b00a8', TINT = '#f4eefc', SOFT = '#6b6078', EDGE = '#d9cfe6'
export const MONEY = '#,##0.00', WHOLE = '#,##0', DAY = 'd mmm yyyy', SHARE = '0.0%'

/** Days are counted from the first of this month, so a new template always looks current. */
const start = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), 1) / 86_400_000) + 25_569 }
export const day = (n: number): number => start() + n

export class Page {
  cells: Record<string, string | CellContent> = {}
  styles: Record<string, CellStyle> = {}
  colInfo: Record<string, number> = {}
  rowInfo: Record<string, number> = {}
  merges: Record<string, string> = {}
  rules: Record<string, CellRule> = {}
  checks: Record<string, CellCheck> = {}
  charts: Record<string, SheetChart> = {}
  freezeRows = 0
  freezeCols = 0
  readonly id = `s${uid().replace(/[^A-Za-z0-9]/g, '')}`
  private n = 0
  constructor(readonly name: string, wide: number[], readonly color?: string) { wide.forEach((w, i) => { if (w !== 100) this.colInfo[`s${i + 1}`] = w }) }

  private box(at: string) { const b = readBox(at)!; return { r1: b.r1 ?? 0, c1: b.c1 ?? 0, r2: b.r2 ?? 0, c2: b.c2 ?? 0 } }
  range(at: string): string { const b = this.box(at); return `${b.r1 + 1}_${b.c1 + 1}:${b.r2 + 1}_${b.c2 + 1}` }
  /** Writes rows of values from a cell to the right and down. */
  put(at: string, rows: In[][], style?: CellStyle): this {
    const b = this.box(at)
    rows.forEach((row, i) => row.forEach((v, j) => { if (v !== null && v !== '') this.cells[`${b.r1 + i + 1}_${b.c1 + j + 1}`] = v; if (style) this.look(b.r1 + i, b.c1 + j, style) }))
    return this
  }
  private look(r: number, c: number, s: CellStyle) { const k = `${r + 1}_${c + 1}`; this.styles[k] = { ...this.styles[k], ...s } }
  style(at: string, s: CellStyle): this { const b = this.box(at); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) this.look(r, c, s); return this }
  /** One formula for every row, with `#` where the row number goes. */
  each(col: string, from: number, to: number, f: string, s?: CellStyle): this { for (let r = from; r <= to; r++) { this.cells[`${r}_${colIndex(col) + 1}`] = f.replaceAll('#', String(r)); if (s) this.look(r - 1, colIndex(col), s) } return this }
  title(text: string, note: string): this { this.put('A1', [[text]], { bold: true, size: 18, color: DEEP }); this.put('A2', [[note]], { color: SOFT }); this.rowInfo.s1 = 38; return this }
  head(at: string, names: string[], s: CellStyle = {}): this { const b = this.box(at); this.rowInfo[`s${b.r1 + 1}`] = 30; return this.put(at, [names], { bold: true, color: '#ffffff', fill: DEEP, valign: 'middle', ...s }) }
  lines(at: string): this { return this.style(at, { bottom: { kind: 'thin', color: EDGE } }) }
  /** A few results at the top, each under its name. */
  facts(row: number, list: [col: string, name: string, f: string, nf?: string][]): this {
    for (const [c, name, f, nf] of list) this.put(`${c}${row}`, [[name]], { color: SOFT, size: 9, fill: TINT }).put(`${c}${row + 1}`, [[f]], { bold: true, size: 14, fill: TINT, align: 'left', ...(nf ? { nf } : {}) })
    this.rowInfo[`s${row + 1}`] = 32
    return this
  }
  join(at: string): this { const b = this.box(at); this.merges[`${b.r1 + 1}_${b.c1 + 1}`] = `${b.r2 + 1}_${b.c2 + 1}`; return this }
  list(at: string, options: string[]): this { this.checks[`c${++this.n}`] = { range: this.range(at), kind: 'list', options, action: 'stop' }; return this }
  check(at: string, c: Omit<CellCheck, 'range'>): this { this.checks[`c${++this.n}`] = { ...c, range: this.range(at) }; return this }
  rule(at: string, r: Omit<CellRule, 'range' | 'order'>): this { this.rules[`r${++this.n}`] = { ...r, range: this.range(at), order: this.n }; return this }
  /** Colours a word wherever it stands. */
  word(at: string, a: string, color: string, fill: string): this { return this.rule(at, { kind: 'test', test: 'eq', a, style: { color, fill } }) }
  chart(kind: SheetChart['kind'], at: string, title: string, place: [x: number, y: number, w: number, h: number], more: Partial<SheetChart> = {}): this {
    const round = kind === 'pie' || kind === 'donut'
    this.charts[`chart${++this.n}`] = { kind, range: this.range(at), title, legend: round ? 'right' : 'bottom', colors: [], headRow: true, headCol: true, x: place[0], y: place[1], w: place[2], h: place[3], ...more }
    return this
  }
}

/** Headings stand on the side their column does: right over numbers and dates, left over words. */
function lineUp(x: Page) {
  for (const [k, s] of Object.entries(x.styles)) {
    if (s.fill !== DEEP || s.align) continue
    const [r, c] = k.split('_').map(Number), under = `${r + 1}_${c}`, look = x.styles[under], v = x.cells[under]
    const side = look?.align ?? (look?.nf || typeof v === 'number' ? 'right' : undefined)
    if (side && side !== 'left') x.styles[k] = { ...s, align: side }
  }
}

export function workbook(pages: Page[]): WorkbookDoc {
  pages.forEach(lineUp)
  const p: Places = { sheetId: (n) => pages.find((x) => x.name.toLowerCase() === n.toLowerCase())?.id, sheetName: (id) => pages.find((x) => x.id === id)?.name, lineId: (_s, _a, i) => String(i + 1), lineAt: (_s, _a, i) => Number(i) - 1 }
  const f = (t: string | undefined, id: string) => (t?.[0] === '=' ? encode(t, id, p) : t)
  return {
    sheets: pages.map((x): SheetDoc => cleanSheet({
      id: x.id, name: x.name, rows: 1000, cols: 26, ...(x.color ? { color: x.color } : {}), freezeRows: x.freezeRows, freezeCols: x.freezeCols, noGrid: true,
      cells: Object.fromEntries(Object.entries(x.cells).map(([k, v]) => [k, typeof v === 'string' && v[0] === '=' ? { f: f(v, x.id)! } : v])),
      styles: x.styles, rowInfo: x.rowInfo, colInfo: x.colInfo, merges: x.merges, locks: {},
      rules: Object.fromEntries(Object.entries(x.rules).map(([k, r]) => [k, { ...r, ...(r.a ? { a: f(r.a, x.id) } : {}), ...(r.b ? { b: f(r.b, x.id) } : {}) }])),
      checks: Object.fromEntries(Object.entries(x.checks).map(([k, c]) => [k, { ...c, ...(c.a ? { a: f(c.a, x.id) } : {}) }])),
      charts: x.charts,
    })),
  }
}
