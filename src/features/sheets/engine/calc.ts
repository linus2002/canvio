import { compareIds, isLineId, lineIds } from '@shared/sheets.mjs'
import type { CellContent } from '@/types'
import { FUNCTIONS, power, total, type Context } from './functions'
import { FormulaError, decode, encode, parse, placeOf, walk, type Corner, type Node, type Places } from './parse'
import { CIRC, CellError, DIV, Grid, MANY, NA, REF, VALUE, compare, isArea, isError, now, num, tidy, toBool, toNumber, toText, type Area, type Result, type Value } from './values'

/* The spreadsheet as numbers: what every cell holds, which formula depends on what, and in which order to work
   them out. It knows nothing about the screen or about storage. */

/** The rows or the columns of a sheet, in the order they are in now. */
export class Axis {
  /** Only there when lines were inserted or deleted. Without that, ids are simply counted. */
  private ids: string[] | null = null
  private at = new Map<string, number>()
  length = 0
  constructor(readonly count: number, readonly info: Record<string, number>) {
    if (Object.keys(info).some((k) => k[0] === '+' || k[0] === '-')) { this.ids = lineIds(count, info); this.ids.forEach((id, i) => this.at.set(id, i)) }
    this.length = this.ids ? this.ids.length : count
  }
  /** Past the last line this answers with the id the next lines would get. */
  id(i: number): string { return this.ids && i < this.length ? this.ids[i] : String(this.ids ? this.count + i - this.length + 1 : i + 1) }
  pos(id: string, side?: 'next' | 'previous'): number {
    if (!this.ids) { const n = Number(id); if (n > 0) return n - 1 } else {
      const i = this.at.get(id)
      if (i !== undefined) return i
      const n = Number(id)
      if (n > this.count) return this.length + n - this.count - 1
    }
    if (!side || !isLineId(id)) return -1
    let lo = 0, hi = this.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (compareIds(this.id(mid), id) < 0) lo = mid + 1; else hi = mid }
    return side === 'next' ? lo : lo - 1
  }
}

export class Cell {
  value: Value = null
  tree: Node | null = null
  dirty = false
  /** What it reads, so it can be signed off when the formula changes. */
  reads: string[] = []
  blocks: Block[] = []
  constructor(readonly sheet: Sheet, readonly r: string, readonly c: string, public raw: CellContent) {}
  get formula(): string | null { return typeof this.raw === 'object' ? this.raw.f : null }
}
/** A range some formulas read. */
interface Block { key: string; sheet: string; a: Corner; b: Corner; users: Set<Cell>; box: { r1: number; c1: number; r2: number; c2: number } | null }

export class Sheet {
  rows: Axis
  cols: Axis
  /** By column, because that is how ranges are read. */
  columns = new Map<string, Map<string, Cell>>()
  blocks = new Map<string, Block>()
  constructor(readonly id: string, public name: string, rows: number, cols: number, rowInfo: Record<string, number> = {}, colInfo: Record<string, number> = {}) { this.rows = new Axis(rows, rowInfo); this.cols = new Axis(cols, colInfo) }
  cell(r: number, c: number): Cell | undefined { return this.columns.get(this.cols.id(c))?.get(this.rows.id(r)) }
  value(r: number, c: number): Value { return this.cell(r, c)?.value ?? null }
  get count(): number { let n = 0; for (const c of this.columns.values()) n += c.size; return n }
  /** The last row and column with something in them, or -1. */
  used(): { r: number; c: number } {
    let r = -1, c = -1
    for (const [id, col] of this.columns) { const x = this.cols.pos(id); if (x < 0) continue; for (const row of col.keys()) { const y = this.rows.pos(row); if (y > r) r = y; if (y >= 0 && x > c) c = x } }
    return { r, c }
  }
}

