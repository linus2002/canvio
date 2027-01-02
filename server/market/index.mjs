import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { CATEGORIES, CURRENCIES, FILES, LICENCES, LICENCE_IDS, MOST, PROJECTS, REASONS, forOthers, mimesOf, priceOf, webLink } from '../../shared/market.mjs'
import { rank } from '../../shared/rank.mjs'
import { cleanPlay } from '../../shared/play.mjs'
import { cleanPrint } from '../../shared/print.mjs'
import { cleanSheets } from '../../shared/sheets.mjs'
import { plain } from '../../shared/words.mjs'
import { pure } from '../library/catalogue.mjs'
import { knownType, matches } from '../workspace/filetypes.mjs'
import { Refused, denied, email, id as asId, isId, missing, num, oneOf, text } from '../workspace/http.mjs'
import { uid, vault as makeVault } from '../workspace/secrets.mjs'
import { manage } from './manage.mjs'
import { payments } from './pay.mjs'

const DAY = 86_400_000, BIG = 40 * 1024 * 1024
const today = () => Math.floor(Date.now() / DAY)
const PAGE_KEYS = ['id', 'name', 'background', 'objects', 'notes', 'transition', 'duration', 'hidden', 'transitionDuration', 'collage', 'locked', 'size', 'popup', 'section']
/** Versions somebody can still work on. An item has at most one of them, next to the one everybody sees. */
const OPEN = "('draft','waiting','changes','rejected')"

/**
 * The marketplace. What people see is always a version that was looked at: a maker works on the next one while
 * the last one stays up, and every version holds its own copy, so the project it came from is never touched.
 */
