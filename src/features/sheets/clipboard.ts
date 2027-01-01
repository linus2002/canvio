import { clipOf, copy, paste, type Clip, type PasteMode } from './commands'
import type { Box } from './engine/parse'
import type { SheetView } from './model'
import type { Session } from './session'

/* Between the spreadsheet and the clipboard of the computer. */

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const safeColor = (c: string | undefined) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined)
const linesOf = (v: SheetView, b: Box) => { const rows: number[] = [], cols: number[] = []; for (let r = b.r1; r <= b.r2; r++) if (v.rows.size(r) > 0) rows.push(r); for (let c = b.c1; c <= b.c2; c++) if (v.cols.size(c) > 0) cols.push(c); return { rows, cols } }

/** Whole columns and rows end where the content ends. */
export function trimmed(v: SheetView, b: Box): Box { const u = v.calc.used(); return { ...b, r2: b.r2 >= v.rowCount - 1 ? Math.max(b.r1, u.r) : b.r2, c2: b.c2 >= v.colCount - 1 ? Math.max(b.c1, u.c) : b.c2 } }
export function asText(v: SheetView, box: Box): string {
  const { rows, cols } = linesOf(v, trimmed(v, box)), q = (t: string) => (/[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t)
  return rows.map((r) => cols.map((c) => q(v.text(r, c))).join('\t')).join('\n')
}
/** A plain table that mail programs, documents and websites understand. */
export function asHtml(v: SheetView, box: Box, o: { id?: string; pretty?: boolean } = {}): string {
  const b = trimmed(v, box), { rows, cols } = linesOf(v, b), nl = o.pretty ? '\n' : ''
  const cell = (r: number, c: number) => {
    const m = v.mergeAt(r, c)
    if (m && (rows.find((x) => x >= m.r1) !== r || cols.find((x) => x >= m.c1) !== c)) return ''
    const s = { ...v.styleAt(m?.r1 ?? r, m?.c1 ?? c), ...v.model.lookAt(v, r, c)?.style }, x = v.value(m?.r1 ?? r, m?.c1 ?? c), css: string[] = ['padding:4px 8px']
    if (v.model.lookAt(v, r, c)?.fill) s.fill = v.model.lookAt(v, r, c)!.fill
    if (s.bold) css.push('font-weight:700'); if (s.italic) css.push('font-style:italic')
    if (s.underline || s.strike) css.push(`text-decoration:${[s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ')}`)
    if (safeColor(s.color)) css.push(`color:${s.color}`); if (safeColor(s.fill)) css.push(`background:${s.fill}`)
    if (s.font) css.push(`font-family:${s.font.replace(/[^\w -]/g, '')}`); if (s.size) css.push(`font-size:${s.size}pt`)
    const align = s.align ?? (typeof x === 'number' ? 'right' : ''); if (align) css.push(`text-align:${align}`)
    for (const side of ['top', 'right', 'bottom', 'left'] as const) { const l = s[side]; if (l && safeColor(l.color)) css.push(`border-${side}:${l.kind === 'thick' ? 3 : l.kind === 'medium' ? 2 : 1}px ${l.kind === 'dashed' || l.kind === 'dotted' || l.kind === 'double' ? l.kind : 'solid'} ${l.color}`) }
    const wide = m ? cols.filter((y) => y >= m.c1 && y <= m.c2).length : 1, high = m ? rows.filter((y) => y >= m.r1 && y <= m.r2).length : 1
    return `<td${wide > 1 ? ` colspan="${wide}"` : ''}${high > 1 ? ` rowspan="${high}"` : ''} style="${css.join(';')}">${esc(v.text(m?.r1 ?? r, m?.c1 ?? c)).replace(/\n/g, '<br>')}</td>`
  }
  return `<table${o.id ? ` data-canvio="${o.id}"` : ''} style="border-collapse:collapse;font-family:Poppins,sans-serif;font-size:10pt">${nl}${rows.map((r) => `<tr>${cols.map((c) => cell(r, c)).join('')}</tr>`).join(nl)}${nl}</table>`
}

export function readTabs(text: string): string[][] {
  const rows: string[][] = [[]]
  let i = 0, cell = ''
  const t = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  while (i < t.length) {
    if (cell === '' && t[i] === '"') {
      const m = /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(t.slice(i, i + 40_000))
      if (m) { cell = m[1].replace(/""/g, '"'); i += m[0].length; if (i >= t.length || t[i] === '\t' || t[i] === '\n') { rows.at(-1)!.push(cell); cell = ''; if (t[i] === '\n') rows.push([]); if (i >= t.length) return rows; i++; if (i >= t.length && t[i - 1] === '\t') rows.at(-1)!.push('') } continue }
    }
    if (t[i] === '\t') { rows.at(-1)!.push(cell); cell = '' } else if (t[i] === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]) } else cell += t[i]
    i++
  }
  rows.at(-1)!.push(cell)
  return rows
}
/** The first table of a copied page. It is only read, never shown, so nothing in it can run. */
export function readTable(html: string): string[][] | null {
  const table = new DOMParser().parseFromString(html, 'text/html').querySelector('table')
  if (!table) return null
  const out: string[][] = []
  ;[...table.rows].slice(0, 20_000).forEach((tr, r) => {
    const row = (out[r] ??= [])
    let c = 0
    for (const td of tr.cells) {
      while (row[c] !== undefined) c++
      for (const br of td.querySelectorAll('br')) br.replaceWith('\n')
      row[c] = (td.textContent ?? '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()
      for (let y = 0; y < Math.min(td.rowSpan || 1, 200); y++) for (let x = 0; x < Math.min(td.colSpan || 1, 200); x++) if (x || y) (out[r + y] ??= [])[c + x] ??= ''
      c++
    }
  })
  return out.map((r) => Array.from(r, (x) => x ?? ''))
}

let made: { id: string; clip: Clip; text: string } | null = null
/** Keeps a copy with formulas and formats here, and gives other programs text and a table. */
export function take(s: Session, cut: boolean): { text: string; html: string } | undefined {
  return s.run(() => {
    const v = s.view, box = s.range, clip = copy(v, box), id = Math.random().toString(36).slice(2)
    if (cut && !s.readOnly) clip.cut = { sheet: v.id, box, model: s.model }
    clip.shown = { sheet: v.id, box }
    const small = trimmed(v, box), big = (small.r2 - small.r1 + 1) * (small.c2 - small.c1 + 1) > 20_000
    const text = asText(v, box), html = big ? '' : asHtml(v, box, { id })
    made = { id, clip, text }
    s.set({ clip })
    return { text, html }
  })
}
export async function copyOut(s: Session, cut: boolean): Promise<void> {
  const t = take(s, cut)
  if (!t) return
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([t.text], { type: 'text/plain' }), ...(t.html ? { 'text/html': new Blob([t.html], { type: 'text/html' }) } : {}) })]) } catch { /* It can still be pasted here. */ }
}
export function put(s: Session, data: { text: string; html: string }, mode: PasteMode = 'all'): void {
  if (s.readOnly) return
  const { active } = s.get(), same = made && (data.html.includes(`data-canvio="${made.id}"`) || (data.text === made.text && !data.html.includes('data-canvio')))
  const rows = same ? null : (data.html && readTable(data.html)) || (data.text ? readTabs(data.text) : null)
  const clip = same ? made!.clip : rows ? clipOf(s.view, rows, active) : null
  if (!clip) return
  const box = s.run(() => paste(s.view, s.range, clip, mode))
  if (!box) return
  s.select(box, { r: box.r1, c: box.c1 })
  // What was cut has moved, so it cannot be pasted a second time.
  if (clip.cut) { made = null; s.set({ clip: null }) }
}
/** From a menu. The browser may ask people whether this is all right. */
export async function putIn(s: Session, mode: PasteMode = 'all'): Promise<void> {
  let text = '', html = ''
  try { for (const item of await navigator.clipboard.read()) { if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text(); if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text() } } catch { if (made) { text = made.text; html = '' } }
  put(s, { text, html }, mode)
}
