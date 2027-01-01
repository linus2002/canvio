import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { cleanSheets, compareIds, idsBetween, lineIds, meets, rangeIds, readSheets, seedSheets, spans, writeSheets } from '@shared/sheets.mjs'
import type { SheetDoc } from '@/types'
import { Person, run, until, type Any, type Live, type Running } from './workspace.kit'

const sheet = (id: string, extra: Partial<SheetDoc> = {}): SheetDoc => ({ id, name: id, rows: 20, cols: 8, cells: {}, styles: {}, rowInfo: {}, colInfo: {}, merges: {}, rules: {}, checks: {}, locks: {}, charts: {}, ...extra })
const S = 'sheet0001', T = 'sheet0002'
const part = (d: Y.Doc, p: string, s = S) => (d.getMap('sheets').get(s) as Y.Map<Any>).get(p) as Y.Map<Any>

describe('rows and columns that keep their ids', () => {
  it('puts new lines where they belong, and leaves deleted ones out', () => {
    const [a, b] = idsBetween('2', '3', 2), info: Record<string, number> = { [`+${a}`]: 1, [`+${b}`]: 1, '-4': 1 }
    expect(lineIds(5, info)).toEqual(['1', '2', a, b, '3', '5'])
    const [c] = idsBetween(a, b, 1), [first] = idsBetween(null, '1', 1), [last] = idsBetween('5', null, 1)
    expect(lineIds(5, { ...info, [`+${c}`]: 1, [`+${first}`]: 1, [`+${last}`]: 1 })).toEqual([first, '1', '2', a, c, b, '3', '5', last])
    expect(['3', b, '10', '2', a].sort(compareIds)).toEqual(['2', a, b, '3', '10'])
  })
  it('knows what is inside a range by ids alone', () => {
    const [n] = idsBetween('3', '4', 1), w = rangeIds('2_1:5_3')!
    expect([meets(w, n, '2'), meets(w, '6', '2'), meets(w, '2', '4'), meets(w, '', '3'), meets(w, '9', '')]).toEqual([true, false, false, true, false])
    expect([spans(w, rangeIds('5_3:9_9')), spans(w, rangeIds('6_1:9_9')), spans(w, rangeIds('*_2:*_2'))]).toEqual([true, false, true])
    expect(rangeIds('nonsense')).toBeNull()
  })
})
describe('what comes in from outside', () => {
  it('keeps only what a spreadsheet can hold', () => {
    const [s] = cleanSheets([{ id: '../../x', name: 'a/b:[c]', rows: 1e9, cols: -4, cells: { '1_1': 'ok', '1_2': Infinity, 'x_y': 1, '1_3': { f: '=1' }, '1_4': { evil: 1 }, __proto__x: 1 }, rowInfo: { s5: 30, zz: 1 }, styles: { '_2': { bold: true }, '1': {} } }])
    expect(s).toMatchObject({ rows: 100_000, cols: 1, cells: { '1_1': 'ok', '1_3': { f: '=1' } }, rowInfo: { s5: 30 }, styles: { _2: { bold: true } } })
    expect(Object.keys(s.cells)).toHaveLength(2); expect(s.id).toMatch(/^[A-Za-z0-9]{8,40}$/); expect(s.name).not.toMatch(/[/:[\]]/)
    expect(() => cleanSheets([])).toThrow(); expect(() => cleanSheets(Array(101).fill({}))).toThrow('100 sheets')
  })
  it('gives two sheets with one name different names', () => { expect(cleanSheets([{ name: 'A' }, { name: 'a' }]).map((s) => s.name)).toEqual(['A', 'a (2)']) })
  it('goes back to an earlier state with few changes', () => {
    const was = cleanSheets([sheet(S, { cells: { '1_1': 1, '1_2': 'x' } }), sheet(T)]), doc = seedSheets({ title: 't', width: 1, height: 1, sheets: was })
    part(doc, 'cells').set('1_1', 9); part(doc, 'cells').delete('1_2'); doc.getMap('sheets').delete(T)
    let size = 0; doc.on('update', (u: Uint8Array) => { size += u.length }); writeSheets(doc, was)
    expect(readSheets(doc)).toEqual(was); expect(size).toBeLessThan(700)
  })
})

