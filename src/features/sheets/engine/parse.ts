import { CellError, REF, type ErrorCode, type Value } from './values'

/* Formulas are read into a tree and never handed to the browser as code. In storage, references name rows and
   columns by id: `=SUM(@1,2:9,2@)`. On screen they read as usual: `=SUM(B1:B9)`. */

/** What the reader has to know about the sheets around it. */
export interface Places {
  sheetId(name: string): string | undefined
  sheetName(id: string): string | undefined
  lineId(sheet: string, axis: 'row' | 'col', at: number): string
  /** Where a line is now. `side` says which neighbour stands in for a deleted one; without it that is -1. */
  lineAt(sheet: string, axis: 'row' | 'col', id: string, side?: 'next' | 'previous'): number
}
export interface Corner { r: string; c: string; rf: boolean; cf: boolean }
export type Node =
  | { t: 'value'; v: Value }
  | { t: 'none' }
  | { t: 'cell'; s?: string; a: Corner }
  | { t: 'range'; s?: string; a: Corner; b: Corner }
  | { t: 'op'; op: string; a: Node; b: Node }
  | { t: 'sign'; neg: boolean; a: Node }
  | { t: 'pct'; a: Node }
  | { t: 'call'; name: string; args: Node[] }
  | { t: 'array'; rows: Value[][] }

type Kind = 'num' | 'str' | 'err' | 'op' | 'open' | 'close' | 'comma' | 'semi' | 'lb' | 'rb' | 'fn' | 'name' | 'ref' | 'a1' | 'ws' | 'pct' | 'bad'
export interface Token { t: Kind; v: string; i: number }

const SHEET = `(?:'(?:[^']|'')+'|[A-Za-z_\\u00a1-\\uffff][\\w.\\u00a1-\\uffff]*)!`
const A1 = new RegExp(`(${SHEET})?(\\$?[A-Za-z]{1,3}\\$?[1-9]\\d{0,6}(?::(?:\\$?[A-Za-z]{1,3}\\$?[1-9]\\d{0,6}|\\$?[A-Za-z]{1,3}|\\$?[1-9]\\d{0,6}))?|\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}|\\$?[1-9]\\d{0,6}:\\$?[1-9]\\d{0,6})(?![\\w.(!\\u00a1-\\uffff])`, 'y')
const REFS = /@(?:([A-Za-z0-9]+)!)?(\$?)([\w-]+|\*),(\$?)([\w-]+|\*)(?::(\$?)([\w-]+|\*),(\$?)([\w-]+|\*))?@/y
const RULES: [Kind, RegExp][] = [
  ['ws', /[\s\u00a0]+/y], ['str', /"(?:[^"]|"")*"/y], ['err', /#(?:DIV\/0!|N\/A|NAME\?|NUM!|REF!|VALUE!|CIRC!|ERROR!)/iy],
  ['num', /(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iy], ['fn', /[A-Za-z_][\w.]*(?=\s*\()/y], ['name', /[A-Za-z_\u00a1-\uffff][\w.\u00a1-\uffff]*!?/y],
  ['op', /<=|>=|<>|[-+*/^&=<>]/y], ['pct', /%/y], ['open', /\(/y], ['close', /\)/y], ['comma', /,/y], ['semi', /;/y], ['lb', /\{/y], ['rb', /\}/y],
]
const at = (re: RegExp, s: string, i: number) => { re.lastIndex = i; return re.exec(s) }

/** Cuts a formula, without its `=`, into words. Nothing is dropped, so the words joined again give the same text. */
export function tokens(src: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    let m = at(REFS, src, i), t: Kind | null = m ? 'ref' : null
    if (!m && (m = at(A1, src, i))) t = 'a1'
    if (!m) for (const [k, re] of RULES) if ((m = at(re, src, i))) { t = k; break }
    if (!m) { out.push({ t: 'bad', v: src[i], i }); i++; continue }
    out.push({ t: t!, v: m[0], i })
    i += m[0].length
  }
  return out
}

/* Column letters */

