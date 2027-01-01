import { readBox } from './parse'
import { show } from './format'
import {
  CellError, DIV, Grid, MANY, NA, NUM, REF, VALUE, compare, isArea, isDay, isError, moment, now, num, readDate, readNumber, round, serial, tidy, toBool, toNumber, toText,
  type Area, type Result, type Value,
} from './values'

/* The functions. Errors are thrown inside a function and caught by the calculation, which shows them in the cell. */

export type Group = 'Maths' | 'Logic' | 'Text' | 'Lookup' | 'Date' | 'Statistics' | 'Information' | 'Money'
export interface Fn {
  name: string; group: Group; args: string; about: string; least: number; most: number
  run: (a: Result[], c: Context) => Result
  /** Works on single values. Given a block, it answers for each of them. */
  each?: boolean
}
export interface Context { row: number; col: number; now: () => number; /** Remembers something for as long as nothing changes. */ keep: <T>(key: string, make: () => T) => T }
export const FUNCTIONS = new Map<string, Fn>()
const def = (group: Group, name: string, args: string, about: string, least: number, most: number, run: Fn['run'], each = false) => { FUNCTIONS.set(name, { name, group, args, about, least, most, run, each }) }
const same = (name: string, ...also: string[]) => also.forEach((n) => FUNCTIONS.set(n, { ...FUNCTIONS.get(name)!, name: n }))

/* Reading arguments */

const fail = (e: CellError): never => { throw e }
const one = (v: Result | undefined): Value => (v === undefined ? null : isArea(v) ? (v.rows * v.cols === 1 ? v.at(0, 0) : fail(MANY)) : v)
const good = (v: Value): Exclude<Value, CellError> => (isError(v) ? fail(v) : v)
const n = (v: Result | undefined, or = 0): number => { if (v === undefined) return or; const x = toNumber(one(v)); return isError(x) ? fail(x) : x }
const whole = (v: Result | undefined, or = 0): number => Math.trunc(tidy(n(v, or)))
const s = (v: Result | undefined, or = ''): string => (v === undefined ? or : toText(good(one(v))))
const b = (v: Result | undefined, or = false): boolean => { if (v === undefined) return or; const x = toBool(one(v)); return isError(x) ? fail(x) : x }
const area = (v: Result | undefined): Area => (v === undefined ? fail(VALUE) : isArea(v) ? v : new Grid([[v]]))
const fine = (x: number): number => { const r = num(x); return isError(r) ? fail(r) : r }

/** The numbers in the arguments. In cells, text and TRUE do not count. Typed straight into the formula, they do. */
function numbers(args: Result[]): number[] {
  const out: number[] = []
  for (const a of args) {
    if (isArea(a)) a.each((v) => { if (typeof v === 'number') out.push(v); else if (isError(v)) fail(v) })
    else if (a !== null) out.push(n(a))
  }
  return out
}
/** Adds up without letting tiny errors grow. */
export function total(list: number[]): number {
  let sum = 0, off = 0, most = 0
  for (const x of list) { const t = sum + x; off += Math.abs(sum) >= Math.abs(x) ? sum - t + x : x - t + sum; sum = t; most = Math.max(most, Math.abs(x)) }
  const r = sum + off
  // What is left after amounts cancel out is noise when it is this small.
  return Number.isFinite(r) ? (Math.abs(r) < most * 1e-15 ? 0 : r) : sum
}
const mean = (l: number[]) => (l.length ? total(l) / l.length : fail(DIV))
const spread = (l: number[], all: boolean) => { if (l.length < (all ? 1 : 2)) return fail(DIV); const m = mean(l); return total(l.map((x) => (x - m) ** 2)) / (all ? l.length : l.length - 1) }
const up = (l: number[]) => [...l].sort((x, y) => x - y)

/* Conditions, such as ">=10" or "app*" */