class Cells implements Area {
  rows: number
  cols: number
  key: string
  constructor(private s: Sheet, private r1: number, private c1: number, r2: number, c2: number) {
    this.rows = Math.max(1, Math.min(r2, Math.max(s.rows.length - 1, r1)) - r1 + 1)
    this.cols = Math.max(1, Math.min(c2, Math.max(s.cols.length - 1, c1)) - c1 + 1)
    this.key = `${s.id}:${r1},${c1},${this.rows},${this.cols}`
  }
  sized(rows: number, cols: number): Area { return new Cells(this.s, this.r1, this.c1, this.r1 + rows - 1, this.c1 + cols - 1) }
  at(r: number, c: number): Value { return this.s.value(this.r1 + r, this.c1 + c) }
  each(fn: (v: Exclude<Value, null>, r: number, c: number) => void): void {
    const { s, r1, c1, rows, cols } = this
    for (let c = 0; c < cols; c++) {
      const col = s.columns.get(s.cols.id(c1 + c))
      if (!col) continue
      if (col.size * 2 < rows) {
        const list: [number, Exclude<Value, null>][] = []
        for (const cell of col.values()) { const r = s.rows.pos(cell.r) - r1; if (r >= 0 && r < rows && cell.value !== null) list.push([r, cell.value]) }
        list.sort((a, b) => a[0] - b[0]).forEach(([r, v]) => fn(v, r, c))
      } else for (let r = 0; r < rows; r++) { const v = col.get(s.rows.id(r1 + r))?.value; if (v !== null && v !== undefined) fn(v, r, c) }
    }
  }
}

const SLICE = 14, CHUNK = 200

export class Book implements Places {
  sheets = new Map<string, Sheet>()
  order: string[] = []
  private readers = new Map<string, Set<Cell>>()
  private moving = new Set<Cell>()
  private dirty = new Set<Cell>()
  private memory = new Map<string, unknown>()
  /** The time formulas see. Fixed during one calculation. */
  private moment = now()
  clock = now
  /** What changed in the last calculation, for the screen and for charts. */
  changed = new Set<string>()

  /* Places */

  sheetId(name: string): string | undefined { const k = name.toLowerCase(); for (const s of this.sheets.values()) if (s.name.toLowerCase() === k) return s.id; return undefined }
  sheetName(id: string): string | undefined { return this.sheets.get(id)?.name }
  lineId(sheet: string, axis: 'row' | 'col', at: number): string { const s = this.sheets.get(sheet)!; return (axis === 'row' ? s.rows : s.cols).id(at) }
  lineAt(sheet: string, axis: 'row' | 'col', id: string, side?: 'next' | 'previous'): number { const s = this.sheets.get(sheet); return s ? (axis === 'row' ? s.rows : s.cols).pos(id, side) : -1 }

  /* Changes */

