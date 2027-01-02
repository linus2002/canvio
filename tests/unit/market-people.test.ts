import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { about, approve, offer, ok, png, send, shelf } from './market.kit'
import { Person, run, type Any, type Running } from './workspace.kit'

/* The marketplace through its front door only: followers, reviews, complaints, reviewers and money. */

const KEY = 'test-key'
let down = false, pays = 0
const shop = {
  id: 'testpay', name: 'Test Pay',
  checkout: async () => { if (down) throw new Error('down'); const id = `pay_${++pays}`; return { id, url: `https://pay.example/${id}` } },
  notice: async (h: Record<string, string>, raw: Buffer) => { if (h['x-sig'] !== createHmac('sha256', KEY).update(raw).digest('hex')) throw new Error('bad signature'); return JSON.parse(raw.toString()) },
  payout: async ({ cents }: { cents: number }) => { if (down) throw new Error('down'); return { id: `out_${++pays}_${cents}`, state: 'sent' } },
  member: async () => false,
}
let at: Running, paid: Running
beforeAll(async () => { const options = { perMinute: 1e6, signUpsPerHour: 1e6 }; at = await run({ options }); paid = await run({ options: { ...options, paymentProviders: { testpay: shop }, marketFee: 20, marketHold: 0 } }) })
afterAll(async () => { await at.stop(); await paid.stop() })

describe('people', () => {
  it('follow a maker and hear of something new, once it is approved', async () => {
    const { b, maker } = await shelf(at), fan = await Person.join(at, 'Fan'), name = maker.me.username
    expect((await maker.put(`/market/creators/${name}/follow`, {})).status).toBe(400); ok(await fan.put(`/market/creators/${name}/follow`, {})); const id = await offer(maker, { title: 'For my followers' }); ok(await send(maker, id)); expect(ok(await fan.get('/notifications')).items).toEqual([]); await approve(b, id)
    expect(ok(await fan.get('/notifications')).items[0]).toMatchObject({ type: 'market-new', data: { title: 'For my followers' } }); const c = ok(await new Person(at).get(`/market/creators/${name}`)); expect(c).toMatchObject({ followers: 1, resources: 2, got: 0, verified: false, stars: null }); expect(JSON.stringify(c)).not.toContain('@example.com')
    expect(ok(await fan.get('/market/me/following')).items.map((i: Any) => i.name)).toContain('For my followers'); ok(await fan.del(`/market/creators/${name}/follow`)); expect(ok(await new Person(at).get(`/market/creators/${name}`)).followers).toBe(0)
  })
  it('review once, only what they got, and never their own work', async () => {
    const { b, maker, id } = await shelf(at), p = await Person.join(at, 'Critic'), q = await Person.join(at, 'Reader'), path = `/market/items/${id}/review`
    expect((await p.put(path, { stars: 5 })).status).toBe(403); expect((await maker.put(path, { stars: 5 })).status).toBe(403); ok(await p.post(`/market/items/${id}/get`, { licence: 'commercial' })); expect((await p.put(path, { stars: 6 })).status).toBe(400); expect((await p.put(path, { stars: 4.5 })).status).toBe(400)
    ok(await p.put(path, { stars: 2, body: 'Hard to change' })); const r = ok(await p.put(path, { stars: 4, body: 'Good after all' })); expect(ok(await q.get(`/market/items/${id}/reviews`))).toMatchObject({ total: 1, items: [{ stars: 4, used: true, bought: false, mine: false }] }); expect(ok(await q.get(`/market/items/${id}`))).toMatchObject({ stars: 4, reviews: 1, spread: { 4: 1 } })
    expect((await p.put(`/market/reviews/${r.id}/helpful`, { on: true })).status).toBe(403); ok(await q.put(`/market/reviews/${r.id}/helpful`, { on: true })); expect(ok(await q.put(`/market/reviews/${r.id}/helpful`, { on: true })).helpful).toBe(1)
    expect((await q.put(`/market/reviews/${r.id}/answer`, { text: 'Thanks' })).status).toBe(403); expect(ok(await maker.put(`/market/reviews/${r.id}/answer`, { text: 'Thank you' })).answer.text).toBe('Thank you')
    ok(await b.patch(`/market/manage/reviews/${r.id}`, { hidden: true, reason: 'Against the rules' })); expect(ok(await q.get(`/market/items/${id}`))).toMatchObject({ stars: null, reviews: 0 }); expect((await p.put(path, { stars: 1 })).status).toBe(403)
  })
  it('make collections of what is on the shelves, and only an administrator makes those of the marketplace', async () => {
    const { b, maker, id } = await shelf(at), p = await Person.join(at, 'Curator'), c = ok(await p.post('/market/collections', { title: 'For cafes', items: [id, 'does-not-exist'] })); expect(c.total).toBe(1); expect((await maker.patch(`/market/collections/${c.id}`, { title: 'Mine' })).status).toBe(404); expect((await p.post('/market/collections', { kind: 'editor', title: 'Picks' })).status).toBe(403)
    const s = ok(await b.post('/market/collections', { kind: 'season', title: 'Winter', items: [id], startsAt: Date.now() + 86_400_000 })), g = new Person(at); expect((await g.get(`/market/collections/${s.id}`)).status).toBe(404); ok(await b.patch(`/market/collections/${s.id}`, { startsAt: null })); expect(ok(await g.get(`/market/collections/${s.id}`)).total).toBe(1); expect(ok(await g.get('/market/home')).season.map((x: Any) => x.title)).toContain('Winter')
    expect(ok(await g.get(`/market/collections/${c.id}`)).own).toBe(false)
  })
})

