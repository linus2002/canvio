import * as Y from 'yjs'
import { between } from '@shared/pages.mjs'
import { MAX_CELLS, MAX_COLS, MAX_FORMULA, MAX_ROWS, MAX_SHEETS, MAX_TEXT, addSheet, cleanCell, cleanSheet, idsBetween, readSheet } from '@shared/sheets.mjs'
import type { CellBorder, CellCheck, CellContent, CellRule, CellStyle, FilterRule, SheetChart, SheetDoc, SheetLock } from '@/types'
import { uid } from '@/utils'
import { FUNCTIONS } from './engine/functions'
import { changePlaces, isDateFormat } from './engine/format'
import { boxName, closeBrackets, decode, encode, mapRefs, parse, type Box, type Corner, type Node } from './engine/parse'
import { compare, dayOrder, isError, readInput, type Value } from './engine/values'
import { COL, Model, PX, SIZE, SheetView, fontOf, widthOf } from './model'

/* Everything that changes a spreadsheet. Each function is one step for undo, and says why when it cannot be done. */

export class Refusal extends Error {}
const no = (why: string): never => { throw new Refusal(why) }
/** Who is working, and whether they may. Set by whoever opens the spreadsheet. */
export const desk: { me?: string; readOnly: boolean; owner: boolean } = { readOnly: false, owner: true }

function allow(v: SheetView, ...boxes: Box[]): void {
  if (desk.readOnly) no('You can look at this spreadsheet, but not change it.')
  if (desk.owner) return
  for (const b of boxes) { const l = v.lockOn(b, desk.me); if (l) no(`${l.name ? `"${l.name}"` : 'These cells'} ${l.name ? 'is' : 'are'} protected. Ask the owner if you need to change ${l.name ? 'it' : 'them'}.`) }
}
const edit = <T>(m: Model, fn: () => T): T => { if (desk.readOnly) no('You can look at this spreadsheet, but not change it.'); return m.doc.transact(fn, 'local') }
const span = (b: Box) => ({ rows: b.r2 - b.r1 + 1, cols: b.c2 - b.c1 + 1 })
const size = (l: Box[]) => l.reduce((n, b) => n + (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1), 0)
export const inside = (b: Box, r: number, c: number): boolean => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2
/** The part of a selection where something can be, so whole columns cost nothing. */
export function filled(v: SheetView, b: Box): Box | null { const u = v.calc.used(); const r2 = Math.min(b.r2, u.r), c2 = Math.min(b.c2, u.c); return r2 < b.r1 || c2 < b.c1 ? null : { ...b, r2, c2 } }

/* Writing cells */

interface Put { r: number; c: number; v?: CellContent; s?: CellStyle | null }
function put(v: SheetView, list: Put[]): void {
  const cells = v.model.part(v.id, 'cells'), styles = v.model.part(v.id, 'styles')
  const added = list.reduce((n, p) => n + ('v' in p && p.v !== undefined && !v.calc.cell(p.r, p.c) ? 1 : 0), 0)
  if (added && [...v.model.views.values()].reduce((n, x) => n + x.calc.count, 0) + added > MAX_CELLS) no(`A spreadsheet can have up to ${MAX_CELLS.toLocaleString('en')} filled cells.`)
  for (const p of list) {
    const k = v.key(p.r, p.c)
    if ('v' in p) { const x = cleanCell(p.v); if (x === undefined) { if (cells.has(k)) cells.delete(k) } else if (!same(cells.get(k), x)) cells.set(k, x) }
    if (p.s !== undefined) { if (p.s === null || !Object.keys(p.s).length) { if (styles.has(k)) styles.delete(k) } else if (!same(styles.get(k), p.s)) styles.set(k, p.s) }
  }
}
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))
const tidyStyle = (s: CellStyle): CellStyle => Object.fromEntries(Object.entries(s).filter(([, x]) => x !== undefined && x !== false && x !== '')) as CellStyle

/** The format a result most likely needs: that of the cells it is made from, or a date for a date. */
function formatFor(v: SheetView, n: Node): string | undefined {
  const date = dayOrder() === 'dmy' ? 'dd/mm/yyyy' : 'm/d/yyyy'
  switch (n.t) {
    case 'cell': { const on = n.s ? v.model.views.get(n.s) : v; if (!on) return undefined; const r = on.calc.rows.pos(n.a.r), c = on.calc.cols.pos(n.a.c); return r < 0 || c < 0 ? undefined : on.styleAt(r, c).nf }
    case 'range': { const on = n.s ? v.model.views.get(n.s) : v, at = on?.place(`${n.a.r}_${n.a.c}:${n.b.r}_${n.b.c}`); if (!on || !at) return undefined; for (let r = at.r1; r <= Math.min(at.r2, at.r1 + 50); r++) if (typeof on.value(r, at.c1) === 'number') return on.styleAt(r, at.c1).nf; return undefined }
    case 'sign': return formatFor(v, n.a)
    case 'op': {
      if (/^[=<>&]/.test(n.op)) return undefined
      const a = formatFor(v, n.a), b = formatFor(v, n.b)
      if (isDateFormat(a) && isDateFormat(b)) return undefined
      if (n.op === '/') return a?.includes('%') ? undefined : b && !b.includes('%') ? undefined : a
      if (n.op === '*') return a?.includes('%') ? b : a ?? (b?.includes('%') ? undefined : b)
      return a ?? b
    }
    case 'call':
      if (['TODAY', 'DATE', 'EDATE', 'EOMONTH', 'WORKDAY', 'DATEVALUE'].includes(n.name)) return date
      if (n.name === 'NOW') return `${date} hh:mm`
      if (n.name === 'TIME') return 'hh:mm'
      if (['PMT', 'FV', 'PV', 'NPV'].includes(n.name)) return '#,##0.00'
      if (['SUM', 'AVERAGE', 'MIN', 'MAX', 'MEDIAN', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'ABS', 'IFERROR', 'LARGE', 'SMALL', 'SUBTOTAL', 'STDEV', 'MODE'].includes(n.name)) return n.args[0] && formatFor(v, n.args[0])
      if (['SUMIF', 'AVERAGEIF', 'XLOOKUP'].includes(n.name)) return n.args[2] && formatFor(v, n.args[2])
      if (['SUMIFS', 'AVERAGEIFS', 'MINIFS', 'MAXIFS', 'INDEX'].includes(n.name)) return n.args[0] && formatFor(v, n.args[0])
      if (n.name === 'IF') return (n.args[1] && formatFor(v, n.args[1])) ?? (n.args[2] && formatFor(v, n.args[2]))
      return undefined
    default: return undefined
  }
}

/** Turns what someone typed into content for a cell, with a format where the text calls for one. */
export function readTyped(v: SheetView, r: number, c: number, text: string): { v?: CellContent; nf?: string } {
  if (text === '') return { v: undefined }
  const now = v.styleAt(r, c).nf
  if (now === '@') return { v: text.slice(0, MAX_TEXT) }
  if (text[0] === '=' && text.length > 1) {
    const f = encode(closeBrackets(text), v.id, v.model.book)
    if (f.length > MAX_FORMULA) no('This formula is too long.')
    if (now) return { v: { f } }
    try { return { v: { f }, nf: formatFor(v, parse(f)) } } catch { return { v: { f } } }
  }
  const got = readInput(text.slice(0, MAX_TEXT))
  if (!got.nf) return { v: got.v }
  // Five percent typed in a cell with percent shows as that cell does. A date in a plain cell brings its own format.
  return { v: got.v, nf: !now || now === 'General' || isDateFormat(now) !== isDateFormat(got.nf) || (got.nf.includes('%') !== now.includes('%') && typeof got.v === 'number') ? got.nf : undefined }
}