  addSheet(s: Sheet): void { this.sheets.set(s.id, s); if (!this.order.includes(s.id)) this.order.push(s.id); this.everything() }
  removeSheet(id: string): void {
    const s = this.sheets.get(id)
    if (!s) return
    for (const col of s.columns.values()) for (const c of col.values()) this.forget(c)
    this.sheets.delete(id); this.order = this.order.filter((x) => x !== id)
    this.everything()
  }
  setLines(id: string, axis: 'row' | 'col', count: number, info: Record<string, number>): void {
    const s = this.sheets.get(id)
    if (!s) return
    const next = new Axis(count, info)
    if (axis === 'row') s.rows = next; else s.cols = next
    this.everything()
  }
  setCell(sheet: string, r: string, c: string, raw: CellContent | undefined): void {
    const s = this.sheets.get(sheet)
    if (!s) return
    const col = s.columns.get(c), old = col?.get(r)
    if (old) this.forget(old)
    this.touch(sheet, r, c)
    if (raw === undefined) { col?.delete(r); if (col && !col.size) s.columns.delete(c); return }
    const cell = new Cell(s, r, c, raw)
    if (col) col.set(r, cell); else s.columns.set(c, new Map([[r, cell]]))
    if (typeof raw !== 'object') { cell.value = raw; return }
    try { cell.tree = parse(raw.f) } catch (e) { cell.value = new CellError('#ERROR!', e instanceof FormulaError ? e.message : 'This formula cannot be read.'); return }
    this.listen(cell)
    this.mark(cell)
  }
  private listen(cell: Cell): void {
    walk(cell.tree!, (n) => {
      if (n.t === 'cell') { const key = `${n.s ?? cell.sheet.id}!${n.a.r}_${n.a.c}`; cell.reads.push(key); const set = this.readers.get(key); if (set) set.add(cell); else this.readers.set(key, new Set([cell])) }
      else if (n.t === 'range') {
        this.watch(cell, n.s, n.a, n.b)
      } else if (n.t === 'call' && (n.name === 'SUMIF' || n.name === 'AVERAGEIF') && n.args.length === 3) {
        // These read as many cells as the first range has, also past the end of the second.
        const [by, , of] = n.args
        if ((by.t !== 'cell' && by.t !== 'range') || (of.t !== 'cell' && of.t !== 'range')) return
        const on = of.s ?? cell.sheet.id, x = placeOf(by.s ?? cell.sheet.id, by.a, by.t === 'range' ? by.b : undefined, this), y = placeOf(on, of.a, of.t === 'range' ? of.b : undefined, this), s = this.sheets.get(on)
        if (!x || !y || !s || x.r2 === Infinity || x.c2 === Infinity) return
        const corner = (r: number, c: number): Corner => ({ r: s.rows.id(r), c: s.cols.id(c), rf: false, cf: false })
        this.watch(cell, of.s, corner(y.r1, y.c1), corner(y.r1 + x.r2 - x.r1, y.c1 + x.c2 - x.c1))
      } else if (n.t === 'call' && (n.name === 'NOW' || n.name === 'TODAY')) this.moving.add(cell)
    })
  }
  private watch(cell: Cell, sheet: string | undefined, a: Corner, z: Corner): void {
    const on = sheet ?? cell.sheet.id, s = this.sheets.get(on), key = `${a.r},${a.c}:${z.r},${z.c}`
    if (!s) return
    let b = s.blocks.get(key)
    if (!b) { b = { key, sheet: on, a, b: z, users: new Set(), box: placeOf(on, a, z, this) }; s.blocks.set(key, b) }
    b.users.add(cell); cell.blocks.push(b)
  }
  private forget(cell: Cell): void {
    for (const key of cell.reads) { const set = this.readers.get(key); set?.delete(cell); if (set && !set.size) this.readers.delete(key) }
    for (const b of cell.blocks) { b.users.delete(cell); if (!b.users.size) this.sheets.get(b.sheet)?.blocks.delete(b.key) }
    cell.reads = []; cell.blocks = []
    this.moving.delete(cell); this.dirty.delete(cell)
  }
  private mark(c: Cell): void { if (!c.dirty) { c.dirty = true; this.dirty.add(c); this.seeds.push(c) } }
  private seeds: Cell[] = []
  private spots: { s: string; r: string; c: string }[] = []
  private touch(s: string, r: string, c: string): void { this.spots.push({ s, r, c }); this.changed.add(`${s}!${r}_${c}`) }
  /** Lines or sheets came or went, so every formula is looked at again. */
  private everything(): void {
    this.all = true
  }
  private all = false

  /* Working it out */

