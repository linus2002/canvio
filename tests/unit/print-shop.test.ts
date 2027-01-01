import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { printProviders } from '../../server/print/providers.mjs'
import { PlatformError } from '../../server/social/net.mjs'
import { Person, run, type Any, type Running } from './workspace.kit'

/* Ordering prints, with a stand-in for the print company. CANVIO ships without a real one. */

const PDF = new TextEncoder().encode('%PDF-1.6\nnot a real page, but it starts like one\n%%EOF')
const item = { product: 'cards', size: 'eu', paper: 'matt', finish: 'none', quantity: 250, pages: 2 }, address = { name: 'Ann Reader', line1: '4 Mill Lane', city: 'Lakeview', postcode: '2040', country: 'nl' }
function shop(change: Any = {}) {
  const got: Any[] = [], eur = (cents: number) => ({ cents, currency: 'EUR' })
  return { got, press: {
    id: 'press', name: 'Test Press', pays: 'page',
    products: async () => [{ id: 'cards', name: 'Cards', product: 'business-card', sizes: [{ id: 'eu', name: '85 × 55', w: 85, h: 55, bleed: 3 }], papers: [{ id: 'matt', name: 'Matt' }], finishes: [{ id: 'none', name: 'None' }], quantities: [100, 250], pages: { min: 1, max: 2 } }],
    quote: async (q: Any) => { got.push(['quote', q]); return { price: eur(2150), shipping: [{ id: 'post', name: 'Post', price: eur(495), days: 4 }], until: Date.now() + 60_000 } },
    submit: async (o: Any) => { got.push(['submit', { ...o, file: Buffer.from(await o.file.arrayBuffer()).toString() }]); return { id: 'TP-1', status: 'placed', payAt: 'https://pay.press.example/TP-1' } },
    status: async () => ({ status: 'shipped', tracking: { url: 'https://track.example/9', code: 'NL9' } }),
    cancel: async () => ({ status: 'cancelled' }), ...change,
  } }
}
let at: Running
const open = async (press?: Any) => { at = await run({ options: { printFresh: 0, ...(press ? { printProviders: { press } } : {}) } }); return Person.join(at, 'Ann') }
afterEach(() => at.stop())
const send = (p: Person, id: string, total: string, body: Uint8Array = PDF, type = 'application/pdf') => p.ask('POST', `/print/orders/${id}/submit?total=${total}`, body, { 'content-type': type })
const ready = async (p: Person): Promise<Any> => { const q = (await p.post('/print/quotes', { provider: 'press', item, to: { country: 'nl' } })).body; return (await p.patch(`/print/orders/${q.id}`, { shipping: 'post', address })).body }

describe('without a print company', () => {
  it('there is nothing to order from', async () => {
    const ann = await open()
    expect(printProviders(() => undefined, {})).toEqual({})
    expect((await ann.get('/print/providers')).body).toEqual([])
    expect((await ann.post('/print/quotes', { provider: 'press', item, to: { country: 'nl' } })).status).toBe(404)
    expect((await ann.post('/print/quotes', { provider: 'constructor', item, to: { country: 'nl' } })).status).toBe(404)
    expect((await new Person(at).get('/print/providers')).status).toBe(401)
  })
})