/** Types the same into every cell of a selection. Formulas follow along as when they are copied. */
export function type(v: SheetView, boxes: Box[], text: string, from: { r: number; c: number }): void {
  allow(v, ...boxes)
  if (size(boxes) > 50_000) no('That is too many cells at once. Select up to 50,000.')
  const list: Put[] = [], first = readTyped(v, from.r, from.c, text)
  for (const b of boxes) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
    const m = v.mergeAt(r, c)
    if (m && (m.r1 !== r || m.c1 !== c)) continue
    const x = typeof first.v === 'object' && (r !== from.r || c !== from.c) ? { f: shifted(v, first.v.f, r - from.r, c - from.c) } : first.v
    const bad = x !== undefined && typeof x !== 'object' ? v.refuses(r, c, x) : null, k = bad && v.checkAt(r, c)
    if (k && k.action === 'stop') no(bad!)
    list.push({ r, c, v: x, ...(first.nf ? { s: { ...own(v, r, c), nf: first.nf } } : {}) })
  }
  edit(v.model, () => put(v, list))
}
const shifted = (v: SheetView, f: string, r: number, c: number, to = v): string => encode(decode(f, v.id, v.model.book, { r, c }), to.id, to.model.book)
const own = (v: SheetView, r: number, c: number): CellStyle => v.styles.get(v.key(r, c)) ?? {}

export function clear(v: SheetView, boxes: Box[], what: 'content' | 'format' | 'all' = 'content'): void {
  allow(v, ...boxes)
  edit(v.model, () => {
    const list: Put[] = []
    for (const b of boxes) {
      if (what !== 'format') { const f = filled(v, b); if (f) for (let c = f.c1; c <= f.c2; c++) { const col = v.calc.columns.get(v.colId(c)); if (col) for (const id of col.keys()) { const r = v.calc.rows.pos(id); if (r >= f.r1 && r <= f.r2) list.push({ r, c, v: undefined }) } } }
      if (what !== 'content') { const styles = v.model.part(v.id, 'styles'); for (const k of [...v.styles.keys()]) { const [r, c] = where(v, k); if ((r === null ? b.r1 === 0 && b.r2 >= v.rowCount - 1 : r >= b.r1 && r <= b.r2) && (c === null ? b.c1 === 0 && b.c2 >= v.colCount - 1 : c >= b.c1 && c <= b.c2)) styles.delete(k) } }
    }
    put(v, list)
  })
}
/** Row and column behind the key of a format. A whole line answers with `null` for the other. */
const where = (v: SheetView, k: string): [number | null, number | null] => { const i = k.indexOf('_'), r = k.slice(0, i), c = k.slice(i + 1); return [r ? v.calc.rows.pos(r) : null, c ? v.calc.cols.pos(c) : null] }

/* Formats */

type Patch = { [K in keyof CellStyle]?: CellStyle[K] | undefined }
const mix = (s: CellStyle | undefined, p: Patch): CellStyle => tidyStyle({ ...s, ...p } as CellStyle)
/** Where a format of the column or row has to be overruled, `false` has to be written out. */
const over = (under: CellStyle, s: CellStyle | undefined, p: Patch): CellStyle => {
  const out: Record<string, unknown> = { ...s }
  for (const [k, x] of Object.entries(p)) { const off = x === undefined || x === false; if (!off) out[k] = x; else if (under[k as keyof CellStyle]) out[k] = OFF[k] ?? false; else delete out[k] }
  return out as CellStyle
}
export const OFF: Record<string, unknown> = { nf: 'General', fill: 'none', color: '#1B1523', font: 'Poppins', size: SIZE, align: null, valign: null, angle: 0, top: null, right: null, bottom: null, left: null }

export function style(v: SheetView, boxes: Box[], patch: Patch | ((r: number, c: number, now: CellStyle) => Patch)): void {
  allow(v, ...boxes)
  const get = typeof patch === 'function' ? patch : () => patch
  edit(v.model, () => {
    const styles = v.model.part(v.id, 'styles')
    const write = (k: string, s: CellStyle) => { if (Object.keys(s).length) { if (!same(styles.get(k), s)) styles.set(k, s) } else if (styles.has(k)) styles.delete(k) }
    for (const b of boxes) {
      const allRows = b.r1 === 0 && b.r2 >= v.rowCount - 1, allCols = b.c1 === 0 && b.c2 >= v.colCount - 1
      if (allRows || allCols) {
        const done = new Set<string>()
        if (allRows) {
          for (let c = b.c1; c <= b.c2; c++) { const k = `_${v.colId(c)}`; write(k, mix(v.styles.get(k), get(0, c, v.styles.get(k) ?? {}))) }
          // Rows with a format of their own lie on top of the column, so the crossing cells get it too.
          for (const [k, s] of v.styles) if (k.endsWith('_')) { const [r] = where(v, k); if (r !== null && r >= 0) { if (allCols) write(k, mix(s, get(r, 0, s))); else for (let c = b.c1; c <= b.c2; c++) { const x = v.key(r, c); if (!v.styles.has(x)) { done.add(x); write(x, over(v.styleAt(r, c), undefined, get(r, c, v.styleAt(r, c)))) } } } }
        } else for (let r = b.r1; r <= b.r2; r++) { const k = `${v.rowId(r)}_`; write(k, over(v.styles.get(`_${v.colId(0)}`) ?? {}, v.styles.get(k), get(r, 0, v.styles.get(k) ?? {}))) }
        for (const [k, s] of [...v.styles]) { if (done.has(k)) continue; const [r, c] = where(v, k); if (r !== null && c !== null && inside(b, r, c)) write(k, mix(s, get(r, c, s))) }
        continue
      }
      if (size([b]) > 50_000) no('That is too many cells at once. Select whole columns or rows instead.')
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
        const k = v.key(r, c), under = { ...v.styles.get(`_${v.colId(c)}`), ...v.styles.get(`${v.rowId(r)}_`) }
        write(k, over(under, v.styles.get(k), get(r, c, v.styleAt(r, c))))
      }
    }
  })
}
export type Edge = 'all' | 'outer' | 'inner' | 'top' | 'bottom' | 'left' | 'right' | 'none'
export function borders(v: SheetView, boxes: Box[], which: Edge, line: CellBorder): void {
  const boxed = boxes.map((b) => (size([b]) > 50_000 ? filled(v, b) ?? { ...b, r2: b.r1, c2: b.c1 } : b))
  allow(v, ...boxed)
  edit(v.model, () => { for (const b of boxed) style(v, [b], (r, c) => {
    const p: Patch = {}
    for (const [side, edge] of [['top', r === b.r1], ['bottom', r === b.r2], ['left', c === b.c1], ['right', c === b.c2]] as const) {
      if (which === 'none') p[side] = undefined
      else if (which === 'all' || (which === 'outer' && edge) || (which === 'inner' && !edge) || (which === side && edge)) p[side] = line
    }
    return p
  }) })
}
export const places = (v: SheetView, boxes: Box[], by: 1 | -1): void => style(v, boxes, (r, c, s) => ({ nf: changePlaces(s.nf, by, v.value(r, c)) }))

/* Merging */

