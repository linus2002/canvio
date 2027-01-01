import { widthOf } from './measure'
import * as Y from 'yjs'
import { PARTS, cleanCell, cleanSheet, isCellKey, meets, rangeIds, readMeta, readSheet, sheetOrder, type RangeIds } from '@shared/sheets.mjs'
import type { CellCheck, CellRule, CellStyle, RangeRef, RuleTest, SheetChart, SheetDoc, SheetFilter, SheetLock } from '@/types'
import { Axis, Book, Sheet } from './engine/calc'
import { show } from './engine/format'
import type { Box } from './engine/parse'
import { compare, isError, readInput, toText, type Value } from './engine/values'

/* A spreadsheet as the screen needs it. The shared document is the only place where content lives; this
   follows it and works out the rest: results, sizes, formats, and what is hidden or merged. */

export const ROW = 24, COL = 100, FONT = 'Poppins', SIZE = 10
export const DEFAULT: CellStyle = {}
export const PX = 4 / 3
const LEAST = 4

/** Where the lines of one axis are, in pixels. */
export class Lines {
  /** Start of every line, and the end of the last. */
  start: Float64Array
  constructor(readonly length: number, size: (i: number) => number) { this.start = new Float64Array(length + 1); for (let i = 0; i < length; i++) this.start[i + 1] = this.start[i] + size(i) }
  get end(): number { return this.start[this.length] }
  size(i: number): number { return i < 0 || i >= this.length ? 0 : this.start[i + 1] - this.start[i] }
  /** The line at a position. Hidden ones are never the answer. */
  at(px: number): number {
    let lo = 0, hi = this.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.start[mid] <= px) lo = mid; else hi = mid - 1 }
    return Math.max(0, lo)
  }
  /** The nearest line that can be seen, looking in one direction and then the other. */
  seen(i: number, way: 1 | -1): number {
    i = Math.max(0, Math.min(this.length - 1, i))
    for (let j = i; j >= 0 && j < this.length; j += way) if (this.size(j) > 0) return j
    for (let j = i; j >= 0 && j < this.length; j -= way) if (this.size(j) > 0) return j
    return i
  }
}

export { widthOf }
export const fontOf = (s: CellStyle, k = 1): string => `${s.italic ? 'italic ' : ''}${s.bold ? 700 : 400} ${(s.size ?? SIZE) * PX * k}px "${s.font ?? FONT}", Poppins, sans-serif`
/** Breaks text into lines that fit. Words longer than a line are cut. */
export function wrapText(text: string, font: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (let word of para.split(/(?<=[\s-])/)) {
      if (widthOf((line + word).trimEnd(), font) <= width) { line += word; continue }
      if (line) { out.push(line.trimEnd()); line = '' }
      while (word.length > 1 && widthOf(word.trimEnd(), font) > width) { let n = 1; while (n < word.length && widthOf(word.slice(0, n + 1), font) <= width) n++; out.push(word.slice(0, n)); word = word.slice(n) }
      line = word
    }
    out.push(line.trimEnd())
  }
  return out
}

export interface Placed<T> { id: string; at: Box; v: T }

/** One sheet, with everything that is worked out from it. */
export class SheetView {
  name = ''
  color?: string
  hidden = false
  noGrid = false
  freezeRows = 0
  freezeCols = 0
  filter?: SheetFilter
  styles = new Map<string, CellStyle>()
  merges = new Map<string, string>()
  rules = new Map<string, CellRule>()
  checks = new Map<string, CellCheck>()
  locks = new Map<string, SheetLock>()
  charts = new Map<string, SheetChart>()
  private lines: { rows: Lines; cols: Lines } | null = null
  private mixed = new Map<string, CellStyle>()
  private joined: { byRow: Map<number, Box[]> } | null = null
  /** Rows a filter leaves out, by id. Worked out when the filter changes, so a row never vanishes while someone types in it. */
  sifted = new Set<string>()
  /** Heights that follow from the text, by row id. */
  private tall = new Map<string, number>()
  private measured = false
  constructor(readonly model: Model, readonly id: string) {}
  get calc(): Sheet { return this.model.book.sheets.get(this.id)! }
  get rowCount(): number { return this.calc.rows.length }
  get colCount(): number { return this.calc.cols.length }
  rowId(i: number): string { return this.calc.rows.id(i) }
  colId(i: number): string { return this.calc.cols.id(i) }
  key(r: number, c: number): string { return `${this.rowId(r)}_${this.colId(c)}` }