describe('complaints', () => {
  const claim = (id: string, more = {}) => ({ about: 'item', id, reason: 'copyright', text: 'This is my drawing from last year.', original: 'https://mine.example/drawing', name: 'Ada Example', email: 'ada@rights.example', honest: true, owner: true, ...more })
  it('can come from somebody without an account, and are looked at before anything is gone', async () => {
    const { b, maker, id } = await shelf(at), g = new Person(at); expect((await g.post('/market/reports', { about: 'item', id, reason: 'spam', text: 'Spam spam' })).status).toBe(401); expect((await g.post('/market/reports', claim(id, { honest: false }))).body.code).toBe('honest')
    const { id: rid } = ok(await g.post('/market/reports', claim(id))); expect((await g.get(`/market/items/${id}`)).status).toBe(200); const r = ok(await b.get('/market/manage/reports')).items.find((x: Any) => x.id === rid); expect(r.contact).toEqual({ name: 'Ada Example', email: 'ada@rights.example' })
    expect((await maker.post(`/market/manage/reports/${rid}`, { to: 'dismissed', text: 'Nothing here' })).status).toBe(403); ok(await b.post(`/market/manage/reports/${rid}`, { to: 'held' })); expect((await g.get(`/market/items/${id}`)).status).toBe(404)
    const mine = ok(await maker.get(`/market/me/items/${id}`)); expect(mine.state).toBe('held'); expect(mine.reports[0].body).toContain('my drawing'); expect(JSON.stringify(mine)).not.toMatch(/Ada Example|rights\.example/); ok(await maker.post(`/market/reports/${rid}/answer`, { text: 'I made this myself in May.' })); expect(ok(await b.get('/market/manage/reports')).items.find((x: Any) => x.id === rid).answer).toContain('in May')
    ok(await b.post(`/market/manage/reports/${rid}`, { to: 'dismissed', text: 'The dates show it is their own.' })); expect((await g.get(`/market/items/${id}`)).status).toBe(200); expect((await b.post(`/market/manage/reports/${rid}`, { to: 'upheld', text: 'Changed my mind' })).status).toBe(409)
    const raw = at.work.db.get('SELECT contact FROM market_reports WHERE id = ?', rid) as Any; expect(Buffer.from(raw.contact).toString('latin1')).not.toContain('ada@')
  })
  it('take a resource down for good when they are right, and show in the next review of that maker', async () => {
    const { b, maker, id } = await shelf(at), { id: rid } = ok(await new Person(at).post('/market/reports', claim(id))); ok(await b.post(`/market/manage/reports/${rid}`, { to: 'upheld', text: 'The original is older.' })); expect((await new Person(at).get(`/market/items/${id}`)).status).toBe(404); expect((await maker.del(`/market/items/${id}`)).status).toBe(409); expect((await maker.patch(`/market/items/${id}/draft`, { title: 'Again' })).status).toBe(409)
    const next = await offer(maker); ok(await send(maker, next)); expect(ok(await b.get('/market/manage/queue')).items.find((x: Any) => x.item === next).alerts).toContainEqual({ kind: 'before', n: 1 })
  })
})

