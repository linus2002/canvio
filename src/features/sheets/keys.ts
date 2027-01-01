import { clear, deleteLines, fill, hasHeader, insertLines, setFilter, style, sumFor, tableAround } from './commands'
import type { Box } from './engine/parse'
import type { Cell, Session } from './session'
import { cancelEdit, canPoint, changeText, commit, helpFor, jump, point, pointed, startEdit, step, takeFunction, turnDollars } from './typing'

/* The keyboard, both for the grid and for the bar above it. */

const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
/** How many rows fit on the screen. Set by the grid. */
export const page = { rows: 20 }
/** The next paste takes values only. */
export const pasteAs = { values: false }
/** The column where a run of Tab keys began. Enter goes back to it, one row down. */
let tabFrom: number | null = null

const corner = (s: Session): Cell => { const { active: a } = s.get(), b = s.range; return { r: a.r === b.r1 ? b.r2 : b.r1, c: a.c === b.c1 ? b.c2 : b.c1 } }
export const span = (a: Cell, b: Cell): Box => ({ r1: Math.min(a.r, b.r), r2: Math.max(a.r, b.r), c1: Math.min(a.c, b.c), c2: Math.max(a.c, b.c) })
export function extend(s: Session, to: Cell, show = true): void { const { active, ranges } = s.get(), box = s.view.whole(span(active, to)); s.set({ ranges: [...ranges.slice(0, -1), box], chart: null }); if (show) s.reveal(to.r, to.c) }

/** Enter and Tab walk through what is selected, or on to the next cell. */
export function walk(s: Session, dr: number, dc: number): void {
  const v = s.view, { active: a, ranges } = s.get(), b = s.range, one = v.mergeAt(a.r, a.c), many = ranges.length > 1 || (one ? b.r1 !== one.r1 || b.r2 !== one.r2 || b.c1 !== one.c1 || b.c2 !== one.c2 : b.r1 !== b.r2 || b.c1 !== b.c2)
  if (!many) {
    if (dc) { tabFrom ??= a.c; const n = step(v, a, 0, dc); const from = tabFrom; s.go(n.r, n.c); tabFrom = from; return }
    const n = step(v, a, dr, 0); s.go(n.r, dr > 0 && tabFrom !== null ? tabFrom : n.c); tabFrom = null
    return
  }
  const i = Math.max(0, ranges.findIndex((x) => a.r >= x.r1 && a.r <= x.r2 && a.c >= x.c1 && a.c <= x.c2)), way = dr || dc
  let { r, c } = a, at = i
  for (let guard = 0; guard < 100_000; guard++) {
    if (dr) { r += way; if (r > ranges[at].r2) { r = ranges[at].r1; c++ } else if (r < ranges[at].r1) { r = ranges[at].r2; c-- } }
    else { c += way; if (c > ranges[at].c2) { c = ranges[at].c1; r++ } else if (c < ranges[at].c1) { c = ranges[at].c2; r-- } }
    if (r > ranges[at].r2 || c > ranges[at].c2) { at = (at + 1) % ranges.length; r = ranges[at].r1; c = ranges[at].c1 }
    if (r < ranges[at].r1 || c < ranges[at].c1) { at = (at - 1 + ranges.length) % ranges.length; r = ranges[at].r2; c = ranges[at].c2 }
    const m = v.mergeAt(r, c)
    if (v.rows.size(r) > 0 && v.cols.size(c) > 0 && (!m || (m.r1 === r && m.c1 === c))) break
  }
  s.set({ active: { r, c } }); s.reveal(r, c)
}

export function toggleStyle(s: Session, key: 'bold' | 'italic' | 'underline' | 'strike'): void {
  if (s.readOnly) return
  const { active, ranges } = s.get(), on = !s.view.styleAt(active.r, active.c)[key]
  s.run(() => style(s.view, ranges, { [key]: on || undefined }))
}
export function autoSum(s: Session, fn = 'SUM'): void {
  if (s.readOnly) return
  const { active: a } = s.get(), b = s.range, v = s.view
  // With numbers selected, the total goes right below or beside them.
  let at = a
  if (b.r2 > b.r1 || b.c2 > b.c1) { at = b.r2 > b.r1 ? { r: Math.min(v.rowCount - 1, b.r2 + 1), c: b.c1 } : { r: b.r1, c: Math.min(v.colCount - 1, b.c2 + 1) }; s.go(at.r, at.c) }
  startEdit(s, { text: sumFor(v, at.r, at.c, fn) })
  s.focus()
}
export const linesOf = (boxes: Box[], axis: 'row' | 'col'): number[] => [...new Set(boxes.flatMap((b) => { const from = axis === 'row' ? b.r1 : b.c1, to = axis === 'row' ? b.r2 : b.c2; return Array.from({ length: to - from + 1 }, (_, i) => from + i) }))].sort((a, b) => a - b)
export const wholeRows = (s: Session): boolean => s.range.c1 === 0 && s.range.c2 >= s.view.colCount - 1
export const wholeCols = (s: Session): boolean => s.range.r1 === 0 && s.range.r2 >= s.view.rowCount - 1
export function addSheetLines(s: Session, axis: 'row' | 'col', where: 'before' | 'after'): void { const b = s.range, n = axis === 'row' ? b.r2 - b.r1 + 1 : b.c2 - b.c1 + 1; s.run(() => insertLines(s.view, axis, (axis === 'row' ? (where === 'before' ? b.r1 : b.r2 + 1) : where === 'before' ? b.c1 : b.c2 + 1), n)) }
export function dropSheetLines(s: Session, axis: 'row' | 'col'): void { s.run(() => deleteLines(s.view, axis, linesOf(s.get().ranges, axis))) }
export function toggleFilter(s: Session): void {
  if (s.readOnly) return
  const v = s.view, { active: a } = s.get(), b = s.range
  s.run(() => { if (v.filter) return setFilter(v, null); setFilter(v, b.r2 > b.r1 ? b : tableAround(v, a.r, a.c)) })
}
export const headerIn = (s: Session, b: Box): boolean => hasHeader(s.view, b)

