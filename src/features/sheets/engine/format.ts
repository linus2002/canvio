import { isDay, isError, moment, round, tidy, type Value } from './values'

/* Number formats, in the notation spreadsheets share: `#,##0.00`, `0%`, `d mmm yyyy`. */

type Piece = { t: 'lit'; v: string } | { t: 'digit'; v: '0' | '#' | '?' } | { t: 'point' } | { t: 'date'; v: string } | { t: 'text' } | { t: 'general' }
interface Section { pieces: Piece[]; color?: string; date: boolean; half: boolean; group: boolean; scale: number; percent: number; exp?: { plus: boolean; digits: number }; places: number; test?: { op: string; v: number } }

const COLORS: Record<string, string> = { red: '#C8102E', blue: '#1D4ED8', green: '#0B7A3B', black: '#111111', white: '#FFFFFF', yellow: '#B58900', magenta: '#A800AD', cyan: '#00767A' }
const cache = new Map<string, Section[]>()

function sections(pattern: string): Section[] {
  const has = cache.get(pattern)
  if (has) return has
  const parts: string[] = ['']
  let quoted = false
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]
    if (c === '\\' && !quoted) { parts[parts.length - 1] += c + (pattern[++i] ?? ''); continue }
    if (c === '"') quoted = !quoted
    if (c === ';' && !quoted) parts.push(''); else parts[parts.length - 1] += c
  }
  const out = parts.slice(0, 4).map(section)
  if (cache.size > 500) cache.clear()
  cache.set(pattern, out)
  return out
}

function section(src: string): Section {
  const s: Section = { pieces: [], date: false, half: false, group: false, scale: 0, percent: 0, places: 0 }
  const lit = (v: string) => { const last = s.pieces.at(-1); if (last?.t === 'lit') last.v += v; else s.pieces.push({ t: 'lit', v }) }
  let i = 0, point = false, commas = 0
  while (i < src.length) {
    const c = src[i], rest = src.slice(i)
    let m: RegExpExecArray | null
    if (c === '"') { const e = src.indexOf('"', i + 1); lit(src.slice(i + 1, e < 0 ? undefined : e)); i = e < 0 ? src.length : e + 1; continue }
    if (c === '\\') { lit(src[i + 1] ?? ''); i += 2; continue }
    if (c === '_') { lit(' '); i += 2; continue }
    if (c === '*') { i += 2; continue }
    if ((m = /^general/i.exec(rest))) { s.pieces.push({ t: 'general' }); i += 7; continue }
    if ((m = /^\[(h+|m+|s+)\]/i.exec(rest))) { s.pieces.push({ t: 'date', v: `[${m[1].toLowerCase()}]` }); s.date = true; i += m[0].length; continue }
    if ((m = /^\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]/.exec(rest))) { s.test = { op: m[1], v: Number(m[2]) }; i += m[0].length; continue }
    if ((m = /^\[\$([^\]-]*)(-[^\]]*)?\]/.exec(rest))) { lit(m[1]); i += m[0].length; continue }
    if ((m = /^\[([a-z]+)\d*\]/i.exec(rest))) { s.color = COLORS[m[1].toLowerCase()] ?? s.color; i += m[0].length; continue }
    if ((m = /^(am\/pm|a\/p)/i.exec(rest))) { s.pieces.push({ t: 'date', v: 'ampm' }); s.date = s.half = true; i += m[0].length; continue }
    if ((m = /^e([-+])(0+)/i.exec(rest)) && s.pieces.some((p) => p.t === 'digit')) { s.exp = { plus: m[1] === '+', digits: m[2].length }; i += m[0].length; continue }
    if ((m = /^(y+|m+|d+|h+|s+)/i.exec(rest))) { s.pieces.push({ t: 'date', v: m[1].toLowerCase() }); s.date = true; i += m[0].length; continue }
    if (c === '0' || c === '#' || c === '?') {
      if (commas) { s.group = true; commas = 0 }
      s.pieces.push({ t: 'digit', v: c }); if (point) s.places++; i++; continue
    }
    if (c === '.' && s.date) { m = /^\.(0+)/.exec(rest); if (m) { s.pieces.push({ t: 'date', v: `ms${m[1].length}` }); i += m[0].length; continue } }
    if (c === '.') { if (point) lit('.'); else { point = true; s.pieces.push({ t: 'point' }) } i++; continue }
    if (c === ',' && s.pieces.at(-1)?.t === 'digit') { commas++; i++; continue }
    if (commas) { s.scale += commas; commas = 0 }
    if (c === '%') { s.percent++; lit('%'); i++; continue }
    if (c === '@') { s.pieces.push({ t: 'text' }); i++; continue }
    lit(c); i++
  }
  s.scale += commas
  // `m` is minutes next to hours or seconds, and months everywhere else.
  const dates = s.pieces.filter((p): p is { t: 'date'; v: string } => p.t === 'date')
  dates.forEach((p, k) => { if (/^m{1,2}$/.test(p.v) && (/^\[?h/.test(dates[k - 1]?.v ?? '') || /^s/.test(dates[k + 1]?.v ?? ''))) p.v = p.v.replace(/m/g, 'n') })
  return s
}

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const two = (n: number) => String(n).padStart(2, '0')