describe('looking after it', () => {
  it('has reviewers who decide on resources but not on people, categories or other reviewers', async () => {
    const { b, maker, id } = await shelf(at), r = await Person.join(at, 'Reviewer'); ok(await b.put('/market/manage/staff', { who: r.me.username })); const next = await offer(maker); ok(await send(maker, next)); await approve(r, next)
    for (const no of [r.patch(`/market/manage/creators/${maker.me.id}`, { verified: true }), r.put('/market/manage/categories/templates', { hidden: true }), r.put('/market/manage/staff', { who: maker.me.username }), r.patch(`/market/manage/items/${id}`, { featured: true }), r.post('/market/collections', { kind: 'editor', title: 'Mine' })]) expect((await no).status).toBe(403)
    ok(await b.patch(`/market/manage/creators/${maker.me.id}`, { verified: true })); ok(await b.patch(`/market/manage/items/${id}`, { featured: true, pick: true })); const h = ok(await new Person(at).get('/market/home')); expect(h.featured.map((i: Any) => i.id)).toContain(id); expect(h.picks.find((i: Any) => i.id === id).creator.verified).toBe(true)
    expect(ok(await b.get('/market/manage/log')).items.map((l: Any) => l.action)).toEqual(expect.arrayContaining(['reviewer added', 'resource approved', 'creator changed', 'resource featured'])); ok(await b.del(`/market/manage/staff/${r.me.id}`)); expect((await r.get('/market/manage/queue')).status).toBe(403)
  })
  it('keeps reviewers away from what is about their own work', async () => {
    const { b, maker, id } = await shelf(at), buyer = await Person.join(at, 'Buyer'); ok(await b.put('/market/manage/staff', { who: maker.me.username }))
    const next = await offer(maker, { title: 'My own work' }); ok(await send(maker, next)); const v = ok(await b.get('/market/manage/queue')).items.find((x: Any) => x.item === next)
    expect(ok(await maker.get('/market/manage/queue')).items.some((x: Any) => x.item === next)).toBe(false); expect((await maker.post(`/market/manage/versions/${v.id}/decide`, { to: 'live' })).body.code).toBe('own'); expect((await buyer.get(`/market/items/${next}`)).status).toBe(404)
    const { id: rid } = ok(await new Person(at).post('/market/reports', { about: 'item', id, reason: 'copyright', text: 'These are my drawings from last year.', original: 'https://rights.example/work', name: 'Ada Example', email: 'ada@rights.example', honest: true, owner: true })); expect(JSON.stringify(ok(await maker.get('/market/manage/reports')))).not.toContain(rid); expect((await maker.post(`/market/manage/reports/${rid}`, { to: 'dismissed', text: 'Nothing to see here' })).status).toBe(403); expect(ok(await b.get('/market/manage/reports')).items.some((x: Any) => x.id === rid)).toBe(true)
    ok(await buyer.post(`/market/items/${id}/get`, { licence: 'commercial' })); ok(await buyer.put(`/market/items/${id}/review`, { stars: 1, body: 'Not what it says' })); const bad = ok(await b.get('/market/manage/reviews')).items.find((x: Any) => x.item === id)
    expect(JSON.stringify(ok(await maker.get('/market/manage/reviews')))).not.toContain(bad.id); expect((await maker.patch(`/market/manage/reviews/${bad.id}`, { hidden: true, reason: 'I do not like it' })).status).toBe(403)
    ok(await b.patch(`/market/manage/items/${id}`, { hidden: 'removed', reason: 'It broke the rules' })); expect((await maker.patch(`/market/manage/items/${id}`, { hidden: '' })).status).toBe(403); expect((await buyer.get(`/market/items/${id}`)).status).toBe(404)
    // With one administrator and nobody else, somebody still has to be able to start.
    const own = await offer(b, { title: 'From the administrator' }); ok(await send(b, own)); await approve(b, own); ok(await buyer.get(`/market/items/${own}`))
  })
  it('closes a maker with everything they offer', async () => {
    const { b, maker, id } = await shelf(at); ok(await b.patch(`/market/manage/creators/${maker.me.id}`, { blocked: true })); expect((await new Person(at).get(`/market/items/${id}`)).status).toBe(404); expect((await new Person(at).get(`/market/creators/${maker.me.username}`)).status).toBe(404); expect((await maker.post('/market/items', { kind: 'template', category: 'templates' })).status).toBe(403)
  })
  it('can hide, rename and add categories', async () => {
    const { b, maker } = await shelf(at, { category: 'posters', title: 'Poster in a hidden place' }), g = new Person(at), ids = async () => ok(await g.get('/market/home')).categories.map((c: Any) => c.id); ok(await b.put('/market/manage/categories/posters', { hidden: true })); expect(await ids()).not.toContain('posters'); expect(ok(await g.get('/market/search?q=hidden+place')).total).toBe(0); expect((await maker.post('/market/items', { kind: 'template', category: 'posters' })).status).toBe(400)
    ok(await b.del('/market/manage/categories/posters')); expect(await ids()).toContain('posters'); expect((await b.put('/market/manage/categories/knitting', { name: 'Knitting' })).status).toBe(400); ok(await b.put('/market/manage/categories/knitting', { name: 'Knitting', files: ['pdf'], place: 1 })); expect((await ids())[1]).toBe('knitting'); ok(await b.del('/market/manage/categories/knitting'))
  })
})

