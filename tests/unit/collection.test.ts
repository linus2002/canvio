import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { filtersFor, offers } from '@/features/discover/filtering'
import { gist, truly } from '@/features/discover/gist'
import { rowsNear } from '@/features/discover/near'
import { colorsIn, recolored } from '@/features/discover/recolor'
import { merge, MOST, NOTHING, readSaved, type Kept, type Saved } from '@/features/discover/saved'
import type { Found } from '@/features/discover/types'
import { understand } from '@/features/discover/understand'
import { Person, run, type Any, type Running } from './workspace.kit'

/* The parts behind the larger library: reading phrases, saved things on two computers, long lists, and the shared collection. */

const thing = (id: string, name: string, more: Partial<Found> = {}): Found => ({ id, name, tags: '', type: 'graphic', group: '', provider: 'canvio', licence: { name: 'x', credit: false }, format: 'svg', ...more })

describe('reading a phrase', () => {
  const read = (t: string) => { const { q, type, filters } = understand(t); return [q, type, filters] }
  it('knows what kind of thing is meant, and in which colour or style', () => {
    expect(read('Blue abstract background')).toEqual(['abstract', 'background', { color: 'blue' }])
    expect(read('Minimalist business illustration')).toEqual(['business', 'illustration', { look: 'minimal' }])
    expect(read('Medical healthcare icons')).toEqual(['medical healthcare', 'icon', {}])
    expect(read('Cute flower stickers').slice(1)).toEqual(['sticker', {}])
    expect(read('Modern presentation graphics')).toEqual(['presentation', 'graphic', {}])
    expect(read('Professional office photography')).toEqual(['office', 'photo', {}])
    expect(read('Technology background video')).toEqual(['technology', 'video', {}])
  })
  it('leaves names alone', () => { expect(read('orange juice')).toEqual(['orange juice', undefined, {}]); expect(read('black and white')[2]).toEqual({}); expect(read('blue')).toEqual(['blue', undefined, {}]) })
})

describe('more like this', () => {
  it('goes by what something is, not by its colour', () => { expect(gist({ name: 'Red kite', tags: '' })[0]).toBe('kite'); expect(gist({ name: 'daisy', tags: 'flower plant' })).toContain('flower') })
  it('takes no guesses at a spelling', () => { expect(truly('daisy', [thing('1', 'Dairy'), thing('2', 'Daisy field')]).map((f) => f.id)).toEqual(['2']); expect(truly('daisy', [thing('1', 'Dairy')])).toEqual([]) })
})

describe('filters', () => {
  it('only count where they mean something', () => {
    expect(filtersFor('icon', { line: 'outline', people: 'with', color: 'red' })).toEqual({ line: 'outline', color: 'red' })
    expect(filtersFor('photo', { line: 'outline', people: 'with' })).toEqual({ people: 'with' })
    expect([offers('length', 'video'), offers('length', 'photo'), offers('look', 'illustration'), offers('collection', null)]).toEqual([true, false, true, false])
  })
})

describe('long lists', () => {
  it('draw only the rows in view, and keep their full height', () => {
    const r = rowsNear(5000, 50, 100_000, 101_000)
    expect(r).toEqual({ first: 2000, last: 2020, above: 100_000, below: 149_000 })
    expect(rowsNear(10, 50, -400, 300)).toMatchObject({ first: 0, last: 6, above: 0 })
    expect(rowsNear(10, 50, 9000, 9900)).toEqual({ first: 10, last: 10, above: 500, below: 0 })
  })
})

describe('other colours', () => {
  const f = thing('iconify:a:b', 'Two', { svg: '<svg><path fill="#F00" d="M0 0"/><path fill="#ff0000" d="M1 1"/><path fill="#00ff00" d="M2 2"/></svg>' })
  it('finds them and changes only the chosen one', () => {
    expect(colorsIn(f)).toEqual(['#ff0000', '#00ff00'])
    const n = recolored(f, { '#ff0000': '#0000ff' })
    expect(n.svg).toBe('<svg><path fill="#0000ff" d="M0 0"/><path fill="#0000ff" d="M1 1"/><path fill="#00ff00" d="M2 2"/></svg>')
    expect(n.id).not.toBe(f.id); expect(recolored(f, { '#ff0000': '#ff0000' })).toBe(f)
  })
  it('offers nothing for a photo or a drawing that stays one picture', () => { expect(colorsIn(thing('p', 'P', { type: 'photo' }))).toEqual([]); expect(colorsIn({ ...f, svg: '<svg><mask id="a"/><path fill="#f00"/></svg>' })).toEqual([]) })
})