function dateText(n: number, s: Section): string | null {
  if (!isDay(n)) return null
  const last = s.pieces.some((p) => p.t === 'date' && p.v.startsWith('ms')) ? 86_400_000 : s.pieces.some((p) => p.t === 'date' && /s/.test(p.v)) ? 86_400 : 1_440
  // Seconds that are not shown are cut off, not rounded up to the next minute.
  const at = (last > 1_440 ? Math.round(n * last) : Math.floor(Math.round(n * 86_400) / 60)) / last, t = moment(at)
  return s.pieces.map((p) => {
    if (p.t !== 'date') return p.t === 'lit' ? p.v : p.t === 'point' ? '.' : ''
    switch (p.v) {
      case 'yy': case 'y': return two(t.y % 100)
      case 'm': return String(t.m)
      case 'mm': return two(t.m)
      case 'mmm': return MONTH[t.m - 1].slice(0, 3)
      case 'mmmm': return MONTH[t.m - 1]
      case 'mmmmm': return MONTH[t.m - 1][0]
      case 'd': return String(t.d)
      case 'dd': return two(t.d)
      case 'ddd': return WEEK[t.week].slice(0, 3)
      case 'dddd': return WEEK[t.week]
      case 'h': return String(s.half ? t.h % 12 || 12 : t.h)
      case 'hh': return two(s.half ? t.h % 12 || 12 : t.h)
      case 'n': return String(t.min)
      case 'nn': return two(t.min)
      case 's': return String(t.s)
      case 'ss': return two(t.s)
      case 'ampm': return t.h < 12 ? 'AM' : 'PM'
      case '[h]': case '[hh]': return String(Math.floor(at * 24 + 1e-7)).padStart(p.v.length - 2, '0')
      case '[m]': case '[mm]': return String(Math.floor(at * 1440 + 1e-7)).padStart(p.v.length - 2, '0')
      case '[s]': case '[ss]': return String(Math.floor(at * 86_400 + 1e-7)).padStart(p.v.length - 2, '0')
      default: return p.v.startsWith('y') ? String(t.y) : p.v.startsWith('ms') ? '.' + String(t.ms).padStart(3, '0').slice(0, Number(p.v.slice(2))) : ''
    }
  }).join('')
}

/** As many digits as fit in a normal cell. */
export function general(n: number): string {
  const t = tidy(n), a = Math.abs(t)
  if (t === 0) return '0'
  if (a >= 1e11 || a < 1e-9) return t.toExponential(5).replace(/\.?0+e/, 'e').replace(/e([-+])(\d)$/, 'E$10$2').replace('e', 'E')
  const whole = a >= 1 ? Math.floor(Math.log10(a)) + 1 : 1
  return String(round(t, Math.max(0, 10 - whole))).replace(/^(-?\d+\.\d*?)0+$/, '$1')
}

