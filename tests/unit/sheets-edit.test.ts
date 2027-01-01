import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { cleanSheet, readSheets, seedSheets } from '@shared/sheets.mjs'
import * as C from '@/features/sheets/commands'
import { Model, type SheetView } from '@/features/sheets/model'
import { readBox, type Box } from '@/features/sheets/engine/parse'
import { isError } from '@/features/sheets/engine/values'
import type { SheetDoc } from '@/types'

const S = 'sheet0001'
const box = (t: string): Box => { const b = readBox(t)!; return { r1: b.r1 ?? 0, c1: b.c1 ?? 0, r2: b.r2 ?? 99, c2: b.c2 ?? 9 } }
const open = () => { const doc = seedSheets({ title: 'Test', width: 10, height: 10, sheets: [cleanSheet({ id: S, name: 'One', rows: 100, cols: 10 }) as SheetDoc] }), m = new Model(doc); return { doc, m, v: m.views.get(S)! } }
const type = (v: SheetView, at: string, text: string) => { const b = box(at); C.type(v, [b], text, { r: b.r1, c: b.c1 }) }
const grid = (v: SheetView, at: string, rows: (string | number)[][]) => { const b = box(at); C.paste(v, b, C.clipOf(v, rows.map((r) => r.map(String)), { r: b.r1, c: b.c1 })) }
const see = (v: SheetView, at: string) => { const b = box(at); return Array.from({ length: b.r2 - b.r1 + 1 }, (_, i) => Array.from({ length: b.c2 - b.c1 + 1 }, (_x, j) => { const x = v.value(b.r1 + i, b.c1 + j); return isError(x) ? x.code : x })) }
const said = (v: SheetView, at: string) => { const b = box(at); return v.text(b.r1, b.c1) }
const formula = (v: SheetView, at: string) => { const b = box(at); return v.model.book.input(v.id, b.r1, b.c1) }
const undoOf = (doc: Y.Doc) => new Y.UndoManager([doc.getMap('sheets'), doc.getMap('meta')], { trackedOrigins: new Set(['local']), captureTimeout: 0 })
/** Everything worked out from scratch has to equal what was kept up to date. */
const honest = (m: Model) => {
  const fresh = new Model(m.doc)
  for (const v of m.views.values()) { const w = fresh.views.get(v.id)!; expect([v.rowCount, v.colCount, v.name]).toEqual([w.rowCount, w.colCount, w.name]); for (let r = 0; r < Math.min(40, v.rowCount); r++) for (let c = 0; c < v.colCount; c++) { expect(v.value(r, c), `${r},${c}`).toEqual(w.value(r, c)); expect(v.styleAt(r, c)).toEqual(w.styleAt(r, c)) } }
  fresh.destroy()
}
afterEach(() => { C.desk.readOnly = false; C.desk.owner = true; C.desk.me = undefined })

describe('typing', () => {
  it('reads numbers, percent, dates and text', () => { const { v } = open(); type(v, 'A1', '1,234.5'); type(v, 'A2', '15%'); type(v, 'A3', '2024-02-29'); type(v, 'A4', 'Hello'); type(v, 'A5', 'true'); expect(see(v, 'A1:A5').flat()).toEqual([1234.5, 0.15, 45351, 'Hello', true]); expect(said(v, 'A2')).toBe('15%'); expect(said(v, 'A3')).toContain('2024') })
  it('closes brackets and gives results the format of what they are made from', () => { const { v } = open(); type(v, 'A1', '15%'); type(v, 'A2', '25%'); type(v, 'A3', '=SUM(A1:A2'); expect(formula(v, 'A3')).toBe('=SUM(A1:A2)'); expect(said(v, 'A3')).toBe('40%') })
  it('subtracts dates to a number of days', () => { const { v } = open(); type(v, 'A1', '2024-03-01'); type(v, 'A2', '2024-02-01'); type(v, 'A3', '=A1-A2'); expect(said(v, 'A3')).toBe('29') })
  it('keeps text in text cells', () => { const { v } = open(); C.style(v, [box('A1')], { nf: '@' }); type(v, 'A1', '007'); expect(see(v, 'A1')).toEqual([['007']]) })
  it('fills a selection, with formulas that follow along', () => { const { v } = open(); grid(v, 'A1', [[1], [2], [3]]); C.type(v, [box('B1:B3')], '=A1*10', { r: 0, c: 1 }); expect(see(v, 'B1:B3').flat()).toEqual([10, 20, 30]) })
})