const pattern = (t: string) => new RegExp(`^${t.replace(/~([*?~])|[\\^$.*+?()[\]{}|]/g, (c, k: string | undefined) => (k ? `\\${k}` : c === '*' ? '[\\s\\S]*' : c === '?' ? '[\\s\\S]' : `\\${c}`))}$`, 'i')
export const hasWild = (t: string): boolean => /[*?]/.test(t.replace(/~[*?~]/g, ''))
export function condition(v: Value): (x: Value) => boolean {
  if (isError(v)) return (x) => isError(x) && x.code === v.code
  if (typeof v !== 'string') { const want = v ?? 0; return (x) => x !== null && !isError(x) && (typeof x === typeof want ? compare(x, want) === 0 : typeof want === 'number' && typeof x === 'string' && readNumber(x)?.v === want) }
  const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(v)!, op = m[1] ?? '', t = m[2]
  const amount = t.trim() === '' ? null : (readNumber(t) ?? readDate(t))?.v ?? null, truth = /^true$/i.test(t) ? true : /^false$/i.test(t) ? false : null
  if (op === '' || op === '=' || op === '<>') {
    let hit: (x: Value) => boolean
    if (t === '') hit = op === '' ? (x) => x === null || x === '' : (x) => x === null
    else if (amount !== null) hit = (x) => (typeof x === 'number' ? compare(x, amount) === 0 : typeof x === 'string' && readNumber(x)?.v === amount)
    else if (truth !== null) hit = (x) => x === truth
    else if (/^#/.test(t)) hit = (x) => isError(x) && x.code === t.toUpperCase()
    else { const re = pattern(t); hit = (x) => typeof x === 'string' && re.test(x) }
    return op === '<>' ? (x) => !hit(x) : hit
  }
  const want = amount ?? truth ?? t
  return (x) => {
    if (x === null || isError(x) || typeof x !== typeof want) return false
    const k = compare(x, want)
    return op === '<' ? k < 0 : op === '>' ? k > 0 : op === '<=' ? k <= 0 : k >= 0
  }
}
/** Runs over the places where every condition holds. */
function matching(pairs: Result[], fn: (r: number, c: number) => void): void {
  const tests: { a: Area; ok: (x: Value) => boolean }[] = []
  for (let i = 0; i < pairs.length; i += 2) { const a = area(pairs[i]); if (tests[0] && (a.rows !== tests[0].a.rows || a.cols !== tests[0].a.cols)) fail(VALUE); tests.push({ a, ok: condition(one(pairs[i + 1])) }) }
  const lead = tests.find((t) => !t.ok(null)), rest = tests.filter((t) => t !== lead), hit = (r: number, c: number) => { if (rest.every((t) => t.ok(t.a.at(r, c)))) fn(r, c) }
  // When empty cells cannot match, only the filled ones have to be looked at.
  if (lead) lead.a.each((v, r, c) => { if (lead.ok(v)) hit(r, c) })
  else for (let r = 0; r < tests[0].a.rows; r++) for (let c = 0; c < tests[0].a.cols; c++) hit(r, c)
}
function picked(from: Area, pairs: Result[]): number[] {
  const out: number[] = [], [f] = pairs.map(area)
  if (from.rows !== f.rows || from.cols !== f.cols) return fail(VALUE)
  matching(pairs, (r, c) => { const v = from.at(r, c); if (typeof v === 'number') out.push(v); else if (isError(v)) fail(v) })
  return out
}

/** SUMIF takes its size from the first range, whatever the size of the second. */
const beside = (a: Result[]) => { const by = area(a[0]), x = area(a[2] ?? a[0]); return x.sized?.(by.rows, by.cols) ?? x }

/* Maths */

def('Maths', 'SUM', 'number1, [number2, …]', 'Adds up numbers.', 1, 255, (a) => fine(total(numbers(a))))
def('Maths', 'PRODUCT', 'number1, [number2, …]', 'Multiplies numbers.', 1, 255, (a) => { const l = numbers(a); return l.length ? fine(l.reduce((x, y) => x * y, 1)) : 0 })
def('Maths', 'SUMIF', 'range, condition, [sum_range]', 'Adds up the cells that meet a condition.', 2, 3, (a) => total(picked(beside(a), [a[0], a[1]])))
def('Maths', 'SUMIFS', 'sum_range, range1, condition1, …', 'Adds up the cells that meet several conditions.', 3, 255, (a) => (a.length % 2 ? total(picked(area(a[0]), a.slice(1))) : fail(VALUE)))
def('Maths', 'SUMPRODUCT', 'range1, [range2, …]', 'Multiplies matching cells and adds up the results.', 1, 255, (a) => {
  const l = a.map(area), [f] = l, out: number[] = []
  if (l.some((x) => x.rows !== f.rows || x.cols !== f.cols)) fail(VALUE)
  f.each((_v, r, c) => out.push(l.reduce((p, x) => { const v = x.at(r, c); return isError(v) ? fail(v) : p * (typeof v === 'number' ? v : 0) }, 1)))
  return fine(total(out))
})
const roundBy = (x: number, places: number, way: 'near' | 'up' | 'down') => {
  if (way === 'near') return round(x, places)
  const k = Number(`1e${places}`), v = tidy(Math.abs(x) * k), r = way === 'up' ? Math.ceil(v) : Math.floor(v)
  return Math.sign(x) * tidy(r / k) || 0
}
def('Maths', 'ROUND', 'number, places', 'Rounds to a number of decimal places.', 1, 2, (a) => roundBy(n(a[0]), whole(a[1]), 'near') || 0, true)
def('Maths', 'ROUNDUP', 'number, places', 'Rounds away from zero.', 1, 2, (a) => roundBy(n(a[0]), whole(a[1]), 'up'), true)
def('Maths', 'ROUNDDOWN', 'number, places', 'Rounds towards zero.', 1, 2, (a) => roundBy(n(a[0]), whole(a[1]), 'down'), true)
def('Maths', 'TRUNC', 'number, [places]', 'Cuts off the decimals.', 1, 2, (a) => roundBy(n(a[0]), whole(a[1]), 'down'), true)
def('Maths', 'INT', 'number', 'Rounds down to a whole number.', 1, 1, (a) => Math.floor(tidy(n(a[0]))), true)
const step = (up: boolean) => (a: Result[]) => { const x = n(a[0]), k = n(a[1], x < 0 ? -1 : 1); if (!x) return 0; if (!k) return up ? 0 : fail(DIV); if (x > 0 && k < 0) return fail(NUM); return tidy((up ? Math.ceil : Math.floor)(tidy(x / k)) * k) || 0 }
def('Maths', 'CEILING', 'number, step', 'Rounds up to a multiple.', 1, 2, step(true), true)
def('Maths', 'FLOOR', 'number, step', 'Rounds down to a multiple.', 1, 2, step(false), true)
def('Maths', 'MROUND', 'number, step', 'Rounds to the nearest multiple.', 2, 2, (a) => { const x = n(a[0]), k = n(a[1]); return !k ? 0 : x * k < 0 ? fail(NUM) : tidy(round(x / k, 0) * k) }, true)
def('Maths', 'ABS', 'number', 'Drops the minus sign.', 1, 1, (a) => Math.abs(n(a[0])), true)
def('Maths', 'SIGN', 'number', 'Gives 1, 0 or -1.', 1, 1, (a) => Math.sign(n(a[0])), true)
def('Maths', 'MOD', 'number, divisor', 'What is left after dividing.', 2, 2, (a) => { const x = n(a[0]), d = n(a[1]); return d ? tidy(x - d * Math.floor(tidy(x / d))) || 0 : fail(DIV) }, true)
def('Maths', 'QUOTIENT', 'number, divisor', 'The whole part of a division.', 2, 2, (a) => { const d = n(a[1]); return d ? Math.trunc(tidy(n(a[0]) / d)) : fail(DIV) }, true)
export function power(x: number, y: number): number {
  if (x === 0 && y <= 0) return fail(y ? DIV : NUM)
  // An odd root of a negative number exists, such as the cube root of -8.
  if (x < 0 && !Number.isInteger(y)) { const k = Math.round(1 / y); if (Math.abs(k) % 2 === 1 && 1 / k === y) return fine(-((-x) ** y)) }
  return fine(x ** y)
}
def('Maths', 'POWER', 'number, power', 'Raises a number to a power.', 2, 2, (a) => power(n(a[0]), n(a[1])), true)
def('Maths', 'SQRT', 'number', 'The square root.', 1, 1, (a) => fine(Math.sqrt(n(a[0]))), true)
def('Maths', 'EXP', 'number', 'Raises e to a power.', 1, 1, (a) => fine(Math.exp(n(a[0]))), true)
const logOf = (x: number, f: (x: number) => number) => (x > 0 ? f(x) : fail(NUM))
def('Maths', 'LN', 'number', 'The natural logarithm.', 1, 1, (a) => logOf(n(a[0]), Math.log), true)
def('Maths', 'LOG10', 'number', 'The logarithm to base 10.', 1, 1, (a) => logOf(n(a[0]), Math.log10), true)
def('Maths', 'LOG', 'number, [base]', 'The logarithm to a base, 10 if left out.', 1, 2, (a) => { const k = n(a[1], 10); return k <= 0 ? fail(NUM) : k === 1 ? fail(DIV) : logOf(n(a[0]), (x) => (k === 10 ? Math.log10(x) : tidy(Math.log(x) / Math.log(k)))) }, true)
def('Maths', 'PI', '', 'The number pi.', 0, 0, () => Math.PI)
for (const [name, f, about] of [['SIN', Math.sin, 'The sine of an angle in radians.'], ['COS', Math.cos, 'The cosine of an angle in radians.'], ['TAN', Math.tan, 'The tangent of an angle in radians.']] as const) def('Maths', name, 'angle', about, 1, 1, (a) => fine(f(n(a[0]))), true)
def('Maths', 'RADIANS', 'degrees', 'Turns degrees into radians.', 1, 1, (a) => (n(a[0]) * Math.PI) / 180, true)
def('Maths', 'DEGREES', 'radians', 'Turns radians into degrees.', 1, 1, (a) => (n(a[0]) * 180) / Math.PI, true)

/* Statistics */

def('Statistics', 'AVERAGE', 'number1, [number2, …]', 'The average of numbers.', 1, 255, (a) => fine(mean(numbers(a))))
def('Statistics', 'AVERAGEIF', 'range, condition, [average_range]', 'The average of the cells that meet a condition.', 2, 3, (a) => mean(picked(beside(a), [a[0], a[1]])))
def('Statistics', 'AVERAGEIFS', 'average_range, range1, condition1, …', 'The average of the cells that meet several conditions.', 3, 255, (a) => (a.length % 2 ? mean(picked(area(a[0]), a.slice(1))) : fail(VALUE)))
const least = (l: number[]) => l.reduce((x, y) => Math.min(x, y), Infinity), most = (l: number[]) => l.reduce((x, y) => Math.max(x, y), -Infinity)
def('Statistics', 'MIN', 'number1, [number2, …]', 'The smallest number.', 1, 255, (a) => { const l = numbers(a); return l.length ? least(l) : 0 })
def('Statistics', 'MAX', 'number1, [number2, …]', 'The largest number.', 1, 255, (a) => { const l = numbers(a); return l.length ? most(l) : 0 })
def('Statistics', 'MINIFS', 'min_range, range1, condition1, …', 'The smallest of the cells that meet conditions.', 3, 255, (a) => { const l = picked(area(a[0]), a.slice(1)); return l.length ? least(l) : 0 })
def('Statistics', 'MAXIFS', 'max_range, range1, condition1, …', 'The largest of the cells that meet conditions.', 3, 255, (a) => { const l = picked(area(a[0]), a.slice(1)); return l.length ? most(l) : 0 })
def('Statistics', 'COUNT', 'value1, [value2, …]', 'Counts the numbers.', 1, 255, (a) => { let k = 0; for (const x of a) if (isArea(x)) x.each((v) => { if (typeof v === 'number') k++ }); else if (!isError(x) && !isError(toNumber(x))) k++; return k })
def('Statistics', 'COUNTA', 'value1, [value2, …]', 'Counts the cells that are not empty.', 1, 255, (a) => { let k = 0; for (const x of a) if (isArea(x)) x.each(() => { k++ }); else k++; return k })
def('Statistics', 'COUNTBLANK', 'range', 'Counts the empty cells.', 1, 1, (a) => { const x = area(a[0]); let k = x.rows * x.cols; x.each((v) => { if (v !== '') k-- }); return k })
def('Statistics', 'COUNTIF', 'range, condition', 'Counts the cells that meet a condition.', 2, 2, (a) => { let k = 0; matching(a, () => { k++ }); return k })
def('Statistics', 'COUNTIFS', 'range1, condition1, …', 'Counts where several conditions are met.', 2, 254, (a) => { if (a.length % 2) fail(VALUE); let k = 0; matching(a, () => { k++ }); return k })
const quantile = (l: number[], q: number) => { if (!l.length || q < 0 || q > 1) return fail(NUM); const u = up(l), at = tidy((u.length - 1) * q), i = Math.floor(at); return i + 1 < u.length ? tidy(u[i] + (at - i) * (u[i + 1] - u[i])) : u[i] }
def('Statistics', 'MEDIAN', 'number1, [number2, …]', 'The number in the middle.', 1, 255, (a) => { const l = up(numbers(a)), m = l.length >> 1; return !l.length ? fail(NUM) : l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2 })
def('Statistics', 'MODE', 'number1, [number2, …]', 'The number that appears most often.', 1, 255, (a) => {
  const seen = new Map<number, number>()
  let best = 1, out = NaN
  const l = numbers(a)
  for (const x of l) seen.set(x, (seen.get(x) ?? 0) + 1)
  for (const x of l) if (seen.get(x)! > best) { best = seen.get(x)!; out = x }
  return Number.isNaN(out) ? fail(NA) : out
})
def('Statistics', 'STDEV', 'number1, [number2, …]', 'How far numbers spread, judged from a sample.', 1, 255, (a) => Math.sqrt(spread(numbers(a), false)))
def('Statistics', 'STDEVP', 'number1, [number2, …]', 'How far numbers spread, for the whole group.', 1, 255, (a) => Math.sqrt(spread(numbers(a), true)))
def('Statistics', 'VAR', 'number1, [number2, …]', 'The variance, judged from a sample.', 1, 255, (a) => spread(numbers(a), false))
def('Statistics', 'VARP', 'number1, [number2, …]', 'The variance of the whole group.', 1, 255, (a) => spread(numbers(a), true))
def('Statistics', 'RANK', 'number, range, [ascending]', 'The place of a number in a list.', 2, 3, (a) => { const x = n(a[0]), l = numbers([area(a[1])]), asc = n(a[2]) !== 0; return l.some((y) => compare(x, y) === 0) ? l.filter((y) => (asc ? compare(y, x) < 0 : compare(y, x) > 0)).length + 1 : fail(NA) })
/** Lets a function answer for a list such as {1,2,3}. */
const eachOf = (v: Result, fn: (x: Result) => Value): Result => (isArea(v) && v.rows * v.cols > 1 ? new Grid(Array.from({ length: v.rows }, (_, r) => Array.from({ length: v.cols }, (_x, c) => { try { return fn(v.at(r, c)) } catch (e) { if (isError(e)) return e; throw e } }))) : fn(v))
def('Statistics', 'LARGE', 'range, k', 'The k-th largest number.', 2, 2, (a) => { const l = up(numbers([area(a[0])])); return eachOf(a[1], (x) => { const k = Math.ceil(n(x)); return (k > 0 ? l[l.length - k] : undefined) ?? fail(NUM) }) })
def('Statistics', 'SMALL', 'range, k', 'The k-th smallest number.', 2, 2, (a) => { const l = up(numbers([area(a[0])])); return eachOf(a[1], (x) => { const k = Math.ceil(n(x)); return (k > 0 ? l[k - 1] : undefined) ?? fail(NUM) }) })
def('Statistics', 'PERCENTILE', 'range, share', 'The value below which a share of the numbers falls.', 2, 2, (a) => { const l = numbers([area(a[0])]); return eachOf(a[1], (x) => quantile(l, n(x))) })
def('Statistics', 'QUARTILE', 'range, quarter', 'The value at a quarter of the list, from 0 to 4.', 2, 2, (a) => quantile(numbers([area(a[0])]), whole(a[1]) / 4))
def('Statistics', 'CORREL', 'range1, range2', 'How strongly two lists move together.', 2, 2, (a) => {
  const x = area(a[0]), y = area(a[1]), p: number[] = [], q: number[] = []
  if (x.rows * x.cols !== y.rows * y.cols) fail(NA)
  for (let i = 0; i < x.rows * x.cols; i++) { const u = good(x.at(Math.floor(i / x.cols), i % x.cols)), v = good(y.at(Math.floor(i / y.cols), i % y.cols)); if (typeof u === 'number' && typeof v === 'number') { p.push(u); q.push(v) } }
  const mp = mean(p), mq = mean(q), d = Math.sqrt(total(p.map((v) => (v - mp) ** 2)) * total(q.map((v) => (v - mq) ** 2)))
  return d ? total(p.map((v, i) => (v - mp) * (q[i] - mq))) / d : fail(DIV)
})
same('MODE', 'MODE.SNGL'); same('STDEV', 'STDEV.S'); same('STDEVP', 'STDEV.P'); same('VAR', 'VAR.S'); same('VARP', 'VAR.P'); same('RANK', 'RANK.EQ'); same('PERCENTILE', 'PERCENTILE.INC'); same('QUARTILE', 'QUARTILE.INC')

/* Logic. IF, IFS, IFERROR, IFNA, SWITCH and CHOOSE are handled by the calculation, which only works out the part it needs. */

const truths = (args: Result[]) => {
  const out: boolean[] = []
  for (const a of args) if (isArea(a)) a.each((v) => { if (isError(v)) fail(v); if (typeof v !== 'string') out.push(v !== 0 && v !== false) }); else { const x = toBool(a); if (!isError(x)) out.push(x); else if (isError(a)) fail(a) }
  return out.length ? out : fail(VALUE)
}
const later = () => fail(VALUE)
def('Logic', 'IF', 'test, if_true, [if_false]', 'Gives one value if a test is met, and another if not.', 2, 3, later)
def('Logic', 'IFS', 'test1, value1, [test2, value2, …]', 'Gives the value of the first test that is met.', 2, 254, later)
def('Logic', 'IFERROR', 'value, if_error', 'Gives another value when something goes wrong.', 2, 2, later)
def('Logic', 'IFNA', 'value, if_not_found', 'Gives another value when nothing was found.', 2, 2, later)
def('Logic', 'SWITCH', 'value, case1, result1, …, [otherwise]', 'Picks the result that belongs to a value.', 3, 254, later)
def('Logic', 'AND', 'test1, [test2, …]', 'TRUE when every test is met.', 1, 255, (a) => truths(a).every(Boolean))
def('Logic', 'OR', 'test1, [test2, …]', 'TRUE when at least one test is met.', 1, 255, (a) => truths(a).some(Boolean))
def('Logic', 'XOR', 'test1, [test2, …]', 'TRUE when an odd number of tests is met.', 1, 255, (a) => truths(a).filter(Boolean).length % 2 === 1)
def('Logic', 'NOT', 'test', 'Turns TRUE into FALSE and back.', 1, 1, (a) => !b(a[0]), true)
def('Logic', 'TRUE', '', 'The value TRUE.', 0, 0, () => true)
def('Logic', 'FALSE', '', 'The value FALSE.', 0, 0, () => false)

/* Text */

const join = (a: Result[]) => { let out = ''; for (const x of a) if (isArea(x)) { for (let r = 0; r < x.rows; r++) for (let c = 0; c < x.cols; c++) out += toText(good(x.at(r, c))) } else out += s(x); return out.length > 32_767 ? fail(VALUE) : out }
const count = (v: Result | undefined, or: number) => { const k = whole(v, or); return k < 0 ? fail(VALUE) : k }
def('Text', 'CONCAT', 'text1, [text2, …]', 'Joins text and cells.', 1, 255, join)
def('Text', 'CONCATENATE', 'text1, [text2, …]', 'Joins pieces of text.', 1, 255, (a) => a.map((x) => s(x)).join(''))
def('Text', 'TEXTJOIN', 'between, skip_empty, text1, …', 'Joins text with something in between.', 3, 255, (a) => {
  const out: string[] = [], skip = b(a[1], true), add = (v: Value) => { const t = toText(good(v)); if (t || !skip) out.push(t) }
  for (const x of a.slice(2)) if (isArea(x)) { for (let r = 0; r < x.rows; r++) for (let c = 0; c < x.cols; c++) add(x.at(r, c)) } else add(x)
  return out.join(s(a[0]))
})
def('Text', 'LEFT', 'text, [count]', 'The first characters of a text.', 1, 2, (a) => s(a[0]).slice(0, count(a[1], 1)), true)
def('Text', 'RIGHT', 'text, [count]', 'The last characters of a text.', 1, 2, (a) => { const t = s(a[0]), k = count(a[1], 1); return k ? t.slice(-k) : '' }, true)
def('Text', 'MID', 'text, start, count', 'Characters from the middle of a text.', 3, 3, (a) => { const from = whole(a[1]); return from < 1 ? fail(VALUE) : s(a[0]).slice(from - 1, from - 1 + count(a[2], 0)) }, true)
def('Text', 'LEN', 'text', 'The number of characters.', 1, 1, (a) => s(a[0]).length, true)
def('Text', 'TRIM', 'text', 'Removes spaces that are too many.', 1, 1, (a) => s(a[0]).replace(/ +/g, ' ').replace(/^ | $/g, ''), true)
def('Text', 'CLEAN', 'text', 'Removes characters that cannot be printed.', 1, 1, (a) => [...s(a[0])].filter((c) => c.charCodeAt(0) > 31).join(''), true)
def('Text', 'UPPER', 'text', 'Makes capitals.', 1, 1, (a) => s(a[0]).toUpperCase(), true)
def('Text', 'LOWER', 'text', 'Makes small letters.', 1, 1, (a) => s(a[0]).toLowerCase(), true)
def('Text', 'PROPER', 'text', 'Starts every word with a capital.', 1, 1, (a) => s(a[0]).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_m, x: string, y: string) => x + y.toUpperCase()), true)
def('Text', 'SUBSTITUTE', 'text, old, new, [which]', 'Replaces words in a text.', 3, 4, (a) => {
  const t = s(a[0]), old = s(a[1]), to = s(a[2])
  if (!old) return t
  if (a[3] === undefined) return t.split(old).join(to)
  const k = whole(a[3])
  if (k < 1) return fail(VALUE)
  let i = -1
  for (let j = 0; j < k; j++) { i = t.indexOf(old, j ? i + old.length : 0); if (i < 0) return t }
  return t.slice(0, i) + to + t.slice(i + old.length)
}, true)
def('Text', 'REPLACE', 'text, start, count, new', 'Replaces characters at a place.', 4, 4, (a) => { const t = s(a[0]), at = whole(a[1]) - 1; return at < 0 ? fail(VALUE) : t.slice(0, at) + s(a[3]) + t.slice(at + count(a[2], 0)) }, true)
def('Text', 'FIND', 'find, text, [start]', 'Where a text begins. Capitals matter.', 2, 3, (a) => { const from = whole(a[2], 1), i = from < 1 ? -1 : s(a[1]).indexOf(s(a[0]), from - 1); return i < 0 ? fail(VALUE) : i + 1 }, true)
def('Text', 'SEARCH', 'find, text, [start]', 'Where a text begins. Capitals make no difference.', 2, 3, (a) => { const from = whole(a[2], 1), t = s(a[1]), w = s(a[0]); if (from < 1 || from > t.length + 1) return fail(VALUE); const m = new RegExp(pattern(w).source.slice(1, -1).replace(/\[\\s\\S\]\*/g, '[\\s\\S]*?'), 'i').exec(t.slice(from - 1)); return m ? m.index + from : fail(VALUE) }, true)
def('Text', 'REPT', 'text, times', 'Repeats a text.', 2, 2, (a) => { const t = s(a[0]), k = count(a[1], 0); return t.length * k > 32_767 ? fail(VALUE) : t.repeat(k) }, true)
def('Text', 'EXACT', 'text1, text2', 'TRUE when two texts are the same, capitals too.', 2, 2, (a) => s(a[0]) === s(a[1]), true)
def('Text', 'TEXT', 'value, format', 'Shows a number in a format, such as "0.00" or "d mmm yyyy".', 2, 2, (a) => { const v = good(one(a[0])), x = typeof v === 'string' ? readNumber(v)?.v ?? readDate(v)?.v ?? v : v; const f = s(a[1]); return f ? show(x ?? 0, f).text ?? fail(VALUE) : '' }, true)
def('Text', 'VALUE', 'text', 'Reads a number or date from a text.', 1, 1, (a) => n(a[0]), true)
def('Text', 'CHAR', 'code', 'The character with a code.', 1, 1, (a) => { const k = whole(a[0]); return k > 0 && k < 256 ? String.fromCharCode(k) : fail(VALUE) }, true)
def('Text', 'CODE', 'text', 'The code of the first character.', 1, 1, (a) => { const t = s(a[0]); return t ? t.charCodeAt(0) : fail(VALUE) }, true)