  /* Sizes */

  get rows(): Lines { return this.layout().rows }
  get cols(): Lines { return this.layout().cols }
  relayout(): void { this.lines = null }
  remeasure(row?: string): void { if (row === undefined) { this.measured = false; this.tall.clear() } else this.measure(row); this.relayout() }
  rowHidden(i: number): boolean { const id = this.rowId(i); return !!this.calc.rows.info[`h${id}`] || this.sifted.has(id) }
  private layout(): { rows: Lines; cols: Lines } {
    if (this.lines) return this.lines
    const { rows, cols } = this.calc
    const wide = new Lines(cols.length, (i) => { const id = cols.id(i); return cols.info[`h${id}`] ? 0 : Math.max(LEAST, cols.info[`s${id}`] ?? COL) })
    this.lines = { cols: wide, rows: new Lines(0, () => 0) }
    if (!this.measured) this.measureAll()
    this.lines.rows = new Lines(rows.length, (i) => { const id = rows.id(i); return rows.info[`h${id}`] || this.sifted.has(id) ? 0 : Math.max(LEAST, rows.info[`s${id}`] ?? this.tall.get(id) ?? ROW) })
    return this.lines
  }
  private measureAll(): void {
    this.measured = true; this.tall.clear()
    const rows = new Set<string>(), tallCols = new Set<string>()
    const odd = (s?: CellStyle) => !!s && (!!s.wrap || !!s.angle || (s.size ?? SIZE) > SIZE)
    for (const [k, s] of this.styles) if (odd(s)) { if (k[0] === '_') tallCols.add(k.slice(1)); else rows.add(k.slice(0, k.indexOf('_'))) }
    for (const [c, col] of this.calc.columns) for (const [r, cell] of col) if (tallCols.has(c) || (typeof cell.value === 'string' && cell.value.includes('\n'))) rows.add(r)
    for (const r of rows) this.measure(r)
  }
  /** How tall a row has to be for its text, when nobody gave it a height. */
  private measure(row: string): void {
    const at = this.calc.rows.pos(row)
    if (at < 0) return
    let most = ROW
    const rowStyle = this.styles.get(`${row}_`)
    if (rowStyle?.size) most = Math.max(most, Math.ceil(rowStyle.size * PX * 1.45) + 4)
    for (const [c, col] of this.calc.columns) {
      const cell = col.get(row)
      if (!cell || cell.value === null) continue
      const x = this.calc.cols.pos(c)
      if (x < 0 || this.mergeAt(at, x)) continue
      const s = this.styleAt(at, x), t = this.text(at, x), line = (s.size ?? SIZE) * PX * 1.45
      if (s.angle) most = Math.max(most, Math.min(400, Math.abs(Math.sin((s.angle * Math.PI) / 180)) * widthOf(t, fontOf(s)) + line + 4))
      else { const n = s.wrap ? wrapText(t, fontOf(s), Math.max(10, (this.lines?.cols.size(x) || COL) - 10)).length : 1; most = Math.max(most, Math.ceil(n * line) + 4) }
    }
    if (most > ROW) this.tall.set(row, Math.min(most, 800)); else this.tall.delete(row)
  }

  /* Formats */

  restyle(): void { this.mixed.clear() }
  /** The format of a cell: the column first, then the row, then the cell itself. */
  styleAt(r: number, c: number): CellStyle {
    const row = this.rowId(r), col = this.colId(c), a = this.styles.get(`_${col}`), b = this.styles.get(`${row}_`), x = this.styles.get(`${row}_${col}`)
    if (!a && !b) return x ?? DEFAULT
    if (!x && !(a && b)) return (a ?? b)!
    const key = `${row}_${col}`, has = this.mixed.get(key)
    if (has) return has
    const made = { ...a, ...b, ...x }
    if (this.mixed.size > 20_000) this.mixed.clear()
    this.mixed.set(key, made)
    return made
  }
  value(r: number, c: number): Value { return this.calc.value(r, c) }
  /** What the cell says, without regard for its width. */
  text(r: number, c: number): string { const v = this.value(r, c); return show(v, this.styleAt(r, c).nf).text ?? '#####' }

  /* Merged cells */