describe('rows and columns', () => {
  it('keeps formulas right when rows come and go', () => { const { v, m } = open(); grid(v, 'A1', [[1], [2], [3], ['=SUM(A1:A3)']]); C.insertLines(v, 'row', 1, 2); type(v, 'A2', '10'); expect(formula(v, 'A6')).toBe('=SUM(A1:A5)'); expect(see(v, 'A6')).toEqual([[16]]); C.deleteLines(v, 'row', [0, 1]); expect(formula(v, 'A4')).toBe('=SUM(A1:A3)'); expect(see(v, 'A4')).toEqual([[5]]); honest(m) })
  it('copies the look of the line before', () => { const { v } = open(); C.style(v, [box('B2')], { bold: true }); C.insertLines(v, 'row', 2, 1); expect(v.styleAt(2, 1).bold).toBe(true) })
  it('hides, shows and sizes', () => { const { v } = open(); C.hideLines(v, 'row', [2, 3]); expect([v.rows.size(2), v.rows.size(4)]).toEqual([0, 24]); C.hideLines(v, 'row', [2, 3], false); expect(v.rows.size(2)).toBe(24); C.sizeLines(v, 'col', [1], 250); expect(v.cols.size(1)).toBe(250) })
  it('never hides or deletes everything', () => { const { v } = open(); expect(() => C.hideLines(v, 'col', [...Array(10).keys()])).toThrow('visible'); expect(() => C.deleteLines(v, 'col', [...Array(10).keys()])).toThrow('at least one') })
  it('takes frozen rows along', () => { const { v } = open(); C.freeze(v, 2, 1); C.deleteLines(v, 'row', [0]); expect([v.freezeRows, v.freezeCols]).toEqual([1, 1]) })
  it('refuses more than there can be', () => { const { v } = open(); expect(() => C.addLines(v, 'row', 200_000)).toThrow('100,000') })
})

describe('formats', () => {
  it('lets a cell overrule its column', () => { const { v, m } = open(); C.style(v, [box('B:B')], { bold: true, fill: '#FFEEAA' }); C.style(v, [box('B2')], { bold: undefined }); expect([v.styleAt(0, 1).bold, !!v.styleAt(1, 1).bold, v.styleAt(1, 1).fill]).toEqual([true, false, '#FFEEAA']); honest(m) })
  it('formats a column over cells and rows that had their own', () => { const { v } = open(); C.style(v, [box('B2')], { color: '#111111' }); C.style(v, [{ r1: 4, r2: 4, c1: 0, c2: 9 }], { color: '#222222' }); C.style(v, [box('B:B')], { color: '#333333' }); expect([v.styleAt(1, 1).color, v.styleAt(4, 1).color, v.styleAt(4, 2).color, v.styleAt(9, 1).color]).toEqual(['#333333', '#333333', '#222222', '#333333']) })
  it('draws borders around and inside', () => { const { v } = open(), line = { kind: 'thin' as const, color: '#000000' }; C.borders(v, [box('A1:B2')], 'outer', line); expect([v.styleAt(0, 0).top, v.styleAt(0, 0).right, v.styleAt(1, 1).bottom]).toEqual([line, undefined, line]); C.borders(v, [box('A1:B2')], 'none', line); expect(v.styles.size).toBe(0) })
  it('changes decimals', () => { const { v } = open(); type(v, 'A1', '3.14159'); C.style(v, [box('A1')], { nf: '0.00' }); C.places(v, [box('A1')], 1); expect(said(v, 'A1')).toBe('3.142') })
  it('merges and unmerges', () => { const { v, m } = open(); grid(v, 'A1', [['', 'x'], ['y', 'z']]); expect(C.lostByMerge(v, box('A1:B2'))).toBe(2); C.merge(v, box('A1:B2')); expect(see(v, 'A1:B2')).toEqual([['x', null], [null, null]]); expect(v.mergeAt(1, 1)).toEqual(box('A1:B2')); expect(v.whole(box('B2:C3'))).toEqual(box('A1:C3')); C.insertLines(v, 'row', 1, 1); expect(v.mergeAt(2, 1)).toEqual(box('A1:B3')); C.unmerge(v, [box('A1')]); expect(v.mergeAt(0, 0)).toBeUndefined(); honest(m) })
  it('clears content, formats or both', () => { const { v } = open(); type(v, 'A1', '5'); C.style(v, [box('A1')], { bold: true }); C.clear(v, [box('A1:C3')]); expect([v.value(0, 0), v.styleAt(0, 0).bold]).toEqual([null, true]); type(v, 'A1', '5'); C.clear(v, [box('A1')], 'format'); expect([v.value(0, 0), v.styleAt(0, 0).bold]).toEqual([5, undefined]) })
})

