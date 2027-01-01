import { type as typeInto } from './commands'
import { FUNCTIONS, type Fn } from './engine/functions'
import { boxName, quoteName, tokens, unquoteName, readBox, type Box, type Token } from './engine/parse'
import type { SheetView } from './model'
import type { Cell, Session } from './session'

/* Typing in a cell or in the bar above the grid, and pointing at cells while a formula is typed. */

/** The reference that was put in by pointing. The next point replaces it. */
let live: { from: number; to: number; box: Box; sheet: string; anchor: Cell } | null = null
export const pointed = (): typeof live => live
export const forgetPoint = (): void => { live = null }

export function startEdit(s: Session, o: { text?: string; over?: boolean; in?: 'cell' | 'bar' } = {}): void {
  if (s.readOnly) return
  const { active, sheet } = s.get(), m = s.view.mergeAt(active.r, active.c), r = m?.r1 ?? active.r, c = m?.c1 ?? active.c, text = o.text ?? s.model.book.input(sheet, r, c)
  live = null
  s.set({ editing: { sheet, r, c, text, at: [text.length, text.length], over: !!o.over, in: o.in ?? 'cell' }, clip: null })
  if (o.in !== 'bar') s.reveal(r, c)
}
export function changeText(s: Session, text: string, at: [number, number], keep = false): void { const e = s.get().editing; if (!keep) live = null; if (e) s.set({ editing: { ...e, text, at }, ...(text !== e.text ? { hint: 0 } : {}) }) }
export function cancelEdit(s: Session): void { const e = s.get().editing; live = null; if (!e) return; s.set({ editing: null }); s.open(e.sheet); s.focus() }
/** Puts the text in the cell. `all` fills the whole selection with it. Answers whether it went in. */
export function commit(s: Session, all = false): boolean {
  const e = s.get().editing
  if (!e) return true
  const v = s.model.views.get(e.sheet)
  if (!v) { s.set({ editing: null }); return true }
  if (all || e.text !== s.model.book.input(e.sheet, e.r, e.c)) {
    const boxes = all && s.get().sheet === e.sheet ? s.get().ranges : [{ r1: e.r, r2: e.r, c1: e.c, c2: e.c }]
    if (!s.run(() => { typeInto(v, boxes, e.text, { r: e.r, c: e.c }); return true })) return false
  }
  live = null
  s.set({ editing: null }); s.open(e.sheet)
  return true
}