  private joins(): { byRow: Map<number, Box[]> } {
    if (this.joined) return this.joined
    const byRow = new Map<number, Box[]>()
    for (const [a, b] of this.merges) { const at = this.place(`${a}:${b}`); if (at && (at.r2 > at.r1 || at.c2 > at.c1)) for (let r = at.r1; r <= at.r2; r++) { const l = byRow.get(r); if (l) l.push(at); else byRow.set(r, [at]) } }
    return (this.joined = { byRow })
  }
  rejoin(): void { this.joined = null }
  mergeAt(r: number, c: number): Box | undefined { return this.joins().byRow.get(r)?.find((b) => c >= b.c1 && c <= b.c2) }
  mergesIn(box: Box): Box[] {
    const out = new Set<Box>(), { byRow } = this.joins()
    if (!byRow.size) return []
    for (const [r, l] of byRow) if (r >= box.r1 && r <= box.r2) for (const b of l) if (b.c1 <= box.c2 && b.c2 >= box.c1) out.add(b)
    return [...out]
  }
  /** Grows a selection until it cuts through no merged cell. */
  whole(box: Box): Box {
    for (let now = box; ;) {
      let next = now
      for (const m of this.mergesIn(now)) next = { r1: Math.min(next.r1, m.r1), c1: Math.min(next.c1, m.c1), r2: Math.max(next.r2, m.r2), c2: Math.max(next.c2, m.c2) }
      if (next.r1 === now.r1 && next.c1 === now.c1 && next.r2 === now.r2 && next.c2 === now.c2) return now
      now = next
    }
  }

  /* Ranges by id and by place */

  place(ref: RangeRef): Box | null {
    const w = rangeIds(ref)
    if (!w) return null
    const { rows, cols } = this.calc
    const r1 = w.r1 === '*' ? 0 : rows.pos(w.r1, 'next'), r2 = w.r2 === '*' ? rows.length - 1 : rows.pos(w.r2, 'previous'), c1 = w.c1 === '*' ? 0 : cols.pos(w.c1, 'next'), c2 = w.c2 === '*' ? cols.length - 1 : cols.pos(w.c2, 'previous')
    return r1 > r2 || c1 > c2 || r1 < 0 || c1 < 0 ? null : { r1, c1, r2: Math.min(r2, rows.length - 1), c2: Math.min(c2, cols.length - 1) }
  }
  ref(b: Box, open = false): RangeRef {
    const allRows = open && b.r1 === 0 && b.r2 >= this.rowCount - 1, allCols = open && b.c1 === 0 && b.c2 >= this.colCount - 1
    return `${allRows ? '*' : this.rowId(b.r1)}_${allCols ? '*' : this.colId(b.c1)}:${allRows ? '*' : this.rowId(b.r2)}_${allCols ? '*' : this.colId(b.c2)}`
  }
  placed<T extends { range: RangeRef }>(m: Map<string, T>): Placed<T>[] { return [...m].flatMap(([id, v]) => { const at = this.place(v.range); return at ? [{ id, at, v }] : [] }) }

  /* What may go in a cell */

