/* What cells and formulas hold, and how one kind becomes another. */

export type ErrorCode = '#DIV/0!' | '#N/A' | '#NAME?' | '#NUM!' | '#REF!' | '#VALUE!' | '#CIRC!' | '#ERROR!'
export class CellError {
  constructor(readonly code: ErrorCode, readonly why = '') {}
  toString(): string { return this.code }
}
export type Value = number | string | boolean | null | CellError

/** A block of values: cells, or what a calculation made. */
export interface Area {
  rows: number
  cols: number
  at(r: number, c: number): Value
  /** Visits what is filled in, column by column, without walking through empty cells. */
  each(fn: (v: Exclude<Value, null>, r: number, c: number) => void): void
  /** The same for the same cells within one calculation, so lookups can be remembered. */
  key?: string
  /** The same first cell, at another size. */
  sized?(rows: number, cols: number): Area
}
export type Result = Value | Area
export const isArea = (v: Result): v is Area => typeof v === 'object' && v !== null && !(v instanceof CellError)
export const isError = (v: unknown): v is CellError => v instanceof CellError

export class Grid implements Area {
  constructor(readonly data: Value[][]) {}
  get rows(): number { return this.data.length }
  get cols(): number { return this.data[0]?.length ?? 0 }
  at(r: number, c: number): Value { return this.data[r]?.[c] ?? null }
  each(fn: (v: Exclude<Value, null>, r: number, c: number) => void): void { for (let c = 0; c < this.cols; c++) for (let r = 0; r < this.rows; r++) { const v = this.at(r, c); if (v !== null) fn(v, r, c) } }
}

export const DIV = new CellError('#DIV/0!', 'This divides by zero, or by an empty cell.')
export const NA = new CellError('#N/A', 'Nothing was found.')
export const NUM = new CellError('#NUM!', 'There is no such number.')
export const REF = new CellError('#REF!', 'This points to a cell or sheet that was deleted.')
export const VALUE = new CellError('#VALUE!', 'This has the wrong kind of value.')
export const MANY = new CellError('#VALUE!', 'This gives several values, and a cell holds one. Put it in a function such as SUM or INDEX.')
export const CIRC = new CellError('#CIRC!', 'This formula depends on its own result.')

/** Fifteen digits are exact. What comes after them is noise from binary arithmetic. */
export const tidy = (n: number): number => (Number.isFinite(n) ? Number(n.toPrecision(15)) : n)
export const num = (n: number): number | CellError => (Number.isFinite(n) ? n : NUM)
export function round(n: number, places: number): number {
  if (!Number.isFinite(n) || places > 15) return n
  const s = Math.sign(n), a = Math.abs(n)
  const [m, e = '0'] = String(tidy(a)).split('e')
  const up = Math.round(Number(`${m}e${Number(e) + places}`))
  const [m2, e2 = '0'] = String(up).split('e')
  return s * Number(`${m2}e${Number(e2) - places}`)
}

/* Dates are numbers: days since 30 December 1899, with the time as the part after the point. */

const DAY = 86_400_000, EPOCH = 25_569
export const serial = (y: number, m: number, d: number): number => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return Math.round(t.getTime() / DAY) + EPOCH }
export interface Moment { y: number; m: number; d: number; h: number; min: number; s: number; ms: number; week: number }
export function moment(n: number): Moment {
  // To the millisecond, so 12:00 does not become 11:59:59.
  const t = new Date(Math.round((n - EPOCH) * DAY))
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes(), s: t.getUTCSeconds(), ms: t.getUTCMilliseconds(), week: t.getUTCDay() }
}
export const isDay = (n: number): boolean => n >= 0 && n < 2_958_466
/** The clock on the wall here, as a cell would show it. */
export function now(at = new Date()): number { return (at.getTime() - at.getTimezoneOffset() * 60_000) / DAY + EPOCH }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
export type DayOrder = 'dmy' | 'mdy'
/** Whether 3/4 is 3 April or 4 March depends on where someone is. */
let order: DayOrder = 'mdy'
try { const p = new Intl.DateTimeFormat().formatToParts(new Date(2000, 0, 2)).map((x) => x.type); order = p.indexOf('day') < p.indexOf('month') ? 'dmy' : 'mdy' } catch { /* The default stays. */ }
export const dayOrder = (): DayOrder => order
export const setDayOrder = (o: DayOrder): void => { order = o }

const year = (t: string) => (t.length > 2 ? Number(t) : Number(t) + (Number(t) < 30 ? 2000 : 1900))
function realDay(y: number, m: number, d: number): number | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 9999) return null
  const n = serial(y, m, d)
  return moment(n).d === d ? n : null
}
const monthOf = (t: string) => { const k = t.toLowerCase().replace(/\.$/, ''), i = MONTHS.indexOf(k); return (i >= 0 ? i : k === 'sept' ? 8 : FULL.indexOf(k)) + 1 }