describe('sorting and filtering', () => {
  const people = (v: SheetView) => grid(v, 'A1', [['Name', 'Age', 'Next'], ['Bo', 30, '=B2+1'], ['Al', 25, '=B3+1'], ['Cy', '', '=B4+1'], ['Di', 25, '=B5+1']])
  it('sorts by several columns, with formulas and empty cells right', () => { const { v, m } = open(); people(v); expect(C.hasHeader(v, box('A1:C5'))).toBe(true); C.sort(v, box('A1:C5'), [{ c: 1, desc: false }, { c: 0, desc: true }], true); expect(see(v, 'A1:C5')).toEqual([['Name', 'Age', 'Next'], ['Di', 25, 26], ['Al', 25, 26], ['Bo', 30, 31], ['Cy', null, 1]]); C.sort(v, box('A1:C5'), [{ c: 1, desc: true }], true); expect(see(v, 'A2:A5').flat()).toEqual(['Bo', 'Di', 'Al', 'Cy']); honest(m) })
  it('moves formats along with the rows', () => { const { v } = open(); people(v); C.style(v, [box('A2')], { fill: '#FF0000' }); C.sort(v, box('A1:C5'), [{ c: 0, desc: false }], true); expect([v.styleAt(1, 0).fill, v.styleAt(2, 0).fill]).toEqual([undefined, '#FF0000']) })
  it('filters by value and by two conditions', () => { const { v } = open(); people(v); C.setFilter(v, box('A1:C5')); C.setFilterRule(v, 1, { values: ['25'] }); expect([1, 2, 3, 4].map((r) => v.rowHidden(r))).toEqual([true, false, true, false]); C.setFilterRule(v, 1, { test: 'gt', a: '26', join: 'or', test2: 'empty' }); expect([1, 2, 3, 4].map((r) => v.rowHidden(r))).toEqual([false, true, false, true]); C.setFilter(v, null); expect(v.rowHidden(2)).toBe(false) })
  it('leaves rows a filter hides out of a copy', () => { const { v } = open(); people(v); C.setFilter(v, box('A1:C5')); C.setFilterRule(v, 1, { values: ['25'] }); C.paste(v, box('E1'), C.copy(v, box('A1:B5'))); C.setFilter(v, null); expect(see(v, 'E1:F4')).toEqual([['Name', 'Age'], ['Al', 25], ['Di', 25], [null, null]]) })
  it('finds the table around a cell', () => { const { v } = open(); people(v); type(v, 'F9', 'far'); expect(C.tableAround(v, 2, 1)).toEqual(box('A1:C5')) })
})

