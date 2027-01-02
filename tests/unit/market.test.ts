import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CATEGORIES, FILES, LICENCES, REASONS, forOthers, mimesOf, priceOf, webLink } from '../../shared/market.mjs'
import { FACTS, about, approve, boss, offer, ok, pages, pic, png, send, shelf } from './market.kit'
import { Person, run, type Any, type Running } from './workspace.kit'

/* The marketplace through its front door only: what people can see, offer, take and find. */

let at: Running
beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
afterAll(() => at.stop())

describe('the rules', () => {
  it('have real file types, licences that say something and categories that take something', () => {
    expect(CATEGORIES).toHaveLength(22); expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(22)
    for (const c of CATEGORIES) { expect(c.projects.length + c.files.length).toBeGreaterThan(0); for (const f of c.files) expect(FILES[f]?.length).toBeGreaterThan(0) }
    expect(CATEGORIES.filter((c) => c.hidden).map((c) => c.id)).toEqual(['websites']); expect(mimesOf(CATEGORIES.find((c) => c.id === 'fonts'))).toContain('font/woff2')
    for (const [k, l] of Object.entries(LICENCES)) if (k !== 'own') expect(l.can.length).toBeGreaterThan(0)
    for (const r of Object.values(REASONS)) expect(r.on.length).toBeGreaterThan(0)
  })
  it('let an offer end by itself', () => {
    expect(priceOf({ price: 900, sale: 500, saleUntil: 2000 }, 1000)).toBe(500); expect(priceOf({ price: 900, sale: 500, saleUntil: 2000 }, 2000)).toBe(900); expect(priceOf({ price: 900, sale: null })).toBe(900)
    expect(webLink('https://a.example/x')).toBe('https://a.example/x'); for (const bad of ['http://a.example', 'javascript:alert(1)', 'https://a b', 7]) expect(webLink(bad)).toBeNull()
  })
  it('leave behind what is about the maker', () => {
    const c = forOthers({ pages: [{ notes: 'mine', objects: [{ type: 'image', onclick: 'x()', link: 'javascript:alert(1)', text: 'javascript: the good parts' }, { type: 'image', link: { sheet: 'private-sheet', chart: 'c' } }, { type: 'rect', link: 'https://ok.example' }] }], email: { subject: 'Hi', people: { id: 'sheet' }, pictures: 'https://x' }, video: { deck: { id: 'deck' }, clips: [] }, sheet: { sheets: [{ locks: { a: { people: ['u1'] } } }] } }) as Any
    expect(JSON.stringify(c)).not.toMatch(/mine|onclick|private-sheet|alert|deck|u1|https:\/\/x/); expect(c.pages[0].objects[0].text).toBe('javascript: the good parts'); expect(c.pages[0].objects[2].link).toBe('https://ok.example')
    expect((forOthers({ pages: [{ notes: 'mine', objects: [] }] }, { notes: true }) as Any).pages[0].notes).toBe('mine')
    expect(({} as Any).polluted).toBeUndefined(); forOthers(JSON.parse('{"__proto__":{"polluted":1}}')); expect(({} as Any).polluted).toBeUndefined()
  })
})

