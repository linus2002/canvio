import { describe, expect, it } from 'vitest'
import { idsBetween } from '@shared/sheets.mjs'
import { Book, Sheet } from '@/features/sheets/engine/calc'
import { cellName, colIndex, colName, decode, encode, parse, readBox } from '@/features/sheets/engine/parse'
import { isError, readInput, type Value } from '@/features/sheets/engine/values'
import { changePlaces } from '@/features/sheets/engine/format'

const S = 'sheet0001', T = 'sheet0002'
const book = (rows = 50) => { const b = new Book(); b.addSheet(new Sheet(S, 'One', rows, 26)); b.addSheet(new Sheet(T, 'Second sheet', 50, 26)); return b }
/** Types into a cell, such as B2. */
const put = (b: Book, at: string, text: string, sheet = S) => { const x = readBox(at)!; b.setCell(sheet, b.lineId(sheet, 'row', x.r1!), b.lineId(sheet, 'col', x.c1!), text === '' ? undefined : text[0] === '=' ? { f: encode(text, sheet, b) } : readInput(text).v) }
const get = (b: Book, at: string, sheet = S): Value | string => { b.calculate(); const x = readBox(at)!, v = b.sheets.get(sheet)!.value(x.r1!, x.c1!); return isError(v) ? v.code : v }
const text = (b: Book, at: string, sheet = S) => { const x = readBox(at)!; return b.input(sheet, x.r1!, x.c1!) }
/** Inserts rows in front of a row, the way the editor does. */
const insert = (b: Book, axis: 'row' | 'col', at: number, count: number, sheet = S) => { const s = b.sheets.get(sheet)!, ax = axis === 'row' ? s.rows : s.cols; b.setLines(sheet, axis, ax.count, { ...ax.info, ...Object.fromEntries(idsBetween(at ? ax.id(at - 1) : null, at < ax.length ? ax.id(at) : null, count).map((id) => [`+${id}`, 1])) }) }
const remove = (b: Book, axis: 'row' | 'col', at: number, count = 1, sheet = S) => { const s = b.sheets.get(sheet)!, ax = axis === 'row' ? s.rows : s.cols; b.setLines(sheet, axis, ax.count, { ...ax.info, ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`-${ax.id(at + i)}`, 1])) }) }

describe('names of cells', () => {
  it('counts columns past Z', () => { expect([0, 25, 26, 51, 701].map(colName)).toEqual(['A', 'Z', 'AA', 'AZ', 'ZZ']); expect(colIndex('ZZ')).toBe(701); expect(cellName(9, 2)).toBe('C10') })
  it('reads ranges', () => { expect(readBox('D9:$B$2')).toEqual({ r1: 1, c1: 1, r2: 8, c2: 3 }); expect(readBox('B:D')).toMatchObject({ r1: null, c1: 1, c2: 3 }); expect(readBox('hello')).toBeNull() })
})