  checkAt(r: number, c: number): CellCheck | undefined { if (!this.checks.size) return undefined; let out: CellCheck | undefined; for (const k of this.checks.values()) { const w = rangeIds(k.range); if (w && meets(w, this.rowId(r), this.colId(c))) out = k } return out }
  optionsOf(k: CellCheck): string[] {
    if (!k.source) return k.options ?? []
    const [sheet, ref] = k.source.includes('!') ? k.source.split('!') : [this.id, k.source], on = this.model.views.get(sheet), at = on?.place(ref)
    if (!on || !at) return []
    const out = new Set<string>()
    for (let r = at.r1; r <= Math.min(at.r2, at.r1 + 2000); r++) for (let c = at.c1; c <= at.c2; c++) { const t = on.text(r, c); if (t) out.add(t) }
    return [...out]
  }
  /** Why a value does not belong in a cell, or nothing when it does. */
  refuses(r: number, c: number, v: Value): string | null {
    const k = this.checkAt(r, c)
    if (!k || v === null || v === '') return null
    const say = (t: string) => k.help || t
    switch (k.kind) {
      case 'list': { const o = this.optionsOf(k), t = toText(v).toLowerCase(); return o.some((x) => x.toLowerCase() === t || (typeof v === 'number' && readInput(x).v === v)) ? null : say('Pick one of the choices in the list.') }
      case 'checkbox': return typeof v === 'boolean' ? null : say('This cell holds a checkbox.')
      case 'formula': { const x = k.a ? this.model.askAt(this, r, c, k.a, k.range) : true; return x === true || (typeof x === 'number' && x !== 0) ? null : say('This value does not meet the rule for this cell.') }
      default: {
        const n = k.kind === 'length' ? toText(v).length : v
        if (typeof n !== 'number') return say(k.kind === 'date' ? 'This cell needs a date.' : 'This cell needs a number.')
        if (k.kind === 'whole' && !Number.isInteger(n)) return say('This cell needs a whole number.')
        return !k.test || this.model.meets(this, r, c, n, k.test, k.a, k.b, k.range) ? null : say(`This cell needs ${k.kind === 'date' ? 'a date' : k.kind === 'length' ? 'text with a length' : 'a number'} ${testWords(k.test, k.a, k.b)}.`)
      }
    }
  }
  /** Whether somebody may change this range. */
  lockOn(b: Box, me: string | undefined): SheetLock | undefined {
    for (const l of this.locks.values()) { if (l.by === me || l.people.includes(me ?? '')) continue; const at = this.place(l.range); if (at && at.r1 <= b.r2 && at.r2 >= b.r1 && at.c1 <= b.c2 && at.c2 >= b.c1) return l }
    return undefined
  }

  /* Filter */

  sift(): void {
    const was = this.sifted, f = this.filter, at = f && this.place(f.range)
    this.sifted = new Set()
    if (f && at) {
      const rules = Object.entries(f.rules).flatMap(([id, rule]) => { const c = this.calc.cols.pos(id); return c >= at.c1 && c <= at.c2 ? [{ c, rule, values: rule.values && new Set(rule.values) }] : [] })
      if (rules.length) for (let r = at.r1 + 1; r <= at.r2; r++) {
        if (!rules.every(({ c, rule, values }) => {
          const v = this.value(r, c)
          if (values && !values.has(this.text(r, c))) return false
          const one = !rule.test || this.model.meets(this, r, c, v, rule.test, rule.a, rule.b)
          if (!rule.test2) return one
          const two = this.model.meets(this, r, c, v, rule.test2, rule.a2, rule.b2)
          return rule.join === 'or' ? one || two : one && two
        })) this.sifted.add(this.rowId(r))
      }
    }
    if (was.size || this.sifted.size) this.relayout()
  }
}

export const TESTS: { id: RuleTest; name: string; words: string; needs: 0 | 1 | 2; for?: 'rule' }[] = [
  { id: 'gt', name: 'Greater than', words: 'greater than', needs: 1 }, { id: 'gte', name: 'Greater than or equal to', words: 'of at least', needs: 1 }, { id: 'lt', name: 'Less than', words: 'less than', needs: 1 }, { id: 'lte', name: 'Less than or equal to', words: 'of at most', needs: 1 },
  { id: 'eq', name: 'Equal to', words: 'equal to', needs: 1 }, { id: 'ne', name: 'Not equal to', words: 'other than', needs: 1 }, { id: 'between', name: 'Between', words: 'between', needs: 2 }, { id: 'not-between', name: 'Not between', words: 'not between', needs: 2 },
  { id: 'contains', name: 'Text contains', words: 'containing', needs: 1 }, { id: 'not-contains', name: 'Text does not contain', words: 'not containing', needs: 1 }, { id: 'starts', name: 'Text starts with', words: 'starting with', needs: 1 }, { id: 'ends', name: 'Text ends with', words: 'ending with', needs: 1 },
  { id: 'before', name: 'Date is before', words: 'before', needs: 1 }, { id: 'after', name: 'Date is after', words: 'after', needs: 1 }, { id: 'empty', name: 'Is empty', words: 'empty', needs: 0 }, { id: 'filled', name: 'Is not empty', words: 'not empty', needs: 0 },
  { id: 'duplicate', name: 'Appears more than once', words: '', needs: 0, for: 'rule' }, { id: 'unique', name: 'Appears only once', words: '', needs: 0, for: 'rule' }, { id: 'top', name: 'One of the largest', words: '', needs: 1, for: 'rule' }, { id: 'bottom', name: 'One of the smallest', words: '', needs: 1, for: 'rule' }, { id: 'formula', name: 'A formula is true', words: '', needs: 1, for: 'rule' },
]
export const testWords = (t: RuleTest, a = '', b = ''): string => { const x = TESTS.find((y) => y.id === t)!; return `${x.words}${x.needs ? ` ${a}` : ''}${x.needs === 2 ? ` and ${b}` : ''}` }