/** Whether a click on a cell would put its name in the formula. */
export function canPoint(s: Session): boolean {
  const e = s.get().editing
  if (!e || e.text[0] !== '=') return false
  if (live && live.to === e.at[0]) return true
  const before = e.text.slice(0, e.at[0]).trimEnd(), after = e.text.slice(e.at[1])
  return /[=+\-*/^&,;(<>:{]$/.test(before) && !/^\s*[A-Za-z0-9$'"]/.test(after) && !inQuotes(before)
}
const inQuotes = (t: string) => (t.match(/"/g)?.length ?? 0) % 2 === 1
export function point(s: Session, box: Box, anchor: Cell): void {
  const { editing: e, sheet } = s.get()
  if (!e) return
  const v = s.view, whole = v.whole(box), m = v.mergeAt(box.r1, box.c1), one = m && whole.r1 === m.r1 && whole.r2 === m.r2 && whole.c1 === m.c1 && whole.c2 === m.c2
  const allRows = whole.r1 === 0 && whole.r2 >= v.rowCount - 1, allCols = whole.c1 === 0 && whole.c2 >= v.colCount - 1, n = one ? { ...whole, r2: whole.r1, c2: whole.c1 } : whole
  const plain = boxName(n), name = allRows && v.rowCount > 1 ? plain.replace(/\d+/g, '').replace(/^([A-Z]+)$/, '$1:$1') : allCols ? `${whole.r1 + 1}:${whole.r2 + 1}` : plain
  const t = `${sheet === e.sheet ? '' : `${quoteName(v.name)}!`}${name}`, from = live?.to === e.at[0] ? live.from : e.at[0], to = live?.to === e.at[0] ? live.to : e.at[1]
  const text = e.text.slice(0, from) + t + e.text.slice(to), end = from + t.length
  live = { from, to: end, box: whole, sheet, anchor }
  changeText(s, text, [end, end], true)
}
/** Goes through A1, $A$1, A$1 and $A1 for the reference at the cursor. */
export function turnDollars(s: Session): void {
  const e = s.get().editing
  if (!e || e.text[0] !== '=') return
  const t = tokens(e.text.slice(1)).find((x) => x.t === 'a1' && x.i + 1 <= e.at[0] && x.i + 1 + x.v.length >= e.at[0])
  if (!t) return
  const cut = t.v.lastIndexOf('!') + 1, name = t.v.slice(cut), m = /^(\$?)([A-Za-z]*)(\$?)(\d*)/.exec(name)!, now = (m[1] ? 1 : 0) + (m[3] ? 2 : 0), next = m[2] && m[4] ? { 0: 3, 3: 2, 2: 1, 1: 0 }[now]! : now ? 0 : 3
  const swap = name.split(':').map((p) => { const x = /^\$?([A-Za-z]*)\$?(\d*)$/.exec(p)!; return `${x[1] && next & 1 ? '$' : ''}${x[1]}${x[2] && next & 2 ? '$' : ''}${x[2]}` }).join(':')
  const from = t.i + 1 + cut, end = from + swap.length
  changeText(s, e.text.slice(0, from) + swap + e.text.slice(from + name.length), [end, end])
}

export const REF_COLORS = ['#7100d6', '#0f52e0', '#00783b', '#cf0a2a', '#b83f00', '#00767a', '#a800ad']
/** The references of a formula with a colour each, so people see which cells it reads. */
export function shownRefs(s: Session): { color: string; box: Box; sheet: string; from: number; to: number }[] {
  const e = s.get().editing
  if (!e || e.text[0] !== '=') return []
  const colors = new Map<string, string>()
  return tokens(e.text.slice(1)).flatMap((t: Token) => {
    if (t.t !== 'a1') return []
    const cut = t.v.lastIndexOf('!'), sheet = cut < 0 ? e.sheet : s.model.book.sheetId(unquoteName(t.v.slice(0, cut))), v = sheet && s.model.views.get(sheet), b = readBox(t.v.slice(cut + 1))
    if (!v || !b) return []
    const key = t.v.replace(/\$/g, '').toUpperCase(), color = colors.get(key) ?? REF_COLORS[colors.size % REF_COLORS.length]
    colors.set(key, color)
    return [{ color, sheet: v.id, from: t.i + 1, to: t.i + 1 + t.v.length, box: { r1: b.r1 ?? 0, c1: b.c1 ?? 0, r2: b.r2 ?? v.rowCount - 1, c2: b.c2 ?? v.colCount - 1 } }]
  })
}

/* Help while a formula is typed */

export interface Help { list: Fn[]; from: number; call?: { fn: Fn; arg: number } }
export function helpFor(text: string, at: number): Help | null {
  if (text[0] !== '=' || at < 1) return null
  const before = text.slice(1, at), list = tokens(before), last = list.at(-1)
  if (inQuotes(before)) return null
  const open: { name: string; arg: number }[] = []
  list.forEach((t, i) => { if (t.t === 'open') open.push({ name: list[i - 1]?.t === 'fn' ? list[i - 1].v.toUpperCase() : '', arg: 0 }); else if (t.t === 'close') open.pop(); else if ((t.t === 'comma' || t.t === 'semi') && open.length) open.at(-1)!.arg++ })
  const inside = open.at(-1), fn = inside && FUNCTIONS.get(inside.name), call = fn ? { fn, arg: inside.arg } : undefined
  const word = last && (last.t === 'name' || last.t === 'fn' || (last.t === 'a1' && /^[A-Za-z]+\d*$/.test(last.v))) && !/^\s*\(/.test(text.slice(at)) ? last.v.toUpperCase() : ''
  const found = word ? [...FUNCTIONS.values()].filter((f) => f.name.startsWith(word)).sort((a, b) => a.name.length - b.name.length || (a.name < b.name ? -1 : 1)).slice(0, 7) : []
  return found.length || call ? { list: found, from: last ? last.i + 1 : at, call } : null
}
export function takeFunction(s: Session, f: Fn, from: number): void { const e = s.get().editing; if (!e) return; const end = from + f.name.length + 1; changeText(s, `${e.text.slice(0, from)}${f.name}(${e.text.slice(e.at[1])}`, [end, end]) }

/* Going from cell to cell */

const filled = (v: SheetView, r: number, c: number) => { const x = v.value(r, c); return x !== null && x !== '' }
export function step(v: SheetView, a: Cell, dr: number, dc: number): Cell {
  const m = v.mergeAt(a.r, a.c), r = dr > 0 ? (m?.r2 ?? a.r) + 1 : dr < 0 ? (m?.r1 ?? a.r) - 1 : a.r, c = dc > 0 ? (m?.c2 ?? a.c) + 1 : dc < 0 ? (m?.c1 ?? a.c) - 1 : a.c
  if (r < 0 || c < 0 || r >= v.rowCount || c >= v.colCount) return a
  const y = dr ? v.rows.seen(r, dr > 0 ? 1 : -1) : r, x = dc ? v.cols.seen(c, dc > 0 ? 1 : -1) : c
  // Everything further on is hidden.
  return (dr > 0 && y < r) || (dr < 0 && y > r) || (dc > 0 && x < c) || (dc < 0 && x > c) ? a : { r: y, c: x }
}
/** Ctrl and an arrow: to the end of the filled cells, or to the next filled one. */
export function jump(v: SheetView, a: Cell, dr: number, dc: number): Cell {
  let at = a, next = step(v, at, dr, dc)
  if (next === at) return at
  const run = filled(v, at.r, at.c) && filled(v, next.r, next.c), used = v.calc.used()
  for (let guard = 0; guard < 200_000; guard++) {
    next = step(v, at, dr, dc)
    if (next === at) return at
    if (run) { if (!filled(v, next.r, next.c)) return at } else if (filled(v, next.r, next.c)) return next
    at = next
    if (!run && ((dr > 0 && at.r > used.r) || (dc > 0 && at.c > used.c))) return dr ? { r: v.rows.seen(v.rowCount - 1, -1), c: at.c } : { r: at.r, c: v.cols.seen(v.colCount - 1, -1) }
  }
  return at
}
