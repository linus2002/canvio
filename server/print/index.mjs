import { PlatformError, net, short } from '../social/net.mjs'
import { matches } from '../workspace/filetypes.mjs'
import { Refused, id as asId, isId, missing, num, oneOf, text } from '../workspace/http.mjs'
import { uid, vault as makeVault } from '../workspace/secrets.mjs'
import { randomBytes } from 'node:crypto'
import { printProviders } from './providers.mjs'

const MOST_FILE = 400 * 1024 * 1024, MINUTE = 60_000
/** What an order can be. Only an answer of the company moves it on from "sending". */
export const ORDER_STATES = ['quoted', 'sending', 'placed', 'printing', 'shipped', 'delivered', 'cancelled', 'refused', 'unsure']
const FROM_COMPANY = ['placed', 'printing', 'shipped', 'delivered', 'cancelled', 'refused']
const DONE = ['delivered', 'cancelled', 'refused']
const STATUS = { auth: 503, limit: 429, temporary: 502, refused: 422, unsure: 502 }

/* What a company says is checked too, so a mistake on its side cannot turn into a wrong price on ours. */
const broken = (p) => new PlatformError('temporary', `${p.name} gave an answer that could not be read.`)
const money = (p, v) => { if (!v || !Number.isSafeInteger(v.cents) || v.cents < 0 || !/^[A-Z]{3}$/.test(v.currency)) throw broken(p); return { cents: v.cents, currency: v.currency } }
const webPage = (v) => { try { const u = new URL(v); return u.protocol === 'https:' ? u.href : null } catch { return null } }
const choices = (v) => (Array.isArray(v) ? v.slice(0, 200).filter((x) => typeof x?.id === 'string' && x.id).map((x) => ({ id: x.id.slice(0, 80), name: short(x.name ?? x.id, 120) })) : [])
const cleanProduct = (v) => ({
  id: String(v.id).slice(0, 80), name: short(v.name, 120), /** The matching product in CANVIO, when there is one. */ product: isId(v.product) || /^[a-z-]{2,40}$/.test(v.product ?? '') ? v.product : null,
  sizes: (Array.isArray(v.sizes) ? v.sizes : []).filter((s) => s?.id && s.w > 0 && s.h > 0).slice(0, 200).map((s) => ({ id: String(s.id).slice(0, 80), name: short(s.name ?? s.id, 120), w: Number(s.w), h: Number(s.h), bleed: Number(s.bleed) >= 0 ? Number(s.bleed) : null })),
  papers: choices(v.papers), finishes: choices(v.finishes), quantities: (Array.isArray(v.quantities) ? v.quantities : []).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 200),
  /** How many pages the file must have: fewest, most, and in steps of. */
  pages: { min: Number(v.pages?.min) || 1, max: Number(v.pages?.max) || 1, step: Number(v.pages?.step) || 1 },
})