  /** Everything that depends on what changed. */
  private spread(): void {
    if (this.all) {
      this.all = false
      for (const s of this.sheets.values()) for (const col of s.columns.values()) for (const c of col.values()) if (c.tree) {
        // Ranges on a sheet that was missing until now are found again.
        for (const k of c.reads) { const set = this.readers.get(k); set?.delete(c); if (set && !set.size) this.readers.delete(k) }
        for (const b of c.blocks) b.users.delete(c)
        c.reads = []; c.blocks = []
      }
      for (const s of this.sheets.values()) s.blocks.clear()
      this.moving.clear()
      for (const s of this.sheets.values()) for (const col of s.columns.values()) for (const c of col.values()) if (c.tree) { this.listen(c); this.mark(c) }
      this.seeds = []; this.spots = []
      return
    }
    for (const c of this.moving) this.mark(c)
    let wave = this.spots
    this.spots = []
    for (const c of this.seeds) wave.push({ s: c.sheet.id, r: c.r, c: c.c })
    this.seeds = []
    while (wave.length) {
      const next: Cell[] = [], add = (c: Cell) => { if (!c.dirty) { c.dirty = true; this.dirty.add(c); next.push(c) } }
      const groups = new Map<string, Map<number, number[]>>()
      for (const w of wave) {
        for (const c of this.readers.get(`${w.s}!${w.r}_${w.c}`) ?? []) add(c)
        const s = this.sheets.get(w.s)
        if (!s?.blocks.size) continue
        const r = s.rows.pos(w.r), c = s.cols.pos(w.c)
        if (r < 0 || c < 0) continue
        const g = groups.get(w.s) ?? new Map<number, number[]>()
        groups.set(w.s, g)
        const l = g.get(c)
        if (l) l.push(r); else g.set(c, [r])
      }
      for (const [id, g] of groups) {
        for (const l of g.values()) l.sort((a, b) => a - b)
        for (const b of this.sheets.get(id)!.blocks.values()) {
          if (!b.box) continue
          for (const [c, l] of g) if (c >= b.box.c1 && c <= b.box.c2 && hits(l, b.box.r1, b.box.r2)) { for (const u of b.users) add(u); break }
        }
      }
      wave = next.map((c) => ({ s: c.sheet.id, r: c.r, c: c.c }))
    }
  }

  /**
   * The order to work in: whatever a formula reads comes before it. Groups that read each other in a
   * circle come out together. This is Tarjan's method, with a list instead of recursion, so a chain of
   * a hundred thousand cells is no problem.
   */
  private *sequence(): Generator<Cell[]> {
    const byColumn = new Map<Sheet, Map<number, { r: number; cell: Cell }[]>>()
    for (const cell of this.dirty) {
      const r = cell.sheet.rows.pos(cell.r), c = cell.sheet.cols.pos(cell.c)
      if (r < 0 || c < 0) continue
      const m = byColumn.get(cell.sheet) ?? new Map<number, { r: number; cell: Cell }[]>(), l = m.get(c) ?? []
      byColumn.set(cell.sheet, m); m.set(c, l); l.push({ r, cell })
    }
    for (const m of byColumn.values()) for (const l of m.values()) l.sort((a, b) => a.r - b.r)
    const before = (cell: Cell): Cell[] => {
      const out: Cell[] = []
      for (const key of cell.reads) {
        const cut = key.indexOf('!'), at = key.indexOf('_', cut), x = this.sheets.get(key.slice(0, cut))?.columns.get(key.slice(at + 1))?.get(key.slice(cut + 1, at))
        if (x?.dirty) out.push(x)
      }
      for (const b of cell.blocks) {
        const m = b.box && byColumn.get(this.sheets.get(b.sheet)!)
        if (!m || !b.box) continue
        for (const [c, l] of m) if (c >= b.box.c1 && c <= b.box.c2) for (let i = first(l, b.box.r1); i < l.length && l[i].r <= b.box.r2; i++) if (l[i].cell.dirty) out.push(l[i].cell)
      }
      return out
    }
    let index = 0
    const seen = new Map<Cell, { i: number; low: number; on: boolean }>(), stack: Cell[] = []
    for (const root of [...this.dirty]) {
      if (!root.dirty || seen.has(root)) continue
      const work: { cell: Cell; next: Cell[]; k: number; self: boolean }[] = []
      const enter = (cell: Cell) => { seen.set(cell, { i: index, low: index, on: true }); index++; stack.push(cell); const next = before(cell); work.push({ cell, next, k: 0, self: next.includes(cell) }) }
      enter(root)
      while (work.length) {
        const f = work[work.length - 1], me = seen.get(f.cell)!
        if (f.k < f.next.length) {
          const x = f.next[f.k++], was = seen.get(x)
          if (!was) { if (x.dirty) enter(x) } else if (was.on) me.low = Math.min(me.low, was.i)
          continue
        }
        work.pop()
        const up = work[work.length - 1]
        if (up) { const u = seen.get(up.cell)!; u.low = Math.min(u.low, me.low) }
        if (me.low === me.i) {
          const group: Cell[] = []
          for (;;) { const x = stack.pop()!; seen.get(x)!.on = false; group.push(x); if (x === f.cell) break }
          if (group.length > 1 || f.self) { for (const x of group) this.settle(x, CIRC) } else yield group
        }
      }
    }
  }
  private settle(c: Cell, v: Value): void {
    c.dirty = false; this.dirty.delete(c)
    if (c.value === v || (isError(v) && isError(c.value) && c.value.code === v.code && c.value.why === v.why)) return
    c.value = v
    this.changed.add(`${c.sheet.id}!${c.r}_${c.c}`)
  }