export interface Look { style?: CellRule['style']; fill?: string; bar?: { share: number; color: string } }
interface Facts { counts?: Map<string, number>; sorted?: number[]; low: number; high: number; mid: number }

export interface Change { /** Rows, columns or sheets came, went or changed size. */ lines: boolean; remote: boolean }

export class Model {
  book = new Book()
  views = new Map<string, SheetView>()
  order: string[] = []
  /** Goes up with everything that can be seen, so whoever remembers something knows when to forget it. */
  version = 0
  private ears = new Set<(c: Change) => void>()
  private moves = new Set<(sheet: string, axis: 'row' | 'col', was: Axis, now: Axis) => void>()
  private facts = new Map<string, Facts>()
  private looks = new Map<string, Look | null>()
  private left: Generator<number, void> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private clock: ReturnType<typeof setInterval> | undefined
  /** Formulas still to be worked out, for the status line. */
  waiting = 0
  private gone = false
  private observer = (events: Y.YEvent<Y.AbstractType<unknown>>[], tr: Y.Transaction) => this.follow(events, tr)

  constructor(readonly doc: Y.Doc) {
    for (const [id, m] of sheetOrder(doc)) this.build(id, m)
    this.order = sheetOrder(doc).map(([id]) => id)
    this.book.order = this.order
    doc.getMap('sheets').observeDeep(this.observer)
    this.work(true)
    for (const v of this.views.values()) if (v.filter) v.sift()
    this.clock = typeof window === 'undefined' ? undefined : setInterval(() => { if (this.book.hasClock) { this.book.changed.clear(); this.work(); if (this.book.changed.size) this.tell({ lines: false, remote: true }) } }, 30_000)
  }
  destroy(): void { this.gone = true; clearTimeout(this.timer); clearInterval(this.clock); this.doc.getMap('sheets').unobserveDeep(this.observer); this.ears.clear(); this.moves.clear() }
  on(fn: (c: Change) => void): () => void { this.ears.add(fn); return () => { this.ears.delete(fn) } }
  /** Rows or columns moved to other places. Whoever remembers places by number asks here where they went. */
  onMove(fn: (sheet: string, axis: 'row' | 'col', was: Axis, now: Axis) => void): () => void { this.moves.add(fn); return () => { this.moves.delete(fn) } }
  private tell(c: Change): void { this.version++; this.facts.clear(); this.looks.clear(); for (const f of [...this.ears]) f(c) }
  get title(): string { return readMeta(this.doc).title }
  map(id: string): Y.Map<unknown> { return this.doc.getMap('sheets').get(id) as Y.Map<unknown> }
  part(id: string, name: (typeof PARTS)[number]): Y.Map<unknown> { return this.map(id).get(name) as Y.Map<unknown> }
  /** The sheets that can be seen, in order. */
  get shown(): SheetView[] { return this.order.map((id) => this.views.get(id)!).filter((v) => v && !v.hidden) }

  /* Following the document */