describe('two people at once', () => {
  const pair = () => { const a = seedSheets({ title: 't', width: 1, height: 1, sheets: [sheet(S, { cells: { '1_1': 1, '2_1': 2, '3_1': 3 } })] }), b = new Y.Doc(); Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); return [a, b] as const }
  const meet = (a: Y.Doc, b: Y.Doc) => { const x = Y.encodeStateAsUpdate(a), y = Y.encodeStateAsUpdate(b); Y.applyUpdate(a, y); Y.applyUpdate(b, x); expect(readSheets(a)).toEqual(readSheets(b)); return readSheets(a)[0] }
  it('keeps typing in a row while somebody inserts rows above it', () => { const [a, b] = pair(); part(a, 'cells').set('3_2', 'typed'); part(b, 'rowInfo').set(`+${idsBetween('1', '2', 1)[0]}`, 1); const s = meet(a, b); expect(s.cells['3_2']).toBe('typed'); expect(lineIds(s.rows, s.rowInfo).indexOf('3')).toBe(3) })
  it('keeps rows that both insert at the same place', () => { const [a, b] = pair(); for (const d of [a, b]) { const [id] = idsBetween('1', '2', 1); part(d, 'rowInfo').set(`+${id}`, 1); part(d, 'cells').set(`${id}_1`, d === a ? 'a' : 'b') } const s = meet(a, b); expect(lineIds(s.rows, s.rowInfo)).toHaveLength(22); expect(Object.values(s.cells)).toEqual(expect.arrayContaining(['a', 'b'])) })
  it('keeps a change of format next to a change of content', () => { const [a, b] = pair(); part(a, 'cells').set('1_1', 5); part(b, 'styles').set('1_1', { bold: true }); expect(meet(a, b)).toMatchObject({ cells: { '1_1': 5 }, styles: { '1_1': { bold: true } } }) })
  it('ends up with one of the two when both type in one cell', () => { const [a, b] = pair(); part(a, 'cells').set('1_1', 'A'); part(b, 'cells').set('1_1', 'B'); expect(['A', 'B']).toContain(meet(a, b).cells['1_1']) })
})

