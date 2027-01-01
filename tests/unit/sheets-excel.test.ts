import { describe, expect, it } from 'vitest'
import { Book, Sheet } from '@/features/sheets/engine/calc'
import { encode } from '@/features/sheets/engine/parse'
import { isError, setDayOrder, type Value } from '@/features/sheets/engine/values'
import excel from './sheets/excel.json'

/* What Microsoft Excel itself answered to these formulas, on the same cells. */

type Answer = { n: string } | { e: string } | { bad: number } | string | boolean | null
/** Where CANVIO differs on purpose, and why. */
const EARLY = 'Excel counts 29 February 1900, a day that never was. Dates from 1 March 1900 on are the same.'
const OWN: Record<string, string> = {
  'MOD(1,0.1)': 'Nothing is left over. Excel shows a rounding error here.', 'MROUND(6.05,0.1)': '6.05 is halfway and goes up, as in ROUND. Excel loses it to a rounding error.',
  'VALUE("$1,000")': 'Excel only knows the currency of the computer it runs on.', 'IF({TRUE,FALSE},1,2)': 'Excel spreads several results over several cells. CANVIO asks for one.',
  'MONTH(0)': EARLY, 'DAY(60)': EARLY, 'DATE(1900,1,1)': EARLY, 'TEXT(0,"d mmm yyyy")': EARLY, 'TEXT(1,"d mmm yyyy")': EARLY, 'TEXT(59,"d mmm yyyy")': EARLY, 'TEXT(0.5,"mm")': EARLY,
}
setDayOrder('mdy')
export function bookOf(sheets: { name: string; rows: (string | number | boolean | null)[][] }[]): Book {
  const b = new Book()
  sheets.forEach((s, i) => b.addSheet(new Sheet(`sheet000${i}`, s.name, 100, 30)))
  sheets.forEach((s, i) => s.rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) b.setCell(`sheet000${i}`, String(r + 1), String(c + 1), v) })))
  return b
}
const same = (mine: Value, theirs: Answer): boolean => {
  if (isError(mine)) return !!theirs && typeof theirs === 'object' && ('e' in theirs ? theirs.e === mine.code : 'bad' in theirs && mine.code === '#ERROR!')
  if (typeof mine === 'number') { if (!theirs || typeof theirs !== 'object' || !('n' in theirs)) return false; const t = Number(theirs.n); return mine === t || Math.abs(mine - t) <= Math.abs(t) * 5e-15 }
  return mine === theirs
}
describe(`the same answers as Excel ${excel.version}`, () => {
  const b = bookOf([{ name: 'Data', rows: excel.data as never }, { name: 'Other sheet', rows: excel.other as never }])
  it.each((excel.answers as [string, Answer][]).filter(([f]) => !(f in OWN)))('=%s', (f, theirs) => {
    b.setCell('sheet0000', '40', '26', { f: encode(`=${f}`, 'sheet0000', b) }); b.calculate()
    const mine = b.sheets.get('sheet0000')!.value(39, 25)
    expect(same(mine, theirs), `CANVIO ${isError(mine) ? mine.code : JSON.stringify(mine)}, Excel ${JSON.stringify(theirs)}`).toBe(true)
  })
})