  private build(id: string, m: Y.Map<unknown>): void {
    const s = cleanSheet(readSheet(id, m)) as SheetDoc
    if (this.book.sheets.has(id)) this.book.removeSheet(id)
    this.book.addSheet(new Sheet(id, s.name, s.rows, s.cols, s.rowInfo, s.colInfo))
    for (const [k, v] of Object.entries(s.cells)) { const i = k.indexOf('_'); this.book.setCell(id, k.slice(0, i), k.slice(i + 1), v) }
    const v = new SheetView(this, id)
    v.styles = new Map(Object.entries(s.styles)); v.merges = new Map(Object.entries(s.merges)); v.rules = new Map(Object.entries(s.rules)); v.checks = new Map(Object.entries(s.checks)); v.locks = new Map(Object.entries(s.locks)); v.charts = new Map(Object.entries(s.charts))
    this.views.set(id, v)
    this.facet(v, m)
  }
  private facet(v: SheetView, m: Y.Map<unknown>): void {
    const s = cleanSheet({ ...Object.fromEntries([...m.entries()].filter(([, x]) => !(x instanceof Y.Map))), id: v.id }) as SheetDoc
    v.name = s.name; v.color = s.color; v.hidden = !!s.hidden; v.noGrid = !!s.noGrid; v.freezeRows = s.freezeRows ?? 0; v.freezeCols = s.freezeCols ?? 0; v.filter = s.filter?.rules ? s.filter : undefined
    this.book.sheets.get(v.id)!.name = s.name
  }
  private lines(id: string, axis: 'row' | 'col', m: Y.Map<unknown>): void {
    const sheet = this.book.sheets.get(id)!, was = axis === 'row' ? sheet.rows : sheet.cols
    const s = cleanSheet({ id, rows: m.get('rows'), cols: m.get('cols'), rowInfo: Object.fromEntries((m.get('rowInfo') as Y.Map<unknown>)?.entries() ?? []), colInfo: Object.fromEntries((m.get('colInfo') as Y.Map<unknown>)?.entries() ?? []) }) as SheetDoc
    this.book.setLines(id, axis, axis === 'row' ? s.rows : s.cols, axis === 'row' ? s.rowInfo : s.colInfo)
    const now = axis === 'row' ? sheet.rows : sheet.cols, v = this.views.get(id)!
    v.rejoin(); v.relayout(); if (axis === 'col') v.remeasure()
    for (const f of this.moves) f(id, axis, was, now)
  }
  private resize(id: string, axis: 'row' | 'col', changed: string[], m: Y.Map<unknown>): boolean {
    // Sizes and hiding do not move anything, so formulas are left alone.
    if (changed.some((k) => k[0] === '+' || k[0] === '-')) return false
    const sheet = this.book.sheets.get(id)!, info = (axis === 'row' ? sheet.rows : sheet.cols).info, from = m.get(`${axis}Info`) as Y.Map<unknown>
    for (const k of changed) { const x = from.get(k); if (typeof x === 'number' && Number.isFinite(x)) info[k] = x; else delete info[k] }
    const v = this.views.get(id)!
    if (axis === 'col') v.remeasure(); else v.relayout()
    return true
  }
  private follow(events: Y.YEvent<Y.AbstractType<unknown>>[], tr: Y.Transaction): void {
    let lines = false, order = false
    const all = this.doc.getMap('sheets'), rebuilt = new Set<string>(), rows = new Map<SheetView, Set<string>>(), sift = new Set<SheetView>()
    const rebuild = (id: string) => { const m = all.get(id); rebuilt.add(id); lines = order = true; if (m instanceof Y.Map) this.build(id, m); else { this.book.removeSheet(id); this.views.delete(id) } }
    // Whole sheets first, so nothing below looks for one that is not there yet.
    for (const e of events) if (!e.path.length) for (const id of e.changes.keys.keys()) rebuild(id)
    for (const e of events) if (e.path.length === 1 && !rebuilt.has(String(e.path[0]))) for (const k of e.changes.keys.keys()) if ((PARTS as string[]).includes(k)) { rebuild(String(e.path[0])); break }
    for (const e of events) {
      const id = String(e.path[0] ?? ''), part = String(e.path[1] ?? ''), m = all.get(id) as Y.Map<unknown>, v = this.views.get(id)
      if (!e.path.length || rebuilt.has(id) || !v || !(m instanceof Y.Map)) continue
      const keys = [...e.changes.keys.keys()], from = e.target as Y.Map<unknown>
      if (!part) {
        const name = v.name, filter = v.filter
        this.facet(v, m)
        if (keys.includes('rows')) this.lines(id, 'row', m)
        if (keys.includes('cols')) this.lines(id, 'col', m)
        if (keys.includes('filter') || filter !== v.filter) sift.add(v)
        // Formulas that name a sheet which did not exist until now find it by its new name.
        if (name !== v.name) lines = true
        if (keys.some((k) => k === 'z' || k === 'hidden')) order = true
        lines ||= keys.some((k) => k === 'rows' || k === 'cols' || k === 'freezeRows' || k === 'freezeCols' || k === 'filter')
      } else if (part === 'cells') {
        const touched = rows.get(v) ?? new Set<string>()
        rows.set(v, touched)
        for (const k of keys) if (isCellKey(k)) { const i = k.indexOf('_'); this.book.setCell(id, k.slice(0, i), k.slice(i + 1), cleanCell(from.get(k))); touched.add(k.slice(0, i)) }
      } else if (part === 'rowInfo' || part === 'colInfo') {
        const axis = part === 'rowInfo' ? 'row' : 'col'
        if (!this.resize(id, axis, keys, m)) { this.lines(id, axis, m); if (v.filter) sift.add(v) }
        lines = true
      } else {
        const into = v[part as 'styles' | 'merges' | 'rules' | 'checks' | 'locks' | 'charts'] as Map<string, unknown>
        if (!into) continue
        for (const k of keys) { const x = from.get(k); if (x === undefined) into.delete(k); else into.set(k, x) }
        if (part === 'styles') { v.restyle(); if (keys.length > 200 || keys.some((k) => k[0] === '_')) v.remeasure(); else { const t = rows.get(v) ?? new Set<string>(); rows.set(v, t); for (const k of keys) t.add(k.slice(0, k.indexOf('_'))) } }
        if (part === 'merges') { v.rejoin(); v.remeasure() }
      }
    }
    if (order) { this.order = sheetOrder(this.doc).map(([id]) => id); this.book.order = this.order }
    this.work()
    for (const [v, ids] of rows) if (ids.size > 400) v.remeasure(); else for (const r of ids) v.remeasure(r)
    for (const v of sift) v.sift()
    this.tell({ lines: lines || order || sift.size > 0, remote: tr.origin !== 'local' && !(tr.origin instanceof Y.UndoManager) })
  }