describe('copy, cut, paste and fill', () => {
  it('copies formulas relative and repeats into a larger selection', () => { const { v } = open(); grid(v, 'A1', [[1, 2, '=A1+$B$1']]); C.paste(v, box('C2:C4'), C.copy(v, box('C1'))); expect(formula(v, 'C3')).toBe('=A3+$B$1'); expect(see(v, 'C2:C4').flat()).toEqual([2, 2, 2]) })
  it('pastes values, formats or turned', () => { const { v } = open(); grid(v, 'A1', [[1, 2], [3, '=A1+B1']]); C.style(v, [box('A1')], { bold: true }); const clip = C.copy(v, box('A1:B2')); C.paste(v, box('D1'), clip, 'values'); expect([see(v, 'D1:E2'), formula(v, 'E2'), v.styleAt(0, 3).bold]).toEqual([[[1, 2], [3, 3]], '3', undefined]); C.paste(v, box('D5'), clip, 'formats'); expect([v.value(4, 3), v.styleAt(4, 3).bold]).toEqual([null, true]); C.paste(v, box('G1'), C.copy(v, box('A1:B1')), 'turned'); expect(see(v, 'G1:G2').flat()).toEqual([1, 2]) })
  it('moves cells and the formulas that point at them', () => { const { v, m } = open(); grid(v, 'A1', [[5, '=A1*2', '=SUM(A1:B1)']]); const clip = C.copy(v, box('A1:B1')); clip.cut = { sheet: S, box: box('A1:B1'), model: m }; C.paste(v, box('A5'), clip); expect([formula(v, 'B5'), formula(v, 'C1'), see(v, 'A1:C1')]).toEqual(['=A5*2', '=SUM(A5:B5)', [[null, null, 15]]]); honest(m) })
  it('moves cells to another sheet', () => { const { v, m } = open(); grid(v, 'A1', [[5, 7, '=A1+B1', '=C1']]); const other = m.views.get(C.newSheet(m))!; const clip = C.copy(v, box('C1')); clip.cut = { sheet: S, box: box('C1'), model: m }; C.paste(other, box('A1'), clip); expect([formula(other, 'A1'), formula(v, 'D1'), see(v, 'D1')]).toEqual(['=One!A1+One!B1', "='Sheet 2'!A1", [[12]]]); honest(m) })
  it('continues numbers, dates, days and names with a number', () => { const { v } = open(); grid(v, 'A1', [[1, '2024-01-31', 'Mon', 'Item 8', '=A1*2', 'x'], [3]]); C.fill(v, box('A1:A2'), box('A1:A5')); C.fill(v, box('B1:F1'), box('B1:F3')); expect(see(v, 'A1:A5').flat()).toEqual([1, 3, 5, 7, 9]); expect(see(v, 'B3:F3')).toEqual([[45324, 'Wed', 'Item 10', 10, 'x']]) })
  it('pastes text from elsewhere as if it was typed', () => { const { v } = open(); grid(v, 'A1', [['5%', '=1+1', '007', '1/2']]); expect(see(v, 'A1:B1')).toEqual([[0.05, 2]]); expect(said(v, 'A1')).toBe('5%') })
})