const stamp = (time: boolean): string => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); return time ? `${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }

/** Keys while a cell is being changed. Answers whether the key is used up. */
export function editKey(s: Session, e: React.KeyboardEvent<HTMLTextAreaElement>): boolean {
  const ed = s.get().editing
  if (!ed || e.nativeEvent.isComposing) return false
  const mod = e.ctrlKey || e.metaKey, help = helpFor(ed.text, ed.at[0]), { hint } = s.get(), list = hint >= 0 && ed.at[0] === ed.at[1] ? help?.list ?? [] : []
  if (list.length && !mod && !e.altKey) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { s.set({ hint: (hint + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length }); return true }
    if (e.key === 'Tab') { takeFunction(s, list[Math.min(hint, list.length - 1)], help!.from); return true }
  }
  if (e.key === 'Escape') { if (list.length) s.set({ hint: -1 }); else cancelEdit(s); return true }
  if (e.key === 'Enter') {
    if (e.altKey) { const t = `${ed.text.slice(0, ed.at[0])}\n${ed.text.slice(ed.at[1])}`; changeText(s, t, [ed.at[0] + 1, ed.at[0] + 1]); return true }
    if (mod) { if (commit(s, true)) s.focus(); return true }
    if (commit(s)) { walk(s, e.shiftKey ? -1 : 1, 0); s.focus() }
    return true
  }
  if (e.key === 'Tab') { if (commit(s)) { walk(s, 0, e.shiftKey ? -1 : 1); s.focus() } return true }
  if (e.key === 'F4') { turnDollars(s); return true }
  if (e.key === 'F2') { s.set({ editing: { ...ed, over: !ed.over } }); return true }
  const way = ARROWS[e.key]
  if (way && !e.altKey && ed.in === 'cell') {
    if (ed.text[0] === '=' && (ed.over || pointed()) && canPoint(s)) {
      const v = s.view, was = pointed(), from = was ? { r: was.anchor.r === was.box.r1 ? was.box.r2 : was.box.r1, c: was.anchor.c === was.box.c1 ? was.box.c2 : was.box.c1 } : s.get().sheet === ed.sheet ? { r: ed.r, c: ed.c } : { r: 0, c: 0 }
      const to = mod ? jump(v, from, way[0], way[1]) : step(v, from, way[0], way[1]), anchor = e.shiftKey && was ? was.anchor : to
      point(s, span(anchor, to), anchor); s.reveal(to.r, to.c)
      return true
    }
    if (ed.over && ed.text[0] !== '=') { if (commit(s)) { const n = mod ? jump(s.view, s.get().active, way[0], way[1]) : step(s.view, s.get().active, way[0], way[1]); tabFrom = null; s.go(n.r, n.c); s.focus() } return true }
  }
  return false
}

/** Keys while nothing is being typed. */
export function gridKey(s: Session, e: React.KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey, v = s.view, { active: a, ranges, chart } = s.get(), k = e.key.toLowerCase(), way = ARROWS[e.key]
  if (e.nativeEvent.isComposing) return false
  if (chart && (e.key === 'Escape')) { s.set({ chart: null }); return true }
  if (way && e.altKey) {
    if (e.shiftKey) return false
    if (way[0]) { const list = s.model.shown, i = list.findIndex((x) => x.id === v.id), check = v.checkAt(a.r, a.c); if (way[0] > 0 && check?.kind === 'list') { s.set({ over: { kind: 'list', r: a.r, c: a.c } }); return true } const n = list[i + way[0]]; if (n) s.open(n.id); return true }
    return false
  }
  if (way) {
    const from = e.shiftKey ? corner(s) : a, to = mod ? jump(v, from, way[0], way[1]) : step(v, from, way[0], way[1])
    tabFrom = null
    if (e.shiftKey) extend(s, to); else s.go(to.r, to.c)
    return true
  }
  const move = (to: Cell) => { tabFrom = null; if (e.shiftKey) extend(s, to); else s.go(to.r, to.c); return true }
  switch (e.key) {
    case 'Enter': if (mod) return true; walk(s, e.shiftKey ? -1 : 1, 0); return true
    case 'Tab': walk(s, 0, e.shiftKey ? -1 : 1); return true
    case 'Home': if (mod) s.reveal(Math.min(v.freezeRows, v.rowCount - 1), Math.min(v.freezeCols, v.colCount - 1)) // back to the start, also behind frozen rows
      return move({ r: mod ? v.rows.seen(0, 1) : (e.shiftKey ? corner(s) : a).r, c: v.cols.seen(0, 1) })
    case 'End': { const u = v.calc.used(); return move(mod ? { r: v.rows.seen(Math.max(0, u.r), -1), c: v.cols.seen(Math.max(0, u.c), -1) } : jump(v, a, 0, 1)) }
    case 'PageDown': case 'PageUp': {
      const down = e.key === 'PageDown' ? 1 : -1
      if (mod) { const list = s.model.shown, n = list[list.findIndex((x) => x.id === v.id) + down]; if (n) s.open(n.id); return true }
      const from = e.shiftKey ? corner(s) : a
      return move({ r: v.rows.seen(Math.max(0, Math.min(v.rowCount - 1, from.r + down * page.rows)), down as 1 | -1), c: from.c })
    }
    case 'Escape': if (s.get().clip || s.get().found.length) s.set({ clip: null, found: [] }); return true
    case 'F2': startEdit(s); return true
    case 'Delete': case 'Backspace': if (!s.readOnly) s.run(() => clear(v, ranges)); return true
  }
  if (mod && e.altKey) {
    if ((k === '=' || k === '+') && !s.readOnly) { addSheetLines(s, wholeCols(s) && !wholeRows(s) ? 'col' : 'row', 'before'); return true }
    if (k === '-' && !s.readOnly) { dropSheetLines(s, wholeCols(s) && !wholeRows(s) ? 'col' : 'row'); return true }
    return false
  }
  if (e.altKey && k === '=') { autoSum(s); return true }
  if (e.key === ' ' && (mod || e.shiftKey)) {
    const b = s.range, box = { ...b }
    if (mod) { box.r1 = 0; box.r2 = v.rowCount - 1 }
    if (e.shiftKey) { box.c1 = 0; box.c2 = v.colCount - 1 }
    s.set({ ranges: [...ranges.slice(0, -1), box] })
    return true
  }
  if (mod) {
    const nf = { Digit1: '#,##0.00', Digit2: 'h:mm AM/PM', Digit3: 'yyyy-mm-dd', Digit4: '$#,##0.00', Digit5: '0%', Digit6: '0.00E+00' }[e.code]
    if (e.shiftKey && nf) { if (!s.readOnly) s.run(() => style(v, ranges, { nf })); return true }
    switch (k) {
      case 'b': case 'i': case 'u': toggleStyle(s, k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline'); return true
      case 'z': if (e.shiftKey) s.redo(); else s.undo(); return true
      case 'y': s.redo(); return true
      case 'a': {
        const t = tableAround(v, a.r, a.c), b = s.range, small = t.r1 !== t.r2 || t.c1 !== t.c2, on = b.r1 === t.r1 && b.r2 === t.r2 && b.c1 === t.c1 && b.c2 === t.c2
        s.set({ ranges: [small && !on && !(wholeCols(s) && wholeRows(s)) ? t : { r1: 0, c1: 0, r2: v.rowCount - 1, c2: v.colCount - 1 }] })
        return true
      }
      case 'd': case 'r': {
        if (s.readOnly) return true
        const b = s.range, down = k === 'd', one = down ? b.r1 === b.r2 : b.c1 === b.c2
        if (one && (down ? b.r1 === 0 : b.c1 === 0)) return true
        const from = down ? { ...b, r1: one ? b.r1 - 1 : b.r1, r2: one ? b.r1 - 1 : b.r1 } : { ...b, c1: one ? b.c1 - 1 : b.c1, c2: one ? b.c1 - 1 : b.c1 }
        s.run(() => fillCopy(s, from, one ? b : down ? { ...b, r1: b.r1 + 1 } : { ...b, c1: b.c1 + 1 }))
        return true
      }
      case ';': case ':': if (!s.readOnly) startEdit(s, { text: stamp(e.shiftKey), over: true }); return true
      case 'l': if (e.shiftKey) { toggleFilter(s); return true } break
      case 'v': pasteAs.values = e.shiftKey; return false
      case 'f': case 'h': s.set({ panel: 'find' }); return true
    }
  }
  return false
}
/** Ctrl+D and Ctrl+R repeat, where dragging the corner continues a series. */
export function fillCopy(s: Session, from: Box, to: Box): void { fill(s.view, from, { r1: Math.min(from.r1, to.r1), c1: Math.min(from.c1, to.c1), r2: Math.max(from.r2, to.r2), c2: Math.max(from.c2, to.c2) }, true) }