export function merge(v: SheetView, box: Box, how: 'all' | 'rows' = 'all'): void {
  allow(v, box)
  if (size([box]) > 20_000) no('Select fewer cells to merge.')
  edit(v.model, () => {
    unmergeNow(v, box)
    const merges = v.model.part(v.id, 'merges'), list: Put[] = []
    for (const b of how === 'rows' ? Array.from({ length: span(box).rows }, (_, i) => ({ ...box, r1: box.r1 + i, r2: box.r1 + i })) : [box]) {
      if (b.r1 === b.r2 && b.c1 === b.c2) continue
      merges.set(v.key(b.r1, b.c1), v.key(b.r2, b.c2))
      // The first thing found moves to the first cell. The rest goes, which people are asked about beforehand.
      let kept = v.calc.cell(b.r1, b.c1)?.raw
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const x = v.calc.cell(r, c)?.raw; if (x === undefined || (r === b.r1 && c === b.c1)) continue; kept ??= x; list.push({ r, c, v: undefined }) }
      list.push({ r: b.r1, c: b.c1, v: kept })
    }
    put(v, list)
  })
}
/** How many filled cells a merge would empty. */
export function lostByMerge(v: SheetView, box: Box, how: 'all' | 'rows' = 'all'): number {
  let n = 0
  const count = (b: Box) => { let k = 0; const f = filled(v, b); if (f) for (let r = f.r1; r <= f.r2; r++) for (let c = f.c1; c <= f.c2; c++) if (v.calc.cell(r, c)) k++; return Math.max(0, k - 1) }
  if (how === 'all') return count(box)
  for (let r = box.r1; r <= box.r2; r++) n += count({ ...box, r1: r, r2: r })
  return n
}
const unmergeNow = (v: SheetView, box: Box) => { const merges = v.model.part(v.id, 'merges'); for (const [a, b] of v.merges) { const at = v.place(`${a}:${b}`); if (at && at.r1 <= box.r2 && at.r2 >= box.r1 && at.c1 <= box.c2 && at.c2 >= box.c1) merges.delete(a) } }
export function unmerge(v: SheetView, boxes: Box[]): void { allow(v, ...boxes); edit(v.model, () => boxes.forEach((b) => unmergeNow(v, b))) }

/* Rows and columns */

const axisOf = (v: SheetView, axis: 'row' | 'col') => (axis === 'row' ? v.calc.rows : v.calc.cols)
const linesBox = (v: SheetView, axis: 'row' | 'col', from: number, to: number): Box => (axis === 'row' ? { r1: from, r2: to, c1: 0, c2: v.colCount - 1 } : { r1: 0, r2: v.rowCount - 1, c1: from, c2: to })
export function insertLines(v: SheetView, axis: 'row' | 'col', at: number, count: number): void {
  const ax = axisOf(v, axis), most = axis === 'row' ? MAX_ROWS : MAX_COLS
  if (count < 1) return
  if (ax.length + count > most) no(`A sheet can have up to ${most.toLocaleString('en')} ${axis === 'row' ? 'rows' : 'columns'}.`)
  edit(v.model, () => {
    const ids = idsBetween(at > 0 ? ax.id(at - 1) : null, at < ax.length ? ax.id(at) : null, count), info = v.model.part(v.id, `${axis}Info`), styles = v.model.part(v.id, 'styles')
    for (const id of ids) info.set(`+${id}`, 1)
    // New lines look like the one before them.
    if (at > 0) {
      const from = ax.id(at - 1), copies = [...v.styles].filter(([k]) => (axis === 'row' ? k.startsWith(`${from}_`) : k.endsWith(`_${from}`)))
      if (copies.length * count <= 5000) for (const id of ids) for (const [k, s] of copies) { const plain = { ...s }; styles.set(axis === 'row' ? `${id}${k.slice(from.length)}` : `${k.slice(0, k.length - from.length)}${id}`, plain) }
      const wide = ax.info[`s${from}`]
      if (wide) for (const id of ids) info.set(`s${id}`, wide)
    }
  })
}
export function deleteLines(v: SheetView, axis: 'row' | 'col', lines: number[]): void {
  const ax = axisOf(v, axis)
  if (lines.length >= ax.length) no(`A sheet needs at least one ${axis === 'row' ? 'row' : 'column'}.`)
  allow(v, ...lines.map((i) => linesBox(v, axis, i, i)))
  edit(v.model, () => {
    const info = v.model.part(v.id, `${axis}Info`), ids = lines.map((i) => ax.id(i)), frozen = lines.filter((i) => i < (axis === 'row' ? v.freezeRows : v.freezeCols)).length
    for (const id of ids) info.set(`-${id}`, 1)
    if (frozen) freeze(v, v.freezeRows - (axis === 'row' ? frozen : 0), v.freezeCols - (axis === 'col' ? frozen : 0))
  })
}
export function hideLines(v: SheetView, axis: 'row' | 'col', lines: number[], hide = true): void {
  const ax = axisOf(v, axis), size_ = axis === 'row' ? v.rows : v.cols
  if (hide) { const gone = new Set(lines); let left = false; for (let i = 0; i < ax.length && !left; i++) left = !gone.has(i) && size_.size(i) > 0; if (!left) no(`At least one ${axis === 'row' ? 'row' : 'column'} has to stay visible.`) }
  edit(v.model, () => { const info = v.model.part(v.id, `${axis}Info`); for (const i of lines) { const k = `h${ax.id(i)}`; if (hide) info.set(k, 1); else if (info.has(k)) info.delete(k) } })
}
export function sizeLines(v: SheetView, axis: 'row' | 'col', lines: number[], px: number | null): void {
  const ax = axisOf(v, axis)
  edit(v.model, () => { const info = v.model.part(v.id, `${axis}Info`); for (const i of lines) { const k = `s${ax.id(i)}`; if (px === null) { if (info.has(k)) info.delete(k) } else info.set(k, Math.round(Math.max(8, Math.min(axis === 'row' ? 800 : 1500, px)))) } })
}
export function fitColumns(v: SheetView, cols: number[]): void {
  edit(v.model, () => { for (const c of cols) {
    let most = 0
    const col = v.calc.columns.get(v.colId(c))
    if (col) for (const cell of col.values()) { const r = v.calc.rows.pos(cell.r); if (r < 0 || v.mergeAt(r, c)) continue; const s = v.styleAt(r, c); for (const t of v.text(r, c).split('\n')) most = Math.max(most, widthOf(t, fontOf(s))) }
    // Room for the filter button.
    const f = v.filter && v.place(v.filter.range)
    sizeLines(v, 'col', [c], most ? Math.min(600, Math.max(32, Math.ceil(most) + 14 + (f && c >= f.c1 && c <= f.c2 ? 20 : 0))) : null)
  } })
}
export function addLines(v: SheetView, axis: 'row' | 'col', count: number): void {
  const m = v.model.map(v.id), key = axis === 'row' ? 'rows' : 'cols', most = axis === 'row' ? MAX_ROWS : MAX_COLS, ax = axisOf(v, axis)
  if (ax.length + count > most) no(`A sheet can have up to ${most.toLocaleString('en')} ${axis === 'row' ? 'rows' : 'columns'}.`)
  edit(v.model, () => { m.set(key, ax.count + count) })
}
/** Makes the sheet large enough to hold a cell. */
function reach(v: SheetView, r: number, c: number): void { if (r >= v.rowCount) addLines(v, 'row', r + 1 - v.rowCount); if (c >= v.colCount) addLines(v, 'col', c + 1 - v.colCount) }
export function freeze(v: SheetView, rows: number, cols: number): void {
  if (rows > 50 || cols > 20) no('Up to 50 rows and 20 columns can stay in view.')
  edit(v.model, () => { const m = v.model.map(v.id); for (const [k, n] of [['freezeRows', rows], ['freezeCols', cols]] as const) if (n > 0) m.set(k, n); else if (m.has(k)) m.delete(k) })
}
export const showGrid = (v: SheetView, on: boolean): void => edit(v.model, () => { const m = v.model.map(v.id); if (on) m.delete('noGrid'); else m.set('noGrid', true) })