function numberText(n: number, s: Section): string {
  if (s.pieces.some((p) => p.t === 'general')) return s.pieces.map((p) => (p.t === 'general' ? general(n) : p.t === 'lit' ? p.v : '')).join('')
  if (!s.pieces.some((p) => p.t === 'digit')) return s.pieces.map((p) => (p.t === 'lit' ? p.v : '')).join('')
  let v = Math.abs(n) * 100 ** s.percent / 1000 ** s.scale, exp = 0
  const at = s.pieces.findIndex((p) => p.t === 'point'), head = at < 0 ? s.pieces : s.pieces.slice(0, at), tail = at < 0 ? [] : s.pieces.slice(at + 1)
  if (s.exp && v) {
    const lead = head.filter((p) => p.t === 'digit').length || 1
    exp = Math.floor(Math.log10(v))
    exp = lead > 1 ? Math.floor(exp / lead) * lead : exp
    if (round(v / 10 ** exp, s.places) >= 10 ** lead) exp += lead
    v /= 10 ** exp
  }
  const fixed = round(v, s.places)
  const [whole, frac = ''] = fixed < 1e21 ? fixed.toFixed(Math.min(s.places, 100)).split('.') : [BigInt(Math.round(fixed)).toString()]
  // Whole digits are handed out from the right. What is left over goes in front of the first place.
  const digits = whole === '0' ? [] : [...whole], places = head.filter((p) => p.t === 'digit').length
  let left = places, count = 0
  const out: string[] = []
  const put = (d: string) => { if (s.group && count && count % 3 === 0) out.unshift(','); out.unshift(d); count++ }
  for (let i = head.length - 1; i >= 0; i--) {
    const p = head[i]
    if (p.t === 'lit') { out.unshift(p.v); continue }
    if (p.t !== 'digit') continue
    left--
    const d = digits.pop()
    if (d !== undefined) put(d); else if (p.v === '0') put('0'); else if (p.v === '?') out.unshift(' ')
    if (!left) while (digits.length) put(digits.pop()!)
  }
  let text = out.join('')
  if (at >= 0) {
    const kinds = tail.filter((p) => p.t === 'digit').map((p) => (p as { v: string }).v)
    let end = kinds.length
    while (end && kinds[end - 1] !== '0' && (frac[end - 1] ?? '0') === '0') end--
    text += '.'
    let k = 0
    for (const p of tail) { if (p.t === 'lit') text += expText(p); else if (p.t === 'digit') { if (k < end) text += frac[k] ?? '0'; else if (kinds[k] === '?') text += ' '; k++ } }
  }
  if (s.exp) text += `E${exp < 0 ? '-' : s.exp.plus ? '+' : ''}${String(Math.abs(exp)).padStart(s.exp.digits, '0')}`
  return text
}
const expText = (p: { t: 'lit'; v: string }) => p.v

const meets = (n: number, t: { op: string; v: number }) => (t.op === '<' ? n < t.v : t.op === '>' ? n > t.v : t.op === '<=' ? n <= t.v : t.op === '>=' ? n >= t.v : t.op === '=' ? n === t.v : n !== t.v)

/** The words in a cell. `null` text means it cannot be shown in this format, and the cell fills with #. */
export function show(v: Value, nf?: string): { text: string | null; color?: string } {
  if (v === null) return { text: '' }
  if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE' }
  if (isError(v)) return { text: v.code }
  const all = nf && nf !== 'General' ? sections(nf) : null
  if (typeof v === 'string') {
    const s = all && (all[3] ?? (all.length === 1 && all[0].pieces.some((p) => p.t === 'text') ? all[0] : null))
    return s ? { text: s.pieces.map((p) => (p.t === 'text' ? v : p.t === 'lit' ? p.v : '')).join(''), color: s.color } : { text: v }
  }
  if (!all) return { text: general(v) }
  if (all[0].pieces.some((p) => p.t === 'text') && all.length === 1) return { text: general(v) }
  let s = all[0], bare = false
  if (all.some((x) => x.test)) { s = all.find((x) => x.test && meets(v, x.test)) ?? all.find((x) => !x.test) ?? all[0]; bare = v < 0 && s !== all[0] }
  else if (v < 0 && all.length > 1) { s = all[1]; bare = true }
  else if (v === 0 && all.length > 2) s = all[2]
  if (s.date) return { text: dateText(v, s), color: s.color }
  const text = numberText(v, s)
  // An amount that rounds to nothing has no minus sign.
  return { text: v < 0 && !bare && (/[1-9]/.test(text) || s.pieces.some((p) => p.t === 'general')) ? `-${text}` : text, color: s.color }
}
export const showText = (v: Value, nf?: string): string => show(v, nf).text ?? '########'
export const isDateFormat = (nf?: string): boolean => !!nf && nf !== 'General' && sections(nf)[0].date

/** One decimal place more or less, in every part of the format. */
export function changePlaces(nf: string | undefined, by: 1 | -1, value?: Value): string {
  if (!nf || nf === 'General') {
    const now = typeof value === 'number' ? (general(value).split('.')[1]?.length ?? 0) : 0, n = Math.max(0, now + by)
    return n ? `0.${'0'.repeat(n)}` : '0'
  }
  if (isDateFormat(nf)) return nf
  return nf.split(';').map((p) => {
    const m = /[0#?](\.[0#?]+)?(?=[^0#?]*$)/.exec(p)
    if (!m) return p
    const n = Math.max(0, Math.min(15, (m[1]?.length ?? 1) - 1 + by))
    return p.slice(0, m.index + 1) + (n ? `.${'0'.repeat(n)}` : '') + p.slice(m.index + m[0].length)
  }).join(';')
}