/* Lookup */

/** The first place in a list with exactly this value. The list is indexed once, however many formulas ask. */
function exact(list: Area, want: Exclude<Value, CellError>, c: Context, last = false): number {
  const down = list.cols === 1, size = down ? list.rows : list.cols, at = (i: number) => (down ? list.at(i, 0) : list.at(0, i))
  const name = (v: Exclude<Value, CellError>) => (typeof v === 'string' ? `s${v.toLowerCase()}` : typeof v === 'number' ? `n${tidy(v)}` : `b${v}`)
  if (typeof want === 'string' && hasWild(want)) { const re = pattern(want); for (let k = 0; k < size; k++) { const i = last ? size - 1 - k : k, v = at(i); if (typeof v === 'string' && re.test(v)) return i } return -1 }
  const make = () => { const m = new Map<string, number>(); list.each((v, r, k) => { if (!isError(v)) { const key = name(v), i = down ? r : k, had = m.get(key); if (had === undefined || (last ? i > had : i < had)) m.set(key, i) } }); return m }
  return (list.key ? c.keep(`${list.key}${last ? '<' : '>'}`, make) : make()).get(name(want ?? 0)) ?? -1
}
/** In a sorted list, the last place that is not past the value. */
function sorted(list: Area, want: Exclude<Value, CellError>, falling = false): number {
  const down = list.cols === 1, at = (i: number) => (down ? list.at(i, 0) : list.at(0, i)), kind = typeof (want ?? 0)
  let lo = 0, hi = (down ? list.rows : list.cols) - 1, out = -1
  while (lo <= hi) {
    let mid = (lo + hi) >> 1
    const from = mid
    // Cells of another kind say nothing about the order.
    while (mid <= hi && typeof at(mid) !== kind) mid++
    if (mid > hi) { hi = from - 1; continue }
    const k = compare(at(mid) as Exclude<Value, CellError>, want)
    if (falling ? k >= 0 : k <= 0) { out = mid; lo = mid + 1 } else hi = from - 1
  }
  return out
}
const line = (a: Area, i: number, across: boolean): Area => part(a, across ? i : 0, across ? 0 : i, across ? 1 : a.rows, across ? a.cols : 1)
const part = (a: Area, r: number, c: number, rows: number, cols: number): Area => ({ rows, cols, at: (y, x) => a.at(r + y, c + x), each: (fn) => { for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) { const v = a.at(r + y, c + x); if (v !== null) fn(v, y, x) } }, key: a.key && `${a.key}/${r},${c},${rows},${cols}` })
const small = (a: Area): Result => (a.rows * a.cols === 1 ? a.at(0, 0) : a)