  /** Works in small portions, so the page stays usable during a long calculation. Each step answers how much is left. */
  *run(): Generator<number, void> {
    this.moment = this.clock()
    this.memory.clear()
    this.spread()
    let k = 0, since = performance.now()
    for (const [c] of this.sequence()) {
      this.settle(c, this.result(c))
      if (++k % CHUNK === 0 && performance.now() - since > SLICE) { yield this.dirty.size; since = performance.now() }
    }
    this.memory.clear()
  }
  get waiting(): boolean { return this.all || this.dirty.size > 0 || this.spots.length > 0 || this.seeds.length > 0 }
  get hasClock(): boolean { return this.moving.size > 0 }
  calculate(): void { for (const _ of this.run()) { /* All at once. */ } }

  private result(c: Cell): Value {
    const v = this.solve(c.tree!, c)
    return isArea(v) ? (v.rows * v.cols === 1 ? v.at(0, 0) ?? 0 : MANY) : v === null ? 0 : v
  }
  /** Works out a formula that is not in a cell, such as the test of a colour rule, as if it stood in one. */
  ask(sheet: string, r: number, c: number, stored: string, shift?: { r: number; c: number }): Value {
    try {
      const f = shift && (shift.r || shift.c) ? encode(decode(stored, sheet, this, shift), sheet, this) : stored
      const cell = new Cell(this.sheets.get(sheet)!, this.lineId(sheet, 'row', r), this.lineId(sheet, 'col', c), { f })
      cell.tree = parse(f)
      this.moment = this.clock()
      return this.result(cell)
    } catch (e) { return e instanceof FormulaError ? new CellError('#ERROR!', e.message) : VALUE }
  }