/* Sheets */

function goodName(m: Model, name: string, but?: string): string {
  const t = name.trim()
  if (!t) no('A sheet needs a name.')
  if (t.length > 60 || /[\\/?*[\]:]/.test(t)) no('A sheet name has up to 60 characters, without \\ / ? * : [ or ].')
  if ([...m.views.values()].some((v) => v.id !== but && v.name.toLowerCase() === t.toLowerCase())) no('There is already a sheet with that name.')
  return t
}
const zOf = (m: Model, i: number) => (m.order[i] === undefined ? null : String(m.map(m.order[i]).get('z') ?? ''))
export function newSheet(m: Model, after?: string): string {
  if (m.order.length >= MAX_SHEETS) no(`A spreadsheet can have up to ${MAX_SHEETS} sheets.`)
  let n = m.order.length + 1
  while ([...m.views.values()].some((v) => v.name.toLowerCase() === `sheet ${n}`)) n++
  const id = `s${uid().replace(/[^A-Za-z0-9]/g, '')}`, i = after ? m.order.indexOf(after) : m.order.length - 1
  edit(m, () => addSheet(m.doc, cleanSheet({ id, name: `Sheet ${n}`, rows: 1000, cols: 26 }), between(zOf(m, i), zOf(m, i + 1))))
  return id
}
export function copySheet(m: Model, id: string): string {
  if (m.order.length >= MAX_SHEETS) no(`A spreadsheet can have up to ${MAX_SHEETS} sheets.`)
  const src = readSheet(id, m.map(id)), to = `s${uid().replace(/[^A-Za-z0-9]/g, '')}`, i = m.order.indexOf(id)
  let name = `${src.name.slice(0, 50)} copy`
  for (let n = 2; [...m.views.values()].some((v) => v.name.toLowerCase() === name.toLowerCase()); n++) name = `${src.name.slice(0, 50)} copy ${n}`
  // Formulas about the sheet itself mean the copy from now on.
  const cells = Object.fromEntries(Object.entries(src.cells).map(([k, x]) => [k, typeof x === 'object' ? { f: mapRefs(x.f, id, (s, a, b) => (s === id ? { s: to, a, b } : null)).replaceAll(`@${to}!`, '@') } : x]))
  edit(m, () => addSheet(m.doc, { ...src, id: to, name, hidden: undefined, cells, locks: {} }, between(zOf(m, i), zOf(m, i + 1))))
  return to
}
/** Puts sheets from somewhere else behind the ones there are. */
export function bringSheets(m: Model, sheets: SheetDoc[]): void {
  if (m.order.length + sheets.length > MAX_SHEETS) no(`A spreadsheet can have up to ${MAX_SHEETS} sheets.`)
  const taken = new Set([...m.views.values()].map((v) => v.name.toLowerCase()))
  edit(m, () => {
    let z = zOf(m, m.order.length - 1)
    for (const s of sheets) {
      let name = s.name
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${s.name.slice(0, 55)} ${n}`
      taken.add(name.toLowerCase()); z = between(z, null)
      addSheet(m.doc, { ...s, name }, z)
    }
  })
}
export function renameSheet(m: Model, id: string, name: string): void { const t = goodName(m, name, id); edit(m, () => { m.map(id).set('name', t) }) }
export function deleteSheet(m: Model, id: string): void {
  if (m.shown.length <= 1 && !m.views.get(id)!.hidden) no('A spreadsheet needs at least one visible sheet.')
  const v = m.views.get(id)!
  allow(v, { r1: 0, c1: 0, r2: v.rowCount - 1, c2: v.colCount - 1 })
  edit(m, () => { m.doc.getMap('sheets').delete(id) })
}
export function moveSheet(m: Model, id: string, to: number): void {
  const rest = m.order.filter((x) => x !== id), z = (i: number) => (rest[i] === undefined ? null : String(m.map(rest[i]).get('z') ?? ''))
  edit(m, () => { m.map(id).set('z', between(z(to - 1), z(to))) })
}
export function setSheet(m: Model, id: string, patch: { color?: string | null; hidden?: boolean }): void {
  if (patch.hidden && m.shown.length <= 1) no('At least one sheet has to stay visible.')
  edit(m, () => { const x = m.map(id); for (const [k, val] of Object.entries(patch)) if (val) x.set(k, val); else x.delete(k) })
}
export const rename = (m: Model, title: string): void => edit(m, () => { m.doc.getMap('meta').set('title', title) })

/* Sorting and filtering */

export interface SortKey { c: number; desc: boolean }
const EMPTY = (v: Value) => v === null || v === ''
/** Numbers, then text, then TRUE and FALSE, then errors. Empty cells come last either way. */
const byValue = (a: Value, b: Value, desc: boolean): number => {
  if (EMPTY(a) || EMPTY(b)) return Number(EMPTY(a)) - Number(EMPTY(b))
  if (isError(a) || isError(b)) return Number(isError(a)) - Number(isError(b))
  return desc ? -compare(a, b) : compare(a, b)
}
export function sort(v: SheetView, box: Box, keys: SortKey[], header: boolean): void {
  const f = filled(v, box), b = f && { ...f, r1: f.r1 + (header ? 1 : 0) }
  if (!b || b.r2 <= b.r1 || !keys.length) return
  allow(v, b)
  if (v.mergesIn(b).length) no('Unmerge the cells in this range before sorting it.')
  if (size([b]) > 200_000) no('That is too much to sort at once. Select fewer columns.')
  const rows = Array.from({ length: b.r2 - b.r1 + 1 }, (_, i) => b.r1 + i).filter((r) => !v.rowHidden(r))
  const next = [...rows].sort((x, y) => { for (const k of keys) { const d = byValue(v.value(x, k.c), v.value(y, k.c), k.desc); if (d) return d } return x - y })
  moveRows(v, b, rows.map((to, i) => ({ to, from: next[i] })))
}
/** Puts the content and format of rows in other rows, within the columns of a range. */
function moveRows(v: SheetView, b: Box, moves: { to: number; from: number | null }[]): void {
  const list: Put[] = []
  for (const { to, from } of moves) {
    if (to === from) continue
    for (let c = b.c1; c <= b.c2; c++) {
      const raw = from === null ? undefined : v.calc.cell(from, c)?.raw
      list.push({ r: to, c, v: typeof raw === 'object' ? { f: shifted(v, raw.f, to - from!, 0) } : raw, s: from === null ? null : v.styles.get(v.key(from, c)) ?? null })
    }
  }
  edit(v.model, () => put(v, list))
}
export function setFilter(v: SheetView, box: Box | null): void {
  edit(v.model, () => { const m = v.model.map(v.id); if (!box) m.delete('filter'); else m.set('filter', { range: v.ref(filled(v, box) ?? box), rules: {} }) })
}
export function setFilterRule(v: SheetView, c: number, rule: FilterRule | null): void {
  if (!v.filter) return
  const rules = { ...v.filter.rules }, id = v.colId(c)
  if (rule) rules[id] = rule; else delete rules[id]
  edit(v.model, () => { v.model.map(v.id).set('filter', { ...v.filter!, rules }) })
}
/** Rows that were changed since the filter was set are looked at again. */
export function reapplyFilter(v: SheetView): void { if (v.filter) edit(v.model, () => { v.model.map(v.id).set('filter', { ...v.filter! }) }) }

/** The block of filled cells around a cell, as a guess at the table someone means. */
export function tableAround(v: SheetView, r: number, c: number): Box {
  let b: Box = { r1: r, c1: c, r2: r, c2: c }
  const any = (x: Box) => { for (let y = Math.max(0, x.r1); y <= Math.min(v.rowCount - 1, x.r2); y++) for (let z = Math.max(0, x.c1); z <= Math.min(v.colCount - 1, x.c2); z++) if (!EMPTY(v.value(y, z))) return true; return false }
  for (let grew = true; grew;) {
    grew = false
    if (b.r1 > 0 && any({ r1: b.r1 - 1, r2: b.r1 - 1, c1: b.c1 - 1, c2: b.c2 + 1 })) { b = { ...b, r1: b.r1 - 1 }; grew = true }
    if (b.r2 < v.rowCount - 1 && any({ r1: b.r2 + 1, r2: b.r2 + 1, c1: b.c1 - 1, c2: b.c2 + 1 })) { b = { ...b, r2: b.r2 + 1 }; grew = true }
    if (b.c1 > 0 && any({ r1: b.r1, r2: b.r2, c1: b.c1 - 1, c2: b.c1 - 1 })) { b = { ...b, c1: b.c1 - 1 }; grew = true }
    if (b.c2 < v.colCount - 1 && any({ r1: b.r1, r2: b.r2, c1: b.c2 + 1, c2: b.c2 + 1 })) { b = { ...b, c2: b.c2 + 1 }; grew = true }
  }
  return b
}
/** The table someone most likely means: the one they are in, or else the largest near the top of the sheet. */
export function tableNear(v: SheetView, r: number, c: number): Box {
  const area = (b: Box) => (b.r2 > b.r1 && b.c2 > b.c1 ? (b.r2 - b.r1) * (b.c2 - b.c1) : 0), here = tableAround(v, r, c)
  if (area(here) > 1) return here
  let best = here
  const seen: Box[] = [], end = v.calc.used()
  for (let y = 0; y <= Math.min(end.r, 200); y++) for (let x = 0; x <= Math.min(end.c, 60); x++) {
    if (seen.some((b) => y >= b.r1 && y <= b.r2 && x >= b.c1 && x <= b.c2) || EMPTY(v.value(y, x))) continue
    const b = tableAround(v, y, x)
    seen.push(b)
    if (area(b) > area(best)) best = b
  }
  return best
}
/** Whether the first row looks like names above data. */
export function hasHeader(v: SheetView, b: Box): boolean {
  if (b.r2 <= b.r1) return false
  let text = 0, other = false
  for (let c = b.c1; c <= Math.min(b.c2, b.c1 + 40); c++) { const top = v.value(b.r1, c), next = v.value(b.r1 + 1, c); if (typeof top === 'string' && top) { text++; if (typeof next !== 'string') other = true; else if (v.styleAt(b.r1, c).bold && !v.styleAt(b.r1 + 1, c).bold) other = true } else if (top !== null) return false }
  return text > 0 && other
}

/* Filling onwards from a selection */

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const LISTS = [DAYS, DAYS.map((d) => d.slice(0, 3)), MONTHS, MONTHS.map((d) => d.slice(0, 3)), ['Q1', 'Q2', 'Q3', 'Q4']]
type Next = (i: number) => CellContent | undefined
/** What comes after a list of cells. `i` counts from the first cell of the list, and can be negative. */
function series(raw: (CellContent | undefined)[], dates: boolean): Next | null {
  const n = raw.length
  if (raw.every((x) => typeof x === 'number')) {
    const l = raw as number[]
    if (n === 1) return dates ? (i) => l[0] + i : null
    const step = (l[n - 1] - l[0]) / (n - 1)
    if (l.every((x, i) => Math.abs(x - (l[0] + step * i)) < 1e-9 * Math.max(1, Math.abs(x)))) return (i) => Number((l[0] + step * i).toPrecision(15))
    // Not evenly spaced: the straight line that fits best.
    const mx = (n - 1) / 2, my = l.reduce((a, x) => a + x, 0) / n, k = l.reduce((a, x, i) => a + (i - mx) * (x - my), 0) / l.reduce((a, _x, i) => a + (i - mx) ** 2, 0)
    return (i) => Number((my + k * (i - mx)).toPrecision(12))
  }
  if (!raw.every((x) => typeof x === 'string')) return null
  const l = raw as string[]
  for (const list of LISTS) { const at = l.map((x) => list.findIndex((y) => y.toLowerCase() === x.toLowerCase())); if (at.every((x) => x >= 0)) { const step = n > 1 ? (((at[1] - at[0]) % list.length) + list.length) % list.length : 1; if (at.every((x, i) => x === (at[0] + step * i) % list.length)) return (i) => list[(((at[0] + step * i) % list.length) + list.length) % list.length] } }
  const m = l.map((x) => /^(.*?)(\d{1,9})(\D*)$/.exec(x))
  if (m.every((x) => x && x[1] === m[0]![1] && x[3] === m[0]![3])) {
    const k = m.map((x) => Number(x![2])), step = n > 1 ? k[1] - k[0] : 1
    if (k.every((x, i) => x === k[0] + step * i)) { const w = m[0]![2].startsWith('0') ? m[0]![2].length : 0; return (i) => `${m[0]![1]}${String(Math.max(0, k[0] + step * i)).padStart(w, '0')}${m[0]![3]}` }
  }
  return null
}
/** `same` repeats the cells. Without it, numbers, dates, days and months go on counting. */
export function fill(v: SheetView, from: Box, to: Box, same = false): void {
  allow(v, to)
  if (size([to]) > 100_000) no('That is too many cells to fill at once.')
  const down = to.r1 !== from.r1 || to.r2 !== from.r2, list: Put[] = [], src = span(from), len = down ? src.rows : src.cols
  for (let x = down ? from.c1 : from.r1; x <= (down ? from.c2 : from.r2); x++) {
    const at = (i: number) => (down ? { r: from.r1 + i, c: x } : { r: x, c: from.c1 + i })
    const raw = Array.from({ length: len }, (_, i) => v.calc.cell(at(i).r, at(i).c)?.raw), s0 = v.styleAt(at(0).r, at(0).c), next = same ? null : series(raw, isDateFormat(s0.nf))
    for (let j = down ? to.r1 : to.c1; j <= (down ? to.r2 : to.c2); j++) {
      const i = j - (down ? from.r1 : from.c1)
      if (i >= 0 && i < len) continue
      const k = ((i % len) + len) % len, src_ = at(k), one = raw[k], cell = down ? { r: j, c: x } : { r: x, c: j }
      list.push({ ...cell, v: next ? next(i) : typeof one === 'object' ? { f: shifted(v, one.f, cell.r - src_.r, cell.c - src_.c) } : one, s: v.styles.get(v.key(src_.r, src_.c)) ?? null })
    }
  }
  edit(v.model, () => put(v, list))
}

/* Copy and paste */

export interface Clip {
  from: { r: number; c: number }
  rows: number
  cols: number
  /** Formulas as people read them, so a clip also works in another spreadsheet. */
  cells: { r: number; c: number; v?: CellContent; s?: CellStyle; /** The result, for pasting without the formula. */ out?: CellContent; nf?: string }[]
  merges: Box[]
  /** Text without formats of its own, which leaves those of the cells it lands in. */
  plain?: boolean
  /** Set while a cut is waiting to be pasted. */
  cut?: { sheet: string; box: Box; model: Model }
  /** Where the dashed line goes that shows what was copied. */
  shown?: { sheet: string; box: Box }
}
export function copy(v: SheetView, box: Box): Clip {
  const f = filled(v, box), cells: Clip['cells'] = [], rows = new Map<number, number>(), cols = new Map<number, number>()
  // Rows that a filter hides are not copied.
  for (let r = box.r1, i = 0; r <= box.r2; r++) if (!v.rowHidden(r)) rows.set(r, i++)
  for (let c = box.c1, i = 0; c <= box.c2; c++) cols.set(c, i++)
  const last = Math.max(f?.r2 ?? box.r1, ...[...v.styles.keys()].map((k) => where(v, k)).filter(([r, c]) => r !== null && c !== null && inside(box, r, c)).map(([r]) => r!))
  if ((last - box.r1 + 1) * span(box).cols > 200_000) no('That is too much to copy at once.')
  for (let r = box.r1; r <= Math.min(box.r2, last); r++) {
    const y = rows.get(r)
    if (y === undefined) continue
    for (let c = box.c1; c <= box.c2; c++) {
      const cell = v.calc.cell(r, c), s = v.styleAt(r, c), val = cell?.value, has = Object.keys(s).length > 0
      // A formula remembers where it stood, because hidden rows in between are left out.
      if (cell || has) cells.push({ r: y, c: c - box.c1, v: cell && (typeof cell.raw === 'object' ? { f: decode(cell.raw.f, v.id, v.model.book, { r: y - (r - box.r1), c: 0 }) } : cell.raw), s: has ? s : undefined, out: val === null || val === undefined ? undefined : isError(val) ? val.code : val })
    }
  }
  return { from: { r: box.r1, c: box.c1 }, rows: Math.max(1, rows.size), cols: cols.size, cells, merges: rows.size === span(box).rows ? v.mergesIn(box).filter((m) => inside(box, m.r1, m.c1) && inside(box, m.r2, m.c2)).map((m) => ({ r1: m.r1 - box.r1, r2: m.r2 - box.r1, c1: m.c1 - box.c1, c2: m.c2 - box.c1 })) : [] }
}
export type PasteMode = 'all' | 'values' | 'formulas' | 'formats' | 'turned'
/** Answers with the cells that were filled. */
export function paste(v: SheetView, to: Box, clip: Clip, mode: PasteMode = 'all'): Box {
  if (clip.plain && mode === 'all') mode = 'formulas'
  const turned = mode === 'turned', h = turned ? clip.cols : clip.rows, w = turned ? clip.rows : clip.cols, room = span(to)
  // A selection that the clip fits into several times is filled up with it.
  const downs = !clip.cut && room.rows % h === 0 && to.r2 < v.rowCount ? room.rows / h : 1, across = !clip.cut && room.cols % w === 0 ? room.cols / w : 1
  const [ny, nx] = downs * across * clip.cells.length > 200_000 ? [1, 1] : [downs, across]
  const at: Box = { r1: to.r1, c1: to.c1, r2: to.r1 + h * ny - 1, c2: to.c1 + w * nx - 1 }
  const clear_ = clip.rows < 5000 && h * w * ny * nx <= 200_000
  if (at.c2 >= MAX_COLS || (clear_ && at.r2 >= MAX_ROWS)) no('There is not enough room here for what you copied.')
  const last = clip.cells.reduce((n, x) => Math.max(n, turned ? x.c : x.r), 0), box = clear_ ? at : { ...at, r2: Math.min(at.r2, to.r1 + h * (ny - 1) + last) }
  allow(v, box)
  if (clip.cut?.model === v.model) return move(v, box, clip.cut)
  return edit(v.model, () => {
    reach(v, box.r2, box.c2)
    const list = new Map<string, Put>()
    if (clear_) { if (mode !== 'formats') { unmergeNow(v, box) } for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) list.set(`${r},${c}`, { r, c, ...(mode === 'formats' ? {} : { v: undefined }), ...(mode === 'values' || mode === 'formulas' ? {} : { s: null }) }) }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (const p of clip.cells) {
      const r = to.r1 + y * h + (turned ? p.c : p.r), c = to.c1 + x * w + (turned ? p.r : p.c), q: Put = { r, c }
      if (mode !== 'formats') {
        const raw = mode === 'values' ? p.out : p.v
        q.v = typeof raw === 'object' ? { f: shifted(v, encode(raw.f, v.id, v.model.book), r - clip.from.r - p.r, c - clip.from.c - p.c) } : raw
        const bad = q.v !== undefined && typeof q.v !== 'object' ? v.refuses(r, c, q.v) : null
        if (bad && v.checkAt(r, c)?.action === 'stop') no(`${boxName({ r1: r, c1: c, r2: r, c2: c })} does not take this. ${bad}`)
      }
      if (mode === 'all' || mode === 'formats' || turned) q.s = p.s ? tidyStyle(p.s) : null
      else if (p.nf && !v.styleAt(r, c).nf) q.s = { ...own(v, r, c), nf: p.nf }
      list.set(`${r},${c}`, q)
    }
    put(v, [...list.values()])
    if (mode === 'all' || mode === 'formats') { const merges = v.model.part(v.id, 'merges'); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (const m of clip.merges) merges.set(v.key(to.r1 + y * h + m.r1, to.c1 + x * w + m.c1), v.key(to.r1 + y * h + m.r2, to.c1 + x * w + m.c2)) }
    return box
  })
}
/** Cut and paste: the cells move, and formulas that point at them follow. */
function move(v: SheetView, to: Box, cut: NonNullable<Clip['cut']>): Box {
  const m = v.model, src = m.views.get(cut.sheet), b = cut.box
  if (!src) return no('The sheet you cut from is gone.')
  allow(src, b); allow(v, to)
  const dr = to.r1 - b.r1, dc = to.c1 - b.c1, at = { r1: to.r1, c1: to.c1, r2: b.r2 + dr, c2: b.c2 + dc }
  return edit(m, () => {
    reach(v, at.r2, at.c2)
    const cells: Put[] = [], gone: Put[] = [], joins = src.mergesIn(b).filter((x) => inside(b, x.r1, x.c1) && inside(b, x.r2, x.c2))
    const target = (s: string, a: Corner, z?: Corner) => {
      if (s !== src.id) return null
      const p = (c: Corner) => ({ r: src.calc.rows.pos(c.r), c: src.calc.cols.pos(c.c) }), x = p(a), y = z && p(z)
      if (!inside(b, x.r, x.c) || (y && !inside(b, y.r, y.c))) return null
      const go = (c: Corner, q: { r: number; c: number }): Corner => ({ ...c, r: v.rowId(q.r + dr), c: v.colId(q.c + dc) })
      return { s: v.id, a: go(a, x), ...(z && y ? { b: go(z, y) } : {}) }
    }
    const f = filled(src, b)
    if (f) for (let r = f.r1; r <= f.r2; r++) for (let c = f.c1; c <= f.c2; c++) { const raw = src.calc.cell(r, c)?.raw; if (raw === undefined) continue; gone.push({ r, c, v: undefined }); cells.push({ r: r + dr, c: c + dc, v: typeof raw === 'object' ? { f: mapRefs(raw.f, src.id, (s, a, z) => target(s, a, z) ?? { s, a, b: z }).replace(/@(?!\w+!)(?=[$\d*])/g, v.id === src.id ? '@' : `@${src.id}!`) } : raw }) }
    const styles: Put[] = []
    for (const [k, s] of src.styles) { const [r, c] = where(src, k); if (r !== null && c !== null && inside(b, r, c)) { styles.push({ r: r + dr, c: c + dc, s }); gone.push({ r, c, s: null }) } }
    // Formulas elsewhere that read the moved cells.
    const others: { v: SheetView; p: Put }[] = []
    for (const w of m.views.values()) for (const col of w.calc.columns.values()) for (const cell of col.values()) if (cell.formula?.includes('@')) {
      const r = w.calc.rows.pos(cell.r), c = w.calc.cols.pos(cell.c)
      if (r < 0 || c < 0 || (w === src && inside(b, r, c)) || (w === v && inside(at, r, c))) continue
      const next = mapRefs(cell.formula, w.id, target)
      if (next !== cell.formula) others.push({ v: w, p: { r, c, v: { f: next } } })
    }
    unmergeNow(src, b); unmergeNow(v, at)
    const wipe: Put[] = []
    if (size([at]) <= 200_000) for (let r = at.r1; r <= at.r2; r++) for (let c = at.c1; c <= at.c2; c++) wipe.push({ r, c, v: undefined, s: null })
    put(src, gone); put(v, wipe); put(v, cells); put(v, styles)
    for (const o of others) put(o.v, [o.p])
    for (const j of joins) m.part(v.id, 'merges').set(v.key(j.r1 + dr, j.c1 + dc), v.key(j.r2 + dr, j.c2 + dc))
    return at
  })
}
/** Text from elsewhere, one row per line, as if it was typed. */
export function clipOf(v: SheetView, rows: string[][], at: { r: number; c: number }): Clip {
  const cells: Clip['cells'] = []
  rows.forEach((row, r) => row.forEach((t, c) => { if (t === '') return; const got = t[0] === '=' && t.length > 1 ? { v: { f: t } as CellContent, nf: undefined } : readTyped(v, Math.min(at.r + r, v.rowCount - 1), Math.min(at.c + c, v.colCount - 1), t); cells.push({ r, c, v: got.v, out: got.v, nf: got.nf }) }))
  return { from: { r: at.r, c: at.c }, rows: Math.max(1, rows.length), cols: Math.max(1, ...rows.map((r) => r.length)), cells, merges: [], plain: true }
}

/* Finding */

export interface Hit { sheet: string; r: number; c: number }
export interface FindOptions { text: string; match: boolean; whole: boolean; formulas: boolean; sheet?: string; box?: Box }
const matcher = (o: FindOptions) => new RegExp(`${o.whole ? '^' : ''}${o.text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}${o.whole ? '$' : ''}`, o.match ? 'g' : 'gi')
export function find(m: Model, o: FindOptions): Hit[] {
  if (!o.text) return []
  const re = matcher(o), out: Hit[] = []
  for (const v of m.shown) {
    if (o.sheet && v.id !== o.sheet) continue
    for (const col of v.calc.columns.values()) for (const cell of col.values()) {
      const r = v.calc.rows.pos(cell.r), c = v.calc.cols.pos(cell.c)
      if (r < 0 || c < 0 || v.rows.size(r) === 0 || v.cols.size(c) === 0 || (o.box && !inside(o.box, r, c))) continue
      re.lastIndex = 0
      if (re.test(o.formulas ? m.book.input(v.id, r, c) : v.text(r, c))) out.push({ sheet: v.id, r, c })
    }
  }
  return out.sort((a, b) => m.order.indexOf(a.sheet) - m.order.indexOf(b.sheet) || a.r - b.r || a.c - b.c)
}
export function replace(m: Model, hits: Hit[], o: FindOptions, by: string): number {
  let n = 0
  const re = matcher(o), jobs: { v: SheetView; p: Put }[] = []
  for (const h of hits) {
    const v = m.views.get(h.sheet), cell = v?.calc.cell(h.r, h.c)
    if (!v || !cell || (cell.formula !== null && !o.formulas)) continue
    allow(v, { r1: h.r, r2: h.r, c1: h.c, c2: h.c })
    const was = m.book.input(v.id, h.r, h.c), next = was.replace(re, () => by)
    if (next === was) continue
    const got = readTyped(v, h.r, h.c, next)
    jobs.push({ v, p: { r: h.r, c: h.c, v: got.v } }); n++
  }
  edit(m, () => { for (const j of jobs) put(j.v, [j.p]) })
  return n
}

/* Cleaning up */

const rowKey = (v: SheetView, r: number, cols: number[]) => JSON.stringify(cols.map((c) => { const x = v.value(r, c); return typeof x === 'string' ? x.trim().toLowerCase() : isError(x) ? x.code : x }))
export function duplicates(v: SheetView, box: Box, cols: number[], header: boolean): number[] {
  const b = filled(v, box), seen = new Set<string>(), out: number[] = []
  if (b) for (let r = b.r1 + (header ? 1 : 0); r <= b.r2; r++) { const k = rowKey(v, r, cols); if (seen.has(k)) out.push(r); else seen.add(k) }
  return out
}
/** Takes out repeated rows and closes the gaps, within the range only. */
export function removeDuplicates(v: SheetView, box: Box, cols: number[], header: boolean): number {
  const b = filled(v, box), extra = new Set(duplicates(v, box, cols, header))
  if (!b || !extra.size) return 0
  allow(v, b)
  if (v.mergesIn(b).length) no('Unmerge the cells in this range first.')
  const keep: number[] = [], start = b.r1 + (header ? 1 : 0)
  for (let r = start; r <= b.r2; r++) if (!extra.has(r)) keep.push(r)
  moveRows(v, b, Array.from({ length: b.r2 - start + 1 }, (_, i) => ({ to: start + i, from: keep[i] ?? null })))
  return extra.size
}
export type Cleanup = 'trim' | 'upper' | 'lower' | 'proper' | 'numbers' | 'lines' | 'blank-rows'
/** Answers with the number of cells, or rows, that changed. */
export function cleanup(v: SheetView, boxes: Box[], what: Cleanup): number {
  allow(v, ...boxes)
  if (what === 'blank-rows') {
    const lines: number[] = [], b = filled(v, boxes[0])
    if (b) for (let r = b.r1; r <= b.r2; r++) { let any = false; for (let c = 0; c < v.colCount && !any; c++) any = !!v.calc.cell(r, c); if (!any) lines.push(r) }
    if (lines.length) deleteLines(v, 'row', lines)
    return lines.length
  }
  const list: Put[] = [], proper = FUNCTIONS.get('PROPER')!
  for (const box of boxes) { const b = filled(v, box); if (b) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
    const raw = v.calc.cell(r, c)?.raw
    if (typeof raw !== 'string') continue
    if (what === 'numbers') { const got = readInput(raw.trim().replace(/\u00a0/g, '')); if (typeof got.v === 'number') { const s = { ...own(v, r, c) }; if (v.styleAt(r, c).nf === '@') s.nf = got.nf ?? 'General'; else if (got.nf) s.nf = got.nf; list.push({ r, c, v: got.v, s }) } continue }
    const next = what === 'trim' ? raw.replace(/[ \t\u00a0]+/g, ' ').trim() : what === 'upper' ? raw.toUpperCase() : what === 'lower' ? raw.toLowerCase() : what === 'lines' ? raw.replace(/\s*\n\s*/g, ' ') : String(proper.run([raw], { row: 0, col: 0, now: () => 0, keep: (_k, f) => f() }))
    if (next !== raw) list.push({ r, c, v: next })
  } }
  if (list.length) edit(v.model, () => put(v, list))
  return list.length
}
/** Spreads text over the columns to the right. */
export function splitText(v: SheetView, box: Box, by: string): number {
  const b = filled(v, box)
  if (!b || b.c1 !== b.c2) return b ? no('Select cells in one column to split them.') : 0
  const rows: { r: number; parts: string[] }[] = []
  for (let r = b.r1; r <= b.r2; r++) { const raw = v.calc.cell(r, b.c1)?.raw; if (typeof raw === 'string' && raw.includes(by)) rows.push({ r, parts: raw.split(by).map((t) => t.trim()) }) }
  const w = Math.max(1, ...rows.map((x) => x.parts.length))
  for (const { r, parts } of rows) for (let i = 1; i < parts.length; i++) if (b.c1 + i < v.colCount && v.calc.cell(r, b.c1 + i)) no('The columns to the right are not empty. Insert some columns first.')
  allow(v, { ...b, c2: b.c1 + w - 1 })
  edit(v.model, () => { reach(v, b.r2, b.c1 + w - 1); put(v, rows.flatMap(({ r, parts }) => parts.map((t, i): Put => { const got = readTyped(v, r, b.c1 + i, t); return { r, c: b.c1 + i, v: got.v, ...(got.nf ? { s: { ...own(v, r, b.c1 + i), nf: got.nf } } : {}) } }))) })
  return rows.length
}

/* Colour rules, data checks, protection and charts */

function store<T extends object>(m: Model, id: string, part: 'rules' | 'checks' | 'locks' | 'charts', key: string, value: T | null): void { edit(m, () => { const x = m.part(id, part); if (value) x.set(key, JSON.parse(JSON.stringify(value))); else x.delete(key) }) }
/** Formulas in rules and checks are kept with ids too, seen from the first cell of their range. */
export const keepFormula = (v: SheetView, t: string | undefined): string | undefined => (t?.[0] === '=' ? encode(t, v.id, v.model.book) : t)
export const showFormula = (v: SheetView, t: string | undefined): string => (t?.[0] === '=' ? decode(t, v.id, v.model.book) : t ?? '')
export function saveRule(v: SheetView, id: string | null, rule: Omit<CellRule, 'order'> & { order?: number }): string { const key = id ?? uid(); store(v.model, v.id, 'rules', key, { ...rule, a: keepFormula(v, rule.a), b: keepFormula(v, rule.b), order: rule.order ?? Math.max(0, ...[...v.rules.values()].map((r) => r.order)) + 1 }); return key }
export const dropRule = (v: SheetView, id: string): void => store(v.model, v.id, 'rules', id, null)
export function moveRule(v: SheetView, id: string, by: 1 | -1): void {
  const l = [...v.rules].sort((a, b) => a[1].order - b[1].order), i = l.findIndex(([k]) => k === id), other = l[i + by]
  if (i >= 0 && other) edit(v.model, () => { store(v.model, v.id, 'rules', id, { ...l[i][1], order: other[1].order }); store(v.model, v.id, 'rules', other[0], { ...other[1], order: l[i][1].order }) })
}
/** What is left of a range when another is taken out of it. */
const without = (a: Box, b: Box): Box[] => {
  if (a.r1 > b.r2 || a.r2 < b.r1 || a.c1 > b.c2 || a.c2 < b.c1) return [a]
  const out: Box[] = [], r1 = Math.max(a.r1, b.r1), r2 = Math.min(a.r2, b.r2)
  if (a.r1 < r1) out.push({ ...a, r2: r1 - 1 })
  if (a.r2 > r2) out.push({ ...a, r1: r2 + 1 })
  if (a.c1 < b.c1) out.push({ r1, r2, c1: a.c1, c2: b.c1 - 1 })
  if (a.c2 > b.c2) out.push({ r1, r2, c1: b.c2 + 1, c2: a.c2 })
  return out
}
export function setCheck(v: SheetView, box: Box, check: Omit<CellCheck, 'range'> | null): void {
  allow(v, box)
  edit(v.model, () => {
    for (const { id, at, v: old } of v.placed(v.checks)) { const rest = without(at, box); if (rest.length === 1 && rest[0] === at) continue; store(v.model, v.id, 'checks', id, null); for (const b of rest) store(v.model, v.id, 'checks', uid(), { ...old, range: v.ref(b) }) }
    if (check) {
      store(v.model, v.id, 'checks', uid(), { ...check, a: keepFormula(v, check.a), b: keepFormula(v, check.b), range: v.ref(box, true) })
      // Checkboxes start out empty rather than with words in them.
      if (check.kind === 'checkbox' && size([box]) <= 20_000) { const list: Put[] = []; for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) if (!v.calc.cell(r, c)) list.push({ r, c, v: false }); put(v, list) }
    }
  })
}
export function saveLock(v: SheetView, id: string | null, lock: SheetLock): void { store(v.model, v.id, 'locks', id ?? uid(), lock) }
export const dropLock = (v: SheetView, id: string): void => store(v.model, v.id, 'locks', id, null)
export function saveChart(v: SheetView, id: string | null, chart: SheetChart): string { const key = id ?? uid(); store(v.model, v.id, 'charts', key, chart); return key }
export const dropChart = (v: SheetView, id: string): void => store(v.model, v.id, 'charts', id, null)

/** The sum of the numbers above, or to the left when there are none above. */
export function sumFor(v: SheetView, r: number, c: number, fn = 'SUM'): string {
  const is = (y: number, x: number) => typeof v.value(y, x) === 'number'
  let y = r - 1
  while (y >= 0 && is(y, c)) y--
  if (y < r - 1) return `=${fn}(${boxName({ r1: y + 1, r2: r - 1, c1: c, c2: c })})`
  let x = c - 1
  while (x >= 0 && is(r, x)) x--
  return x < c - 1 ? `=${fn}(${boxName({ r1: r, r2: r, c1: x + 1, c2: c - 1 })})` : `=${fn}()`
}
export interface Tally { count: number; numbers: number; sum: number; min: number; max: number }
export function tally(v: SheetView, boxes: Box[]): Tally {
  const t: Tally = { count: 0, numbers: 0, sum: 0, min: Infinity, max: -Infinity }, seen = boxes.length > 1 ? new Set<string>() : null, nums: number[] = []
  for (const box of boxes) { const b = filled(v, box); if (b) for (let c = b.c1; c <= b.c2; c++) { const col = v.calc.columns.get(v.colId(c)); if (col) for (const cell of col.values()) {
    const r = v.calc.rows.pos(cell.r)
    if (r < b.r1 || r > b.r2 || cell.value === null || cell.value === '' || v.rows.size(r) === 0) continue
    if (seen) { const k = `${r},${c}`; if (seen.has(k)) continue; seen.add(k) }
    t.count++
    if (typeof cell.value === 'number') { nums.push(cell.value); t.min = Math.min(t.min, cell.value); t.max = Math.max(t.max, cell.value) }
  } } }
  t.numbers = nums.length; t.sum = Number(nums.reduce((a, x) => a + x, 0).toPrecision(15))
  return t
}
export { COL, PX }
export type { Y }