export function colName(i: number): string { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }
export const colIndex = (s: string): number => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
export const cellName = (r: number, c: number): string => `${colName(c)}${r + 1}`
export interface Box { r1: number; c1: number; r2: number; c2: number }
export const boxName = (b: Box): string => (b.r1 === b.r2 && b.c1 === b.c2 ? cellName(b.r1, b.c1) : `${cellName(b.r1, b.c1)}:${cellName(b.r2, b.c2)}`)
/** Reads `B2`, `B2:D9`, `B:D`, `2:9`, `B2:D` or `B2:9`. Open sides come back as `null`. */
export function readBox(text: string): { r1: number | null; c1: number | null; r2: number | null; c2: number | null } | null {
  const one = (t: string) => { const m = /^\$?([A-Za-z]{1,3})?\$?([1-9]\d{0,6})?$/.exec(t); return m && (m[1] || m[2]) ? { c: m[1] ? colIndex(m[1]) : null, r: m[2] ? Number(m[2]) - 1 : null } : null }
  const [x, y, z] = text.trim().split(':')
  const a = one(x ?? ''), b = y === undefined ? a : one(y)
  if (!a || !b || z !== undefined || (a.r === null && b.r !== null) || (a.c === null && b.c !== null) || (y === undefined && (a.r === null || a.c === null))) return null
  const lo = (p: number | null, q: number | null) => (p === null || q === null ? p : Math.min(p, q)), hi = (p: number | null, q: number | null) => (p === null || q === null ? null : Math.max(p, q))
  return { r1: lo(a.r, b.r), c1: lo(a.c, b.c), r2: hi(a.r, b.r), c2: hi(a.c, b.c) }
}
export const quoteName = (n: string): string => (/^[A-Za-z_\u00a1-\uffff][\w.\u00a1-\uffff]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) && !/^(true|false)$/i.test(n) ? n : `'${n.replace(/'/g, "''")}'`)
export const unquoteName = (n: string): string => (n[0] === "'" ? n.slice(1, -1).replace(/''/g, "'") : n)

/* Between what people type and what is stored */

/** `text` begins with `=`. */
export function encode(text: string, sheet: string, p: Places): string {
  return `=${tokens(text.slice(1)).map((t) => {
    // The sign some spreadsheets put in front of a reference means nothing here.
    if (t.t === 'bad' && t.v === '@') return ''
    if (t.t !== 'a1') return t.v
    const cut = t.v.lastIndexOf('!'), name = cut < 0 ? null : unquoteName(t.v.slice(0, cut)), s = name === null ? sheet : p.sheetId(name)
    if (!s) return '#REF!'
    const parts = t.v.slice(cut + 1).split(':').map((x) => { const m = /^(\$?)([A-Za-z]*)(\$?)(\d*)$/.exec(x)!; const only = !m[2]; return { c: m[2] ? colIndex(m[2]) : -1, r: m[4] ? Number(m[4]) - 1 : -1, cf: !only && !!m[1], rf: only ? !!m[1] || !!m[3] : !!m[3] } })
    let [a, b] = parts
    if (b) {
      // Reaching the last row or column of Excel means reaching the edge.
      if (b.r >= 1_048_575) b = { ...b, r: -1 }
      if (b.c >= 16_383) b = { ...b, c: -1 }
      if (b.r >= 0 && b.r < a.r) [a, b] = [{ ...a, r: b.r, rf: b.rf }, { ...b, r: a.r, rf: a.rf }]
      if (b.c >= 0 && b.c < a.c) [a, b] = [{ ...a, c: b.c, cf: b.cf }, { ...b, c: a.c, cf: a.cf }]
    }
    const corner = (x: typeof a) => `${x.rf ? '$' : ''}${x.r < 0 ? '*' : p.lineId(s, 'row', x.r)},${x.cf ? '$' : ''}${x.c < 0 ? '*' : p.lineId(s, 'col', x.c)}`
    return `@${name === null ? '' : `${s}!`}${corner(a)}${b ? `:${corner(b)}` : ''}@`
  }).join('')}`
}

const refOf = (v: string) => {
  const m = at(REFS, v, 0)!
  const a: Corner = { rf: !!m[2], r: m[3], cf: !!m[4], c: m[5] }
  return { s: m[1] as string | undefined, a, b: m[7] === undefined ? undefined : ({ rf: !!m[6], r: m[7], cf: !!m[8], c: m[9] } as Corner) }
}