describe('an order', () => {
  it('goes from a price to a parcel, only on the word of the company', async () => {
    const s = shop(), ann = await open(s.press), o = await ready(ann)
    expect(o).toMatchObject({ status: 'quoted', total: { cents: 2645, currency: 'EUR' }, hasAddress: true, number: null })
    expect((await ann.get('/print/orders')).body).toEqual([]) // a price is not an order
    const done = (await send(ann, o.id, '2645EUR')).body
    expect(done).toMatchObject({ status: 'placed', number: 'TP-1', payAt: 'https://pay.press.example/TP-1' })
    const [, sent] = s.got.find((x) => x[0] === 'submit')!
    expect(sent).toMatchObject({ ref: o.id, item, shipping: 'post', price: { cents: 2645, currency: 'EUR' }, to: { name: 'Ann Reader', country: 'NL' } })
    expect(sent.file).toContain('%PDF-1.6')
    expect((await ann.get(`/print/orders/${o.id}`)).body).toMatchObject({ status: 'shipped', tracking: { url: 'https://track.example/9', code: 'NL9' } })
    expect((await send(ann, o.id, '2645EUR')).status).toBe(409) // never twice
  })
  it('keeps the address locked and out of every answer', async () => {
    const ann = await open(shop().press), o = await ready(ann)
    expect(JSON.stringify(o)).not.toContain('Mill Lane')
    const db = new DatabaseSync(join(at.dir, 'canvio.db')), row = db.prepare('SELECT * FROM print_orders').get() as Any
    db.close()
    expect(Buffer.from(row.address).includes('Mill Lane')).toBe(false)
  })
  it('belongs to one person', async () => {
    const ann = await open(shop().press), bob = await Person.join(at, 'Bob'), o = await ready(ann)
    expect((await bob.get(`/print/orders/${o.id}`)).status).toBe(404)
    expect((await bob.patch(`/print/orders/${o.id}`, { shipping: 'post', address })).status).toBe(404)
    expect((await send(bob, o.id, '2645EUR')).status).toBe(404)
    expect((await bob.post(`/print/orders/${o.id}/cancel`)).status).toBe(404)
  })
  it('needs the price that was shown, a place to go and a PDF', async () => {
    const s = shop(), ann = await open(s.press), o = await ready(ann)
    expect((await send(ann, o.id, '100EUR')).body.code).toBe('price')
    expect((await send(ann, o.id, '2645EUR', new TextEncoder().encode('<html>hello there</html>'))).status).toBe(415)
    expect((await send(ann, o.id, '2645EUR', PDF, 'text/html')).status).toBe(415)
    expect((await ann.patch(`/print/orders/${o.id}`, { shipping: 'post', address: { ...address, country: 'de' } })).body.code).toBe('price')
    const bare = (await ann.post('/print/quotes', { provider: 'press', item, to: { country: 'nl' } })).body
    expect((await send(ann, bare.id, 'nullEUR')).status).toBe(409)
    for (const bad of [{ quantity: 101 }, { size: 'us' }, { pages: 3 }, { product: 'mugs' }, { quantity: 2.5 }]) expect((await ann.post('/print/quotes', { provider: 'press', item: { ...item, ...bad }, to: { country: 'nl' } })).status, JSON.stringify(bad)).toBe(400)
    expect(s.got.filter((x) => x[0] === 'submit')).toHaveLength(0)
  })
  it('is refused at an old price', async () => {
    const ann = await open(shop({ quote: async () => ({ price: { cents: 1, currency: 'EUR' }, shipping: [{ id: 'post', name: 'Post', price: { cents: 1, currency: 'EUR' } }], until: Date.now() + 150 }) }).press), o = await ready(ann)
    await new Promise((ok) => setTimeout(ok, 200))
    expect((await send(ann, o.id, '2EUR')).body.code).toBe('price')
  })
  it('can be tried again after a clear no, and not after silence', async () => {
    let tries = 0
    const ann = await open(shop({ submit: async () => { if (++tries === 1) throw new PlatformError('refused', 'The PDF has no bleed.'); if (tries === 2) return { status: 'placed' }; throw new Error('should not be asked') } }).press), o = await ready(ann)
    const no = await send(ann, o.id, '2645EUR')
    expect([no.status, no.body.error]).toEqual([422, 'The PDF has no bleed.'])
    expect((await ann.get(`/print/orders/${o.id}`)).body).toMatchObject({ status: 'quoted', note: 'The PDF has no bleed.' })
    expect((await send(ann, o.id, '2645EUR')).status).toBe(502) // an answer without an order number proves nothing
    expect((await ann.get(`/print/orders/${o.id}`)).body).toMatchObject({ status: 'unsure', number: null })
    expect((await send(ann, o.id, '2645EUR')).body.code).toBe('unsure')
    expect(tries).toBe(2)
  })
  it('does not take odd answers for a price or a state', async () => {
    const odd = [{ price: { cents: 12.5, currency: 'EUR' } }, { price: { cents: 100, currency: 'euro' } }, { price: { cents: 100, currency: 'USD' } }, { shipping: [] }, { until: 5 }]
    let n = 0
    const ok = { price: { cents: 100, currency: 'EUR' }, shipping: [{ id: 'post', name: 'Post', price: { cents: 1, currency: 'EUR' } }], until: Date.now() + 60_000 }
    const ann = await open(shop({ quote: async () => ({ ...ok, ...odd[n++] }), submit: async () => ({ id: 'X', status: 'flying', payAt: 'javascript:alert(1)' }) }).press)
    for (const o of odd) expect((await ann.post('/print/quotes', { provider: 'press', item, to: { country: 'nl' } })).status, JSON.stringify(o)).toBe(502)
    const o = await ready(ann)
    expect((await send(ann, o.id, '101EUR')).status).toBe(502)
    expect((await ann.get(`/print/orders/${o.id}`)).body).toMatchObject({ status: 'unsure', payAt: null })
  })
  it('can be cancelled while the company allows it', async () => {
    const ann = await open(shop({ status: async () => ({ status: 'placed' }) }).press), o = await ready(ann)
    await send(ann, o.id, '2645EUR')
    expect((await ann.get(`/print/orders/${o.id}`)).body.canCancel).toBe(true)
    expect((await ann.post(`/print/orders/${o.id}/cancel`)).body.status).toBe('cancelled')
    expect((await ann.post(`/print/orders/${o.id}/cancel`)).status).toBe(409)
  })
})