/** Ordering prints. Without a company there is nothing here but an empty list, and the app shows no way to order. */
export function printShop(shared) {
  const { db, routes, access, events, files, limit, env, log, secret, sweepFiles, options } = shared
  const vault = makeVault(secret), companies = options.printProviders ?? printProviders(net({ log }).call, env), shelves = new Map()

  // A server that stopped in the middle of an order cannot know whether it arrived.
  db.run("UPDATE print_orders SET status = 'unsure', note = 'The order was interrupted. Ask the print company before you order again.' WHERE status = 'sending'")

  const company = (v) => { const p = typeof v === 'string' && Object.hasOwn(companies, v) ? companies[v] : null; if (!p) throw missing('This print company'); return p }
  async function ask(p, work) {
    try { return await work() } catch (e) {
      if (!(e instanceof PlatformError)) { log.error('print company failed', { provider: p.id, error: e }); throw new Refused(502, `${p.name} could not be reached. Try again later.`, 'temporary') }
      // A bad key is for whoever runs the server, not for the person who orders.
      const message = e.kind === 'auth' ? `${p.name} is not set up correctly on this server.` : e.message
      throw Object.assign(new Refused(STATUS[e.kind] ?? 502, message, e.kind), e.after ? { retry: e.after } : {})
    }
  }
  async function shelf(p) {
    const known = shelves.get(p.id)
    if (known && known.until > Date.now()) return known.list
    const list = await ask(p, async () => { const v = await p.products(); if (!Array.isArray(v)) throw broken(p); return v.filter((x) => x?.id).slice(0, 500).map(cleanProduct) })
    shelves.set(p.id, { list, until: Date.now() + 10 * MINUTE })
    return list
  }

  const card = (r) => ({
    id: r.id, provider: r.provider, providerName: companies[r.provider]?.name ?? r.provider, projectId: r.project_id, item: JSON.parse(r.item), quote: JSON.parse(r.quote), shipping: r.shipping, hasAddress: !!r.address,
    total: r.total === null ? null : { cents: r.total, currency: r.currency }, status: r.status, number: r.remote_id, payAt: r.pay_at, tracking: r.tracking ? JSON.parse(r.tracking) : null, note: r.note,
    canCancel: !!companies[r.provider]?.cancel && ['placed', 'printing'].includes(r.status), createdAt: r.created_at, updatedAt: r.updated_at,
  })
  const find = (c) => { const r = isId(c.params.id) && db.get('SELECT * FROM print_orders WHERE id = ? AND user_id = ?', c.params.id, c.user.id); if (!r) throw missing('This order'); return r }
  const set = (r, row) => { db.update('print_orders', r.id, { ...row, updated_at: Date.now() }); return card(db.get('SELECT * FROM print_orders WHERE id = ?', r.id)) }
  const priceOf = (r, way) => { const q = JSON.parse(r.quote), s = q.shipping.find((x) => x.id === way); if (!s) throw new Refused(400, 'Choose how it is sent.'); return q.price.cents + s.price.cents }
  /** What the company says about an order, put into our words. */
  const heard = (p, v) => {
    if (!FROM_COMPANY.includes(v?.status)) throw broken(p)
    const url = webPage(v.tracking?.url), code = short(v.tracking?.code ?? '', 80)
    return { status: v.status, ...(url || code ? { tracking: JSON.stringify({ url, code }) } : {}), ...(v.note ? { note: short(v.note) } : {}) }
  }

  routes.add('GET', '/print/providers', () => Object.values(companies).map((p) => ({ id: p.id, name: p.name, about: p.about ?? '', site: webPage(p.site), pays: p.pays === 'page' ? 'page' : 'account', countries: p.countries ?? null })))
  routes.add('GET', '/print/providers/:id/products', (c) => shelf(company(c.params.id)))

  /** A price from the company for one thing. It is kept, because an order may only be placed at a price that was shown. */
  routes.add('POST', '/print/quotes', async (c) => {
    limit.take(`print-quote:${c.user.id}`, 60, 3600)
    const b = await c.json(), p = company(b.provider), v = b.item ?? {}, product = (await shelf(p)).find((x) => x.id === v.product)
    if (!product) throw new Refused(400, `${p.name} does not print this.`)
    const one = (list, x, label) => (list.length ? oneOf(x, list.map((y) => y.id), label) : null)
    const item = { product: product.id, size: one(product.sizes, v.size, 'Size'), paper: one(product.papers, v.paper, 'Paper'), finish: one(product.finishes, v.finish, 'Finish'), quantity: num(v.quantity, 'Quantity', 1, 1_000_000), pages: num(v.pages, 'Pages', product.pages.min, product.pages.max) }
    if (!Number.isInteger(item.quantity) || (product.quantities.length && !product.quantities.includes(item.quantity))) throw new Refused(400, 'This quantity is not offered.')
    if ((item.pages - product.pages.min) % product.pages.step) throw new Refused(400, 'This number of pages cannot be printed.')
    const to = { country: text(b.to?.country, 'Country', { min: 2, max: 2 }).toUpperCase(), postcode: text(b.to?.postcode ?? '', 'Postcode', { max: 20 }) }, project = b.projectId ? access.project(asId(b.projectId), c.user.id, 'view').id : null
    const q = await ask(p, async () => {
      const a = await p.quote({ item, to }), price = money(p, a?.price), shipping = (Array.isArray(a.shipping) ? a.shipping : []).slice(0, 20).map((s) => ({ id: String(s.id).slice(0, 80), name: short(s.name, 120), price: money(p, s.price), days: Number(s.days) > 0 ? Number(s.days) : null }))
      // Adding up two currencies would give a number that is wrong.
      if (!shipping.length || shipping.some((s) => s.price.currency !== price.currency) || !(a.until > Date.now())) throw broken(p)
      return { price, shipping, until: a.until }
    })
    const now = Date.now(), row = { id: uid(), user_id: c.user.id, project_id: project, provider: p.id, item: JSON.stringify(item), country: to.country, quote: JSON.stringify(q), currency: q.price.currency, status: 'quoted', created_at: now, updated_at: now }
    db.insert('print_orders', row)
    return card(db.get('SELECT * FROM print_orders WHERE id = ?', row.id))
  })

  /** Where it goes and how. The address is locked away like a key is, and never sent back. */
  routes.add('PATCH', '/print/orders/:id', async (c) => {
    const r = find(c), b = await c.json(), a = b.address ?? {}
    if (r.status !== 'quoted') throw new Refused(409, 'This order has been placed already.')
    const way = text(b.shipping, 'Shipping', { min: 1, max: 80 }), total = priceOf(r, way)
    const to = { name: text(a.name, 'Name', { min: 1, max: 120 }), company: text(a.company ?? '', 'Company', { max: 120 }), line1: text(a.line1, 'Street', { min: 1, max: 160 }), line2: text(a.line2 ?? '', 'Address line 2', { max: 160 }), city: text(a.city, 'City', { min: 1, max: 120 }), region: text(a.region ?? '', 'Region', { max: 120 }), postcode: text(a.postcode ?? '', 'Postcode', { max: 20 }), country: text(a.country, 'Country', { min: 2, max: 2 }).toUpperCase(), phone: text(a.phone ?? '', 'Phone', { max: 40 }) }
    if (to.country !== r.country) throw new Refused(409, 'The price was for another country. Ask for a new price.', 'price')
    return set(r, { shipping: way, total, address: vault.lock(to, r.id) })
  })

  /** Places the order with the print-ready PDF in the request. `total` is the price the person agreed to. */
  routes.add('POST', '/print/orders/:id/submit', async (c) => {
    limit.take(`print-order:${c.user.id}`, 20, 86_400)
    const r = find(c), p = company(r.provider), part = randomBytes(8).toString('hex')
    if (!['quoted', 'sending', 'unsure'].includes(r.status)) throw new Refused(409, 'This order has been placed already.')
    if (r.status !== 'quoted') throw new Refused(409, `It is not certain whether ${p.name} has this order. Ask them before you order again.`, 'unsure')
    const to = r.address && vault.open(r.address, r.id)
    if (!to) throw new Refused(409, 'Fill in where it goes first.')
    if (JSON.parse(r.quote).until < Date.now()) throw new Refused(409, 'This price is no longer valid. Ask for a new one.', 'price')
    if (c.query.get('total') !== `${r.total}${r.currency}`) throw new Refused(409, 'The price has changed. Look at it again before you order.', 'price')
    if (c.req.headers['content-type'] !== 'application/pdf') throw new Refused(415, 'Only a PDF can be printed.')
    let hash
    try { await files.append(part, c.req, 0, MOST_FILE); hash = (await files.adopt(part)).hash } catch (e) { await files.drop(part); throw e }
    try {
      if (!matches('application/pdf', await files.head(hash))) throw new Refused(415, 'Only a PDF can be printed.')
      // From here on a second press of the button finds the order taken.
      if (!db.run("UPDATE print_orders SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'quoted' AND updated_at = ?", Date.now(), r.id, r.updated_at).changes) throw new Refused(409, 'This order is being placed already, or was changed in another window.')
      let out
      try {
        const v = await p.submit({ ref: r.id, item: JSON.parse(r.item), to, shipping: r.shipping, price: { cents: r.total, currency: r.currency }, file: await files.blob(hash, 'application/pdf'), name: `order-${r.id}.pdf` })
        // Without a number from the company there is no proof that it has the order.
        if (!v?.id) throw new PlatformError('unsure', `${p.name} did not confirm the order.`)
        out = { remote_id: String(v.id).slice(0, 120), pay_at: webPage(v.payAt), note: '', ...heard(p, v) }
      } catch (e) {
        // Only when the company clearly said no can it be tried again. Anything else may have arrived.
        const no = e instanceof PlatformError && ['refused', 'auth', 'limit'].includes(e.kind)
        set(r, no ? { status: 'quoted', note: short(e.message) } : { status: 'unsure', note: `${p.name} did not confirm the order. Ask them before you order again.` })
        events.audit('print order failed', { user: c.user.id, ip: c.ip, detail: { order: r.id, provider: p.id, sure: no } })
        return await ask(p, () => { throw e })
      }
      events.audit('print order placed', { user: c.user.id, ip: c.ip, detail: { order: r.id, provider: p.id } })
      return set(r, out)
    } finally { sweepFiles() }
  })

  routes.add('GET', '/print/orders', (c) => db.all("SELECT * FROM print_orders WHERE user_id = ? AND status <> 'quoted' ORDER BY created_at DESC LIMIT 200", c.user.id).map(card))
  /** Asks the company how far it is. When it does not answer, the last thing it said stays. */
  routes.add('GET', '/print/orders/:id', async (c) => {
    const r = find(c), p = companies[r.provider]
    if (!p || !r.remote_id || DONE.includes(r.status) || Date.now() - r.updated_at < (options.printFresh ?? MINUTE)) return card(r)
    limit.take(`print-status:${c.user.id}`, 120, 3600)
    try { return set(r, heard(p, await p.status(r.remote_id))) } catch (e) { log.warn('print order status failed', { provider: p.id, error: e }); return { ...card(r), stale: true } }
  })
  routes.add('POST', '/print/orders/:id/cancel', async (c) => {
    const r = find(c), p = company(r.provider)
    if (r.status === 'quoted') { db.run('DELETE FROM print_orders WHERE id = ?', r.id); return {} }
    if (!p.cancel || !r.remote_id || !['placed', 'printing'].includes(r.status)) throw new Refused(409, `This order cannot be cancelled here. Ask ${p.name}.`)
    const out = await ask(p, async () => heard(p, await p.cancel(r.remote_id)))
    events.audit('print order cancelled', { user: c.user.id, ip: c.ip, detail: { order: r.id, provider: p.id, status: out.status } })
    return set(r, out)
  })
}