  /* Working out formulas, in portions when there are many */

  private work(all = false): void {
    clearTimeout(this.timer)
    this.left = this.book.run()
    const step = () => {
      const s = this.left?.next()
      this.waiting = s && !s.done ? s.value : 0
      if (s?.done) this.left = null
      return !s || s.done
    }
    if (all) { while (!step()) { /* Before the first look, everything is there. */ } return }
    const later = () => {
      if (this.gone) return
      const done = step()
      this.tell({ lines: false, remote: true })
      if (!done) this.timer = setTimeout(later)
      else for (const v of this.views.values()) v.remeasure()
    }
    if (!step()) this.timer = setTimeout(later)
  }
  /** Waits until every formula has its result. */
  async settled(): Promise<void> { while (this.left && !this.gone) await new Promise((ok) => setTimeout(ok, 10)) }

  /* Tests, for filters, colour rules and data checks */

  /** A value someone gave for a test: a number, date or text, or a formula. */
  private given(v: SheetView, r: number, c: number, t: string | undefined, range?: RangeRef): Value { return !t ? null : t[0] === '=' ? this.askAt(v, r, c, t, range) : readInput(t).v }
  /** Works out a formula as if it stood in this cell. It was written for the first cell of the range. */
  askAt(v: SheetView, r: number, c: number, f: string, range?: RangeRef): Value { const at = range ? v.place(range) : null; return this.book.ask(v.id, r, c, f, at ? { r: r - at.r1, c: c - at.c1 } : undefined) }
  meets(v: SheetView, r: number, c: number, x: Value, test: RuleTest, a?: string, b?: string, range?: RangeRef): boolean {
    if (test === 'empty') return x === null || x === ''
    if (test === 'filled') return x !== null && x !== ''
    if (isError(x)) return false
    const g = this.given(v, r, c, a, range)
    if (isError(g)) return false
    if (test === 'contains' || test === 'not-contains' || test === 'starts' || test === 'ends') {
      const t = (typeof x === 'number' ? v.text(r, c) : toText(x)).toLowerCase(), w = toText(typeof g === 'number' ? a ?? '' : g).toLowerCase()
      return test === 'contains' ? t.includes(w) : test === 'not-contains' ? !t.includes(w) : test === 'starts' ? t.startsWith(w) : t.endsWith(w)
    }
    if (test === 'eq' || test === 'ne') { const same = x !== null && (typeof x === typeof (g ?? '') ? compare(x, g ?? '') === 0 : toText(x) === (a ?? '')); return test === 'eq' ? same : !same }
    // Text and empty cells are not greater or smaller than a number.
    if (x === null || typeof x !== typeof g) return false
    const k = compare(x, g)
    if (test === 'gt' || test === 'after') return k > 0
    if (test === 'gte') return k >= 0
    if (test === 'lt' || test === 'before') return k < 0
    if (test === 'lte') return k <= 0
    const h = this.given(v, r, c, b, range)
    if (isError(h) || h === null) return false
    const [lo, hi] = compare(g, h) <= 0 ? [g, h] : [h, g], inside = compare(x, lo) >= 0 && compare(x, hi) <= 0
    return test === 'between' ? inside : test === 'not-between' && !inside
  }