/** Reads a date, a time or both. Answers with the format that shows it the way it was typed. */
export function readDate(text: string, by: DayOrder = order): { v: number; nf: string } | null {
  let t = text.trim(), time = 0, tf = ''
  const c = /(?:^|[\sT])(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([ap]\.?m\.?)?Z?$/i.exec(t)
  if (c) {
    let h = Number(c[1])
    const half = c[4]?.[0].toLowerCase()
    if (Number(c[2]) > 59 || Number(c[3] ?? 0) > 59 || (half ? h < 1 || h > 12 : h > 23)) return null
    if (half) h = (h % 12) + (half === 'p' ? 12 : 0)
    time = (h * 3600 + Number(c[2]) * 60 + Number(c[3] ?? 0)) / 86_400
    tf = `${half ? 'h' : 'hh'}:mm${c[3] ? ':ss' : ''}${half ? ' AM/PM' : ''}`
    t = t.slice(0, c.index).trim()
    if (!t) return { v: time, nf: tf }
  }
  let day: number | null = null, nf = ''
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t)
  if (m) { day = realDay(Number(m[1]), Number(m[2]), Number(m[3])); nf = 'yyyy-mm-dd' }
  else if ((m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/.exec(t))) {
    const dmy = m[2] === '.' || by === 'dmy', [d, mo] = dmy ? [m[1], m[3]] : [m[3], m[1]]
    day = realDay(year(m[4]), Number(mo), Number(d)); nf = dmy ? 'dd/mm/yyyy' : 'm/d/yyyy'
  } else if ((m = /^(\d{1,2})[\s-]([a-z]{3,9}\.?)[\s,-]+(\d{4}|\d{2})$/i.exec(t))) { const mo = monthOf(m[2]); if (mo) day = realDay(year(m[3]), mo, Number(m[1])); nf = 'd mmm yyyy' }
  else if ((m = /^([a-z]{3,9}\.?)\s+(\d{1,2}),?\s+(\d{4})$/i.exec(t))) { const mo = monthOf(m[1]); if (mo) day = realDay(Number(m[3]), mo, Number(m[2])); nf = 'mmm d, yyyy' }
  return day === null ? null : { v: day + time, nf: tf ? `${nf} ${tf}` : nf }
}

const MONEY: Record<string, string> = { $: '"$"#,##0.00', '€': '"€"#,##0.00', '£': '"£"#,##0.00', '¥': '"¥"#,##0', '₱': '"₱"#,##0.00', '₹': '"₹"#,##0.00' }
/** Reads a plain number, also with separators, a currency sign, a percent sign or brackets for negative amounts. */
export function readNumber(text: string): { v: number; nf?: string } | null {
  let t = text.trim(), sign = 1, nf: string | undefined
  if (/^\(.+\)$/.test(t)) { sign = -1; t = t.slice(1, -1).trim() }
  const s = /^([-+])?\s*/.exec(t)!
  if (s[1]) { if (s[1] === '-') sign = -sign; t = t.slice(s[0].length) }
  if (MONEY[t[0]]) { nf = MONEY[t[0]]; t = t.slice(1).trim(); if (t[0] === '-') { sign = -sign; t = t.slice(1) } }
  let pct = false
  if (t.endsWith('%')) { pct = true; t = t.slice(0, -1).trim() }
  const grouped = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)
  if (!grouped && !/^(\d+\.?\d*|\.\d+)(e[-+]?\d{1,3})?$/i.test(t)) return null
  const n = Number(t.replace(/,/g, ''))
  if (!Number.isFinite(n)) return null
  const cents = /\.\d/.test(t)
  if (pct) nf = cents ? '0.00%' : '0%'
  else if (!nf && grouped) nf = cents ? '#,##0.00' : '#,##0'
  else if (!nf && /e/i.test(t)) nf = '0.00E+00'
  return { v: (sign * n) / (pct ? 100 : 1) || 0, nf }
}

/** What someone typed, as a value. Text that only looks like a number but would lose digits stays text. */
export function readInput(text: string, by?: DayOrder): { v: number | string | boolean; nf?: string } {
  if (text[0] === "'") return { v: text.slice(1) }
  const t = text.trim()
  if (/^true$/i.test(t)) return { v: true }
  if (/^false$/i.test(t)) return { v: false }
  if ((t.match(/\d/g)?.length ?? 0) > 15 && /^\d+$/.test(t)) return { v: text }
  return readNumber(t) ?? readDate(t, by) ?? { v: text }
}

/* Conversions inside formulas */

export function toNumber(v: Value): number | CellError {
  if (typeof v === 'number' || isError(v)) return v
  if (v === null) return 0
  if (typeof v === 'boolean') return v ? 1 : 0
  return (readNumber(v) ?? readDate(v))?.v ?? VALUE
}
/** At most fifteen digits, without a format. */
export function plainNumber(n: number): string {
  const t = tidy(n)
  if (t === 0) return '0'
  const a = Math.abs(t)
  if (a >= 1e20 || a < 1e-9) return t.toExponential().replace(/e([-+])(\d)$/, 'E$10$2').replace('e', 'E')
  if (a < 1e-6) return t.toFixed(20).replace(/0+$/, '')
  return String(t)
}
export function toText(v: Value): string {
  if (v === null) return ''
  return typeof v === 'number' ? plainNumber(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v)
}
export function toBool(v: Value): boolean | CellError {
  if (typeof v === 'boolean' || isError(v)) return v
  if (v === null) return false
  if (typeof v === 'number') return v !== 0
  return /^true$/i.test(v) ? true : /^false$/i.test(v) ? false : VALUE
}

const RANK = (v: Value) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
const collate = new Intl.Collator('en', { sensitivity: 'accent' })
/** Numbers come before text, and text before TRUE and FALSE. Capitals make no difference. */
export function compare(a: Exclude<Value, CellError>, b: Exclude<Value, CellError>): number {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0
  const k = RANK(a) - RANK(b)
  if (k) return k
  if (typeof a === 'number') { const x = tidy(a), y = tidy(b as number); return x < y ? -1 : x > y ? 1 : 0 }
  if (typeof a === 'string') return a === b ? 0 : collate.compare(a, b as string)
  return Number(a) - Number(b)
}