  private solve(n: Node, cell: Cell): Result {
    try { return this.eval(n, cell) } catch (e) { if (isError(e)) return e; if (e instanceof RangeError) return new CellError('#ERROR!', 'This formula is too large.'); throw e }
  }
  private eval(n: Node, cell: Cell): Result {
    switch (n.t) {
      case 'value': return n.v
      case 'none': return null
      case 'array': return new Grid(n.rows)
      case 'cell': {
        const s = n.s ? this.sheets.get(n.s) : cell.sheet
        if (!s) return REF
        const v = s.columns.get(n.a.c)?.get(n.a.r)?.value
        if (v !== undefined) return s.rows.pos(n.a.r) < 0 || s.cols.pos(n.a.c) < 0 ? REF : v
        return s.rows.pos(n.a.r) < 0 || s.cols.pos(n.a.c) < 0 ? REF : null
      }
      case 'range': {
        const s = n.s ? this.sheets.get(n.s) : cell.sheet, w = s && placeOf(s.id, n.a, n.b, this)
        return s && w ? new Cells(s, w.r1, w.c1, w.r2, w.c2) : REF
      }
      case 'sign': return lift([this.solve(n.a, cell)], ([v]) => { const x = toNumber(v); return isError(x) ? x : n.neg ? -x || 0 : typeof v === 'string' || typeof v === 'boolean' ? v : x })
      case 'pct': return lift([this.solve(n.a, cell)], ([v]) => { const x = toNumber(v); return isError(x) ? x : x / 100 })
      case 'op': return lift([this.solve(n.a, cell), this.solve(n.b, cell)], ([a, b]) => operate(n.op, a, b))
      case 'call': return this.call(n.name, n.args, cell)
    }
  }
  private call(name: string, args: Node[], cell: Cell): Result {
    const f = FUNCTIONS.get(name)
    if (!f) return new CellError('#NAME?', `CANVIO has no function called ${name}.`)
    if (args.length < f.least || args.length > f.most) return new CellError('#ERROR!', `${name} needs ${f.least === f.most ? f.least : args.length < f.least ? `at least ${f.least}` : `at most ${f.most}`} ${f.least === 1 && args.length < 1 ? 'value' : 'values'}: ${name}(${f.args}).`)
    const get = (i: number): Result => (args[i] ? this.solve(args[i], cell) : null)
    const single = (v: Result): Value => (isArea(v) ? (v.rows * v.cols === 1 ? v.at(0, 0) : MANY) : v)
    switch (name) {
      case 'IF': {
        const t = get(0)
        if (isArea(t) && t.rows * t.cols > 1) return lift([t, get(1), args.length > 2 ? get(2) : false], ([x, a, b]) => { const ok = toBool(x); return isError(ok) ? ok : (ok ? a : b) ?? 0 })
        const ok = toBool(single(t))
        return isError(ok) ? ok : ok ? get(1) ?? 0 : args.length > 2 ? get(2) ?? 0 : false
      }
      case 'IFS': {
        if (args.length % 2) return new CellError('#ERROR!', 'IFS needs a value for every test.')
        for (let i = 0; i < args.length; i += 2) { const ok = toBool(single(get(i))); if (isError(ok)) return ok; if (ok) return get(i + 1) ?? 0 }
        return NA
      }
      case 'IFERROR': case 'IFNA': {
        const v = get(0), bad = (x: Value) => isError(x) && (name === 'IFERROR' || x.code === '#N/A')
        if (isArea(v) && v.rows * v.cols > 1) return lift([v, get(1)], ([x, y]) => (bad(x) ? y : x))
        const x = single(v)
        return bad(x) ? get(1) ?? 0 : x ?? 0
      }
      case 'SWITCH': {
        const v = single(get(0))
        if (isError(v)) return v
        let i = 1
        for (; i + 1 < args.length; i += 2) { const x = single(get(i)); if (isError(x)) return x; if (typeof (x ?? 0) === typeof (v ?? 0) && compare(x, v) === 0) return get(i + 1) ?? 0 }
        return i < args.length ? get(i) ?? 0 : NA
      }
      case 'CHOOSE': { const k = toNumber(single(get(0))); return isError(k) ? k : k >= 1 && Math.trunc(k) < args.length ? get(Math.trunc(k)) ?? 0 : VALUE }
      case 'ROW': case 'COLUMN': {
        const row = name === 'ROW', a = args[0]
        if (!a) return (row ? cell.sheet.rows.pos(cell.r) : cell.sheet.cols.pos(cell.c)) + 1
        if (a.t !== 'cell' && a.t !== 'range') return VALUE
        const w = placeOf(a.s ?? cell.sheet.id, a.a, a.t === 'range' ? a.b : undefined, this)
        if (!w) return REF
        const from = row ? w.r1 : w.c1, to = Math.min(row ? w.r2 : w.c2, from + 100_000), list = Array.from({ length: to - from + 1 }, (_, i) => from + i + 1)
        return list.length === 1 ? list[0] : new Grid(row ? list.map((x) => [x]) : [list])
      }
    }
    const c: Context = { row: 0, col: 0, now: () => this.moment, keep: <T>(key: string, make: () => T) => { if (!this.memory.has(key)) this.memory.set(key, make()); return this.memory.get(key) as T } }
    // A function that adds up or counts treats a cell differently from a value typed into the formula.
    const list = args.map((n, i) => { if (f.each || n.t !== 'cell') return get(i); const s = n.s ? this.sheets.get(n.s) : cell.sheet, w = s && placeOf(s.id, n.a, undefined, this); return s && w ? new Cells(s, w.r1, w.c1, w.r2, w.c2) : REF })
    try {
      if (f.each && list.some((v) => isArea(v) && v.rows * v.cols > 1)) return lift(list, (v) => { try { const x = f.run(v, c); return isArea(x) ? x.at(0, 0) : x } catch (e) { if (isError(e)) return e; throw e } })
      return f.run(list, c)
    } catch (e) { if (isError(e)) return e; throw e }
  }