  /* Colour rules */

  private factsOf(v: SheetView, id: string, at: Box): Facts {
    const key = `${v.id}:${id}`, has = this.facts.get(key)
    if (has) return has
    const counts = new Map<string, number>(), nums: number[] = []
    for (let c = at.c1; c <= at.c2; c++) { const col = v.calc.columns.get(v.colId(c)); if (col) for (const cell of col.values()) { const r = v.calc.rows.pos(cell.r); if (r < at.r1 || r > at.r2 || cell.value === null || cell.value === '') continue; if (typeof cell.value === 'number') nums.push(cell.value); const k = toText(cell.value).toLowerCase(); counts.set(k, (counts.get(k) ?? 0) + 1) } }
    nums.sort((a, b) => a - b)
    const made: Facts = { counts, sorted: nums, low: nums[0] ?? 0, high: nums.at(-1) ?? 0, mid: nums.length ? nums[nums.length >> 1] : 0 }
    this.facts.set(key, made)
    return made
  }
  /** How the rules make a cell look. The first rule that applies wins for each property. */
  lookAt(v: SheetView, r: number, c: number): Look | null {
    if (!v.rules.size) return null
    const key = `${v.id}:${r},${c}`, has = this.looks.get(key)
    if (has !== undefined) return has
    let out: Look | null = null
    const x = v.value(r, c)
    for (const { id, at, v: rule } of v.placed(v.rules).sort((a, b) => a.v.order - b.v.order)) {
      if (r < at.r1 || r > at.r2 || c < at.c1 || c > at.c2) continue
      if (rule.kind !== 'test') {
        if (typeof x !== 'number') continue
        const f = this.factsOf(v, id, at), span = f.high - f.low
        out ??= {}
        if (rule.kind === 'bar') { const zero = Math.min(0, f.low), all = Math.max(0, f.high) - zero; out.bar ??= { share: all ? Math.max(0, Math.min(1, (x - zero) / all)) : 0, color: rule.colors?.[0] ?? '#C9A6F5' } }
        else if (!out.fill) { const l = rule.colors ?? ['#FFFFFF', '#A000E8']; out.fill = blend(l, span ? (l.length === 3 ? (x <= f.mid ? (f.mid === f.low ? 0.5 : ((x - f.low) / (f.mid - f.low)) / 2) : 0.5 + (x - f.mid) / (f.high - f.mid) / 2) : (x - f.low) / span) : 0.5) }
        continue
      }
      let ok = false
      const f = () => this.factsOf(v, id, at), t = toText(isError(x) ? null : x).toLowerCase()
      switch (rule.test) {
        case 'duplicate': ok = t !== '' && f().counts!.get(t)! > 1; break
        case 'unique': ok = t !== '' && f().counts!.get(t) === 1; break
        case 'top': ok = typeof x === 'number' && x >= (f().sorted!.at(-Math.max(1, Math.round(Number(rule.a)) || 10)) ?? -Infinity); break
        case 'bottom': ok = typeof x === 'number' && x <= (f().sorted![Math.max(1, Math.round(Number(rule.a)) || 10) - 1] ?? Infinity); break
        case 'formula': { const y = rule.a ? this.askAt(v, r, c, rule.a, rule.range) : false; ok = y === true || (typeof y === 'number' && y !== 0); break }
        default: ok = !!rule.test && this.meets(v, r, c, x, rule.test, rule.a, rule.b, rule.range)
      }
      if (ok && rule.style) { out ??= {}; out.style = { ...rule.style, ...out.style } }
    }
    this.looks.set(key, out)
    return out
  }
}
export function blend(colors: string[], share: number): string {
  const n = colors.length - 1, at = Math.max(0, Math.min(1, share)) * n, i = Math.min(n - 1, Math.floor(at)), rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), a = rgb(colors[i]), b = rgb(colors[i + 1] ?? colors[i])
  return `#${a.map((x, k) => Math.round(x + (b[k] - x) * (at - i)).toString(16).padStart(2, '0')).join('')}`
}
export type { RangeIds }