describe('offering something', () => {
  it('starts empty and says so', async () => {
    const w = await run(); try { const h = ok(await new Person(w).get('/market/home')); expect(h.total).toBe(0); expect(h.sells).toBe(false); expect([...h.trending, ...h.popular, ...h.words, ...h.creators]).toEqual([]); expect(h.categories).toHaveLength(21) } finally { await w.stop() }
  })
  it('says what is missing before anybody has to look at it', async () => {
    const p = await Person.join(at, 'Maker'), { id } = ok(await p.post('/market/items', { kind: 'template', category: 'templates' }))
    expect(ok(await p.get(`/market/me/items/${id}/check`)).wants.map((w: Any) => w.field)).toEqual(['title', 'about', 'tags', 'licence', 'pics', 'project'])
    expect((await p.post(`/market/items/${id}/submit`, {})).body.code).toBe('agree'); expect((await send(p, id)).status).toBe(422)
  })
  it('stays hidden until it was approved, and only its maker and reviewers can see it', async () => {
    const b = await boss(at), maker = await Person.join(at, 'Maker'), other = await Person.join(at, 'Other'), guest = new Person(at), id = await offer(maker, { title: 'Hidden until approved' })
    const pics = ok(await maker.get(`/market/me/items/${id}`)).pics
    for (const who of [other, guest]) { expect((await who.get(`/market/items/${id}`)).status).toBe(404); expect((await who.get(pics[0].url)).status).toBe(404) }
    expect((await other.get(`/market/me/items/${id}`)).status).toBe(404); expect((await other.patch(`/market/items/${id}/draft`, { title: 'Mine now' })).status).toBe(404); expect((await maker.get(pics[0].url)).status).toBe(200)
    ok(await send(maker, id)); expect((await maker.patch(`/market/items/${id}/draft`, { title: 'Swapped' })).status).toBe(409)
    expect((await other.get('/market/manage/queue')).status).toBe(403); expect((await maker.get('/market/manage')).status).toBe(403); expect((await guest.get('/market/manage')).status).toBe(401)
    const v = ok(await b.get('/market/manage/queue')).items.find((x: Any) => x.item === id); expect(v.first).toBe(true)
    expect((await maker.post(`/market/manage/versions/${v.id}/decide`, { to: 'live' })).status).toBe(403)
    expect((await b.post(`/market/manage/versions/${v.id}/decide`, { to: 'changes', reason: '' })).status).toBe(400)
    ok(await b.post(`/market/manage/versions/${v.id}/decide`, { to: 'changes', reason: 'The second page is empty.' })); expect((await b.post(`/market/manage/versions/${v.id}/decide`, { to: 'live' })).status).toBe(409)
    expect(ok(await maker.get(`/market/me/items/${id}`))).toMatchObject({ state: 'changes', reason: 'The second page is empty.' }); expect(ok(await maker.get('/notifications')).items[0]).toMatchObject({ type: 'market-changes' })
    ok(await maker.patch(`/market/items/${id}/draft`, { title: 'Now complete' })); ok(await send(maker, id)); await approve(b, id)
    expect(ok(await guest.get(`/market/items/${id}`)).name).toBe('Now complete'); expect(ok(await guest.get(`/market/items/${id}`)).type).toMatch(/^[A-Z]/); expect((await guest.get(pics[0].url)).status).toBe(200)
  })
  it('keeps the approved version up while the next one is worked on', async () => {
    const { b, maker, id } = await shelf(at, { title: 'First edition' }), guest = new Person(at)
    ok(await maker.patch(`/market/items/${id}/draft`, { title: 'Second edition' })); expect(ok(await guest.get(`/market/items/${id}`)).name).toBe('First edition')
    expect((await send(maker, id)).body.code).toBe('note'); ok(await maker.patch(`/market/items/${id}/draft`, { note: 'New colours' })); ok(await send(maker, id)); expect(ok(await guest.get(`/market/items/${id}`)).name).toBe('First edition')
    await approve(b, id); const now = ok(await guest.get(`/market/items/${id}`)); expect(now).toMatchObject({ name: 'Second edition', n: 2 }); expect(now.history.map((h: Any) => h.n)).toEqual([2, 1])
  })
  it('refuses files that are not what they say, drawings with code and files of somebody else', async () => {
    const p = await Person.join(at, 'Maker'), { id } = ok(await p.post('/market/items', { kind: 'file', category: 'icons' })), put = (body: Uint8Array, mime: string) => p.ask('PUT', `/market/items/${id}/files/f1`, body, about({ name: 'a', mime }))
    expect((await put(new TextEncoder().encode('<script>'), 'image/png')).status).toBe(415); expect((await put(png(), 'image/jpeg')).status).toBe(415); expect((await put(new TextEncoder().encode('MZ'), 'application/x-msdownload')).status).toBe(415)
    expect((await put(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml')).status).toBe(415)
    const good = ok(await put(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>'), 'image/svg+xml')), q = await Person.join(at, 'Thief'), mine = ok(await q.post('/market/items', { kind: 'file', category: 'icons' }))
    expect((await q.patch(`/market/items/${mine.id}/draft`, { files: [good.id] })).status).toBe(404); expect((await q.ask('PUT', `/market/items/${id}/files/f1`, png(), about({ name: 'a', mime: 'image/png' }))).status).toBe(404)
  })
  it('only lets people who manage an online project give it away, and leaves the project as it is', async () => {
    const owner = await Person.join(at, 'Owner'), friend = await Person.join(at, 'Friend'), pid = await owner.project(), before = ok(await owner.get(`/projects/${pid}`))
    const { id } = ok(await friend.post('/market/items', { kind: 'template', category: 'templates' })), project = { id: pid, kind: 'design', categoryId: 'menu', width: 800, height: 600, content: { pages: pages() } }
    expect((await friend.patch(`/market/items/${id}/draft`, { project })).status).toBe(404)
    const own = ok(await owner.post('/market/items', { kind: 'template', category: 'templates' })); ok(await owner.patch(`/market/items/${own.id}/draft`, { project })); expect(ok(await owner.get(`/projects/${pid}`))).toEqual(before)
  })
  it('tells reviewers when the same file is offered by somebody else', async () => {
    const b = await boss(at), one = await Person.join(at, 'One'), two = await Person.join(at, 'Two'), bytes = png()
    const file = async (p: Person, title: string) => { const { id } = ok(await p.post('/market/items', { kind: 'file', category: 'photos' })), f = ok(await p.ask('PUT', `/market/items/${id}/files/f1`, bytes, about({ name: 'sea.png', mime: 'image/png', width: 9, height: 9 }))); ok(await p.patch(`/market/items/${id}/draft`, { ...FACTS, title, category: 'photos', files: [f.id], pics: [await pic(p, id)] })); ok(await send(p, id)); return id }
    await approve(b, await file(one, 'Sea at dawn')); const second = await file(two, 'My own sea')
    expect(ok(await b.get('/market/manage/queue')).items.find((x: Any) => x.item === second).alerts[0]).toMatchObject({ kind: 'same', title: 'Sea at dawn' })
  })
})

describe('taking something', () => {
  it('gives the content without what is private, and writes down the terms that were agreed to', async () => {
    const { maker, id } = await shelf(at), p = await Person.join(at, 'Taker'), file = ok(await maker.get(`/market/me/items/${id}`)).files[0]
    expect((await new Person(at).post(`/market/items/${id}/get`, { licence: 'commercial' })).status).toBe(401); expect((await p.get(`/market/files/${file.id}`)).status).toBe(404); expect((await new Person(at).get(`/market/files/${file.id}`)).status).toBe(401)
    expect((await p.post(`/market/items/${id}/get`, { licence: 'public' })).body.code).toBe('licence')
    const got = ok(await p.post(`/market/items/${id}/get`, { licence: 'commercial' })); expect(got.content.pages[0].objects[0].text).toBe('Soup of the day'); expect(JSON.stringify(got)).not.toMatch(/Secret note|extra|not-online-1/); expect((await p.get(`/market/files/${file.id}`)).status).toBe(200)
    ok(await p.post(`/market/items/${id}/get`, { licence: 'commercial' })); const mine = ok(await p.get('/market/me/got')).items; expect(mine).toHaveLength(1); expect(mine[0]).toMatchObject({ licence: 'commercial', how: 'free', times: 2, newer: false })
    expect(ok(await p.get(`/market/items/${id}`))).toMatchObject({ got: 1 })
  })
  it('stays with people after its maker takes it off the shelves, but not after it broke the rules', async () => {
    const { b, maker, id } = await shelf(at), p = await Person.join(at, 'Taker'), late = await Person.join(at, 'Late'); ok(await p.post(`/market/items/${id}/get`, { licence: 'commercial' }))
    ok(await maker.patch(`/market/items/${id}`, { shown: false })); expect((await late.get(`/market/items/${id}`)).status).toBe(404); expect((await late.post(`/market/items/${id}/get`, { licence: 'commercial' })).status).toBe(404); ok(await p.post(`/market/items/${id}/get`, {}))
    ok(await maker.patch(`/market/items/${id}`, { shown: true })); ok(await b.patch(`/market/manage/items/${id}`, { hidden: 'removed', reason: 'This breaks the rules.' }))
    expect((await p.post(`/market/items/${id}/get`, {})).status).toBe(404); expect((await p.get(`/market/files/${ok(await maker.get(`/market/me/items/${id}`)).files[0].id}`)).status).toBe(404); expect((await maker.patch(`/market/items/${id}`, { shown: true })).status).toBe(403)
  })
  it('does not hand over anything with a price while nobody can pay', async () => {
    const { maker, id } = await shelf(at), p = await Person.join(at, 'Taker'); ok(await maker.patch(`/market/items/${id}`, { plan: 'paid', price: 900, currency: 'USD' }))
    const no = await p.post(`/market/items/${id}/get`, { licence: 'commercial' }); expect([no.status, no.body.code]).toEqual([402, 'buy']); expect((await p.post(`/market/items/${id}/buy`, { price: 900, currency: 'USD', licence: 'commercial' })).body.code).toBe('no-payments'); expect(ok(await p.get('/market/me/got')).items).toEqual([])
    expect((await maker.patch(`/market/items/${id}`, { plan: 'premium' })).status).toBe(400); expect(ok(await maker.get('/market/me/earnings'))).toMatchObject({ connected: false, balances: [], sales: [], payouts: [] })
  })
})

describe('finding something', () => {
  it('searches names and tags, filters, sorts and forgives a slip', async () => {
    const w = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } })
    try {
      const { maker, b } = await shelf(w, { title: 'Birthday invitation', tags: ['party', 'cake'] }), two = await offer(maker, { title: 'Quarterly report', tags: ['business'], licence: 'personal' }); ok(await send(maker, two)); await approve(b, two); ok(await maker.patch(`/market/items/${two}`, { plan: 'paid', price: 1200, currency: 'USD', sale: 600 }))
      const g = new Person(w), names = async (q: string) => ok(await g.get(`/market/search?${q}`)).items.map((i: Any) => i.name)
      expect(await names('q=cake')).toEqual(['Birthday invitation']); expect(await names('q=birthdya')).toEqual(['Birthday invitation']); expect(await names('price=paid')).toEqual(['Quarterly report']); expect(await names('price=offer&max=7')).toEqual(['Quarterly report']); expect(await names('max=5')).toEqual(['Birthday invitation']); expect(await names('licence=personal')).toEqual(['Quarterly report']); expect(await names('sort=name')).toEqual(['Birthday invitation', 'Quarterly report']); expect(await names(`creator=${maker.me.username}&q=zzzzqq`)).toEqual([]); expect(await names('rating=4')).toEqual([])
      expect(ok(await g.get('/market/suggest?q=birth'))).toMatchObject({ items: [{ name: 'Birthday invitation' }] })
      // A word is only popular once three different people searched for it.
      for (let i = 0; i < 3; i++) { expect(ok(await g.get('/market/home')).words).toEqual([]); await (await Person.join(w, 'Seeker')).get('/market/search?q=party'); await (await Person.join(w, 'Seeker')).get('/market/search?q=nothing%20like%20it') ; if (i === 1) break }
      await (await Person.join(w, 'Seeker')).get('/market/search?q=party'); expect(ok(await g.get('/market/home')).words).toEqual(['party'])
    } finally { await w.stop() }
  })
  it('recommends from what somebody saved, and never to a visitor', async () => {
    const w = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } })
    try {
      const { maker, b, id } = await shelf(w, { title: 'Menu one' }), two = await offer(maker, { title: 'Menu two' }); ok(await send(maker, two)); await approve(b, two)
      const p = await Person.join(w, 'Cook'); expect(ok(await p.get('/market/home')).recommended).toEqual([]); ok(await p.put(`/market/items/${id}/save`, {})); expect(ok(await p.get('/market/home')).recommended.map((i: Any) => i.name)).toEqual(['Menu two']); expect(ok(await new Person(w).get('/market/home')).recommended).toEqual([]); expect(ok(await p.get('/market/me/saved')).items).toHaveLength(1)
    } finally { await w.stop() }
  })
  it('counts a person once a day, and not the maker', async () => {
    const { maker, id } = await shelf(at), p = await Person.join(at, 'Looker'); for (const who of [p, p, maker]) await who.post(`/market/items/${id}/view`); ok(await p.post(`/market/items/${id}/get`, { licence: 'commercial' })); ok(await maker.post(`/market/items/${id}/get`, {}))
    const n = ok(await maker.get('/market/me/numbers?days=7')); expect(n.sum).toEqual({ view: 1, get: 1, save: 0 }); expect(n.series).toHaveLength(7); expect(n.series.at(-1)).toMatchObject({ view: 1, get: 1 }); expect(n.items[0]).toMatchObject({ id, view: 1, get: 1, sold: null }); expect(ok(await p.get('/market/me/numbers?days=7')).items).toEqual([])
  })
})
