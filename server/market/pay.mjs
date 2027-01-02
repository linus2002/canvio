import { priceOf } from '../../shared/market.mjs'
import { Refused, missing, oneOf, readBody } from '../workspace/http.mjs'
import { uid } from '../workspace/secrets.mjs'
import { paymentProviders } from './providers.mjs'

const DAY = 86_400_000
const webPage = (v) => { try { const u = new URL(v); return u.protocol === 'https:' ? u.href : null } catch { return null } }

/**
 * Money. An order only counts as paid when the payment service says so in a message it signed. Until then it is
 * open, gives no access and is in no total.
 */
export function payments(ctx) {
  const { db, routes, env, options, limit, log, events, itemRow, version, isLive, has } = ctx
  const list = options.paymentProviders ?? paymentProviders(env), service = Object.values(list)[0]
  const percent = Math.min(90, Math.max(0, Number(options.marketFee ?? env.CANVIO_MARKET_FEE) || 0)), hold = Math.min(365, Math.max(0, Number(options.marketHold ?? env.CANVIO_MARKET_HOLD_DAYS ?? 14) || 0)) * DAY

  routes.add('POST', '/market/items/:id/buy', async (c) => {
    limit.take(`market-buy:${c.user.id}`, 30, 3600)
    const i = itemRow(c.params.id), b = await c.json()
    if (!service) throw new Refused(503, 'No payment service is connected to this CANVIO, so nothing can be bought yet.', 'no-payments')
    if (!isLive(i) || i.plan !== 'paid') throw missing('This resource')
    if (i.creator_id === c.user.id || has(c.user.id, i.id)) throw new Refused(409, 'You have this already.', 'have')
    const v = version(i.id, i.live), price = priceOf({ price: i.price, sale: i.sale, saleUntil: i.sale_until }), now = Date.now()
    if (b.price !== price || b.currency !== i.currency) throw new Refused(409, 'The price has changed. Look at it again before you buy.', 'price')
    if (b.licence !== v.licence) throw new Refused(409, 'The terms of this resource changed. Read them again.', 'licence')
    const o = { id: uid(), item_id: i.id, title: v.title, buyer_id: c.user.id, creator_id: i.creator_id, provider: service.id, price, fee: Math.round(price * percent / 100), currency: i.currency, licence: v.licence, state: 'open', created_at: now, updated_at: now }
    let page
    try { page = await service.checkout({ ref: o.id, title: v.title, price: { cents: price, currency: i.currency }, fee: o.fee, seller: i.creator_id, back: `${c.origin}/market/item/${i.id}` }) } catch (e) { log.error('checkout failed', { provider: service.id, error: e }); throw new Refused(502, `${service.name} could not be reached. Nothing was paid.`, 'temporary') }
    const url = webPage(page?.url)
    if (!page?.id || !url) throw new Refused(502, `${service.name} gave an answer that could not be read. Nothing was paid.`, 'temporary')
    db.insert('market_orders', { ...o, remote_id: String(page.id).slice(0, 200) })
    return { order: o.id, url }
  })

  routes.add('POST', '/market/pay/:provider', { guest: true, signed: true }, async (c) => {
    limit.take(`market-pay:${c.ip}`, 600, 60)
    const p = typeof c.params.provider === 'string' && Object.hasOwn(list, c.params.provider) ? list[c.params.provider] : null
    if (!p) throw missing('This payment service')
    const raw = await readBody(c.req, 1024 * 1024)
    let n
    try { n = await p.notice(c.req.headers, raw) } catch { events.audit('market payment message refused', { ip: c.ip, detail: { provider: p.id } }); throw new Refused(400, 'This message could not be checked.') }
    if (!n) return {}
    const now = Date.now()
    if (n.payout) { const r = db.get('SELECT * FROM market_payouts WHERE provider = ? AND remote_id = ?', p.id, String(n.payout)); if (r && ['sent', 'unsure'].includes(r.state)) db.update('market_payouts', r.id, { state: oneOf(n.state, ['paid', 'failed'], 'State'), note: String(n.note ?? '').slice(0, 300), updated_at: now }); return {} }
    const o = db.get('SELECT * FROM market_orders WHERE provider = ? AND remote_id = ?', p.id, String(n.id))
    // Services send the same message more than once, and not always in order. Each one is only acted on once.
    if (!o) return {}
    if (n.type === 'paid' && o.state === 'open') {
      if (n.cents !== o.price || n.currency !== o.currency) { log.error('payment does not match its order', { provider: p.id, order: o.id }); events.audit('market payment does not match', { user: o.buyer_id, detail: { order: o.id } }); return {} }
      db.tx(() => { db.update('market_orders', o.id, { state: 'paid', paid_at: now, updated_at: now, ...(Number.isSafeInteger(n.fee) && n.fee >= 0 && n.fee <= o.price ? { fee: n.fee } : {}) }); if (o.item_id && o.buyer_id) ctx.give(o.buyer_id, itemRow(o.item_id), 'bought') })
      events.audit('market order paid', { user: o.buyer_id, detail: { order: o.id, provider: p.id } })
      if (o.creator_id) events.notify([o.creator_id], 'market-sold', { actor: o.buyer_id, data: { item: o.item_id, title: o.title } })
    } else if (n.type === 'refunded' && o.state === 'paid' && Number.isSafeInteger(n.cents) && n.cents > 0) {
      const all = n.cents >= o.price
      db.tx(() => { db.update('market_orders', o.id, { refunded: Math.min(n.cents, o.price), state: all ? 'refunded' : 'paid', updated_at: now }); if (all) db.run('UPDATE market_access SET ended_at = ? WHERE user_id = ? AND item_id = ?', now, o.buyer_id, o.item_id) })
      ctx.changed()
      events.audit('market order refunded', { user: o.buyer_id, detail: { order: o.id, provider: p.id } })
    } else if (n.type === 'failed' && o.state === 'open') db.update('market_orders', o.id, { state: 'failed', updated_at: now })
    return {}
  })

  routes.add('GET', '/market/me/orders', (c) => ({ items: db.all("SELECT * FROM market_orders WHERE buyer_id = ? AND state <> 'open' ORDER BY created_at DESC LIMIT 300", c.user.id).map((o) => ({ id: o.id, item: o.item_id, title: o.title, price: o.price, currency: o.currency, refunded: o.refunded, licence: o.licence, state: o.state, at: o.paid_at ?? o.created_at, by: list[o.provider]?.name ?? o.provider })) }))

  /** Sales are an estimate while they can still be given back. After that they are confirmed and can be paid out. */
  function balance(userId) {
    const now = Date.now(), by = new Map(), at = (cur) => { if (!by.has(cur)) by.set(cur, { currency: cur, sales: 0, gross: 0, refunds: 0, fees: 0, net: 0, pending: 0, paidOut: 0, available: 0 }); return by.get(cur) }
    for (const o of db.all("SELECT * FROM market_orders WHERE creator_id = ? AND state IN ('paid','refunded')", userId)) {
      const b = at(o.currency), kept = o.price - o.refunded, fee = o.price ? Math.round(o.fee * kept / o.price) : 0, net = kept - fee
      b.sales++; b.gross += o.price; b.refunds += o.refunded; b.fees += fee; b.net += net
      if (now - o.paid_at < hold) b.pending += net
    }
    for (const p of db.all("SELECT currency, SUM(amount) AS n FROM market_payouts WHERE creator_id = ? AND state <> 'failed' GROUP BY currency", userId)) at(p.currency).paidOut = p.n
    for (const b of by.values()) b.available = Math.max(0, b.net - b.pending - b.paidOut)
    return [...by.values()]
  }
  routes.add('GET', '/market/me/earnings', (c) => ({
    connected: !!service, provider: service?.name ?? null, percent, holdDays: hold / DAY, canPayOut: !!service?.payout, balances: balance(c.user.id),
    sales: db.all("SELECT * FROM market_orders WHERE creator_id = ? AND state IN ('paid','refunded') ORDER BY paid_at DESC LIMIT 200", c.user.id).map((o) => ({ id: o.id, title: o.title, item: o.item_id, price: o.price, fee: o.fee, refunded: o.refunded, currency: o.currency, state: o.state, at: o.paid_at, confirmed: Date.now() - o.paid_at >= hold })),
    payouts: db.all('SELECT id, amount, currency, state, note, created_at AS at FROM market_payouts WHERE creator_id = ? ORDER BY created_at DESC LIMIT 100', c.user.id),
  }))
  routes.add('POST', '/market/me/payouts', async (c) => {
    limit.take(`market-payout:${c.user.id}`, 10, 3600)
    const b = await c.json()
    if (!service?.payout) throw new Refused(503, 'No payment service that can pay you is connected to this CANVIO.', 'no-payments')
    const now = Date.now(), cur = String(b.currency), id = uid()
    // Written down before anything is sent, in one step, so two requests cannot pay the same money twice.
    const amount = db.tx(() => { const n = balance(c.user.id).find((x) => x.currency === cur)?.available ?? 0; if (n > 0) db.insert('market_payouts', { id, creator_id: c.user.id, provider: service.id, amount: n, currency: cur, state: 'sending', created_at: now, updated_at: now }); return n })
    if (amount <= 0) throw new Refused(409, 'There is nothing to pay out yet.')
    let next
    try { const r = await service.payout({ ref: id, seller: c.user.id, cents: amount, currency: cur }); if (!r?.id) throw new Error('no number'); next = { remote_id: String(r.id).slice(0, 200), state: r.state === 'paid' ? 'paid' : 'sent' } } catch (e) {
      log.error('payout failed', { provider: service.id, error: e })
      // Only a clear no frees the money again. Anything else may have arrived.
      next = e?.refused ? { state: 'failed', note: String(e.message).slice(0, 300) } : { state: 'unsure', note: `${service.name} did not confirm this payout. Ask an administrator before you try again.` }
    }
    db.update('market_payouts', id, { ...next, updated_at: Date.now() })
    events.audit('market payout', { user: c.user.id, ip: c.ip, detail: { payout: id, state: next.state } })
    return db.get('SELECT id, amount, currency, state, note, created_at AS at FROM market_payouts WHERE id = ?', id)
  })
  // A server that stopped in the middle of a payout cannot know whether it arrived.
  db.run("UPDATE market_payouts SET state = 'unsure', note = 'This payout was interrupted. Ask an administrator before you try again.' WHERE state = 'sending'")

  return { sells: () => !!service, members: () => !!service?.member, member: async (userId) => !!service?.member && (await service.member(userId)) === true, soldSince: (userId, at) => new Map(db.all("SELECT item_id AS id, COUNT(*) AS n FROM market_orders WHERE creator_id = ? AND state = 'paid' AND paid_at >= ? AND item_id IS NOT NULL GROUP BY item_id", userId, at).map((r) => [r.id, r.n])) }
}