const tableLookup = (across: boolean) => (a: Result[], c: Context): Result => {
  const want = good(one(a[0])), t = area(a[1]), k = whole(a[2])
  if (k < 1) return fail(VALUE)
  if (k > (across ? t.rows : t.cols)) return fail(REF)
  const first = across ? part(t, 0, 0, 1, t.cols) : part(t, 0, 0, t.rows, 1), i = b(a[3], true) ? sorted(first, want) : exact(first, want, c)
  return i < 0 ? fail(NA) : across ? t.at(k - 1, i) : t.at(i, k - 1)
}
def('Lookup', 'VLOOKUP', 'value, table, column, [sorted]', 'Finds a value in the first column and gives the cell next to it. Use FALSE for an exact match.', 3, 4, tableLookup(false))
def('Lookup', 'HLOOKUP', 'value, table, row, [sorted]', 'Finds a value in the first row and gives the cell below it. Use FALSE for an exact match.', 3, 4, tableLookup(true))
def('Lookup', 'XLOOKUP', 'value, find_in, give_from, [if_not_found], [match], [direction]', 'Finds a value in one list and gives the matching cell of another.', 3, 6, (a, c) => {
  const want = good(one(a[0])), l = area(a[1]), g = area(a[2]), mode = whole(a[4]), last = whole(a[5], 1) === -1, down = l.cols === 1 && (l.rows > 1 || g.rows === 1), size = down ? l.rows : l.cols
  if ((!down && l.rows > 1) || (down ? g.rows : g.cols) !== size) return fail(VALUE)
  let i = mode === 2 || typeof want !== 'string' || !hasWild(want) ? exact(l, want, c, last) : -1
  if (i < 0 && typeof want === 'string' && mode !== 2 && hasWild(want)) for (let k = 0; k < size && i < 0; k++) { const j = last ? size - 1 - k : k, v = down ? l.at(j, 0) : l.at(0, j); if (typeof v === 'string' && compare(v, want) === 0) i = j }
  if (i < 0 && (mode === 1 || mode === -1)) { let best: Exclude<Value, CellError> = null; l.each((v, r, k) => { if (isError(v) || typeof v !== typeof (want ?? 0)) return; const d = compare(v, want); if ((mode === 1 ? d > 0 : d < 0) && (i < 0 || (mode === 1 ? compare(v, best) < 0 : compare(v, best) > 0))) { best = v; i = down ? r : k } }) }
  if (i < 0) return a[3] !== undefined ? a[3] : fail(NA)
  return small(line(g, i, down))
})
def('Lookup', 'MATCH', 'value, range, [match]', 'The place of a value in a list. Use 0 for an exact match.', 2, 3, (a, c) => {
  const want = good(one(a[0])), l = area(a[1]), k = n(a[2], 1)
  if (l.rows > 1 && l.cols > 1) return fail(NA)
  const i = k === 0 ? exact(l, want, c) : sorted(l, want, k < 0)
  return i < 0 ? fail(NA) : i + 1
})
def('Lookup', 'INDEX', 'range, row, [column]', 'The cell at a row and column of a range.', 2, 3, (a) => {
  const t = area(a[0])
  let r = whole(a[1]), c = whole(a[2])
  if (a[2] === undefined && t.rows === 1 && t.cols > 1) [r, c] = [1, r]
  if (r < 0 || c < 0) return fail(VALUE)
  if (r > t.rows || c > t.cols) return fail(REF)
  if (r && c) return t.at(r - 1, c - 1)
  return small(r ? line(t, r - 1, true) : c ? line(t, c - 1, false) : t)
})
def('Lookup', 'CHOOSE', 'number, value1, [value2, …]', 'Picks a value by its number.', 2, 255, later)
def('Lookup', 'ROW', '[cell]', 'The number of a row.', 0, 1, later)
def('Lookup', 'COLUMN', '[cell]', 'The number of a column.', 0, 1, later)
def('Lookup', 'ROWS', 'range', 'How many rows a range has.', 1, 1, (a) => area(a[0]).rows)
def('Lookup', 'COLUMNS', 'range', 'How many columns a range has.', 1, 1, (a) => area(a[0]).cols)