/** Where a stored range is now, or nothing when all of it was deleted. Open sides reach to the edge. */
export function placeOf(s: string, a: Corner, b: Corner | undefined, p: Places): { r1: number; c1: number; r2: number; c2: number } | null {
  if (!b) { const r = p.lineAt(s, 'row', a.r), c = p.lineAt(s, 'col', a.c); return r < 0 || c < 0 ? null : { r1: r, c1: c, r2: r, c2: c } }
  const r1 = a.r === '*' ? 0 : p.lineAt(s, 'row', a.r, 'next'), r2 = b.r === '*' ? Infinity : p.lineAt(s, 'row', b.r, 'previous')
  const c1 = a.c === '*' ? 0 : p.lineAt(s, 'col', a.c, 'next'), c2 = b.c === '*' ? Infinity : p.lineAt(s, 'col', b.c, 'previous')
  return r1 > r2 || c1 > c2 || r1 < 0 || c1 < 0 ? null : { r1, c1, r2, c2 }
}

/** The formula as people read it. `move` shifts the references without a `$`, as copying to another cell does. */
export function decode(stored: string, sheet: string, p: Places, move?: { r: number; c: number; /** The sheet it is copied to. */ to?: string }): string {
  if (!stored.includes('@')) return stored
  return `=${tokens(stored.slice(1)).map((t) => {
    if (t.t !== 'ref') return t.v
    const { s, a, b } = refOf(t.v), on = s ?? sheet, name = s ? p.sheetName(s) : undefined
    if (s && !name) return '#REF!'
    const w = placeOf(on, a, b, p)
    if (!w) return '#REF!'
    const dr = move?.r ?? 0, dc = move?.c ?? 0
    const one = (x: Corner, r: number, c: number): string | null => {
      const R = x.r === '*' ? null : r + (x.rf ? 0 : dr), C = x.c === '*' ? null : c + (x.cf ? 0 : dc)
      if ((R !== null && R < 0) || (C !== null && C < 0)) return null
      return `${C === null ? '' : `${x.cf ? '$' : ''}${colName(C)}`}${R === null ? '' : `${x.rf ? '$' : ''}${R + 1}`}`
    }
    const first = one(a, w.r1, w.c1), last = b && one(b, w.r2, w.c2)
    return first === null || last === null ? '#REF!' : `${name ? `${quoteName(name)}!` : ''}${first}${last ? `:${last}` : ''}`
  }).join('')}`
}

/* From words to a tree */

export class FormulaError extends Error {}
const LEVEL: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 }
const DEEPEST = 200
/** Spreadsheets keep fifteen digits of a typed number and drop the rest. */
const fifteen = (t: string) => { let k = 0, begun = false; return Number(t.replace(/^[\d.]+/, (m) => m.replace(/\d/g, (d) => { if (d !== '0') begun = true; return begun && ++k > 15 ? '0' : d }))) }