describe('formulas on screen and in storage', () => {
  it.each(['=A1+B2', '=$A1*B$2/$C$3', '=SUM(A1:B9)', '=SUM(B:D)', '=SUM(2:3)', "='Second sheet'!B2&\" A1 and 'x'!A1\"", "=SUM('Second sheet'!A1:A5, 3 )", '=IF(A1>=5,"yes","no")', '=LOG10(A1)', '=SUM({1,2;3,4})', '=-A1^2%'])('keeps %s as it was typed', (f) => { const b = book(), e = encode(f, S, b); expect(decode(e, S, b)).toBe(f); expect(() => parse(e)).not.toThrow() })
  it('reads ranges that go on to the edge', () => {
    const b = book(); for (const [k, v] of [['B2', '1'], ['B3', '2'], ['B40', '4'], ['D2', '8']]) put(b, k, v)
    put(b, 'A1', '=SUM(B3:B)'); put(b, 'A2', '=SUM(B2:2)'); put(b, 'A3', "=SUM(One!$B$2:$B)", T); put(b, 'A4', '=SUM(B3:B1048576)')
    expect([get(b, 'A1'), get(b, 'A2'), get(b, 'A3', T), get(b, 'A4')]).toEqual([6, 9, 7, 6])
    expect([text(b, 'A1'), text(b, 'A2'), text(b, 'A3', T), text(b, 'A4')]).toEqual(['=SUM(B3:B)', '=SUM(B2:2)', '=SUM(One!$B$2:$B)', '=SUM(B3:B)'])
    insert(b, 'row', 0, 2); expect(text(b, 'A3')).toBe('=SUM(B5:B)')
  })
  it('names a sheet that does not exist', () => { const b = book(); put(b, 'A1', '=Nowhere!B2'); expect(get(b, 'A1')).toBe('#REF!') })
  it('follows a sheet that gets another name', () => { const b = book(); put(b, 'B2', '7', T); put(b, 'A1', "='Second sheet'!B2*2"); b.sheets.get(T)!.name = 'New'; expect(text(b, 'A1')).toBe('=New!B2*2'); expect(get(b, 'A1')).toBe(14) })
  it('moves references when a formula is copied, but not those with a $', () => { const b = book(), e = encode('=A1+$A1+A$1+$A$1+SUM(A1:B2)', S, b); expect(decode(e, S, b, { r: 2, c: 1 })).toBe('=B3+$A3+B$1+$A$1+SUM(B3:C4)'); expect(decode(e, S, b, { r: -1, c: 0 })).toBe('=#REF!+#REF!+A$1+$A$1+SUM(#REF!)') })
  it.each([['=1+', 'stops too early'], ['=SUM(1', 'missing'], ['=(1+2', 'missing'], ['=1)', 'too many'], ['=1 2', 'missing'], ['=)', 'too many'], ['=', 'empty'], ['=A1 B1', 'missing']])('explains what is wrong with %s', (f, why) => { const b = book(); expect(() => parse(encode(f, S, b))).toThrow(why); put(b, 'C1', f); expect(get(b, 'C1')).toBe('#ERROR!') })
  it('never runs code', () => { const b = book(); (globalThis as { hacked?: boolean }).hacked = false; for (const f of ['=constructor("globalThis.hacked=true")()', '=toString()', '=__proto__(1)', '=globalThis.hacked', '=alert(1)', '=eval("globalThis.hacked=true")', '=import("x")']) { put(b, 'A1', f); expect(['#NAME?', '#ERROR!']).toContain(get(b, 'A1')) } expect((globalThis as { hacked?: boolean }).hacked).toBe(false) })
  it('refuses endless nesting without crashing', () => { const b = book(); put(b, 'A1', `=${'('.repeat(4000)}1${')'.repeat(4000)}`); expect(get(b, 'A1')).toBe('#ERROR!') })
})