export function market(shared) {
  const { db, routes, events, files, limit, people, access, sweepFiles, finishUpload, room, options, secret, log } = shared
  const vault = makeVault(secret), zip = (v) => gzipSync(JSON.stringify(v)), unzip = (b) => JSON.parse(gunzipSync(b))

  /* Who may do what */

  const isBoss = (u) => !!u?.admin, isStaff = (u) => !!u && (!!u.admin || !!db.get('SELECT 1 FROM market_staff WHERE user_id = ?', u.id))
  const boss = (c) => { if (!isBoss(c.user)) throw denied('Only an administrator of this CANVIO can do this.') }
  const staff = (c) => { if (!isStaff(c.user)) throw denied('Only people who look after the marketplace can do this.') }
  const staffIds = () => db.all('SELECT user_id AS id FROM market_staff UNION SELECT id FROM users WHERE admin = 1').map((r) => r.id)

  /* Categories: the built-in ones, as an administrator changed them, and added ones */

  let shelf
  const categories = () => (shelf ??= (() => {
    const own = new Map(db.all('SELECT * FROM market_categories').map((r) => [r.id, r]))
    const list = CATEGORIES.map((c, i) => { const r = own.get(c.id); own.delete(c.id); return { ...c, about: r?.about ?? '', place: r?.place ?? i * 10, hidden: r ? !!r.hidden : !!c.hidden, ...(r ? { name: r.name } : {}), built: true } })
    for (const r of own.values()) { const a = JSON.parse(r.accepts ?? '{}'); list.push({ id: r.id, name: r.name, one: r.name, about: r.about, place: r.place, hidden: !!r.hidden, projects: a.projects ?? [], files: a.files ?? [], built: false }) }
    return list.sort((a, b) => a.place - b.place)
  })())
  const categoryOf = (id) => categories().find((c) => c.id === id)

  /* What everybody can see, held as facts in memory until something changes */

  let shown
  const changed = () => { shown = undefined }
  const personOf = (id) => { const p = people.publicUser(id), c = db.get('SELECT verified, featured, blocked FROM market_creators WHERE user_id = ?', id); return p && { ...p, verified: !!c?.verified } }
  const picCard = (r) => { const a = JSON.parse(r.about); return { id: r.id, url: `/market/pics/${r.id}`, w: a.w ?? null, h: a.h ?? null } }
  const filesIn = (ids) => { const list = JSON.parse(ids); if (!list.length) return []; const by = new Map(db.all(`SELECT * FROM market_files WHERE id IN (${list.map(() => '?').join()})`, ...list).map((r) => [r.id, r])); return list.map((x) => by.get(x)).filter(Boolean) }
  const fileCard = (r) => ({ id: r.id, ref: r.ref, name: r.name, mime: r.mime, size: r.size, ...JSON.parse(r.about) })
  /** What a version says about itself. */
  const words = (v) => ({ title: v.title, about: v.about, category: v.category, tags: v.tags, licence: v.licence, terms: v.terms, credit: v.credit, note: v.note, n: v.n, state: v.state, reason: v.reason, facts: JSON.parse(v.facts), pics: filesIn(v.pics).map(picCard), sentAt: v.sent_at, decidedAt: v.decided_at, createdAt: v.created_at })
  const FULL = `SELECT i.*, v.id AS vid, v.n, v.title, v.about, v.category, v.tags, v.licence, v.facts, v.pics, v.files, v.decided_at,
    (SELECT COUNT(*) FROM market_access a WHERE a.item_id = i.id AND a.user_id <> i.creator_id) AS got, (SELECT COUNT(*) FROM market_saved s WHERE s.item_id = i.id) AS saves,
    (SELECT COUNT(*) FROM market_reviews r WHERE r.item_id = i.id AND r.hidden = 0) AS reviews, (SELECT AVG(stars) FROM market_reviews r WHERE r.item_id = i.id AND r.hidden = 0) AS stars
    FROM market_items i JOIN market_versions v ON v.item_id = i.id AND v.n = i.live`
  const card = (r) => {
    const facts = JSON.parse(r.facts), pics = filesIn(r.pics), c = categoryOf(r.category)
    return {
      id: r.id, kind: r.kind, name: r.title, category: r.category, type: `${c?.name ?? ''} ${c?.one ?? ''}`, group: '', tags: r.tags, licence: r.licence, plan: r.plan, price: r.price, currency: r.currency, sale: r.sale, saleUntil: r.sale_until,
      creator: personOf(r.creator_id), featured: !!r.featured, pick: !!r.pick, n: r.n, got: r.got, saves: r.saves, reviews: r.reviews, stars: r.stars === null ? null : Math.round(r.stars * 10) / 10, publishedAt: r.published_at, updatedAt: r.decided_at ?? r.updated_at,
      project: facts.kind ?? null, pages: facts.pages ?? null, width: facts.width ?? null, height: facts.height ?? null, duration: facts.duration ?? null, files: JSON.parse(r.files).length, pic: pics[0] ? picCard(pics[0]) : null, pics: pics.length,
    }
  }
  const live = () => (shown ??= db.all(`${FULL} WHERE i.hidden = '' AND NOT EXISTS (SELECT 1 FROM market_creators m WHERE m.user_id = i.creator_id AND m.blocked = 1) ORDER BY i.published_at DESC, i.rowid DESC`).map(card).filter((i) => !categoryOf(i.category)?.hidden))
  const counted = (from, to = today()) => { const m = new Map(); for (const r of db.all('SELECT item_id AS id, what, SUM(n) AS n FROM market_counts WHERE day > ? AND day <= ? GROUP BY item_id, what', from, to)) { const o = m.get(r.id) ?? { view: 0, get: 0, save: 0 }; o[r.what] = r.n; m.set(r.id, o) } return m }
  const weight = (o) => (o ? o.get * 4 + o.save * 2 + o.view * 0.2 : 0)
  const popular = (list) => { const n = counted(today() - 90); return [...list].sort((a, b) => weight(n.get(b.id)) - weight(n.get(a.id)) || b.publishedAt - a.publishedAt) }
  /** Used more in the last week than in an ordinary week before it. */
  const trending = () => { const t = today(), now = counted(t - 7), before = counted(t - 28, t - 7), up = (i) => weight(now.get(i.id)) - weight(before.get(i.id)) / 3; return live().filter((i) => (now.get(i.id)?.get ?? 0) + (now.get(i.id)?.save ?? 0) >= 2 && up(i) > 0).sort((a, b) => up(b) - up(a)) }

  const itemRow = (v) => { const r = db.get('SELECT * FROM market_items WHERE id = ?', asId(v, 'Resource')); if (!r) throw missing('This resource'); return r }
  const version = (itemId, n) => (n ? db.get('SELECT * FROM market_versions WHERE item_id = ? AND n = ?', itemId, n) : undefined)
  const openOf = (itemId) => db.get(`SELECT * FROM market_versions WHERE item_id = ? AND state IN ${OPEN}`, itemId)
  const mine = (c) => { const r = itemRow(c.params.id); if (r.creator_id !== c.user.id) throw missing('This resource'); return r }
  const isLive = (i) => !!i.live && !i.hidden && !db.get('SELECT 1 FROM market_creators WHERE user_id = ? AND blocked = 1', i.creator_id)
  const has = (userId, itemId) => (userId ? db.get('SELECT * FROM market_access WHERE user_id = ? AND item_id = ? AND ended_at IS NULL', userId, itemId) : undefined)
  const count = (itemId, what) => db.run('INSERT INTO market_counts (item_id, day, what, n) VALUES (?, ?, ?, 1) ON CONFLICT (item_id, day, what) DO UPDATE SET n = n + 1', itemId, today(), what)
  /** Once per person and day. Who it was is only known to this process, and forgotten at midnight. */
  let met = new Set(), metDay = 0
  const fresh = (c, what) => {
    if (metDay !== today()) { met = new Set(); metDay = today() }
    const key = createHash('sha256').update(`${c.user?.id ?? `${c.ip} ${c.req.headers['user-agent'] ?? ''}`} ${what}`).digest('base64').slice(0, 16)
    if (met.has(key) || met.size > 500_000) return false
    met.add(key)
    return true
  }
  const size = (c, most = 24) => ({ page: Math.max(1, Math.floor(Number(c.query.get('page')) || 1)), size: most })
  const slice = (list, { page, size: s }) => ({ total: list.length, page, pages: Math.max(1, Math.ceil(list.length / s)), items: list.slice((page - 1) * s, page * s) })

  const ctx = { ...shared, vault, zip, unzip, isBoss, isStaff, boss, staff, staffIds, categories, categoryOf, resetShelf: () => { shelf = undefined; changed() }, live, changed, card, FULL, personOf, words, filesIn, fileCard, itemRow, version, openOf, isLive, has, count, counted, slice, size, mine }
  const pay = (ctx.pay = payments(ctx))

  /* Looking around. All of this is open to people without an account. */

  const followed = (userId) => new Set(userId ? db.all('SELECT creator_id AS id FROM market_follows WHERE user_id = ?', userId).map((r) => r.id) : [])
  /** From what somebody saved, took and follows, and from nothing else. It is worked out when asked and not kept. */
  function suggested(userId) {
    if (!userId) return []
    const rows = db.all('SELECT item_id AS id, 2 AS w FROM market_saved WHERE user_id = ?1 UNION ALL SELECT item_id, 3 FROM market_access WHERE user_id = ?1', userId), had = new Set(rows.map((r) => r.id)), by = new Map(live().map((i) => [i.id, i])), likes = new Map(), follow = followed(userId)
    if (!rows.length && !follow.size) return []
    for (const r of rows) { const i = by.get(r.id); if (!i) continue; likes.set(i.category, (likes.get(i.category) ?? 0) + r.w); for (const t of plain(i.tags).split(' ')) if (t.length > 2) likes.set(`#${t}`, (likes.get(`#${t}`) ?? 0) + r.w) }
    const worth = (i) => (likes.get(i.category) ?? 0) * 2 + plain(i.tags).split(' ').reduce((n, t) => n + (likes.get(`#${t}`) ?? 0), 0) + (follow.has(i.creator.id) ? 6 : 0)
    return live().filter((i) => !had.has(i.id) && i.creator.id !== userId).map((i) => [worth(i), i]).filter(([w]) => w > 0).sort((a, b) => b[0] - a[0]).map(([, i]) => i)
  }
  const collectionCard = (r, n = 4) => { const by = new Map(live().map((i) => [i.id, i])), items = db.all('SELECT item_id AS id FROM market_collection_items WHERE collection_id = ? ORDER BY place', r.id).map((x) => by.get(x.id)).filter(Boolean); return { id: r.id, kind: r.kind, title: r.title, about: r.about, by: personOf(r.owner_id), startsAt: r.starts_at, endsAt: r.ends_at, live: !!r.live, updatedAt: r.updated_at, total: items.length, items: items.slice(0, n) } }
  const inSeason = (r) => !!r.live && (!r.starts_at || r.starts_at <= Date.now()) && (!r.ends_at || r.ends_at > Date.now())
  const collections = (kinds) => db.all(`SELECT * FROM market_collections WHERE kind IN (${kinds.map(() => '?').join()}) ORDER BY updated_at DESC LIMIT 200`, ...kinds).filter(inSeason).map((r) => collectionCard(r)).filter((x) => x.total)
  const creatorCard = (id) => {
    const r = db.get('SELECT * FROM market_creators WHERE user_id = ?', id), p = personOf(id)
    if (!r || !p) return null
    const own = live().filter((i) => i.creator.id === id), rated = db.get('SELECT COUNT(*) AS n, AVG(r.stars) AS s FROM market_reviews r JOIN market_items i ON i.id = r.item_id WHERE i.creator_id = ? AND r.hidden = 0', id)
    return { ...p, about: r.about, links: JSON.parse(r.links), cover: r.cover, featured: !!r.featured, since: r.created_at, resources: own.length, got: own.reduce((n, i) => n + i.got, 0), reviews: rated.n, stars: rated.s === null ? null : Math.round(rated.s * 10) / 10, followers: db.get('SELECT COUNT(*) AS n FROM market_follows WHERE creator_id = ?', id).n, following: db.get('SELECT COUNT(*) AS n FROM market_follows WHERE user_id = ?', id).n, pics: own.slice(0, 3).map((i) => i.pic).filter(Boolean) }
  }
  const words7 = () => db.all('SELECT word, SUM(n) AS n FROM market_words WHERE day > ? GROUP BY word HAVING n >= 3 ORDER BY n DESC, word LIMIT 8', today() - 14).map((r) => r.word)
  const shelves = () => { const n = new Map(); for (const i of live()) n.set(i.category, (n.get(i.category) ?? 0) + 1); return categories().filter((c) => !c.hidden).map((c) => ({ id: c.id, name: c.name, one: c.one, about: c.about, projects: c.projects, files: c.files, n: n.get(c.id) ?? 0 })) }

  routes.add('GET', '/market/home', { guest: true }, (c) => {
    const all = live(), take = (l) => l.slice(0, 12), makers = db.all('SELECT user_id AS id FROM market_creators WHERE featured = 1 AND blocked = 0').map((r) => creatorCard(r.id)).filter((x) => x?.resources)
    return {
      total: all.length, categories: shelves(), featured: take(all.filter((i) => i.featured)), picks: take(all.filter((i) => i.pick)), trending: take(trending()), popular: take(popular(all.filter((i) => i.got || i.saves))), recent: take(all), recommended: take(suggested(c.user?.id)),
      free: take(popular(all.filter((i) => i.plan === 'free'))), paid: take(popular(all.filter((i) => i.plan !== 'free'))), offers: take(all.filter((i) => i.plan === 'paid' && priceOf(i) < i.price)), editor: collections(['editor']).slice(0, 6), season: collections(['season']).slice(0, 6), collections: collections(['creator']).slice(0, 6),
      creators: makers.slice(0, 8), words: words7(), sells: pay.sells(), staff: isStaff(c.user),
    }
  })
  const SORTS = ['best', 'popular', 'new', 'rating', 'cheap', 'name']
  routes.add('GET', '/market/search', { guest: true }, (c) => {
    limit.take(`market-search:${c.user?.id ?? c.ip}`, 240, 60)
    const g = (k) => c.query.get(k) ?? '', q = text(g('q'), 'Search', { max: 80 }), sort = oneOf(g('sort') || (q ? 'best' : 'popular'), SORTS, 'Order'), rating = Number(g('rating')) || 0, max = g('max') ? Number(g('max')) * 100 : null
    let all = live().filter((i) => (!g('category') || i.category === g('category')) && (!g('licence') || i.licence === g('licence')) && (!g('creator') || i.creator.username === g('creator')) && (!rating || (i.stars ?? 0) >= rating)
      && (!g('price') || (g('price') === 'free' ? i.plan === 'free' : g('price') === 'offer' ? i.plan === 'paid' && priceOf(i) < i.price : i.plan !== 'free')) && (max === null || priceOf(i) <= max) && (!g('following') || followed(c.user?.id).has(i.creator.id)))
    let guessed = false
    if (q) { const r = rank(q, all); all = r.items; guessed = r.guessed }
    if (sort === 'popular') all = popular(all)
    if (sort === 'new') all = [...all].sort((a, b) => b.publishedAt - a.publishedAt)
    if (sort === 'rating') all = [...all].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || b.reviews - a.reviews)
    if (sort === 'cheap') all = [...all].sort((a, b) => priceOf(a) - priceOf(b))
    if (sort === 'name') all = [...all].sort((a, b) => a.name.localeCompare(b.name))
    const out = slice(all, size(c)), word = plain(q)
    // Only searches that found something are counted, once a day per person. Three people make a word popular.
    if (q && word && !guessed && out.total && out.page === 1 && word.length <= 40 && !/\d{4}|@/.test(q) && fresh(c, `word ${word}`)) db.run('INSERT INTO market_words (word, day, n) VALUES (?, ?, 1) ON CONFLICT (word, day) DO UPDATE SET n = n + 1', word, today())
    return { ...out, guessed }
  })
  routes.add('GET', '/market/suggest', { guest: true }, (c) => {
    const q = plain(text(c.query.get('q') ?? '', 'Search', { max: 80 })), all = live()
    if (!q) return { words: words7(), items: [], creators: [], categories: [] }
    const begins = (s) => { const p = plain(s); return p.startsWith(q) || p.includes(` ${q}`) }, seen = new Map()
    for (const i of all) for (const t of [...i.tags.split(','), i.name]) { const s = plain(t); if (s && s !== q && begins(s)) seen.set(s, (seen.get(s) ?? 0) + 1) }
    const makers = new Map(all.map((i) => [i.creator.id, i.creator])), named = all.filter((i) => begins(i.name))
    // A word with a typing mistake still leads somewhere.
    const items = (named.length ? named : rank(q, all).items).slice(0, 4)
    return { words: [...seen].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, 6).map(([w]) => w), categories: shelves().filter((x) => begins(x.name) || begins(x.one)).slice(0, 3).map(({ id, name }) => ({ id, name })), creators: [...makers.values()].filter((p) => begins(p.name) || p.username.startsWith(q)).slice(0, 3), items: items.map((i) => ({ id: i.id, name: i.name, pic: i.pic })) }
  })

  const reviewCard = (r, me) => ({ id: r.id, stars: r.stars, body: r.body, at: r.created_at, edited: r.updated_at > r.created_at, n: r.version, by: people.publicUser(r.user_id), mine: r.user_id === me, used: !!db.get('SELECT 1 FROM market_access WHERE user_id = ? AND item_id = ?', r.user_id, r.item_id), bought: !!db.get("SELECT 1 FROM market_access WHERE user_id = ? AND item_id = ? AND how = 'bought'", r.user_id, r.item_id), answer: r.answer ? { text: r.answer, at: r.answer_at } : null, helpful: db.get('SELECT COUNT(*) AS n FROM market_helpful WHERE review_id = ?', r.id).n, foundHelpful: !!me && !!db.get('SELECT 1 FROM market_helpful WHERE review_id = ? AND user_id = ?', r.id, me), hidden: !!r.hidden, hiddenWhy: r.hidden_why })
  ctx.reviewCard = reviewCard; ctx.creatorCard = creatorCard; ctx.collectionCard = collectionCard
  routes.add('GET', '/market/items/:id', { guest: true }, (c) => {
    const i = itemRow(c.params.id), me = c.user?.id, got = has(me, i.id), own = i.creator_id === me, v = version(i.id, i.live)
    // Somebody who has it can still find it after it was taken off the shelves, unless it broke the rules.
    if (!v || (!isLive(i) && !own && !isStaff(c.user) && !(got && i.hidden === 'withdrawn'))) throw missing('This resource')
    const r = card(db.get(`${FULL} WHERE i.id = ?`, i.id)), others = live().filter((x) => x.id !== i.id), near = rank(`${r.name} ${r.tags.split(',').slice(0, 4).join(' ')}`, others.filter((x) => x.category === r.category)).items
    const spread = Object.fromEntries(db.all('SELECT stars, COUNT(*) AS n FROM market_reviews WHERE item_id = ? AND hidden = 0 GROUP BY stars', i.id).map((x) => [x.stars, x.n])), review = me && db.get('SELECT * FROM market_reviews WHERE item_id = ? AND user_id = ?', i.id, me)
    return {
      ...r, ...words(v), name: v.title, type: categories().find((x) => x.id === r.category)?.one ?? '', hidden: i.hidden, hiddenWhy: own || isStaff(c.user) ? i.hidden_why : '', contents: filesIn(v.files).map(({ ...f }) => { const x = fileCard(f); return { name: x.name, mime: x.mime, size: x.size, width: x.width, height: x.height, duration: x.duration, family: x.family, play: i.plan === 'free' && /^(audio|video)\//.test(x.mime) ? `/market/files/${f.id}/play` : undefined } }),
      history: db.all("SELECT n, note, decided_at AS at FROM market_versions WHERE item_id = ? AND state IN ('live','old') ORDER BY n DESC LIMIT 20", i.id), spread, own, mine: me ? { got: got ? { at: got.at, version: got.version, licence: got.licence, how: got.how, times: got.times } : null, saved: !!db.get('SELECT 1 FROM market_saved WHERE user_id = ? AND item_id = ?', me, i.id), follows: followed(me).has(i.creator_id), review: review ? reviewCard(review, me) : null } : null,
      maker: creatorCard(i.creator_id), related: [...near, ...popular(others.filter((x) => x.category === r.category && !near.includes(x)))].slice(0, 8), more: others.filter((x) => x.creator.id === i.creator_id).slice(0, 8), sells: pay.sells(),
    }
  })
  routes.add('POST', '/market/items/:id/view', { guest: true }, (c) => {
    limit.take(`market-view:${c.user?.id ?? c.ip}`, 120, 60)
    const i = itemRow(c.params.id)
    if (isLive(i) && i.creator_id !== c.user?.id && !isStaff(c.user) && fresh(c, `view ${i.id}`)) count(i.id, 'view')
    return {}
  })
  /** Pictures of what is on the shelves are for everybody. Those of other versions are for its maker and the reviewers. */
  routes.add('GET', '/market/pics/:id', { guest: true }, (c) => {
    const f = db.get("SELECT * FROM market_files WHERE id = ? AND part = 'pic'", asId(c.params.id, 'Picture')), i = f && itemRow(f.item_id)
    if (!f || !files.has(f.hash)) throw missing('This picture')
    const open = JSON.parse(version(i.id, i.live)?.pics ?? '[]').includes(f.id) && !['held', 'removed'].includes(i.hidden)
    if (!open && i.creator_id !== c.user?.id && !isStaff(c.user)) throw missing('This picture')
    return c.file(f.hash, f.mime, open ? 'private, max-age=3600' : 'private, no-store')
  })

  /* Taking something */

  const mayHave = (c, i) => i.creator_id === c.user?.id || isStaff(c.user) || (!!has(c.user?.id, i.id) && ['', 'withdrawn'].includes(i.hidden) && !db.get('SELECT 1 FROM market_creators WHERE user_id = ? AND blocked = 1', i.creator_id))
  /** Writes down who has it and on which terms. Later changes to the licence do not reach back to this. */
  function give(userId, i, how) {
    const v = version(i.id, i.live), now = Date.now(), had = db.get('SELECT * FROM market_access WHERE user_id = ? AND item_id = ?', userId, i.id)
    if (had && !had.ended_at) db.run('UPDATE market_access SET last_at = ?, times = times + 1, version = ? WHERE user_id = ? AND item_id = ?', now, v.n, userId, i.id)
    else {
      db.run('DELETE FROM market_access WHERE user_id = ? AND item_id = ?', userId, i.id)
      db.insert('market_access', { user_id: userId, item_id: i.id, how, version: v.n, licence: v.licence, terms: v.terms, credit: v.credit, at: now, last_at: now })
      if (!had && userId !== i.creator_id) count(i.id, 'get')
      changed()
    }
  }
  ctx.give = give
  routes.add('POST', '/market/items/:id/get', async (c) => {
    limit.take(`market-get:${c.user.id}`, 300, 3600)
    const i = itemRow(c.params.id), b = await c.json(), own = i.creator_id === c.user.id, had = has(c.user.id, i.id)
    if (!i.live || (!isLive(i) && !own && !(had && i.hidden === 'withdrawn'))) throw missing('This resource')
    const v = version(i.id, i.live)
    if (!own && !had) {
      if (i.plan === 'paid') throw new Refused(402, pay.sells() ? 'This resource has to be bought first.' : 'This resource has a price, and no payment service is connected to this CANVIO yet.', 'buy')
      if (i.plan === 'premium' && !(await pay.member(c.user.id))) throw new Refused(402, 'This resource is for members.', 'member')
      if (b.licence !== v.licence) throw new Refused(409, 'The terms of this resource changed. Read them again.', 'licence')
    }
    if (!own) give(c.user.id, i, i.plan === 'premium' ? 'member' : 'free')
    const list = filesIn(v.files)
    return { n: v.n, title: v.title, kind: i.kind, category: v.category, licence: v.licence, credit: v.credit, creator: personOf(i.creator_id), facts: JSON.parse(v.facts), files: list.map(fileCard), ...(i.kind === 'template' ? { content: unzip(v.content) } : {}) }
  })
  const fileOf = (c) => { const f = db.get("SELECT * FROM market_files WHERE id = ? AND part = 'file'", asId(c.params.id, 'File')); if (!f || !files.has(f.hash)) throw missing('This file'); return [f, itemRow(f.item_id)] }
  /** The file itself. Only the version on the shelves can be fetched, and only by people who have it. */
  routes.add('GET', '/market/files/:id', (c) => {
    const [f, i] = fileOf(c)
    if (!mayHave(c, i) || (i.creator_id !== c.user.id && !isStaff(c.user) && !JSON.parse(version(i.id, i.live)?.files ?? '[]').includes(f.id))) throw missing('This file')
    return c.file(f.hash, f.mime, 'private, no-store')
  })
  /** Free sounds and films can be played before taking them. Anything with a price is only shown in pictures. */
  routes.add('GET', '/market/files/:id/play', { guest: true }, (c) => {
    limit.take(`market-play:${c.user?.id ?? c.ip}`, 300, 300)
    const [f, i] = fileOf(c)
    if (!isLive(i) || i.plan !== 'free' || !/^(audio|video)\//.test(f.mime) || !JSON.parse(version(i.id, i.live).files).includes(f.id)) throw missing('This file')
    return c.file(f.hash, f.mime, 'private, max-age=3600')
  })
  routes.add('PUT', '/market/items/:id/save', (c) => {
    limit.take(`market-save:${c.user.id}`, 300, 3600)
    const i = itemRow(c.params.id)
    if (!isLive(i)) throw missing('This resource')
    if (db.run('INSERT INTO market_saved (user_id, item_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', c.user.id, i.id, Date.now()).changes) { if (i.creator_id !== c.user.id && fresh(c, `save ${i.id}`)) count(i.id, 'save'); changed() }
    return { saved: true }
  })
  routes.add('DELETE', '/market/items/:id/save', (c) => { db.run('DELETE FROM market_saved WHERE user_id = ? AND item_id = ?', c.user.id, asId(c.params.id)); changed(); return { saved: false } })
  const gone = (id, title) => ({ id, name: title || 'A resource that is no longer offered', gone: true })
  const listed = (ids) => { const by = new Map(live().map((i) => [i.id, i])); return ids.map((id) => by.get(id) ?? gone(id, db.get('SELECT v.title FROM market_versions v JOIN market_items i ON i.id = v.item_id AND v.n = i.live WHERE i.id = ?', id)?.title)) }
  routes.add('GET', '/market/me/saved', (c) => ({ items: listed(db.all('SELECT item_id AS id FROM market_saved WHERE user_id = ? ORDER BY at DESC LIMIT 500', c.user.id).map((r) => r.id)) }))
  routes.add('GET', '/market/me/got', (c) => {
    const rows = db.all('SELECT * FROM market_access WHERE user_id = ? ORDER BY last_at DESC LIMIT 500', c.user.id), cards = listed(rows.map((r) => r.item_id))
    return { items: rows.map((r, k) => ({ item: cards[k], how: r.how, at: r.at, lastAt: r.last_at, times: r.times, version: r.version, licence: r.licence, terms: r.terms, credit: r.credit, newer: !cards[k].gone && cards[k].n > r.version, ended: !!r.ended_at, hidden: db.get('SELECT hidden FROM market_items WHERE id = ?', r.item_id)?.hidden ?? '' })) }
  })

  /* Makers and the people who follow them */

  const makerBy = (c) => { const u = db.get('SELECT u.id, m.blocked FROM users u JOIN market_creators m ON m.user_id = u.id WHERE u.username = ?', text(c.params.name, 'Name', { min: 1, max: 40 }).toLowerCase()); if (!u || (u.blocked && u.id !== c.user?.id && !isStaff(c.user))) throw missing('This creator'); return u.id }
  routes.add('GET', '/market/creators/:name', { guest: true }, (c) => { const id = makerBy(c); return { ...creatorCard(id), items: live().filter((i) => i.creator.id === id), collections: db.all("SELECT * FROM market_collections WHERE owner_id = ? AND kind = 'creator' ORDER BY updated_at DESC", id).filter(inSeason).map((r) => collectionCard(r)).filter((x) => x.total), follows: followed(c.user?.id).has(id), own: c.user?.id === id } })
  routes.add('GET', '/market/covers/:hash', { guest: true }, (c) => { if (!db.get('SELECT 1 FROM market_creators WHERE cover = ?', c.params.hash) || !files.has(c.params.hash)) throw missing('This picture'); return c.file(c.params.hash, 'image/webp', 'private, max-age=86400') })
  routes.add('PUT', '/market/creators/:name/follow', (c) => {
    limit.take(`market-follow:${c.user.id}`, 120, 3600)
    const id = makerBy(c)
    if (id === c.user.id) throw new Refused(400, 'You cannot follow yourself.')
    if (db.run('INSERT INTO market_follows (user_id, creator_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', c.user.id, id, Date.now()).changes && fresh(c, `follow ${id}`)) events.notify([id], 'market-follow', { actor: c.user.id })
    return { follows: true }
  })
  routes.add('DELETE', '/market/creators/:name/follow', (c) => { db.run('DELETE FROM market_follows WHERE user_id = ? AND creator_id = ?', c.user.id, makerBy(c)); return { follows: false } })
  routes.add('GET', '/market/me/following', (c) => { const ids = [...followed(c.user.id)]; return { creators: ids.map(creatorCard).filter(Boolean), items: live().filter((i) => ids.includes(i.creator.id)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60) } })

  /** Anybody with an account can be a maker. The profile starts from what the account already says. */
  const maker = (c) => {
    const r = db.get('SELECT * FROM market_creators WHERE user_id = ?', c.user.id)
    if (r?.blocked) throw denied('Your creator account is closed. Ask an administrator of this CANVIO.')
    if (!r) db.insert('market_creators', { user_id: c.user.id, about: String(db.get('SELECT bio FROM users WHERE id = ?', c.user.id)?.bio ?? '').slice(0, 1000), created_at: Date.now() })
  }
  routes.add('GET', '/market/me', (c) => ({ creator: creatorCard(c.user.id), blocked: !!db.get('SELECT 1 FROM market_creators WHERE user_id = ? AND blocked = 1', c.user.id), staff: isStaff(c.user), boss: isBoss(c.user), sells: pay.sells(), members: pay.members(), categories: shelves() }))
  routes.add('PATCH', '/market/me', async (c) => {
    maker(c)
    const b = await c.json(), next = {}
    if ('about' in b) next.about = text(b.about, 'About you', { max: 1000, multiline: true })
    if ('links' in b) { if (!Array.isArray(b.links) || b.links.length > MOST.links) throw new Refused(400, `You can add up to ${MOST.links} links.`); next.links = JSON.stringify(b.links.map((l) => { const u = webLink(l); if (!u) throw new Refused(400, 'Links have to start with https://'); return u })) }
    if (b.cover === null) next.cover = null
    const k = Object.keys(next)
    if (k.length) db.run(`UPDATE market_creators SET ${k.map((x) => `${x} = ?`).join()} WHERE user_id = ?`, ...Object.values(next), c.user.id)
    if (b.cover === null) sweepFiles()
    return creatorCard(c.user.id)
  })
  const picture = async (c, max) => { const type = c.req.headers['content-type'] ?? ''; if (type !== 'image/webp') throw new Refused(415, 'Only pictures are accepted here.'); const f = await files.put(c.req, max); if (!matches(type, await files.head(f.hash))) { sweepFiles(); throw new Refused(415, 'This is not a picture.', 'type') } return f }
  routes.add('PUT', '/market/me/cover', async (c) => { limit.take(`market-cover:${c.user.id}`, 30, 3600); maker(c); const { hash } = await picture(c, 2 * 1024 * 1024); db.run('UPDATE market_creators SET cover = ? WHERE user_id = ?', hash, c.user.id); sweepFiles(); return { cover: hash } })

  /* A maker's own shelf */

  const stateOf = (i, open) => (i.hidden === 'removed' || i.hidden === 'held' ? i.hidden : open?.state === 'waiting' || open?.state === 'changes' || open?.state === 'rejected' ? open.state : i.live ? (i.hidden || 'live') : 'draft')
  const ownCard = (i) => {
    const open = openOf(i.id), v = open ?? version(i.id, i.live), l = i.live ? card(db.get(`${FULL} WHERE i.id = ?`, i.id)) : null
    return { id: i.id, kind: i.kind, name: v.title || 'Untitled', category: v.category, state: stateOf(i, open), live: i.live, hidden: i.hidden, hiddenWhy: i.hidden_why, plan: i.plan, price: i.price, currency: i.currency, sale: i.sale, saleUntil: i.sale_until, open: open ? { n: open.n, state: open.state, reason: open.reason, sentAt: open.sent_at } : null, pic: filesIn(v.pics).map(picCard)[0] ?? null, got: l?.got ?? 0, saves: l?.saves ?? 0, reviews: l?.reviews ?? 0, stars: l?.stars ?? null, updatedAt: i.updated_at, publishedAt: i.published_at }
  }
  const draftCard = (i) => { const v = openOf(i.id) ?? version(i.id, i.live); const card = ownCard(i); return { ...card, ...words(v), state: card.state, working: v.state, source: i.source, name: v.title, files: filesIn(v.files).map(fileCard), hasContent: !!v.content, history: db.all('SELECT n, state, note, reason, sent_at AS sentAt, decided_at AS at FROM market_versions WHERE item_id = ? ORDER BY n DESC', i.id), reports: db.all("SELECT id, reason, body, original, state, decision, answer, at FROM market_reports WHERE item_id = ? AND about = 'item' AND (held = 1 OR state = 'upheld') ORDER BY at DESC", i.id) } }
  ctx.draftCard = draftCard
  routes.add('GET', '/market/me/items', (c) => ({ items: db.all('SELECT * FROM market_items WHERE creator_id = ? ORDER BY updated_at DESC', c.user.id).map(ownCard) }))
  routes.add('GET', '/market/me/items/:id', (c) => draftCard(mine(c)))

  const startCategory = (kind, v) => { const c = categoryOf(v); if (!c || c.hidden || !(kind === 'template' ? c.projects.length : c.files.length)) throw new Refused(400, 'Choose another category.'); return c.id }
  routes.add('POST', '/market/items', async (c) => {
    limit.take(`market-new:${c.user.id}`, 60, 3600)
    maker(c)
    const b = await c.json(), kind = oneOf(b.kind, ['template', 'file'], 'Kind'), category = startCategory(kind, b.category), now = Date.now()
    if (db.get('SELECT COUNT(*) AS n FROM market_items WHERE creator_id = ?', c.user.id).n >= 2000) throw new Refused(409, 'You have reached the most resources one person can have.')
    const i = { id: uid(), creator_id: c.user.id, kind, created_at: now, updated_at: now }
    db.tx(() => { db.insert('market_items', i); db.insert('market_versions', { id: uid(), item_id: i.id, n: 1, state: 'draft', category, title: text(b.title ?? '', 'Name', { max: 80 }), created_at: now }) })
    return draftCard(itemRow(i.id))
  })

  /** The version somebody works on. When there is none, the next one starts as a copy of what is on the shelves. */
  function work(c) {
    const i = mine(c), open = openOf(i.id)
    if (i.hidden === 'removed') throw new Refused(409, 'This resource was removed by the marketplace.')
    if (open?.state === 'waiting') throw new Refused(409, 'This version is being reviewed. Take it back first to change it.', 'waiting')
    if (open) return [i, open]
    const v = version(i.id, i.live), { n } = db.get('SELECT MAX(n) AS n FROM market_versions WHERE item_id = ?', i.id), now = Date.now()
    db.insert('market_versions', { ...v, id: uid(), n: n + 1, state: 'draft', note: '', alerts: '[]', reason: '', decided_by: null, created_at: now, sent_at: null, decided_at: null })
    return [i, openOf(i.id)]
  }
  const page = (p) => {
    if (!p || typeof p !== 'object' || !Array.isArray(p.objects)) throw new Refused(400, 'The pages could not be read.')
    return Object.fromEntries(PAGE_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, k === 'objects' ? p.objects.filter((o) => o && typeof o === 'object' && typeof o.type === 'string') : p[k]]))
  }
  /** Built again from what is known. Whatever else was sent along is left behind. */
  function contentFrom(kind, raw, notes) {
    const c = forOthers(raw, { notes })
    if (kind === 'sheet') { try { return { pages: [], sheet: { sheets: cleanSheets(c.sheet?.sheets) } } } catch (e) { throw new Refused(400, e.message) } }
    if (kind === 'video' || kind === 'document' || kind === 'email') { if (!c[kind] || typeof c[kind] !== 'object') throw new Refused(400, 'The project could not be read.'); return { pages: [], [kind]: c[kind] } }
    if (!Array.isArray(c.pages) || !c.pages.length || c.pages.length > 1000) throw new Refused(400, 'The pages could not be read.')
    const print = cleanPrint(c.print), play = cleanPlay(c.play)
    return { pages: c.pages.map(page), ...(print ? { print } : {}), ...(play ? { play } : {}) }
  }
  const sizeOf = (v, label) => Math.round(num(v, label, 1, 50_000))
  /** Work by others inside a project, with its licence, so nobody gets rights its maker never gave. */
  const sourcesOf = (list) => (Array.isArray(list) ? list.slice(0, 60) : []).filter((s) => s && typeof s === 'object').map((s) => { const t = (x, max) => String(typeof x === 'string' ? x : '').replace(/[\u0000-\u001f]/g, ' ').slice(0, max); return { name: t(s.name, 160), author: t(s.author, 120), licence: t(s.licence, 80), page: webLink(s.page) ?? '', credit: s.credit === true } }).filter((s) => s.name && s.licence)
  routes.add('PATCH', '/market/items/:id/draft', async (c) => {
    limit.take(`market-draft:${c.user.id}`, 600, 3600)
    const b = await c.json(BIG), [i, v] = work(c), next = {}
    if (v.state !== 'draft') Object.assign(next, { state: 'draft' })
    if ('title' in b) next.title = text(b.title, 'Name', { max: 80 })
    if ('about' in b) next.about = text(b.about, 'Description', { max: MOST.about, multiline: true })
    if ('category' in b) next.category = startCategory(i.kind, b.category)
    if ('tags' in b) { const t = [...new Set((Array.isArray(b.tags) ? b.tags : []).map((x) => text(x, 'Tag', { max: 40 }).replace(/,/g, ' ').toLowerCase()).filter(Boolean))]; if (t.length > MOST.tags) throw new Refused(400, `Use at most ${MOST.tags} tags.`); next.tags = t.join(',') }
    if ('licence' in b) next.licence = oneOf(b.licence, ['', ...LICENCE_IDS], 'Licence')
    if ('terms' in b) next.terms = text(b.terms, 'Terms', { max: MOST.about, multiline: true })
    if ('credit' in b) next.credit = text(b.credit, 'Credit', { max: 1000, multiline: true })
    if ('note' in b) next.note = text(b.note, 'What is new', { max: 500, multiline: true })
    const own = (list, part, most) => { if (!Array.isArray(list) || list.length > most) throw new Refused(400, `Add at most ${most} files.`); for (const x of list) if (!isId(x) || !db.get('SELECT 1 FROM market_files WHERE id = ? AND item_id = ? AND part = ?', x, i.id, part)) throw missing('One of the files'); return JSON.stringify([...new Set(list)]) }
    if ('files' in b) next.files = own(b.files, 'file', i.kind === 'template' ? 500 : MOST.files)
    if ('pics' in b) next.pics = own(b.pics, 'pic', MOST.pictures)
    if (i.kind === 'template' && b.project) {
      const p = b.project, kind = oneOf(p.kind, PROJECTS, 'Kind')
      // A project that is online can only be given away by somebody who manages it.
      if (isId(p.id) && db.get('SELECT 1 FROM projects WHERE id = ?', p.id)) { const a = access.project(p.id, c.user.id, 'manage'); if (a.kind !== kind) throw new Refused(400, 'The project could not be read.') }
      const content = contentFrom(kind, p.content, !!p.notes)
      next.content = zip(content)
      next.facts = JSON.stringify({ kind, categoryId: text(p.categoryId, 'Category', { min: 1, max: 40 }), width: sizeOf(p.width, 'Width'), height: sizeOf(p.height, 'Height'), pages: Math.max(1, content.sheet?.sheets.length ?? content.pages.length, kind === 'document' ? Math.min(5000, Math.floor(Number(p.pageCount)) || 1) : 1), sources: sourcesOf(p.sources) })
    }
    if (i.kind === 'file' && 'files' in b) { const f = filesIn(next.files).map(fileCard); next.facts = JSON.stringify({ width: f[0]?.width, height: f[0]?.height, duration: f[0]?.duration }) }
    // Which project it came from is only ever told to its maker.
    db.update('market_versions', v.id, next); db.update('market_items', i.id, { updated_at: Date.now(), ...(next.content && isId(b.project.id) ? { source: b.project.id } : {}) })
    return draftCard(itemRow(i.id))
  })

  /** Which files are already here, so a second try or a new version only sends what changed. */
  routes.add('POST', '/market/items/:id/files', async (c) => {
    const i = mine(c), b = await c.json(), list = Array.isArray(b.files) ? b.files.slice(0, 600) : []
    return { have: Object.fromEntries(list.flatMap((f) => { const r = typeof f?.hash === 'string' && db.get("SELECT id FROM market_files WHERE item_id = ? AND part = 'file' AND hash = ? AND ref = ?", i.id, f.hash, String(f.ref)); return r ? [[String(f.ref), r.id]] : [] })) }
  })
  const TEMPLATE_FILES = new Set([...Object.values(FILES).flat(), 'application/vnd.iccprofile'])
  routes.add('PUT', '/market/items/:id/files/:ref', async (c) => {
    limit.take(`market-file:${c.user.id}`, 2000, 3600)
    const [i, v] = work(c), ref = text(c.params.ref, 'File', { min: 1, max: 80 })
    let info
    try { info = JSON.parse(decodeURIComponent(String(c.req.headers['x-asset'] ?? ''))) } catch { throw new Refused(400, 'The description of the file could not be read.') }
    const mime = text(info?.mime, 'File type', { min: 3, max: 100 }).toLowerCase(), fits = i.kind === 'template' ? TEMPLATE_FILES.has(mime) : mimesOf(categoryOf(v.category)).includes(mime)
    if (!knownType(mime) || !fits) throw new Refused(415, 'This kind of file does not fit this category.', 'type')
    const left = Math.min(options.largestFile, room(c.user.id, null))
    if (left <= 0) throw new Refused(413, 'Your storage is full.', 'full')
    const { hash, size: bytes } = c.req.headers['x-upload'] ? await finishUpload(c.req.headers['x-upload'], c.user.id, left) : await files.put(c.req, left)
    const refuse = (why) => { sweepFiles(); return new Refused(415, why, 'type') }
    if (!matches(mime, await files.head(hash))) throw refuse('The contents of this file do not match its type.')
    if (mime === 'image/svg+xml') {
      let body = ''
      if (bytes <= 1024 * 1024) for await (const part of files.read(hash)) body += part
      if (!pure(body)) throw refuse('This drawing holds code or links, or is larger than 1 MB, so it cannot be offered to others.')
    }
    const n = (x, max) => (typeof x === 'number' && x >= 0 && x <= max ? x : undefined), t = (x, max) => (typeof x === 'string' ? text(x, 'Name', { max: 500 }).slice(0, max) : undefined)
    const about = { type: t(info.type, 20), width: n(info.width, 100_000), height: n(info.height, 100_000), duration: n(info.duration, 86_400), alpha: info.alpha === true || undefined, pages: n(info.pages, 5000), role: t(info.role, 20), family: t(info.family, 120), font: info.font && typeof info.font === 'object' ? { name: t(info.font.name, 120) ?? '', weights: (Array.isArray(info.font.weights) ? info.font.weights : []).filter((w) => Number.isInteger(w) && w > 0 && w <= 1000).slice(0, 20), italic: !!info.font.italic, variable: !!info.font.variable } : undefined }
    const r = { id: uid(), item_id: i.id, part: 'file', ref, hash, mime, size: bytes, name: text(info.name ?? 'File', 'Name', { max: 200 }) || 'File', about: JSON.stringify(about), at: Date.now() }
    db.insert('market_files', r)
    return fileCard(r)
  })
  routes.add('PUT', '/market/items/:id/pics', async (c) => {
    limit.take(`market-pic:${c.user.id}`, 400, 3600)
    const [i] = work(c)
    if (room(c.user.id, null) <= 0) throw new Refused(413, 'Your storage is full.', 'full')
    const { hash, size: bytes } = await picture(c, 3 * 1024 * 1024), n = (k) => { const x = Number(c.query.get(k)); return x > 0 && x <= 10_000 ? Math.round(x) : undefined }
    const r = { id: uid(), item_id: i.id, part: 'pic', ref: '', hash, mime: 'image/webp', size: bytes, name: 'Picture', about: JSON.stringify({ w: n('w'), h: n('h') }), at: Date.now() }
    db.insert('market_files', r)
    return picCard(r)
  })

  /** What has to be right before anybody is asked to look at it. */
  function wants(i, v) {
    const out = [], need = (ok, field, why) => { if (!ok) out.push({ field, why }) }, l = LICENCES[v.licence], c = categoryOf(v.category), list = filesIn(v.files), facts = JSON.parse(v.facts)
    need(v.title.length >= 3, 'title', 'Give it a name of at least 3 characters.'); need(v.about.length >= 20, 'about', 'Describe it in at least 20 characters.'); need(!!v.tags, 'tags', 'Add at least one tag, so people can find it.')
    need(!!l, 'licence', 'Choose what people may do with it.'); need(!l?.terms || v.terms.length >= 20, 'terms', 'Write down your terms.'); need(!l?.credit || v.credit.length >= 3, 'credit', 'Write how you want to be credited.'); need(!(l?.free && i.plan !== 'free'), 'licence', 'Something in the public domain cannot have a price.')
    need(JSON.parse(v.pics).length > 0, 'pics', 'Add at least one picture of it.'); need(c && !c.hidden, 'category', 'Choose another category.')
    if (i.kind === 'template') { need(!!v.content, 'project', 'Choose the project you want to share.'); need(!v.content || !c || c.projects.includes(facts.kind), 'category', `${c?.name ?? 'This category'} does not take this kind of project.`) } else { need(list.length > 0, 'files', 'Add the files people get.'); need(!c || list.every((f) => mimesOf(c).includes(f.mime)), 'category', `Not all files fit in ${c?.name ?? 'this category'}.`) }
    need(!db.get('SELECT 1 FROM market_versions WHERE item_id = ? AND state = ?', i.id, 'live') || v.note.length >= 3, 'note', 'Write what is new in this version.')
    return out
  }
  /** Things a reviewer should know. They stop nothing by themselves. */
  function alertsFor(i, v) {
    const out = []
    for (const f of filesIn(v.files)) {
      const same = db.get("SELECT i.id, v.title, i.creator_id FROM market_files f JOIN market_items i ON i.id = f.item_id JOIN market_versions v ON v.item_id = i.id AND v.n = i.live WHERE f.hash = ? AND f.part = 'file' AND i.creator_id <> ? LIMIT 1", f.hash, i.creator_id)
      if (same) out.push({ kind: 'same', file: f.name, item: same.id, title: same.title, by: people.publicUser(same.creator_id)?.name ?? '' })
      if (/^font\//.test(f.mime)) out.push({ kind: 'font', file: f.name })
    }
    const before = db.get("SELECT COUNT(*) AS n FROM market_reports WHERE creator_id = ? AND state = 'upheld'", i.creator_id).n
    if (before) out.push({ kind: 'before', n: before })
    return out.slice(0, 30)
  }
  ctx.wants = wants
  routes.add('GET', '/market/me/items/:id/check', (c) => { const i = mine(c), v = openOf(i.id); return { wants: v ? wants(i, v) : [] } })
  routes.add('POST', '/market/items/:id/submit', async (c) => {
    limit.take(`market-submit:${c.user.id}`, 60, 3600)
    maker(c)
    const i = mine(c), v = openOf(i.id), b = await c.json()
    if (!v || v.state === 'waiting') throw new Refused(409, 'There is nothing new to send.')
    if (b.agree !== true) throw new Refused(400, 'Confirm that you may share this.', 'agree')
    const w = wants(i, v)
    if (w.length) throw new Refused(422, w[0].why, w[0].field)
    db.update('market_versions', v.id, { state: 'waiting', reason: '', sent_at: Date.now(), alerts: JSON.stringify(alertsFor(i, v)) }); db.update('market_items', i.id, { updated_at: Date.now() })
    events.audit('market resource sent', { user: c.user.id, ip: c.ip, detail: { item: i.id, title: v.title, version: v.n } })
    events.notify(staffIds(), 'market-waiting', { actor: c.user.id, data: { item: i.id, title: v.title } })
    return draftCard(itemRow(i.id))
  })
  routes.add('POST', '/market/items/:id/recall', (c) => { const i = mine(c); db.run("UPDATE market_versions SET state = 'draft' WHERE item_id = ? AND state = 'waiting'", i.id); return draftCard(i) })
  /** Throws away the version that was being worked on. What is on the shelves stays. */
  routes.add('DELETE', '/market/items/:id/draft', (c) => { const i = mine(c); if (!i.live) throw new Refused(409, 'This is its only version.'); db.run(`DELETE FROM market_versions WHERE item_id = ? AND state IN ${OPEN}`, i.id); return draftCard(itemRow(i.id)) })
  /** Price, offer and whether it is on the shelves. These change at once, because nothing in it changes. */
  routes.add('PATCH', '/market/items/:id', async (c) => {
    const i = mine(c), b = await c.json(), next = { updated_at: Date.now() }
    if ('plan' in b) { next.plan = oneOf(b.plan, pay.members() ? ['free', 'paid', 'premium'] : ['free', 'paid'], 'Price'); if (next.plan !== 'paid') Object.assign(next, { price: 0, sale: null, sale_until: null }) }
    const plan = next.plan ?? i.plan
    if (plan === 'paid') {
      if ('price' in b || i.plan !== 'paid') next.price = num(b.price, 'Price', 50, MOST.price)
      if ('currency' in b) next.currency = oneOf(b.currency, CURRENCIES, 'Currency')
      if ('sale' in b) { next.sale = b.sale === null ? null : num(b.sale, 'Offer', 50, (next.price ?? i.price) - 1); next.sale_until = b.sale === null || !b.saleUntil ? null : num(b.saleUntil, 'End of the offer', Date.now(), Date.now() + 400 * DAY) }
      for (const k of ['price', 'sale']) if (next[k] !== undefined && next[k] !== null && !Number.isInteger(next[k])) throw new Refused(400, 'The price is not valid.')
      // Yen has no smaller coin, so half a yen cannot be paid.
      if ((next.currency ?? i.currency) === 'JPY') for (const x of [next.price ?? i.price, next.sale ?? 0]) if (x % 100) throw new Refused(400, 'A price in yen has no decimals.')
      if (next.price !== undefined && !('sale' in next) && i.sale !== null && i.sale >= next.price) Object.assign(next, { sale: null, sale_until: null })
      if (LICENCES[version(i.id, i.live)?.licence]?.free) throw new Refused(409, 'Something in the public domain cannot have a price.')
    }
    if ('shown' in b) { if (['held', 'removed'].includes(i.hidden)) throw denied('The marketplace took this resource down.'); next.hidden = b.shown ? '' : 'withdrawn' }
    db.update('market_items', i.id, next); changed()
    return draftCard(itemRow(i.id))
  })
  routes.add('DELETE', '/market/items/:id', (c) => {
    const i = mine(c)
    if (db.get("SELECT 1 FROM market_access WHERE item_id = ? AND how = 'bought' AND ended_at IS NULL", i.id)) throw new Refused(409, 'People have bought this, so it cannot be deleted. Take it off the shelves instead.', 'bought')
    if (i.hidden === 'held' || i.hidden === 'removed') throw new Refused(409, 'The marketplace took this down, so its record is kept.')
    db.run('DELETE FROM market_items WHERE id = ?', i.id); changed(); sweepFiles()
    events.audit('market resource deleted', { user: c.user.id, ip: c.ip, detail: { item: i.id } })
    return {}
  })

  /* Reviews */

  routes.add('GET', '/market/items/:id/reviews', { guest: true }, (c) => {
    const i = itemRow(c.params.id), sort = oneOf(c.query.get('sort') || 'helpful', ['helpful', 'new', 'high', 'low'], 'Order'), by = { helpful: '(SELECT COUNT(*) FROM market_helpful h WHERE h.review_id = r.id) DESC, r.created_at DESC', new: 'r.created_at DESC', high: 'r.stars DESC, r.created_at DESC', low: 'r.stars, r.created_at DESC' }[sort]
    if (!isLive(i) && i.creator_id !== c.user?.id && !isStaff(c.user)) throw missing('This resource')
    return slice(db.all(`SELECT * FROM market_reviews r WHERE r.item_id = ? AND r.hidden = 0 ORDER BY ${by} LIMIT 1000`, i.id).map((r) => reviewCard(r, c.user?.id)), size(c, 10))
  })
  routes.add('PUT', '/market/items/:id/review', async (c) => {
    limit.take(`market-review:${c.user.id}`, 30, 86_400)
    const i = itemRow(c.params.id), b = await c.json(), got = has(c.user.id, i.id), now = Date.now()
    if (i.creator_id === c.user.id) throw denied('You cannot review your own work.')
    if (!got || !isLive(i)) throw denied('Only people who got this resource can review it.')
    const stars = num(b.stars, 'Stars', 1, 5), body = text(b.body ?? '', 'Review', { max: 2000, multiline: true }), old = db.get('SELECT * FROM market_reviews WHERE item_id = ? AND user_id = ?', i.id, c.user.id)
    if (!Number.isInteger(stars)) throw new Refused(400, 'Choose one to five stars.')
    if (old?.hidden) throw denied('Your review was taken down, so it cannot be changed.')
    if (old) db.update('market_reviews', old.id, { stars, body, version: got.version, updated_at: now })
    else { db.insert('market_reviews', { id: uid(), item_id: i.id, user_id: c.user.id, stars, body, version: got.version, created_at: now, updated_at: now }); events.notify([i.creator_id], 'market-review', { actor: c.user.id, data: { item: i.id, title: version(i.id, i.live).title, stars } }) }
    changed()
    return reviewCard(db.get('SELECT * FROM market_reviews WHERE item_id = ? AND user_id = ?', i.id, c.user.id), c.user.id)
  })
  routes.add('DELETE', '/market/items/:id/review', (c) => { db.run('DELETE FROM market_reviews WHERE item_id = ? AND user_id = ? AND hidden = 0', asId(c.params.id), c.user.id); changed(); return {} })
  const reviewRow = (c) => { const r = db.get('SELECT * FROM market_reviews WHERE id = ?', asId(c.params.id, 'Review')); if (!r || (r.hidden && !isStaff(c.user))) throw missing('This review'); return r }
  routes.add('PUT', '/market/reviews/:id/helpful', async (c) => {
    limit.take(`market-helpful:${c.user.id}`, 200, 3600)
    const r = reviewRow(c), b = await c.json()
    if (r.user_id === c.user.id) throw denied('You cannot vote for your own review.')
    if (b.on) db.run('INSERT INTO market_helpful (review_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', r.id, c.user.id); else db.run('DELETE FROM market_helpful WHERE review_id = ? AND user_id = ?', r.id, c.user.id)
    return reviewCard(r, c.user.id)
  })
  routes.add('PUT', '/market/reviews/:id/answer', async (c) => {
    const r = reviewRow(c), i = itemRow(r.item_id), b = await c.json()
    if (i.creator_id !== c.user.id) throw denied('Only the maker can answer.')
    const answer = text(b.text ?? '', 'Answer', { max: 1000, multiline: true })
    db.update('market_reviews', r.id, { answer, answer_at: answer ? Date.now() : null })
    if (answer && !r.answer) events.notify([r.user_id], 'market-answer', { actor: c.user.id, data: { item: i.id, title: version(i.id, i.live)?.title ?? '' } })
    return reviewCard(db.get('SELECT * FROM market_reviews WHERE id = ?', r.id), c.user.id)
  })
  routes.add('GET', '/market/me/reviews', (c) => ({ items: db.all('SELECT r.*, v.title FROM market_reviews r JOIN market_items i ON i.id = r.item_id JOIN market_versions v ON v.item_id = i.id AND v.n = i.live WHERE i.creator_id = ? AND r.hidden = 0 ORDER BY r.created_at DESC LIMIT 300', c.user.id).map((r) => ({ ...reviewCard(r, c.user.id), item: r.item_id, title: r.title })) }))
  routes.add('GET', '/market/me/followers', (c) => ({ people: db.all('SELECT user_id AS id, at FROM market_follows WHERE creator_id = ? ORDER BY at DESC LIMIT 500', c.user.id).map((r) => ({ ...people.publicUser(r.id), at: r.at })) }))

  /* Reports. Somebody whose rights are broken does not need an account to say so. */

  routes.add('POST', '/market/reports', { guest: true }, async (c) => {
    limit.take(`market-report:${c.user?.id ?? c.ip}`, 10, 86_400)
    const b = await c.json(), about = oneOf(b.about, ['item', 'review', 'creator'], 'Report'), reason = oneOf(b.reason, Object.keys(REASONS).filter((k) => REASONS[k].on.includes(about)), 'Reason'), rights = !!REASONS[reason].rights
    if (!c.user && !rights) throw new Refused(401, 'Sign in to report this.', 'sign-in')
    let item = null, creator, title = ''
    if (about === 'item') { const i = itemRow(b.id); if (!isLive(i)) throw missing('This resource'); item = i.id; creator = i.creator_id; title = version(i.id, i.live).title } else if (about === 'review') { const r = db.get('SELECT * FROM market_reviews WHERE id = ? AND hidden = 0', asId(b.id, 'Review')); if (!r) throw missing('This review'); item = r.item_id; creator = r.user_id; title = r.body.slice(0, 80) } else { const p = people.publicUser(asId(b.id, 'Creator')); if (!p || !creatorCard(p.id)) throw missing('This creator'); creator = p.id; title = p.name }
    const body = text(b.text, 'Explanation', { min: rights ? 20 : 5, max: 4000, multiline: true }), original = text(b.original ?? '', 'Your work', { min: rights ? 5 : 0, max: 1000, multiline: true })
    const contact = rights ? { name: text(b.name, 'Your name', { min: 2, max: 120 }), email: email(b.email) } : null
    if (rights && (b.honest !== true || b.owner !== true)) throw new Refused(400, 'Confirm both statements before you send this.', 'honest')
    if (c.user && db.get("SELECT 1 FROM market_reports WHERE by_user = ? AND about = ? AND target = ? AND state = 'open'", c.user.id, about, b.id)) throw new Refused(409, 'You reported this already. Somebody will look at it.', 'twice')
    const id = uid()
    db.insert('market_reports', { id, about, target: b.id, item_id: item, title, creator_id: creator, by_user: c.user?.id ?? null, reason, body, original, contact: contact ? vault.lock(contact, id) : null, at: Date.now() })
    events.audit('market report', { user: c.user?.id ?? null, ip: c.ip, detail: { report: id, about, reason } })
    events.notify(staffIds(), 'market-report', { data: { title, reason, report: id } })
    return { id }
  })
  /** The maker's side of it, before anything is decided. */
  routes.add('POST', '/market/reports/:id/answer', async (c) => {
    const r = db.get('SELECT * FROM market_reports WHERE id = ? AND creator_id = ? AND held = 1', asId(c.params.id, 'Report'), c.user.id), b = await c.json()
    if (!r || r.state !== 'open') throw missing('This report')
    db.update('market_reports', r.id, { answer: text(b.text, 'Answer', { min: 10, max: 4000, multiline: true }), answer_at: Date.now() })
    events.notify(staffIds(), 'market-report', { actor: c.user.id, data: { title: r.title, reason: r.reason, report: r.id, answered: true } })
    return {}
  })

  /* Collections */

  const collectionRow = (c) => { const r = db.get('SELECT * FROM market_collections WHERE id = ?', asId(c.params.id, 'Collection')); if (!r) throw missing('This collection'); return r }
  const ownCollection = (c) => { const r = collectionRow(c); if (r.kind === 'creator' ? r.owner_id !== c.user.id : !isBoss(c.user)) throw missing('This collection'); return r }
  const fill = (r, ids) => {
    if (!Array.isArray(ids) || ids.length > MOST.collection) throw new Refused(400, `A collection can hold ${MOST.collection} resources.`)
    const ok = new Set(live().map((i) => i.id))
    db.tx(() => { db.run('DELETE FROM market_collection_items WHERE collection_id = ?', r.id); [...new Set(ids)].filter((x) => ok.has(x)).forEach((x, n) => db.insert('market_collection_items', { collection_id: r.id, item_id: x, place: n })) })
  }
  const facts = (b, some) => ({ ...(!some || 'title' in b ? { title: text(b.title, 'Name', { min: 2, max: 80 }) } : {}), ...('about' in b ? { about: text(b.about, 'Description', { max: 500, multiline: true }) } : {}), ...('startsAt' in b ? { starts_at: b.startsAt === null ? null : num(b.startsAt, 'Start', 0, 9e12) } : {}), ...('endsAt' in b ? { ends_at: b.endsAt === null ? null : num(b.endsAt, 'End', 0, 9e12) } : {}), ...('live' in b ? { live: b.live ? 1 : 0 } : {}) })
  routes.add('GET', '/market/collections/:id', { guest: true }, (c) => { const r = collectionRow(c), own = r.kind === 'creator' ? r.owner_id === c.user?.id : isBoss(c.user); if (!inSeason(r) && !own) throw missing('This collection'); return { ...collectionCard(r, MOST.collection), own } })
  routes.add('GET', '/market/me/collections', (c) => ({ items: db.all("SELECT * FROM market_collections WHERE owner_id = ? AND kind = 'creator' ORDER BY updated_at DESC", c.user.id).map((r) => collectionCard(r, MOST.collection)) }))
  routes.add('POST', '/market/collections', async (c) => {
    limit.take(`market-collection:${c.user.id}`, 60, 3600)
    const b = await c.json(), kind = oneOf(b.kind ?? 'creator', ['creator', 'editor', 'season'], 'Kind'), now = Date.now()
    if (kind === 'creator') maker(c); else boss(c)
    const r = { id: uid(), owner_id: c.user.id, kind, ...facts(b), created_at: now, updated_at: now }
    db.insert('market_collections', r)
    if (b.items) fill(r, b.items)
    return collectionCard(db.get('SELECT * FROM market_collections WHERE id = ?', r.id), MOST.collection)
  })
  routes.add('PATCH', '/market/collections/:id', async (c) => { const r = ownCollection(c), b = await c.json(); db.update('market_collections', r.id, { ...facts(b, true), updated_at: Date.now() }); if (b.items) fill(r, b.items); return collectionCard(collectionRow(c), MOST.collection) })
  routes.add('DELETE', '/market/collections/:id', (c) => { db.run('DELETE FROM market_collections WHERE id = ?', ownCollection(c).id); return {} })

  /* Numbers for a maker. Only what was really counted. */

  routes.add('GET', '/market/me/numbers', (c) => {
    const days = oneOf(Number(c.query.get('days')) || 30, [7, 30, 90, 365], 'Period'), from = today() - days, one = c.query.get('item'), own = db.all('SELECT i.id, v.title, i.hidden, i.published_at FROM market_items i JOIN market_versions v ON v.item_id = i.id AND v.n = i.live WHERE i.creator_id = ?', c.user.id).filter((i) => !one || i.id === one), ids = new Set(own.map((i) => i.id))
    const rows = db.all('SELECT k.* FROM market_counts k JOIN market_items i ON i.id = k.item_id WHERE i.creator_id = ? AND k.day > ?', c.user.id, from).filter((r) => ids.has(r.item_id)), series = Array.from({ length: days }, (_, k) => ({ day: (from + 1 + k) * DAY, view: 0, get: 0, save: 0 })), per = new Map(own.map((i) => [i.id, { view: 0, get: 0, save: 0 }])), sum = { view: 0, get: 0, save: 0 }
    for (const r of rows) { series[r.day - from - 1][r.what] += r.n; per.get(r.item_id)[r.what] += r.n; sum[r.what] += r.n }
    const sold = pay.soldSince(c.user.id, (from + 1) * DAY)
    return { days, sum, before: db.all('SELECT k.what, SUM(k.n) AS n FROM market_counts k JOIN market_items i ON i.id = k.item_id WHERE i.creator_id = ? AND k.day > ? AND k.day <= ? GROUP BY k.what', c.user.id, from - days, from).reduce((o, r) => (one ? o : { ...o, [r.what]: r.n }), one ? null : { view: 0, get: 0, save: 0 }), series, followers: db.get('SELECT COUNT(*) AS n FROM market_follows WHERE creator_id = ? AND at > ?', c.user.id, Date.now() - days * DAY).n, items: own.map((i) => { const n = per.get(i.id), l = db.get('SELECT COUNT(*) AS n, AVG(stars) AS s FROM market_reviews WHERE item_id = ? AND hidden = 0', i.id); return { id: i.id, title: i.title, hidden: i.hidden, publishedAt: i.published_at, ...n, reviews: l.n, stars: l.s === null ? null : Math.round(l.s * 10) / 10, sold: sold.get(i.id) ?? null } }) }
  })

  manage(ctx)
  log.debug?.('market ready')
  return { live }
}