describe('data tools', () => {
  it('finds and replaces', () => { const { v, m } = open(); grid(v, 'A1', [['cat', 'Cat food'], ['=UPPER(A1)', 'dog']]); const o = { text: 'cat', match: false, whole: false, formulas: false }, hits = C.find(m, o); expect(hits.map((h) => [h.r, h.c])).toEqual([[0, 0], [0, 1], [1, 0]]); expect(C.replace(m, hits, o, 'pig')).toBe(2); expect(see(v, 'A1:B2')).toEqual([['pig', 'pig food'], ['PIG', 'dog']]); expect(C.find(m, { ...o, text: 'pig', whole: true, match: true })).toHaveLength(1) })
  it('removes repeated rows within the range only', () => { const { v } = open(); grid(v, 'A1', [['N', 'V', 'out'], ['a', 1, 'p'], ['A ', 1, 'q'], ['b', 2, 'r']]); expect(C.duplicates(v, box('A1:B4'), [0, 1], true)).toEqual([2]); expect(C.removeDuplicates(v, box('A1:B4'), [0, 1], true)).toBe(1); expect(see(v, 'A1:C4')).toEqual([['N', 'V', 'out'], ['a', 1, 'p'], ['b', 2, 'q'], [null, null, 'r']]) })
  it('cleans text up', () => { const { v } = open(); C.style(v, [box('A1:A3')], { nf: '@' }); grid(v, 'A1', [['  a   b '], ['12.5'], ['joe SMITH']]); expect(C.cleanup(v, [box('A1:A3')], 'trim')).toBe(1); expect(C.cleanup(v, [box('A2')], 'numbers')).toBe(1); C.cleanup(v, [box('A3')], 'proper'); expect(see(v, 'A1:A3').flat()).toEqual(['a b', 12.5, 'Joe Smith']) })
  it('takes out empty rows', () => { const { v } = open(); grid(v, 'A1', [['a'], [''], ['b']]); expect(C.cleanup(v, [box('A1:A3')], 'blank-rows')).toBe(1); expect(see(v, 'A1:A2').flat()).toEqual(['a', 'b']) })
  it('splits text over columns', () => { const { v } = open(); grid(v, 'A1', [['a, 5, 10%']]); C.splitText(v, box('A1'), ','); expect(see(v, 'A1:C1')).toEqual([['a', 5, 0.1]]) })
  it('checks what goes in a cell', () => { const { v } = open(); C.setCheck(v, box('A1:A9'), { kind: 'list', options: ['Yes', 'No'], action: 'stop' }); type(v, 'A1', 'yes'); expect(() => type(v, 'A2', 'maybe')).toThrow('list'); expect(() => grid(v, 'A2', [['maybe']])).toThrow('A2'); C.setCheck(v, box('A3'), { kind: 'whole', test: 'between', a: '1', b: '5', action: 'stop' }); type(v, 'A3', '4'); expect(() => type(v, 'A3', '6')).toThrow('between 1 and 5'); expect(() => type(v, 'A3', '1.5')).toThrow('whole'); expect(v.placed(v.checks)).toHaveLength(3); type(v, 'A9', 'No') })
  it('takes the choices from cells', () => { const { v } = open(); grid(v, 'E1', [['Red'], ['Blue'], ['Red']]); C.setCheck(v, box('A1'), { kind: 'list', source: v.ref(box('E1:E3')), action: 'stop' }); expect(v.optionsOf(v.checkAt(0, 0)!)).toEqual(['Red', 'Blue']) })
  it('colours cells by rules, also those with a formula', () => { const { v, m } = open(); grid(v, 'A1', [[1, 5], [9, 5], [3, 1]]); C.saveRule(v, null, { range: v.ref(box('A1:A3')), kind: 'test', test: 'formula', a: '=A1>$B1', style: { fill: '#00FF00' } }); C.saveRule(v, null, { range: v.ref(box('A1:A3')), kind: 'scale', colors: ['#000000', '#FFFFFF'] }); expect([0, 1, 2].map((r) => m.lookAt(v, r, 0)?.style?.fill)).toEqual([undefined, '#00FF00', '#00FF00']); expect(m.lookAt(v, 0, 0)?.fill).toBe('#000000'); type(v, 'A1', '50'); expect(m.lookAt(v, 0, 0)?.style?.fill).toBe('#00FF00') })
  it('keeps others out of protected cells', () => { const { v } = open(); grid(v, 'A1', [[1], [5]]); C.saveLock(v, null, { range: v.ref(box('A1:A5')), name: 'Totals', people: ['friend'], by: 'boss' }); C.desk.owner = false; C.desk.me = 'other'; for (const f of [() => type(v, 'A1', '2'), () => C.clear(v, [box('A1:B1')]), () => C.deleteLines(v, 'row', [0]), () => C.sort(v, box('A1:A5'), [{ c: 0, desc: false }], false), () => C.style(v, [box('A1')], { bold: true })]) expect(f).toThrow('Totals'); type(v, 'B1', '3'); C.desk.me = 'friend'; type(v, 'A1', '2'); C.desk.readOnly = true; expect(() => type(v, 'A1', '2')).toThrow('not change') })
  it('adds up a selection', () => { const { v } = open(); grid(v, 'A1', [[0.1], [0.2], ['x']]); expect(C.tally(v, [box('A1:A3'), box('A1')])).toMatchObject({ count: 3, numbers: 2, sum: 0.3, min: 0.1, max: 0.2 }); expect(C.sumFor(v, 2, 0)).toBe('=SUM(A1:A2)') })
})