describe('money', () => {
  const notice = (n: object, key = KEY) => { const raw = JSON.stringify(n); return fetch(`${paid.url}/api/workspace/market/pay/testpay`, { method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'x-sig': createHmac('sha256', key).update(raw).digest('hex') } }).then((r) => r.status) }
  const sale = async () => { const s = await shelf(paid), p = await Person.join(paid, 'Buyer'); ok(await s.maker.patch(`/market/items/${s.id}`, { plan: 'paid', price: 1000, currency: 'USD' })); const o = ok(await p.post(`/market/items/${s.id}/buy`, { price: 1000, currency: 'USD', licence: 'commercial' })); return { ...s, p, o, pay: o.url.split('/').pop() as string } }
  const get = (p: Person, id: string) => p.post(`/market/items/${id}/get`, { licence: 'commercial' })
  it('opens nothing until the payment service confirms it with its signature', async () => {
    const { p, id, pay, maker } = await sale(); expect((await get(p, id)).status).toBe(402); expect(ok(await maker.get('/market/me/earnings')).sales).toEqual([]); expect(await notice({ id: pay, type: 'paid', cents: 1000, currency: 'USD' }, 'wrong')).toBe(400); expect((await get(p, id)).status).toBe(402)
    expect(await notice({ id: pay, type: 'paid', cents: 1, currency: 'USD' })).toBe(200); expect((await get(p, id)).status).toBe(402); await notice({ id: pay, type: 'paid', cents: 1000, currency: 'USD' }); await notice({ id: pay, type: 'paid', cents: 1000, currency: 'USD' }); ok(await get(p, id))
    expect(ok(await maker.get('/market/me/earnings'))).toMatchObject({ connected: true, percent: 20, balances: [{ sales: 1, gross: 1000, fees: 200, net: 800, pending: 0, available: 800 }] }); expect(ok(await p.get('/market/me/orders')).items).toMatchObject([{ state: 'paid', price: 1000 }]); expect((await maker.del(`/market/items/${id}`)).body.code).toBe('bought'); expect(ok(await p.get(`/market/items/${id}`)).mine.got.how).toBe('bought')
  })
  it('takes access and earnings back when the money went back', async () => {
    const { p, id, pay, maker } = await sale(); await notice({ id: pay, type: 'paid', cents: 1000, currency: 'USD' }); await notice({ id: pay, type: 'refunded', cents: 400, currency: 'USD' }); ok(await get(p, id)); expect(ok(await maker.get('/market/me/earnings')).balances[0]).toMatchObject({ refunds: 400, net: 480 })
    await notice({ id: pay, type: 'refunded', cents: 1000, currency: 'USD' }); expect((await get(p, id)).status).toBe(402); expect(ok(await maker.get('/market/me/earnings')).balances[0]).toMatchObject({ refunds: 1000, net: 0, available: 0 })
  })
  it('pays out once, and does not free the money again when nobody knows whether it arrived', async () => {
    const { pay, maker } = await sale(); await notice({ id: pay, type: 'paid', cents: 1000, currency: 'USD' }); const ask = () => maker.post('/market/me/payouts', { currency: 'USD' }), two = await Promise.all([ask(), ask()]); expect(two.map((r) => r.status).sort()).toEqual([200, 409]); expect(ok(await maker.get('/market/me/earnings'))).toMatchObject({ balances: [{ paidOut: 800, available: 0 }], payouts: [{ amount: 800, state: 'sent' }] })
    const other = await sale(); await notice({ id: other.pay, type: 'paid', cents: 1000, currency: 'USD' }); down = true; try { expect(ok(await other.maker.post('/market/me/payouts', { currency: 'USD' })).state).toBe('unsure') } finally { down = false } expect((await other.maker.post('/market/me/payouts', { currency: 'USD' })).status).toBe(409)
  })
  it('asks again when the price changed, and writes nothing down when the service is away', async () => {
    const s = await shelf(paid), p = await Person.join(paid, 'Buyer'); ok(await s.maker.patch(`/market/items/${s.id}`, { plan: 'paid', price: 1000, currency: 'USD', sale: 700 })); const buy = (price: number) => p.post(`/market/items/${s.id}/buy`, { price, currency: 'USD', licence: 'commercial' }); expect((await buy(1000)).body.code).toBe('price'); down = true; try { expect((await buy(700)).status).toBe(502) } finally { down = false } ok(await buy(700)); expect((await s.maker.patch(`/market/items/${s.id}`, { plan: 'paid', price: 1000, sale: 1000 })).status).toBe(400)
  })
})

