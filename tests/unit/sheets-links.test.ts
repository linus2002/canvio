import { describe, expect, it } from 'vitest'
import { cleanSheet } from '@shared/sheets.mjs'
import { compareSheets } from '@/features/online/compareSheets'
import { fillPages, fillText, placeholders } from '@/features/sheets/bulk/fill'
import { cleanPicture } from '@/features/documents/schema'
import type { PageDoc, SerializedObject } from '@/types'

const text = (id: string, t: string, more = {}): SerializedObject => ({ type: 'Textbox', kind: 'text', id, left: 0, top: 0, text: t, styles: [], ...more })
const page = (objects: SerializedObject[]): PageDoc => ({ id: 'p1', name: 'Card', background: { type: 'color', color: '#ffffff' }, objects, notes: '', transition: 'none', duration: 5 })

describe('filling a design from rows', () => {
  it('finds names in every text, also inside groups, once each', () => {
    expect(placeholders([page([text('a', 'Hi {{Name}}, {{ City }}'), { type: 'Group', id: 'g', left: 0, top: 0, objects: [text('b', '{{NAME}} {{Seat no.}}')] }])])).toEqual(['Name', 'City', 'Seat no.'])
  })
  it('makes a page for every row and leaves the design as it was', () => {
    const p = page([text('a', 'Hi {{Name}}'), text('b', '{{Other}}', { connector: { from: { id: 'a', x: 0, y: 0 }, to: { x: 1, y: 1 } } })]), was = JSON.stringify(p)
    const out = fillPages([p], [{ name: 'Ana' }, { name: 'Ben' }], (r) => r.name)
    expect(out.map((x) => [x.name, x.objects[0].text, x.objects[1].text])).toEqual([['Ana', 'Hi Ana', '{{Other}}'], ['Ben', 'Hi Ben', '{{Other}}']])
    expect(new Set(out.flatMap((x) => [x.id, ...x.objects.map((o) => o.id)])).size).toBe(6)
    expect((out[1].objects[1].connector as { from: { id: string } }).from.id).toBe(out[1].objects[0].id)
    expect(JSON.stringify(p)).toBe(was)
  })
  it('keeps the look of each part of a text', () => {
    // "Dear {{Name}}," over two lines, with the name bold and the ending italic.
    const t = 'Dear\n{{Name}}, bye', get = (n: string) => (n === 'Name' ? 'Al\nB' : undefined)
    expect(fillText(t, get, [{ start: 0, end: 4, style: 1 }, { start: 4, end: 12, style: 2 }, { start: 14, end: 17, style: 3 }])).toEqual({ text: 'Dear\nAl\nB, bye', runs: [{ start: 0, end: 4, style: 1 }, { start: 4, end: 7, style: 2 }, { start: 9, end: 12, style: 3 }] })
    expect(fillText('{{Name}}!', () => '', [{ start: 0, end: 8, style: 1 }, { start: 8, end: 9, style: 2 }])).toEqual({ text: '!', runs: [{ start: 0, end: 1, style: 2 }] })
  })
  it('puts a value in as it is, even when it looks like a name', () => { expect(fillText('{{a}} {{b}}', (n) => (n === 'a' ? '{{b}} $1 $&' : 'x')).text).toBe('{{b}} $1 $& x') })
})

describe('comparing two states of a spreadsheet', () => {
  const sheet = (more: object) => cleanSheet({ id: 'sheetaaaa1', name: 'Data', rows: 10, cols: 5, ...more })
  it('counts what changed and names the cells', () => {
    const was = [sheet({ cells: { '1_1': 1, '1_2': 'a', '2_1': 3 } })], now = [sheet({ name: 'Numbers', cells: { '1_1': 2, '1_2': 'a', '3_1': 5 }, styles: { '1_1': { bold: true } } }), cleanSheet({ id: 'sheetbbbb2', name: 'New', rows: 5, cols: 5 })]
    const got = compareSheets(was, now)
    expect(got.words).toEqual(['Sheet New added', 'Sheet Data renamed to Numbers', 'Numbers: 1 cell filled in, 1 cell changed, 1 cell emptied, formatting changed'])
    expect(got.cells.map((c) => `${c.row}_${c.col}`).sort()).toEqual(['1_1', '2_1', '3_1'])
    expect(compareSheets(now, now)).toEqual({ words: [], cells: [] })
  })
})

describe('a chart picture that follows a spreadsheet', () => {
  it('keeps a proper link and drops anything else', () => {
    const link = { id: 'abc', sheet: 'sheetaaaa1', chart: 'c1', mark: 'x9' }
    expect(cleanPicture({ assetId: 'a', link }).link).toEqual(link)
    expect(cleanPicture({ assetId: 'a', link: JSON.stringify(link) }).link).toEqual(link)
    for (const bad of [{ id: '../x', sheet: 's', chart: 'c' }, '{"id":1}', 'no', 5, null]) expect(cleanPicture({ assetId: 'a', link: bad }).link).toBeNull()
  })
})