/* Dates */

const day = (v: Result | undefined) => { const x = n(v); return isDay(x) ? x : fail(NUM) }
/** To the nearest second. */
const clock = (v: Result | undefined) => moment(Math.round(day(v) * 86_400) / 86_400)
const date = (y: number, m: number, d: number) => { if (y < 1900) y += 1900; const x = serial(y, 1 + m - 1, 1) + d - 1; return isDay(x) && y < 10_000 ? x : fail(NUM) }
const monthEnd = (y: number, m: number) => moment(serial(y, m + 1, 1) - 1).d
/** The same day some months on, or the last day of a shorter month. */
const addMonths = (x: number, k: number) => { const t = moment(Math.floor(x)), at = t.y * 12 + t.m - 1 + k, y = Math.floor(at / 12), m = (at % 12) + 1; return y < 1900 ? fail(NUM) : serial(y, m, Math.min(t.d, monthEnd(y, m))) }
def('Date', 'TODAY', '', 'Today. It changes by itself.', 0, 0, (_a, c) => Math.floor(c.now()))
def('Date', 'NOW', '', 'The date and time now. It changes by itself.', 0, 0, (_a, c) => c.now())
def('Date', 'DATE', 'year, month, day', 'Makes a date.', 3, 3, (a) => date(whole(a[0]), whole(a[1]), whole(a[2])), true)
def('Date', 'YEAR', 'date', 'The year of a date.', 1, 1, (a) => moment(day(a[0])).y, true)
def('Date', 'MONTH', 'date', 'The month of a date, from 1 to 12.', 1, 1, (a) => moment(day(a[0])).m, true)
def('Date', 'DAY', 'date', 'The day of the month.', 1, 1, (a) => moment(day(a[0])).d, true)
def('Date', 'HOUR', 'time', 'The hour of a time.', 1, 1, (a) => clock(a[0]).h, true)
def('Date', 'MINUTE', 'time', 'The minutes of a time.', 1, 1, (a) => clock(a[0]).min, true)
def('Date', 'SECOND', 'time', 'The seconds of a time.', 1, 1, (a) => clock(a[0]).s, true)
def('Date', 'TIME', 'hour, minute, second', 'Makes a time.', 3, 3, (a) => { const x = whole(a[0]) * 3600 + whole(a[1]) * 60 + whole(a[2]); return x < 0 ? fail(NUM) : (x / 86_400) % 1 }, true)
def('Date', 'DATEVALUE', 'text', 'Reads a date from a text.', 1, 1, (a) => { const x = readDate(s(a[0])); return x ? Math.floor(x.v) : fail(VALUE) }, true)
def('Date', 'WEEKDAY', 'date, [start]', 'The day of the week. 1 is Sunday, or Monday with 2 as the start.', 1, 2, (a) => { const w = moment(day(a[0])).week, k = whole(a[1], 1); return k === 1 ? w + 1 : k === 2 ? ((w + 6) % 7) + 1 : k === 3 ? (w + 6) % 7 : fail(NUM) }, true)
def('Date', 'ISOWEEKNUM', 'date', 'The number of the week.', 1, 1, (a) => { const x = Math.floor(day(a[0])), th = x - ((moment(x).week + 6) % 7) + 3; return Math.floor((th - serial(moment(th).y, 1, 1)) / 7) + 1 }, true)
def('Date', 'DAYS', 'end, start', 'The days between two dates.', 2, 2, (a) => Math.floor(n(a[0])) - Math.floor(n(a[1])), true)
def('Date', 'EDATE', 'date, months', 'The same day some months later.', 2, 2, (a) => addMonths(day(a[0]), whole(a[1])), true)
def('Date', 'EOMONTH', 'date, months', 'The last day of a month.', 2, 2, (a) => { const t = moment(addMonths(day(a[0]), whole(a[1]))); return serial(t.y, t.m, monthEnd(t.y, t.m)) }, true)
def('Date', 'DATEDIF', 'start, end, unit', 'The time between two dates in "Y", "M", "D", "MD", "YM" or "YD".', 3, 3, (a) => {
  const from = Math.floor(day(a[0])), to = Math.floor(day(a[1])), x = moment(from), y = moment(to)
  if (from > to) return fail(NUM)
  const months = (y.y - x.y) * 12 + y.m - x.m - (y.d < x.d ? 1 : 0)
  switch (s(a[2]).toUpperCase()) {
    case 'D': return to - from
    case 'M': return months
    case 'Y': return Math.floor(months / 12)
    case 'YM': return months % 12
    case 'MD': return y.d >= x.d ? y.d - x.d : to - (serial(y.y, y.m - 1, 1) + x.d - 1)
    case 'YD': { const k = serial(x.y + ((y.m - x.m) * 40 + y.d - x.d < 0 ? 1 : 0), y.m, y.d); return k - from }
    default: return fail(NUM)
  }
}, true)
const holidays = (v: Result | undefined) => new Set(v === undefined || v === null ? [] : numbers([area(v)]).map(Math.floor))
const works = (x: number, off: Set<number>) => { const w = moment(x).week; return w !== 0 && w !== 6 && !off.has(x) }
def('Date', 'NETWORKDAYS', 'start, end, [holidays]', 'The working days between two dates, both included.', 2, 3, (a) => { let x = Math.floor(day(a[0])), y = Math.floor(day(a[1])), k = 0; const off = holidays(a[2]), sign = x > y ? -1 : 1; if (sign < 0) [x, y] = [y, x]; if (y - x > 200_000) return fail(NUM); for (; x <= y; x++) if (works(x, off)) k++; return k * sign || 0 })
def('Date', 'WORKDAY', 'start, days, [holidays]', 'The date some working days later.', 2, 3, (a) => { let x = Math.floor(day(a[0])), k = whole(a[1]); const off = holidays(a[2]), d = Math.sign(k); if (Math.abs(k) > 100_000) return fail(NUM); while (k) { x += d; if (works(x, off)) k -= d } return isDay(x) ? x : fail(NUM) })

