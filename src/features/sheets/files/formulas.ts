import { MAX_FORMULA } from '@shared/sheets.mjs'
import { FUNCTIONS } from '../engine/functions'
import { colName, encode, parse, quoteName, tokens, unquoteName, type Places } from '../engine/parse'

/* Formulas between an Excel file and CANVIO. One that CANVIO cannot work out keeps the value the file had, and is named. */

export interface Table { name: string; sheet: string; r1: number; c1: number; r2: number; c2: number; head: number; foot: number; cols: string[] }
export interface Names { /** By name in small letters; `sheet|name` for one that belongs to a sheet. */ defined: Map<string, string>; tables: Map<string, Table> }

/** Runs over the parts of a formula outside quotes. */
const outside = (f: string, fn: (t: string) => string) => f.split(/("(?:[^"]|"")*")/).map((t, i) => (i % 2 ? t : fn(t))).join('')

function tableRefs(f: string, sheet: string, row: number, n: Names): string {
  if (!f.includes('[')) return f
  return outside(f, (t) => t.replace(/([A-Za-z_\\\u00a1-\uffff][\w.\\\u00a1-\uffff]*)?\[((?:[^[\]]|\[(?:[^[\]']|'.)*\])*)\]/g, (whole, name: string | undefined, inner: string) => {
    const tb = name ? n.tables.get(name.toLowerCase()) : [...n.tables.values()].find((x) => x.sheet === sheet && row >= x.r1 && row <= x.r2)
    if (!tb) return whole
    const parts = (inner.includes('[') ? [...inner.matchAll(/\[((?:[^[\]']|'.)*)\]/g)].map((m) => m[1]) : inner ? [inner] : []).map((x) => x.replace(/'(.)/g, '$1')), marks = parts.filter((x) => x[0] === '#').map((x) => x.toLowerCase())
    let cols = parts.filter((x) => x[0] !== '#')
    const here = marks.includes('#this row') || cols[0]?.[0] === '@' || inner[0] === '@'
    cols = cols.map((x) => (x[0] === '@' ? x.slice(1) : x)).filter(Boolean)
    const at = cols.map((x) => tb.cols.findIndex((y) => y.toLowerCase() === x.toLowerCase()))
    if (at.some((x) => x < 0)) return whole
    const c1 = tb.c1 + (at.length ? Math.min(...at) : 0), c2 = at.length ? tb.c1 + Math.max(...at) : tb.c2, first = tb.r1 + tb.head, last = tb.r2 - tb.foot
    const [a, b] = here ? [row, row] : marks.includes('#all') ? [tb.r1, tb.r2] : marks.includes('#headers') ? [tb.r1, marks.includes('#data') ? last : tb.r1 + tb.head - 1] : marks.includes('#totals') ? [marks.includes('#data') ? first : tb.r2, tb.r2] : [first, last]
    const start = `$${colName(c1)}$${a + 1}`, end = `$${colName(c2)}$${b + 1}`
    return `${tb.sheet === sheet ? '' : `${quoteName(tb.sheet)}!`}${start}${start === end ? '' : `:${end}`}`
  }))
}

/** Turns a formula from a file into a stored one, or says what stands in the way. */
export function take(text: string, sheetName: string, sheetId: string, row: number, p: Places, n: Names): { f: string } | { why: string } {
  const open = (f: string, deep: number): string | { why: string } => {
    if (deep > 8) return { why: 'names that point to each other' }
    let out = ''
    const list = tokens(tableRefs(f, sheetName, row, n))
    for (let i = 0; i < list.length; i++) {
      const t = list[i]
      if (t.t === 'fn') {
        const name = t.v.replace(/^(_xlfn\.|_xlws\.|_xludf\.|_xll\.)+/i, '').toUpperCase()
        if (!FUNCTIONS.has(name)) return { why: name }
        out += name
      } else if (t.t === 'name') {
        if (/^(true|false)$/i.test(t.v)) { out += t.v.toUpperCase(); continue }
        const x = n.defined.get(`${sheetName}|${t.v}`.toLowerCase()) ?? n.defined.get(t.v.toLowerCase())
        if (x === undefined) return { why: t.v.endsWith('!') ? 'links to other files' : `the name ${t.v.replace(/^_xlnm\./, '')}` }
        const got = open(x, deep + 1)
        if (typeof got !== 'string') return got
        out += /^[\w$!:.']+$/.test(got) ? got : `(${got})`
      } else if (t.t === 'a1' && t.v.includes('!')) {
        const name = unquoteName(t.v.slice(0, t.v.lastIndexOf('!')))
        if (/\[/.test(name)) return { why: 'links to other files' }
        if (!p.sheetId(name)) return { why: 'links to other files' }
        out += t.v
      } else if (t.t === 'bad' && t.v !== '@') return { why: t.v === '[' || t.v === ']' ? 'links to other files or tables' : t.v === '#' ? 'results that spread over cells' : 'a form CANVIO cannot read' }
      else out += t.v
    }
    return out
  }
  const flat = open(text.replace(/^=/, ''), 0)
  if (typeof flat !== 'string') return flat
  const f = encode(`=${flat}`, sheetId, p)
  if (f.length > MAX_FORMULA) return { why: 'a very long formula' }
  try { parse(f) } catch { return { why: 'a form CANVIO cannot read' } }
  return { f }
}

/** Functions that came after Excel 2007 carry a mark in the file. Without it Excel shows #NAME?. */
const NEW = new Set('CONCAT TEXTJOIN IFS SWITCH MAXIFS MINIFS XLOOKUP XOR IFNA DAYS ISOWEEKNUM MODE.SNGL STDEV.S STDEV.P VAR.S VAR.P RANK.EQ PERCENTILE.INC QUARTILE.INC'.split(' '))
/** Excel wants to know where a range ends, also when that is the edge. */
const closed = (v: string) => v.replace(/^((?:.*!)?\$?[A-Za-z]+\$?\d+:)(?:(\$?[A-Za-z]+)|(\$?\d+))$/, (_, a: string, c?: string, r?: string) => (c ? `${a}${c}1048576` : `${a}XFD${r}`))
export const forExcel = (f: string): string => tokens(f.replace(/^=/, '')).map((t) => (t.t === 'a1' ? closed(t.v) : t.t === 'fn' && NEW.has(t.v.toUpperCase()) ? `_xlfn.${t.v.toUpperCase()}` : t.t === 'err' && /#(CIRC|ERROR)!/i.test(t.v) ? '#VALUE!' : t.v)).join('')
