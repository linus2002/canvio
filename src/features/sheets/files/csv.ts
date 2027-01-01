import { MAX_CELLS, MAX_COLS, MAX_ROWS, MAX_TEXT, cleanSheet } from '@shared/sheets.mjs'
import type { CellContent, CellStyle, SheetDoc } from '@/types'
import { decode } from '../engine/parse'
import { isError, readInput } from '../engine/values'
import type { Box } from '../engine/parse'
import type { SheetView } from '../model'

/* Plain tables: comma, semicolon or tab between the values. */

/** Text of a file, whichever of the usual ways it was written in. */
export function readText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  // Text never has empty bytes. Pictures, programs and other files nearly always do.
  if (bytes.subarray(0, 8000).includes(0)) throw new Error('This file is not a text table. Save it as CSV first.')
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}

/** Splits a table into values. Quotes may hold separators, line ends and doubled quotes. */
export function rowsOf(text: string, sep: string, limit = Infinity): string[][] {
  const out: string[][] = [], n = text.length
  let row: string[] = [], i = 0
  while (i < n) {
    let cell = ''
    if (text[i] === '"') {
      for (i++; i < n; i++) {
        const q = text.indexOf('"', i)
        if (q < 0) { cell += text.slice(i); i = n; break }
        cell += text.slice(i, q); i = q
        if (text[i + 1] !== '"') { i++; break }
        cell += '"'; i++
      }
    }
    // Whatever follows a closing quote still belongs to the value.
    let j = i
    while (j < n && text[j] !== sep && text[j] !== '\n' && text[j] !== '\r') j++
    row.push(cell + text.slice(i, j)); i = j
    if (text[i] === sep) { i++; if (i >= n) row.push('') ; else continue }
    else if (i < n) i += text[i] === '\r' && text[i + 1] === '\n' ? 2 : 1
    out.push(row); row = []
    if (out.length >= limit) return out
  }
  if (row.length) out.push(row)
  return out
}

/** The separator that gives the most rows of the same width. */
export function separatorOf(text: string): string {
  const own = /^sep=(.)\r?\n/i.exec(text)
  if (own) return own[1]
  const start = text.slice(0, 60_000).replace(/"(?:[^"]|"")*"/g, 'q')
  let best = ',', most = 0
  for (const s of [',', ';', '\t', '|']) {
    const rows = rowsOf(start, s, 40).filter((r) => r.length > 1 || r[0]), count = new Map<number, number>()
    for (const r of rows) if (r.length > 1) count.set(r.length, (count.get(r.length) ?? 0) + 1)
    const score = Math.max(0, ...[...count].map(([w, k]) => (k / rows.length) * 100 + Math.min(20, w)))
    if (score > most) { most = score; best = s }
  }
  return best
}

/** Codes such as 00712 and card numbers would lose digits as numbers, so they stay text. Nothing in a table file becomes a formula. */
export function valueOf(t: string, comma: boolean): { v: CellContent; nf?: string } | null {
  if (t === '') return null
  const s = t.trim()
  if (/^[+-]?0\d/.test(s) && !/^0\d?[/:.-]\d/.test(s)) return { v: t }
  if (/^[=+@]/.test(s) && !/^\+[\d.,]+%?$/.test(s)) return { v: t }
  if (s.replace(/\D/g, '').length > 15 && /^[\d\s.,+-]+$/.test(s) && !/^[+-]?\d{0,15}[.,]\d+$/.test(s)) return { v: t }
  const x = readInput(comma && /^[+-]?[\d.]*,\d+%?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s)
  return typeof x.v === 'string' ? { v: t } : x.v === null ? null : { v: x.v, ...(x.nf ? { nf: x.nf } : {}) }
}

export function readCsv(bytes: Uint8Array, name: string, id: string): { sheet: SheetDoc; warnings: string[] } {
  const raw = readText(bytes).replace(/^\ufeff/, ''), sep = separatorOf(raw), text = raw.replace(/^sep=.\r?\n/i, ''), rows = rowsOf(text, sep), warnings: string[] = []
  // With semicolons between values, a comma is where the decimals start.
  const comma = sep === ';' && !/;[+-]?\d+\.\d+(?=[;\r\n])/.test(text)
  const cells: Record<string, CellContent> = {}, styles: Record<string, CellStyle> = {}
  let wide = 0, n = 0, odd = 0, cut = 0
  for (let r = 0; r < Math.min(rows.length, MAX_ROWS); r++) {
    const row = rows[r]
    wide = Math.max(wide, row.length)
    for (let c = 0; c < Math.min(row.length, MAX_COLS); c++) {
      if (row[c].length > MAX_TEXT) cut++
      const x = valueOf(row[c].slice(0, MAX_TEXT), comma)
      if (!x) continue
      if (++n > MAX_CELLS) throw new Error(`This file has more than ${MAX_CELLS.toLocaleString('en')} filled cells, which is more than CANVIO can open.`)
      if (typeof x.v === 'string' && x.v[0] === '=') odd++
      cells[`${r + 1}_${c + 1}`] = x.v
      if (x.nf) styles[`${r + 1}_${c + 1}`] = { nf: x.nf }
    }
  }
  if (rows.length > MAX_ROWS) warnings.push(`Only the first ${MAX_ROWS.toLocaleString('en')} rows were opened. The file has ${rows.length.toLocaleString('en')}.`)
  if (wide > MAX_COLS) warnings.push(`Only the first ${MAX_COLS} columns were opened. The file has ${wide}.`)
  if (cut) warnings.push(`${cut === 1 ? 'One text was' : `${cut} texts were`} cut because CANVIO keeps ${MAX_TEXT.toLocaleString('en')} characters in a cell.`)
  if (odd) warnings.push('Values that begin with an equals sign were kept as text, because a table file from someone else should not bring formulas.')
  return { sheet: cleanSheet({ id, name, rows: Math.min(MAX_ROWS, Math.max(100, rows.length + 20)), cols: Math.min(MAX_COLS, Math.max(26, wide + 2)), cells, styles }), warnings }
}

/** Text that another program could take for a formula gets a quote in front, so opening the file never runs anything. */
export const harmless = (t: string): string => (/^[=+\-@\t\r]/.test(t) && !/^[+-]?[\d.,]+%?$/.test(t) ? `'${t}` : t)

export function writeCsv(v: SheetView, o: { box?: Box; sep?: ',' | ';' | '\t'; formulas?: boolean; raw?: boolean } = {}): { text: string; guarded: number } {
  const used = v.calc.used(), b = o.box ?? { r1: 0, c1: 0, r2: used.r, c2: used.c }, sep = o.sep ?? ',', lines: string[] = [], need = new RegExp(`["\\r\\n${sep === '\t' ? '\\t' : sep}]|^\\s|\\s$`)
  let guarded = 0
  for (let r = b.r1; r <= b.r2; r++) {
    const row: string[] = []
    for (let c = b.c1; c <= b.c2; c++) {
      const x = v.value(r, c), f = o.formulas ? v.calc.cell(r, c)?.formula : undefined
      // Plain numbers keep every digit. Dates and percentages are written as they look.
      let t = f ? decode(f, v.id, v.model.book) : x === null ? '' : typeof x === 'number' && (o.raw || !v.styleAt(r, c).nf) ? String(x) : isError(x) ? x.code : v.text(r, c)
      if (typeof x === 'string' && !f) { const h = harmless(x); if (h !== x) guarded++; t = h }
      row.push(need.test(t) ? `"${t.replace(/"/g, '""')}"` : t)
    }
    lines.push(row.join(sep))
  }
  return { text: `\ufeff${lines.join('\r\n')}\r\n`, guarded }
}