describe('saved things on two computers', () => {
  const kept = (id: string, savedAt: number): Kept => ({ ...thing(id, id), savedAt }), with_ = (o: Partial<Saved>): Saved => ({ ...NOTHING, ...o }), ids = (l: Kept[]) => l.map((f) => f.id)
  it('come together, newest first and once each', () => { const m = merge(with_({ favourites: [kept('a', 1), kept('b', 5)] }), with_({ favourites: [kept('b', 3), kept('c', 9)] })); expect(ids(m.favourites)).toEqual(['c', 'b', 'a']) })
  it('what was removed stays removed, unless it was saved again later', () => {
    const gone = with_({ gone: { 'fav:a': 10 } })
    expect(ids(merge(gone, with_({ favourites: [kept('a', 4)] })).favourites)).toEqual([]); expect(ids(merge(gone, with_({ favourites: [kept('a', 12)] })).favourites)).toEqual(['a'])
  })
  it('lists keep the later name and everything put in on either side', () => {
    const l = (name: string, at: number, ...items: Kept[]) => with_({ lists: [{ id: 'l1', name, at, items }] }), m = merge(l('Old', 1, kept('a', 2)), l('New', 5, kept('b', 3)))
    expect([m.lists[0].name, ids(m.lists[0].items)]).toEqual(['New', ['b', 'a']])
  })
  it('gives the same answer in either order, and does not grow without end', () => {
    const a = with_({ favourites: Array.from({ length: 400 }, (_, i) => kept(`a${i}`, i + 1)) }), b = with_({ favourites: Array.from({ length: 400 }, (_, i) => kept(`b${i}`, i + 1000)) })
    expect(ids(merge(a, b).favourites)).toEqual(ids(merge(b, a).favourites)); expect(merge(a, b).favourites).toHaveLength(MOST.favourites)
  })
  it('reads only what has the right shape', () => { expect(readSaved({ favourites: [null, 5, { id: 1 }, kept('a', 1)], searches: 'x', lists: [{ id: 'l' }], gone: { a: 'x', b: 3 } })).toEqual({ ...NOTHING, favourites: [kept('a', 1)], gone: { b: 3 } }) })
})