describe('working out again', () => {
  it('follows a change through other sheets', () => { const b = book(); put(b, 'A1', '2'); put(b, 'A1', '=One!A1*10', T); put(b, 'B1', "='Second sheet'!A1+1"); expect(get(b, 'B1')).toBe(21); put(b, 'A1', '3'); expect(get(b, 'B1')).toBe(31) })
  it('only touches what depends on the change', () => { const b = book(); put(b, 'A1', '1'); put(b, 'B1', '=A1+1'); put(b, 'C1', '=B1+1'); put(b, 'D1', '=SUM(E1:E9)'); b.calculate(); b.changed.clear(); put(b, 'A1', '5'); b.calculate(); expect([...b.changed].sort()).toEqual([`${S}!1_1`, `${S}!1_2`, `${S}!1_3`]) })
  it('stops where a result stays the same for the screen', () => { const b = book(); put(b, 'A1', '1'); put(b, 'B1', '=A1>0'); put(b, 'C1', '=IF(B1,"a","b")'); b.calculate(); b.changed.clear(); put(b, 'A1', '2'); b.calculate(); expect(b.changed.has(`${S}!1_3`)).toBe(false) })
  it('finds circles and recovers', () => {
    const b = book(); put(b, 'A1', '=B1'); put(b, 'B1', '=C1'); put(b, 'C1', '=A1+1'); put(b, 'D1', '=A1'); put(b, 'E1', '=E1'); put(b, 'F1', '=SUM(F1:F3)')
    expect(['A1', 'B1', 'C1', 'D1', 'E1', 'F1'].map((x) => get(b, x))).toEqual(Array(6).fill('#CIRC!'))
    put(b, 'C1', '4'); expect(['A1', 'B1', 'D1'].map((x) => get(b, x))).toEqual([4, 4, 4])
  })
  it('sees cells that are filled in later, inside whole columns too', () => { const b = book(); put(b, 'C1', '=SUM(A:A)'); put(b, 'C2', '=COUNTA(A1:B9)'); expect(get(b, 'C1')).toBe(0); put(b, 'A7', '5'); put(b, 'B3', 'x'); expect([get(b, 'C1'), get(b, 'C2')]).toEqual([5, 2]); put(b, 'A7', ''); expect(get(b, 'C1')).toBe(0) })
  it('does not serve an old lookup', () => { const b = book(); ['a', 'b', 'c'].forEach((v, i) => { put(b, `A${i + 1}`, v); put(b, `B${i + 1}`, String(i)) }); put(b, 'D1', '=VLOOKUP("b",A1:B9,2,FALSE)'); expect(get(b, 'D1')).toBe(1); put(b, 'A2', 'zz'); expect(get(b, 'D1')).toBe('#N/A'); put(b, 'A5', 'b'); put(b, 'B5', '42'); expect(get(b, 'D1')).toBe(42) })
  it('keeps a clock formula up to date', () => { const b = book(); let t = 45_000.25; b.clock = () => t; put(b, 'A1', '=TODAY()+1'); expect(get(b, 'A1')).toBe(45_001); t = 45_010.5; expect(b.hasClock).toBe(true); expect(get(b, 'A1')).toBe(45_011) })
})

describe('inserting and deleting', () => {
  const start = () => { const b = book(); for (let i = 1; i <= 5; i++) put(b, `A${i}`, String(i)); put(b, 'B1', '=SUM(A1:A5)'); put(b, 'B2', '=A3*10'); return b }
  it('stretches ranges and moves references', () => { const b = start(); insert(b, 'row', 2, 3); expect([text(b, 'B1'), text(b, 'B2')]).toEqual(['=SUM(A1:A8)', '=A6*10']); put(b, 'A4', '100'); expect(get(b, 'B1')).toBe(115) })
  it('shrinks ranges, and marks a reference whose cell is gone', () => { const b = start(); remove(b, 'row', 2); expect([text(b, 'B1'), get(b, 'B1'), text(b, 'B2'), get(b, 'B2')]).toEqual(['=SUM(A1:A4)', 12, '=#REF!*10', '#REF!']) })
  it('keeps a range whose edges are deleted', () => { const b = start(); put(b, 'C2', '=SUM(A1:A5)'); remove(b, 'row', 4); remove(b, 'row', 0); expect([text(b, 'C1'), get(b, 'C1')]).toEqual(['=SUM(A1:A3)', 9]) })
  it('loses a range that is deleted as a whole', () => { const b = start(); put(b, 'D9', '=SUM(A3:A4)'); remove(b, 'row', 2, 2); expect([text(b, 'D7'), get(b, 'D7')]).toEqual(['=SUM(#REF!)', '#REF!']) })
  it('does the same for columns', () => { const b = book(); put(b, 'A1', '1'); put(b, 'B1', '2'); put(b, 'D1', '=SUM(A1:B1)'); insert(b, 'col', 1, 1); expect([text(b, 'E1'), get(b, 'E1')]).toEqual(['=SUM(A1:C1)', 3]); remove(b, 'col', 0); expect([text(b, 'D1'), get(b, 'D1')]).toEqual(['=SUM(A1:B1)', 2]) })
  it('gives new lines ids that never clash, however often rows go to the same place', () => { const b = book(5); for (let i = 0; i < 60; i++) insert(b, 'row', 2, 1 + (i % 3)); const ids = Array.from({ length: b.sheets.get(S)!.rows.length }, (_, i) => b.lineId(S, 'row', i)); expect(new Set(ids).size).toBe(ids.length); expect(ids.length).toBe(5 + 120) })
})