describe('files', () => {
  it('are kept while a version uses them and cleared when none does', async () => {
    const { maker, id } = await shelf(at), stray = ok(await maker.ask('PUT', `/market/items/${id}/files/stray-file`, png(), about({ name: 'x.png', mime: 'image/png' }))); at.work.db.run('UPDATE market_files SET at = 1 WHERE item_id = ?', id); await at.work.tidy(); expect(at.work.db.get('SELECT 1 FROM market_files WHERE id = ?', stray.id)).toBeUndefined()
    const left = at.work.db.all('SELECT hash FROM market_files WHERE item_id = ?', id) as Any[]; expect(left).toHaveLength(2); for (const f of left) expect(at.work.usedFiles().has(f.hash)).toBe(true); ok(await maker.del(`/market/items/${id}`)); for (const f of left) expect(at.work.usedFiles().has(f.hash)).toBe(false)
  })
})

describe('many resources', () => {
  it('stay quick to open and to search, page by page', async () => {
    const big = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } })
    try {
      const { b, id } = await shelf(big), db = big.work.db, copy = (table: string, row: Any) => { const k = Object.keys(row); db.run(`INSERT INTO ${table} (${k.join()}) VALUES (${k.map(() => '?').join()})`, ...Object.values(row) as Any[]) }
      const item = db.get('SELECT * FROM market_items WHERE id = ?', id) as Any, version = db.get('SELECT * FROM market_versions WHERE item_id = ?', id) as Any
      db.run('BEGIN'); for (let i = 0; i < 5000; i++) { const key = `bulk${String(i).padStart(12, '0')}`; copy('market_items', { ...item, id: key }); copy('market_versions', { ...version, id: `v${key}`, item_id: key, title: `Lantern ${i}`, tags: 'light' }) } db.run('COMMIT')
      // Any change makes the server read the shelves again.
      const other = await Person.join(big, 'Other'), last = await offer(other, { title: 'One more' }); ok(await send(other, last)); await approve(b, last)
      const g = new Person(big), time = async (path: string): Promise<[Any, number]> => { const t = performance.now(), r = ok(await g.get(path)); return [r, performance.now() - t] }
      const [front, first] = await time('/market/home'), [, second] = await time('/market/home'), [found, search] = await time('/market/search?q=lantern&page=3'), [, typo] = await time('/market/suggest?q=lantrn')
      console.log(`5,000 resources: front ${first.toFixed(0)} ms, again ${second.toFixed(0)} ms, search ${search.toFixed(0)} ms, suggestions ${typo.toFixed(0)} ms`)
      expect(front.total).toBe(5002); expect(front.recent.length).toBeLessThanOrEqual(12); expect(found).toMatchObject({ total: 5000, page: 3 }); expect(found.items).toHaveLength(24)
      expect(first).toBeLessThan(3000); for (const t of [second, search, typo]) expect(t).toBeLessThan(1500)
    } finally { await big.stop() }
  })
})