describe('the shared collection', () => {
  let at: Running, boss: Person, ann: Person, ben: Person, guest: Person
  const svg = (inside = '') => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#e23b45" d="M0 0h10v10z"/>${inside}</svg>`)
  const about = (mime: string) => ({ 'x-asset': encodeURIComponent(JSON.stringify({ mime, width: 10, height: 10 })), 'content-type': mime })
  const facts = (name: string, more = {}) => ({ name, type: 'graphic', licence: 'Our own work', tags: 'kite toy', ...more })
  const add = async (p: Person, name: string, more = {}, body = svg()) => { const { body: r } = await p.post('/library/items', facts(name, more)); return { id: r.id as string, put: await p.put(`/library/items/${r.id}/file`, body, about('image/svg+xml')) } }
  const find = async (p: Person, q: string, more = '') => ((await p.get(`/library/search/own?kind=graphic&q=${q}${more}`)).body.items ?? []).map((i: Any) => i.name) as string[]
  beforeAll(async () => { at = await run(); boss = await Person.join(at, 'Boss'); ann = await Person.join(at, 'Ann'); ben = await Person.join(at, 'Ben'); guest = new Person(at); at.work.setAdmin(boss.me.username, true) })
  afterAll(() => at.stop())

  it('only an administrator looks after it', async () => {
    const { id } = await add(boss, 'Blue kite')
    for (const [m, p, b] of [['GET', '/library/manage/items'], ['GET', '/library/manage/sources'], ['GET', '/library/manage/failures'], ['DELETE', '/library/manage/failures'], ['PATCH', '/library/manage/sources/icons', { off: true }], ['PATCH', `/library/items/${id}`, { name: 'Mine' }], ['DELETE', `/library/items/${id}`]] as [string, string, unknown?][]) {
      expect([p, (await ann.ask(m, p, b)).status]).toEqual([p, 403]); expect([p, (await guest.ask(m, p, b)).status]).toEqual([p, 401])
    }
    expect(await find(guest, 'kite')).toContain('Blue kite')
  })
  it('nobody can make themselves an administrator', async () => { await ann.patch('/me', { admin: true, name: 'Ann' }); expect((await ann.get('/library/manage/items')).status).toBe(403) })
  it('what others offer waits until it is accepted', async () => {
    const { id, put } = await add(ann, 'Green kite', { tier: 'premium', featured: true, status: 'live' })
    expect(put.status).toBe(200); expect(await find(ann, 'kite')).not.toContain('Green kite')
    for (const p of [ben, guest]) expect((await p.get(`/library/items/${id}/file`)).status).toBe(404)
    const seen = (await boss.get('/library/manage/items?status=waiting')).body
    expect(JSON.stringify(seen)).toContain('Green kite')
    expect((await boss.patch(`/library/items/${id}`, { status: 'live' })).status).toBe(200)
    expect(await find(guest, 'kite')).toContain('Green kite'); expect((await guest.get(`/library/items/${id}/file`)).status).toBe(200)
    const [i] = (await guest.get('/library/search/own?kind=graphic&q=green')).body.items; expect([i.tier, i.featured]).toEqual(['free', false])
    await boss.patch(`/library/items/${id}`, { status: 'hidden' }); expect(await find(guest, 'kite')).not.toContain('Green kite'); expect((await guest.get(`/library/items/${id}/file`)).status).toBe(404)
  })
  it('somebody else cannot fill in your offer', async () => { const { body } = await ann.post('/library/items', facts('Mine')); expect((await ben.put(`/library/items/${body.id}/file`, svg(), about('image/svg+xml'))).status).toBe(404) })
  it('turns away drawings with code or links, and files that are something else', async () => {
    for (const bad of ['<script>x</script>', '<path onload="x()"/>', '<image href="https://example.org/x.png"/>', '<foreignObject/>']) expect([bad, (await add(boss, 'Bad', {}, svg(bad))).put.status]).toEqual([bad, 415])
    const { body } = await boss.post('/library/items', facts('Not a photo', { type: 'photo' }))
    expect((await boss.put(`/library/items/${body.id}/file`, svg(), about('image/png'))).status).toBe(415)
    expect(JSON.stringify((await boss.get('/library/manage/failures')).body)).toContain('Not a photo'); expect(await find(boss, 'bad')).toEqual([])
  })
  it('needs a licence, and real links', async () => { expect((await boss.post('/library/items', { name: 'X', type: 'graphic' })).status).toBe(400); expect((await boss.post('/library/items', facts('X', { page: 'javascript:alert(1)' }))).status).toBe(400) })
  it('a library can be switched off for everybody', async () => {
    expect((await boss.patch('/library/manage/sources/icons', { off: true })).status).toBe(200); expect((await guest.get('/library')).body.icons).toBe(false); expect((await guest.get('/library/search/icons?q=a')).status).toBe(409)
    await boss.patch('/library/manage/sources/icons', { off: false }); expect((await guest.get('/library')).body.icons).toBe(true)
  })
  it('counts uses without saying whose, and only of known things', async () => {
    for (let i = 0; i < 3; i++) await guest.post('/library/count', { id: 'canvio:shape-star' })
    await guest.post('/library/count', { id: 'uploads:secret holiday photo' })
    expect((await guest.get('/library/top')).body.popular).toEqual(['canvio:shape-star'])
  })
  it('keeps saved things per account, and never loses a change from elsewhere', async () => {
    expect((await ann.get('/me/library')).body).toEqual({ data: null, at: 0 })
    const one = await ann.put('/me/library', { data: { favourites: [] }, at: 0 }); expect(one.status).toBe(200)
    expect((await ann.put('/me/library', { data: { favourites: ['late'] }, at: 0 })).status).toBe(409)
    expect((await ben.get('/me/library')).body.data).toBe(null); expect((await guest.get('/me/library')).status).toBe(401)
  })
  it('stays quick with thousands of elements', async () => {
    const hash = (at.work.db.get('SELECT hash FROM library_items WHERE hash IS NOT NULL') as Any).hash, cols = (at.work.db.all('PRAGMA table_info(library_items)') as Any[]).map((c) => c.name), base = at.work.db.get("SELECT * FROM library_items WHERE name = 'Blue kite'") as Any
    at.work.db.run('BEGIN')
    for (let i = 0; i < 5000; i++) at.work.db.run(`INSERT INTO library_items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map((c) => (c === 'id' ? `bulk${String(i).padStart(12, '0')}` : c === 'name' ? `Balloon ${i}` : c === 'tags' ? 'party' : c === 'hash' ? hash : base[c])))
    at.work.db.run('COMMIT')
    // Any change makes the server read the list again.
    await add(boss, 'White kite')
    const t = performance.now(), r = (await guest.get('/library/search/own?kind=graphic&q=balloon&size=30&page=3')).body, took = performance.now() - t
    expect([r.total, r.items.length, r.more]).toEqual([5000, 30, true]); expect(took).toBeLessThan(1500)
    const all = await Promise.all([1, 2, 3].map(async (p) => (await guest.get(`/library/search/own?kind=graphic&q=balloon&size=60&page=${p}`)).body.items.map((i: Any) => i.id))); expect(new Set(all.flat()).size).toBe(180)
  })
})

describe('data from before the collection', () => {
  it('is brought up to date with everything still in it', async () => {
    const first = await run(), p = await Person.join(first, 'Cas'), id = await p.project(), dir = first.dir
    await first.stop(true)
    const db = new DatabaseSync(join(dir, 'canvio.db'))
    for (const t of ['library_items', 'library_uses', 'library_saved', 'library_sources', 'library_failures', 'project_reviews', 'email_services']) db.exec(`DROP TABLE ${t}`)
    db.exec('ALTER TABLE users DROP COLUMN admin'); db.exec('PRAGMA user_version = 5'); db.close()
    const again = await run({ dir }); p.at = again
    expect((await p.get(`/projects/${id}`)).body.title).toBe('Poster'); expect((await p.get('/library/manage/items')).status).toBe(403); expect((await p.get('/me/library')).body.at).toBe(0)
    await again.stop()
  })
})