describe('spreadsheets on the server', () => {
  let at: Running
  beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
  afterAll(() => at.stop())
  const start = async (sheets: SheetDoc[] = [sheet(S, { cells: { '1_1': 1, '5_1': 'secret' } })]) => {
    const [a, b] = await Promise.all(['Ana', 'Ben'].map((n) => Person.join(at, n)))
    const id = await a.project({ title: 'Budget', kind: 'sheet', categoryId: 'sheet', content: { pages: [], sheet: { sheets } } })
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    return { a, b, id }
  }
  const cells = (l: Live, s = S) => part(l.doc, 'cells', s)
  it('stores a spreadsheet and gives it back', async () => {
    const { a, id } = await start()
    expect((await a.get(`/projects/${id}/content`)).body.content.sheet.sheets[0]).toMatchObject({ id: S, cells: { '1_1': 1, '5_1': 'secret' } })
    expect((await a.get(`/projects/${id}`)).body).toMatchObject({ kind: 'sheet', pageCount: 1 })
    expect((await a.post('/projects', { id: 'aaaabbbbccccdddd', title: 'x', kind: 'sheet', categoryId: 'sheet', width: 1, height: 1, content: { sheet: { sheets: [] } } })).status).toBe(400)
  })
  it('carries cells between two people, writes down who changed what, and goes back', async () => {
    const { a, b, id } = await start(), x = a.live(id), y = b.live(id); await x.ready(); await y.ready()
    cells(x).set('1_1', 10); cells(y).set('2_1', { f: '=@1,1@*2' })
    await until(() => cells(x).get('2_1') && cells(y).get('1_1') === 10, 'both have both')
    const { items } = (await a.get(`/projects/${id}/changes`)).body
    expect(items.find((i: Any) => i.spot === '1_1')).toMatchObject({ kind: 'cell', before: 1, after: 10, sheetName: S, user: { id: a.me.id } })
    expect(items.find((i: Any) => i.spot === '2_1')).toMatchObject({ before: null, after: { f: '=@1,1@*2' }, user: { id: b.me.id } })
    expect((await a.get(`/projects/${id}/changes?sheet=${S}&cell=1_1`)).body.items).toHaveLength(1)
    const v = (await a.post(`/projects/${id}/versions`, { name: 'Good' })).body
    y.doc.transact(() => { for (let i = 1; i <= 20; i++) cells(y).set(`${i}_3`, i); cells(y).delete('1_1') })
    await until(() => cells(x).get('20_3') === 20, 'the rows arrive')
    expect((await a.get(`/projects/${id}/changes`)).body.items[0]).toMatchObject({ kind: 'cells', count: 21 })
    expect((await a.post(`/projects/${id}/versions/${v.id}/restore`)).status).toBe(200)
    await until(() => cells(y).get('1_1') === 10 && !cells(y).has('20_3'), 'gone back for everyone')
  })
  it('keeps viewers, commenters and strangers from changing or reading it', async () => {
    const { a, b, id } = await start(), stranger = await Person.join(at, 'Sly')
    await a.put(`/projects/${id}/people/${b.me.id}`, { level: 'comment' })
    const y = b.live(id); await y.ready(); cells(y).set('1_1', 'mine'); await y.hears('refused')
    const x = a.live(id); await x.ready(); expect(cells(x).get('1_1')).toBe(1)
    expect((await b.get(`/projects/${id}/changes`)).status).toBe(403)
    for (const p of ['', '/content', '/changes', '/versions', '/comments']) expect((await stranger.get(`/projects/${id}${p}`)).status).toBe(404)
    const no = stranger.live(id); await until(() => no.closed === 4404, 'kept out')
  })
  describe('protected cells', () => {
    const locked = async () => { const s = await start([sheet(S, { cells: { '1_1': 1, '5_1': 'secret', '9_1': 'free' } }), sheet(T, { cells: { '1_1': 'other' } })]), x = s.a.live(s.id); await x.ready(); part(x.doc, 'locks').set('lock1', { range: '4_1:6_*', name: 'Totals', people: [], by: s.a.me.id }); await x.hears('kept'); return { ...s, x } }
    const tries: [string, (d: Y.Doc) => void][] = [
      ['type in them', (d) => part(d, 'cells').set('5_1', 'hacked')], ['empty them', (d) => part(d, 'cells').delete('5_1')], ['format them', (d) => part(d, 'styles').set('5_1', { bold: true })], ['format their column', (d) => part(d, 'styles').set('_2', { fill: '#fff' })],
      ['merge over them', (d) => part(d, 'merges').set('3_1', '4_2')], ['delete their row', (d) => part(d, 'rowInfo').set('-5', 1)], ['take the protection off', (d) => part(d, 'locks').delete('lock1')], ['change the protection', (d) => part(d, 'locks').set('lock1', { range: '9_9:9_9', name: '', people: [] })],
      ['delete the sheet', (d) => d.getMap('sheets').delete(S)], ['replace the cells as a whole', (d) => (d.getMap('sheets').get(S) as Y.Map<Any>).set('cells', new Y.Map())], ['hide it among allowed changes', (d) => d.transact(() => { part(d, 'cells').set('9_1', 'ok'); part(d, 'cells', T).set('1_1', 'ok'); part(d, 'cells').set('6_7', 'x') })],
    ]
    it('refuses every way around them, and lets other cells through', async () => {
      const { a, b, id, x } = await locked(), before = JSON.stringify(readSheets(x.doc))
      for (const [what, go] of tries) { const y = b.live(id); await y.ready(); go(y.doc); expect((await y.hears('refused')).why, what).toBe('locked'); y.leave() }
      expect(JSON.stringify((await a.get(`/projects/${id}/content`)).body.content.sheet.sheets)).toBe(before)
      const y = b.live(id); await y.ready(); cells(y).set('9_1', 'changed'); part(y.doc, 'rowInfo').set('-10', 1); cells(y, T).set('5_1', 'fine')
      await until(() => cells(x).get('9_1') === 'changed' && part(x.doc, 'rowInfo').get('-10') && cells(x, T).get('5_1') === 'fine', 'allowed changes arrive')
      const v = (await a.get(`/projects/${id}/versions`)).body[0]
      expect((await b.post(`/projects/${id}/versions/${v.id}/restore`)).status).toBe(403)
    })
    it('lets in those who are named, and always the owner', async () => {
      const { b, id, x, a } = await locked()
      part(x.doc, 'locks').set('lock1', { range: '4_1:6_*', name: 'Totals', people: [b.me.id], by: a.me.id }); cells(x).set('5_2', 'owner')
      const y = b.live(id); await y.ready(); await until(() => part(y.doc, 'locks').get('lock1').people.length, 'the new list'); cells(y).set('5_1', 'allowed'); await until(() => cells(x).get('5_1') === 'allowed', 'it arrives')
      // Being let in is not the same as being in charge of the protection.
      part(y.doc, 'locks').delete('lock1'); expect((await y.hears('refused')).why).toBe('locked')
    })
  })
})