/* Information */

const about = (name: string, text: string, test: (v: Value) => boolean) => def('Information', name, 'value', text, 1, 1, (a) => test(isArea(a[0]) ? one(a[0]) : a[0]), true)
about('ISBLANK', 'TRUE for an empty cell.', (v) => v === null)
about('ISNUMBER', 'TRUE for a number.', (v) => typeof v === 'number')
about('ISTEXT', 'TRUE for text.', (v) => typeof v === 'string')
about('ISNONTEXT', 'TRUE for anything but text.', (v) => typeof v !== 'string')
about('ISLOGICAL', 'TRUE for TRUE and FALSE.', (v) => typeof v === 'boolean')
about('ISERROR', 'TRUE when something went wrong.', isError)
about('ISERR', 'TRUE for any error but #N/A.', (v) => isError(v) && v.code !== '#N/A')
about('ISNA', 'TRUE when nothing was found.', (v) => isError(v) && v.code === '#N/A')
def('Information', 'ISEVEN', 'number', 'TRUE for an even number.', 1, 1, (a) => whole(a[0]) % 2 === 0, true)
def('Information', 'ISODD', 'number', 'TRUE for an odd number.', 1, 1, (a) => whole(a[0]) % 2 !== 0, true)
def('Information', 'NA', '', 'The error #N/A, to mark what is missing.', 0, 0, () => fail(NA))
def('Information', 'N', 'value', 'A number for a value, or 0.', 1, 1, (a) => { const v = good(one(a[0])); return typeof v === 'number' ? v : v === true ? 1 : 0 }, true)