/** Reads a stored formula. Throws a `FormulaError` that says what is wrong. */
export function parse(stored: string): Node {
  const list = tokens(stored.slice(1)).filter((t) => t.t !== 'ws')
  let i = 0, deep = 0
  const peek = () => list[i], is = (t: Kind) => list[i]?.t === t
  const wrong = (): never => { const t = list[i]; throw new FormulaError(!t ? 'The formula stops too early.' : t.t === 'close' ? 'There is a ) too many.' : t.t === 'str' || t.t === 'num' || t.t === 'ref' || t.t === 'name' || t.t === 'fn' ? `Something is missing in front of ${t.t === 'ref' ? 'a reference' : t.v}.` : `${t.v} does not belong here.`) }
  const text = (v: string) => v.slice(1, -1).replace(/""/g, '"')
  const fault = (v: string) => (v.toUpperCase() === '#REF!' ? REF : new CellError(v.toUpperCase() as ErrorCode))

  function expression(least = 1): Node {
    if (++deep > DEEPEST) throw new FormulaError('This formula is nested too deeply.')
    let a = signed()
    for (let t = peek(); t?.t === 'op' && LEVEL[t.v] >= least; t = peek()) { i++; a = { t: 'op', op: t.v, a, b: expression(LEVEL[t.v] + 1) } }
    deep--
    return a
  }
  /** A sign binds tighter than ^, so -2^2 is 4, as in other spreadsheets. */
  function signed(): Node {
    const signs: boolean[] = []
    while (is('op') && (peek().v === '-' || peek().v === '+')) signs.push(list[i++].v === '-')
    let a = primary()
    while (is('pct')) { i++; a = { t: 'pct', a } }
    while (signs.length) a = { t: 'sign', neg: signs.pop()!, a }
    return a
  }
  function primary(): Node {
    const t = peek()
    if (!t) return wrong()
    i++
    switch (t.t) {
      case 'num': return { t: 'value', v: fifteen(t.v) }
      case 'str': return { t: 'value', v: text(t.v) }
      case 'err': return { t: 'value', v: fault(t.v) }
      case 'ref': { const { s, a, b } = refOf(t.v); return b ? { t: 'range', s, a, b } : { t: 'cell', s, a } }
      case 'name': { const k = t.v.toUpperCase(); return { t: 'value', v: k === 'TRUE' ? true : k === 'FALSE' ? false : new CellError('#NAME?', `CANVIO does not know the name ${t.v}. Put text in quotes.`) } }
      case 'open': { const a = expression(); if (!is('close')) { if (!peek()) throw new FormulaError('A ) is missing.'); return wrong() } i++; return a }
      case 'fn': {
        const args: Node[] = []
        i++
        if (is('close')) { i++; return { t: 'call', name: t.v.toUpperCase(), args } }
        for (;;) {
          args.push(is('comma') || is('semi') || is('close') ? { t: 'none' } : expression())
          if (is('comma') || is('semi')) { i++; continue }
          if (is('close')) { i++; break }
          if (!peek()) throw new FormulaError(`The ) after ${t.v.toUpperCase()} is missing.`)
          return wrong()
        }
        return { t: 'call', name: t.v.toUpperCase(), args }
      }
      case 'lb': {
        const rows: Value[][] = [[]]
        for (;;) {
          let neg = false
          while (is('op') && (peek().v === '-' || peek().v === '+')) neg = list[i++].v === '-' ? !neg : neg
          const v = peek()
          if (!v) return wrong()
          i++
          rows.at(-1)!.push(v.t === 'num' ? (neg ? -1 : 1) * Number(v.v) : v.t === 'str' ? text(v.v) : v.t === 'err' ? fault(v.v) : v.t === 'name' && /^(true|false)$/i.test(v.v) ? v.v.toLowerCase() === 'true' : (i--, wrong()))
          if (is('comma')) i++; else if (is('semi')) { i++; rows.push([]) } else if (is('rb')) { i++; break } else return wrong()
        }
        if (rows.some((r) => r.length !== rows[0].length)) throw new FormulaError('Every row between { and } needs the same number of values.')
        return { t: 'array', rows }
      }
      default: i--; return wrong()
    }
  }
  if (!list.length) throw new FormulaError('The formula is empty.')
  const tree = expression()
  if (i < list.length) wrong()
  return tree
}

export function walk(n: Node, fn: (n: Node) => void): void {
  fn(n)
  if (n.t === 'op') { walk(n.a, fn); walk(n.b, fn) } else if (n.t === 'sign' || n.t === 'pct') walk(n.a, fn); else if (n.t === 'call') n.args.forEach((a) => walk(a, fn))
}

/** Replaces references in a stored formula. Those the function leaves alone stay as they are. */
export function mapRefs(stored: string, sheet: string, fn: (s: string, a: Corner, b?: Corner) => { s: string; a: Corner; b?: Corner } | null): string {
  if (!stored.includes('@')) return stored
  const write = (c: Corner) => `${c.rf ? '$' : ''}${c.r},${c.cf ? '$' : ''}${c.c}`
  return `=${tokens(stored.slice(1)).map((t) => {
    if (t.t !== 'ref') return t.v
    const { s, a, b } = refOf(t.v), to = fn(s ?? sheet, a, b)
    return to ? `@${to.s === sheet && !s ? '' : `${to.s}!`}${write(to.a)}${to.b ? `:${write(to.b)}` : ''}@` : t.v
  }).join('')}`
}
/** Closes brackets that were left open at the end, as spreadsheets do. */
export function closeBrackets(text: string): string {
  let open = 0
  for (const t of tokens(text.slice(1))) { if (t.t === 'open') open++; else if (t.t === 'close') open-- }
  return open > 0 && open < 20 ? text + ')'.repeat(open) : text
}