  /* What people see in the formula bar */

  input(sheet: string, r: number, c: number): string {
    const cell = this.sheets.get(sheet)?.cell(r, c)
    return !cell ? '' : cell.formula !== null ? decode(cell.formula, sheet, this) : typeof cell.raw === 'boolean' ? (cell.raw ? 'TRUE' : 'FALSE') : String(cell.raw)
  }
}

const first = (l: { r: number }[], r: number) => { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].r < r) lo = m + 1; else hi = m } return lo }
const hits = (l: number[], from: number, to: number) => { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < from) lo = m + 1; else hi = m } return lo < l.length && l[lo] <= to }

/** Runs over blocks cell by cell. A single value, row or column goes with every row or column of the other. */
function lift(args: Result[], fn: (v: Value[]) => Value): Result {
  let rows = 1, cols = 1, block = false
  for (const a of args) if (isArea(a)) { if (a.rows * a.cols > 1) block = true; rows = Math.max(rows, a.rows); cols = Math.max(cols, a.cols) }
  if (!block) return fn(args.map((a) => (isArea(a) ? a.at(0, 0) : a)))
  if (rows * cols > 1_000_000) return new CellError('#ERROR!', 'This formula works on too many cells at once.')
  const get = (a: Result, r: number, c: number): Value => (!isArea(a) ? a : (a.rows > 1 && r >= a.rows) || (a.cols > 1 && c >= a.cols) ? NA : a.at(a.rows === 1 ? 0 : r, a.cols === 1 ? 0 : c))
  return new Grid(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c) => fn(args.map((a) => get(a, r, c))))))
}

export function operate(op: string, a: Value, b: Value): Value {
  if (isError(a)) return a
  if (isError(b)) return b
  switch (op) {
    case '=': return compare(a, b) === 0
    case '<>': return compare(a, b) !== 0
    case '<': return compare(a, b) < 0
    case '>': return compare(a, b) > 0
    case '<=': return compare(a, b) <= 0
    case '>=': return compare(a, b) >= 0
    case '&': return toText(a) + toText(b)
  }
  const x = toNumber(a), y = toNumber(b)
  if (isError(x)) return x
  if (isError(y)) return y
  switch (op) {
    case '+': return num(total([x, y]))
    case '-': return num(total([x, -y]))
    case '*': return num(x * y)
    case '/': return y === 0 ? DIV : num(x / y)
    default: try { return power(x, y) } catch (e) { if (isError(e)) return e; throw e }
  }
}
export { tidy }