/* Money */

const pay = (rate: number, periods: number, now_: number, later_: number, start: number) => { if (!periods) return fail(NUM); if (!rate) return -(now_ + later_) / periods; const k = (1 + rate) ** periods; return (-rate * (later_ + now_ * k)) / ((1 + rate * start) * (k - 1)) }
def('Money', 'PMT', 'rate, periods, amount, [left_over], [at_start]', 'The payment for a loan each period.', 3, 5, (a) => fine(pay(n(a[0]), n(a[1]), n(a[2]), n(a[3]), n(a[4]) ? 1 : 0)))
def('Money', 'FV', 'rate, periods, payment, [amount], [at_start]', 'What savings are worth later.', 3, 5, (a) => { const r = n(a[0]), p = n(a[1]), q = n(a[2]), v = n(a[3]), k = (1 + r) ** p; return fine(r ? -(v * k + (q * (1 + r * (n(a[4]) ? 1 : 0)) * (k - 1)) / r) : -(v + q * p)) })
def('Money', 'PV', 'rate, periods, payment, [left_over], [at_start]', 'What later payments are worth now.', 3, 5, (a) => { const r = n(a[0]), p = n(a[1]), q = n(a[2]), f = n(a[3]), k = (1 + r) ** p; return fine(r ? -(f + (q * (1 + r * (n(a[4]) ? 1 : 0)) * (k - 1)) / r) / k : -(f + q * p)) })
def('Money', 'NPV', 'rate, value1, [value2, …]', 'What a row of payments is worth now.', 2, 255, (a) => { const r = n(a[0]); return r === -1 ? fail(DIV) : fine(total(numbers(a.slice(1)).map((v, i) => v / (1 + r) ** (i + 1)))) })

export const rowsOf = (text: string): number => { const x = readBox(text); return x ? (x.r2 ?? 0) - (x.r1 ?? 0) + 1 : 0 }
export { fail, now, one }