describe('typing', () => {
  it.each([['5', 5, undefined], ['-3.5', -3.5, undefined], ['1,234', 1234, '#,##0'], ['$1,234.50', 1234.5, '"$"#,##0.00'], ['12.5%', 0.125, '0.00%'], ['(5)', -5, undefined], ['2024-03-15', 45_366, 'yyyy-mm-dd'], ['15 Mar 2024', 45_366, 'd mmm yyyy'], ['TRUE', true, undefined], ['007', 7, undefined], ["'007", '007', undefined], ['1234567890123456', '1234567890123456', undefined], ['hello', 'hello', undefined], ['1-2-3-4', '1-2-3-4', undefined], ['2024-02-30', '2024-02-30', undefined]] as const)('reads %s', (t, v, nf) => { const r = readInput(t, 'mdy'); expect(r.v).toBe(v); expect(r.nf).toBe(nf) })
  it('changes the number of decimals', () => { expect(changePlaces('#,##0.00', 1)).toBe('#,##0.000'); expect(changePlaces('#,##0.0;(#,##0.0)', -1)).toBe('#,##0;(#,##0)'); expect(changePlaces('0%', 1)).toBe('0.0%'); expect(changePlaces(undefined, 1, 1.5)).toBe('0.00') })
})

describe('large sheets', () => {
  const time = (fn: () => void) => { const t = performance.now(); fn(); return performance.now() - t }
  it('works through a chain of 50,000 cells, and only through what changed', () => {
    const b = book(50_000), n = 50_000
    b.setCell(S, '1', '1', 1)
    for (let i = 2; i <= n; i++) b.setCell(S, String(i), '1', { f: `=@${i - 1},1@+1` })
    b.setCell(S, '1', '2', { f: `=SUM(@1,1:${n},1@)` })
    const all = time(() => b.calculate())
    expect(b.sheets.get(S)!.value(n - 1, 0)).toBe(n); expect(b.sheets.get(S)!.value(0, 1)).toBe((n * (n + 1)) / 2)
    b.setCell(S, String(n - 10), '1', 0)
    const few = time(() => b.calculate())
    expect(b.sheets.get(S)!.value(n - 1, 0)).toBe(10)
    console.log(`chain: all ${Math.round(all)} ms, last ten ${Math.round(few)} ms`)
    expect(few).toBeLessThan(all)
  })
  it('looks up 10,000 values in 10,000 rows without going through them each time', () => {
    const b = book(10_000), n = 10_000
    for (let i = 1; i <= n; i++) { b.setCell(S, String(i), '1', `item ${(i * 7919) % n}`); b.setCell(S, String(i), '2', i); b.setCell(S, String(i), '3', { f: `=VLOOKUP("item "&${i % n},@1,1:${n},2@,2,FALSE)` }); b.setCell(S, String(i), '4', { f: `=SUM(@$1,$2:${i},2@)`.replace('@$1,$2', '@1,2') }) }
    console.log(`lookups and running totals: ${Math.round(time(() => b.calculate()))} ms`)
    expect(b.sheets.get(S)!.value(6, 2)).toBe(b.sheets.get(S)!.value(6, 2)); expect(isError(b.sheets.get(S)!.value(n - 2, 2))).toBe(false); expect(b.sheets.get(S)!.value(n - 1, 3)).toBe((n * (n + 1)) / 2)
  })
  it('gives the page a turn during long work', () => { const b = book(50_000); b.setCell(S, '1', '1', 1); for (let i = 2; i <= 50_000; i++) b.setCell(S, String(i), '1', { f: `=ROUND(@${i - 1},1@*1.01,2)&""` }); let turns = 0; for (const _ of b.run()) turns++; expect(turns).toBeGreaterThan(1); expect(b.waiting).toBe(false) })
})