describe('sheets', () => {
  it('adds, copies, renames, moves and deletes', () => {
    const { v, m } = open(); grid(v, 'A1', [[2, '=A1*2', '=One!A1']]); const b = C.newSheet(m), c = C.copySheet(m, S)
    expect(m.order.map((id) => m.views.get(id)!.name)).toEqual(['One', 'One copy', 'Sheet 2'])
    type(m.views.get(c)!, 'A1', '10'); expect([see(m.views.get(c)!, 'B1:C1'), see(v, 'B1')]).toEqual([[[20, 10]], [[4]]])
    C.moveSheet(m, b, 0); expect(m.order[0]).toBe(b); C.renameSheet(m, S, 'Data'); type(m.views.get(b)!, 'A1', '=Data!A1'); expect(() => C.renameSheet(m, b, 'data')).toThrow('already'); expect(() => C.renameSheet(m, b, 'a/b')).toThrow('without')
    C.deleteSheet(m, S); expect(see(m.views.get(b)!, 'A1')).toEqual([['#REF!']]); C.deleteSheet(m, c); expect(() => C.deleteSheet(m, b)).toThrow('at least one')
  })
})

describe('undo', () => {
  it('takes back each step, and brings it again', () => {
    const { v, m, doc } = open(), u = undoOf(doc), states: string[] = [], now = () => JSON.stringify(readSheets(doc))
    const steps = [() => grid(v, 'A1', [[3, 'c'], [1, 'a'], [2, 'b']]), () => C.sort(v, box('A1:B3'), [{ c: 0, desc: false }], false), () => C.insertLines(v, 'row', 1, 2), () => C.merge(v, box('A1:B2')), () => C.style(v, [box('A:A')], { bold: true }), () => C.deleteLines(v, 'col', [1]), () => { C.newSheet(m) }, () => C.fill(v, box('A1'), box('A1:A9')), () => C.renameSheet(m, S, 'New')]
    for (const s of steps) { states.push(now()); s() }
    const end = now()
    for (const s of [...states].reverse()) { u.undo(); expect(now()).toBe(s) }
    honest(m)
    while (u.redoStack.length) u.redo()
    expect(now()).toBe(end); honest(m)
  })
})

describe('two people at once', () => {
  const pair = () => { const a = open(), doc = new Y.Doc(); Y.applyUpdate(doc, Y.encodeStateAsUpdate(a.doc)); const m = new Model(doc), b = { doc, m, v: m.views.get(S)! }; return { a, b, meet: () => { const x = Y.encodeStateAsUpdate(a.doc, Y.encodeStateVector(b.doc)), y = Y.encodeStateAsUpdate(b.doc, Y.encodeStateVector(a.doc)); Y.applyUpdate(b.doc, x, 'net'); Y.applyUpdate(a.doc, y, 'net') } } }
  it('keeps both when one inserts rows and the other types below', () => { const { a, b, meet } = pair(); grid(a.v, 'A1', [[1], [2], ['=SUM(A1:A2)']]); meet(); C.insertLines(a.v, 'row', 1, 3); type(b.v, 'A2', '20'); type(b.v, 'B3', '=A3*2'); meet(); for (const { v, m } of [a, b]) { expect(see(v, 'A1:B6')).toEqual([[1, null], [null, null], [null, null], [null, null], [20, null], [21, 42]]); expect(formula(v, 'B6')).toBe('=A6*2'); honest(m) } })
  it('ends the same for both whatever they do', () => {
    let seed = 7
    const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }
    const { a, b, meet } = pair(), one = (v: SheetView) => {
      const r = rnd(20), c = rnd(6), at = { r1: r, c1: c, r2: r + rnd(3), c2: c + rnd(2) }
      const acts = [() => C.type(v, [{ r1: r, r2: r, c1: c, c2: c }], String(rnd(100)), { r, c }), () => C.type(v, [{ r1: r, r2: r, c1: c, c2: c }], `=SUM(A1:B${1 + rnd(9)})+C${1 + rnd(9)}`, { r, c }), () => C.insertLines(v, 'row', r, 1 + rnd(3)), () => C.deleteLines(v, 'row', [r]), () => C.insertLines(v, 'col', c, 1), () => C.style(v, [at], { bold: true }), () => C.sort(v, at, [{ c, desc: true }], false), () => C.merge(v, at), () => C.unmerge(v, [at]), () => C.clear(v, [at], 'all')]
      try { acts[rnd(acts.length)]() } catch (e) { if (!(e instanceof C.Refusal)) throw e }
    }
    for (let i = 0; i < 60; i++) { for (let k = 0; k < 4; k++) { one(a.v); one(b.v) } meet(); expect(readSheets(a.doc)).toEqual(readSheets(b.doc)) }
    honest(a.m); honest(b.m)
  })
})
