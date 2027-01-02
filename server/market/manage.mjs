import { PROJECTS, FILES } from '../../shared/market.mjs'
import { rank } from '../../shared/rank.mjs'
import { Refused, id as asId, missing, num, oneOf, text } from '../workspace/http.mjs'

/** Looking after the marketplace. Reviewers see what people send in; the rest is for administrators. Every decision is written down. */
export function manage(ctx) {
  const { db, routes, events, people, staff, boss, isBoss, categories, resetShelf, changed, words, filesIn, fileCard, itemRow, version, creatorCard, collectionCard, reviewCard, personOf, unzip, vault, slice, size, limit } = ctx
  const log = (c, action, detail) => events.audit(`market ${action}`, { user: c.user.id, ip: c.ip, detail })
  /** Nobody judges their own work. An administrator can, because there may be nobody else. */
  const mayJudge = (c, creatorId) => creatorId !== c.user.id || isBoss(c.user)
  const judge = (c, creatorId) => { if (!mayJudge(c, creatorId)) throw new Refused(403, 'This is about your own work, so somebody else has to decide.', 'own') }
  const WAITING = "SELECT v.*, i.creator_id, i.kind, i.live, i.plan, i.price, i.currency FROM market_versions v JOIN market_items i ON i.id = v.item_id WHERE v.state = 'waiting' AND i.hidden <> 'removed' ORDER BY v.sent_at"
  const waiting = (v) => ({ id: v.id, item: v.item_id, kind: v.kind, first: !v.live, plan: v.plan, price: v.price, currency: v.currency, creator: personOf(v.creator_id), ...words(v), alerts: JSON.parse(v.alerts) })

  routes.add('GET', '/market/manage', (c) => {
    staff(c)
    const self = isBoss(c.user) ? '' : c.user.id, n = (sql, ...more) => db.get(sql, ...more).n, since = Math.floor(Date.now() / 86_400_000) - 30
    const counts = Object.fromEntries(db.all('SELECT what, SUM(n) AS n FROM market_counts WHERE day > ? GROUP BY what', since).map((r) => [r.what, r.n]))
    return { boss: isBoss(c.user), waiting: n("SELECT COUNT(*) AS n FROM market_versions v JOIN market_items i ON i.id = v.item_id WHERE v.state = 'waiting' AND i.hidden <> 'removed' AND i.creator_id <> ?", self), reports: n("SELECT COUNT(*) AS n FROM market_reports WHERE state = 'open' AND creator_id IS NOT ?", self), live: ctx.live().length, creators: n('SELECT COUNT(*) AS n FROM market_creators'), reviews: n('SELECT COUNT(*) AS n FROM market_reviews'), views: counts.view ?? 0, gets: counts.get ?? 0, saves: counts.save ?? 0 }
  })

  /* What people sent in */

  routes.add('GET', '/market/manage/queue', (c) => { staff(c); return slice(db.all(WAITING).filter((v) => mayJudge(c, v.creator_id)).map(waiting), size(c, 30)) })
  const versionRow = (c) => { const v = db.get('SELECT v.*, i.creator_id, i.kind, i.live, i.plan, i.price, i.currency FROM market_versions v JOIN market_items i ON i.id = v.item_id WHERE v.id = ?', asId(c.params.id, 'Version')); if (!v) throw missing('This version'); return v }
  routes.add('GET', '/market/manage/versions/:id', (c) => { staff(c); const v = versionRow(c); return { ...waiting(v), files: filesIn(v.files).map(fileCard), maker: creatorCard(v.creator_id), old: v.live ? words(version(v.item_id, v.live)) : null, past: db.all('SELECT n, state, reason, decided_at AS at FROM market_versions WHERE item_id = ? AND n < ? ORDER BY n DESC', v.item_id, v.n) } })
  /** The whole project, so a reviewer can open it as a copy of their own before deciding. */
  routes.add('GET', '/market/manage/versions/:id/content', (c) => { staff(c); const v = versionRow(c); return { n: v.n, title: v.title, kind: v.kind, category: v.category, licence: v.licence, credit: v.credit, creator: personOf(v.creator_id), facts: JSON.parse(v.facts), files: filesIn(v.files).map(fileCard), ...(v.content ? { content: unzip(v.content) } : {}) } })
  routes.add('POST', '/market/manage/versions/:id/decide', async (c) => {
    staff(c)
    const b = await c.json(), v = versionRow(c), to = oneOf(b.to, ['live', 'changes', 'rejected'], 'Decision'), reason = text(b.reason ?? '', 'Reason', { min: to === 'live' ? 0 : 5, max: 1000, multiline: true }), now = Date.now()
    judge(c, v.creator_id)
    if (v.state !== 'waiting') throw new Refused(409, 'Somebody decided on this already, or it was taken back.', 'decided')
    // What was sent can only go up when it is still complete.
    if (to === 'live') { const w = ctx.wants(itemRow(v.item_id), v); if (w.length) throw new Refused(409, w[0].why) }
    db.tx(() => {
      if (to === 'live') { db.run("UPDATE market_versions SET state = 'old' WHERE item_id = ? AND state = 'live'", v.item_id); db.run('UPDATE market_items SET live = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?', v.n, now, now, v.item_id) }
      db.update('market_versions', v.id, { state: to, reason, decided_by: c.user.id, decided_at: now })
    })
    changed()
    log(c, to === 'live' ? 'resource approved' : to === 'changes' ? 'changes asked for' : 'resource rejected', { item: v.item_id, title: v.title, version: v.n, reason })
    events.notify([v.creator_id], `market-${to === 'live' ? 'approved' : to}`, { actor: c.user.id, data: { item: v.item_id, title: v.title, text: reason } })
    if (to === 'live' && !v.live && ctx.isLive(itemRow(v.item_id))) events.notify(db.all('SELECT user_id AS id FROM market_follows WHERE creator_id = ?', v.creator_id).map((r) => r.id), 'market-new', { actor: v.creator_id, data: { item: v.item_id, title: v.title } })
    return {}
  })

  /* Everything that is or was on the shelves */

  routes.add('GET', '/market/manage/items', (c) => {
    staff(c)
    const q = text(c.query.get('q') ?? '', 'Search', { max: 80 }), state = c.query.get('state') ?? ''
    let all = db.all(`${ctx.FULL} ORDER BY i.updated_at DESC`).filter((r) => mayJudge(c, r.creator_id)).map((r) => ({ ...ctx.card(r), hidden: r.hidden, hiddenWhy: r.hidden_why }))
    if (state) all = all.filter((i) => (state === 'live' ? !i.hidden : state === 'featured' ? i.featured || i.pick : i.hidden === state))
    if (q) all = rank(q, all).items
    return slice(all, size(c, 40))
  })
  routes.add('PATCH', '/market/manage/items/:id', async (c) => {
    staff(c)
    const i = itemRow(c.params.id), b = await c.json(), next = { updated_at: i.updated_at }, title = version(i.id, i.live)?.title ?? ''
    judge(c, i.creator_id)
    if ('featured' in b || 'pick' in b) { boss(c); if ('featured' in b) next.featured = b.featured ? 1 : 0; if ('pick' in b) next.pick = b.pick ? 1 : 0 }
    if ('hidden' in b) {
      const to = oneOf(b.hidden, ['', 'removed'], 'State'), why = text(b.reason ?? '', 'Reason', { min: to ? 5 : 0, max: 1000, multiline: true })
      Object.assign(next, { hidden: to, hidden_why: why })
      events.notify([i.creator_id], to ? 'market-removed' : 'market-back', { actor: c.user.id, data: { item: i.id, title, text: why } })
      log(c, to ? 'resource removed' : 'resource put back', { item: i.id, title, reason: why })
    } else log(c, 'resource featured', { item: i.id, title, featured: !!(next.featured ?? i.featured), pick: !!(next.pick ?? i.pick) })
    db.update('market_items', i.id, next); changed()
    return {}
  })

  /* Reports and complaints */

  const reportCard = (r, full) => ({ id: r.id, about: r.about, target: r.target, item: r.item_id, title: r.title, creator: r.creator_id ? personOf(r.creator_id) : null, by: r.by_user ? people.publicUser(r.by_user) : null, reason: r.reason, text: r.body, original: r.original, held: !!r.held, answer: r.answer, answerAt: r.answer_at, state: r.state, decision: r.decision, decidedBy: r.decided_by ? people.publicUser(r.decided_by)?.name : null, decidedAt: r.decided_at, at: r.at, contact: full && r.contact ? vault.open(r.contact, r.id) : null, upheld: r.creator_id ? db.get("SELECT COUNT(*) AS n FROM market_reports WHERE creator_id = ? AND state = 'upheld'", r.creator_id).n : 0 })
  routes.add('GET', '/market/manage/reports', (c) => { staff(c); const done = c.query.get('state') === 'done'; return slice(db.all(`SELECT * FROM market_reports WHERE state ${done ? "<> 'open'" : "= 'open'"} ORDER BY at ${done ? 'DESC' : ''}`).filter((r) => mayJudge(c, r.creator_id)).map((r) => reportCard(r, true)), size(c, 30)) })
  const release = (r) => {
    // Another open complaint can still hold it.
    if (r.about !== 'item' || !r.item_id || db.get("SELECT 1 FROM market_reports WHERE item_id = ? AND about = 'item' AND held = 1 AND state = 'open' AND id <> ?", r.item_id, r.id)) return
    db.run("UPDATE market_items SET hidden = '', hidden_why = '' WHERE id = ? AND hidden = 'held'", r.item_id)
  }
  routes.add('POST', '/market/manage/reports/:id', async (c) => {
    staff(c)
    const r = db.get('SELECT * FROM market_reports WHERE id = ?', asId(c.params.id, 'Report')), b = await c.json(), to = oneOf(b.to, ['held', 'upheld', 'dismissed'], 'Decision')
    if (!r) throw missing('This report')
    judge(c, r.creator_id)
    if (r.state !== 'open') throw new Refused(409, 'This was decided already.', 'decided')
    if (to === 'held' && r.about !== 'item') throw new Refused(400, 'Only a resource can be taken down while you look.')
    if (to === 'upheld' && r.about === 'creator') boss(c)
    const decision = text(b.text ?? '', 'Decision', { min: to === 'held' ? 0 : 5, max: 2000, multiline: true }), now = Date.now()
    db.tx(() => {
      if (to === 'held') { db.update('market_reports', r.id, { held: 1 }); db.run("UPDATE market_items SET hidden = 'held', hidden_why = ? WHERE id = ? AND hidden <> 'removed'", 'It was reported, and is off the shelves while somebody looks at it.', r.item_id); return }
      db.update('market_reports', r.id, { state: to, decision, decided_by: c.user.id, decided_at: now })
      if (to === 'dismissed') return release(r)
      if (r.about === 'item') db.run("UPDATE market_items SET hidden = 'removed', hidden_why = ? WHERE id = ?", decision, r.item_id)
      if (r.about === 'review') db.run('UPDATE market_reviews SET hidden = 1, hidden_why = ? WHERE id = ?', decision, r.target)
      if (r.about === 'creator') db.run('UPDATE market_creators SET blocked = 1, featured = 0 WHERE user_id = ?', r.target)
    })
    changed()
    log(c, `report ${to}`, { report: r.id, about: r.about, title: r.title, reason: decision })
    if (r.creator_id && r.about === 'item' && (to !== 'dismissed' || r.held)) events.notify([r.creator_id], to === 'held' ? 'market-held' : to === 'upheld' ? 'market-removed' : 'market-back', { actor: c.user.id, data: { item: r.item_id, title: r.title, text: decision } })
    if (r.by_user && to !== 'held') events.notify([r.by_user], 'market-decided', { actor: c.user.id, data: { title: r.title, upheld: to === 'upheld' } })
    return reportCard(db.get('SELECT * FROM market_reports WHERE id = ?', r.id), true)
  })

  /* Reviews */

  routes.add('GET', '/market/manage/reviews', (c) => { staff(c); return slice(db.all('SELECT r.*, v.title, i.creator_id FROM market_reviews r JOIN market_items i ON i.id = r.item_id JOIN market_versions v ON v.item_id = i.id AND v.n = i.live ORDER BY r.created_at DESC LIMIT 2000').filter((r) => mayJudge(c, r.creator_id)).map((r) => ({ ...reviewCard(r, c.user.id), item: r.item_id, title: r.title })), size(c, 30)) })
  routes.add('PATCH', '/market/manage/reviews/:id', async (c) => {
    staff(c)
    const r = db.get('SELECT * FROM market_reviews WHERE id = ?', asId(c.params.id, 'Review')), b = await c.json()
    if (!r) throw missing('This review')
    judge(c, itemRow(r.item_id).creator_id)
    const why = text(b.reason ?? '', 'Reason', { min: b.hidden ? 5 : 0, max: 500 })
    db.update('market_reviews', r.id, { hidden: b.hidden ? 1 : 0, hidden_why: why }); changed()
    log(c, b.hidden ? 'review hidden' : 'review shown', { review: r.id, reason: why })
    return {}
  })

  /* Administrators only */

  routes.add('GET', '/market/manage/creators', (c) => { staff(c); const q = text(c.query.get('q') ?? '', 'Search', { max: 80 }).toLowerCase(); return slice(db.all('SELECT user_id AS id, blocked FROM market_creators ORDER BY created_at DESC').map((r) => ({ ...creatorCard(r.id), blocked: !!r.blocked })).filter((x) => !q || x.name?.toLowerCase().includes(q) || x.username?.includes(q)), size(c, 40)) })
  routes.add('PATCH', '/market/manage/creators/:id', async (c) => {
    boss(c)
    const b = await c.json(), who = asId(c.params.id, 'Creator'), r = db.get('SELECT * FROM market_creators WHERE user_id = ?', who), p = people.publicUser(who)
    if (!r || !p) throw missing('This creator')
    const on = (k) => (k in b ? (b[k] ? 1 : 0) : r[k])
    db.run('UPDATE market_creators SET verified = ?, featured = ?, blocked = ? WHERE user_id = ?', on('verified'), on('featured'), on('blocked'), who); changed()
    log(c, 'creator changed', { name: p.name, verified: !!on('verified'), featured: !!on('featured'), blocked: !!on('blocked') })
    if (on('verified') && !r.verified) events.notify([who], 'market-verified', { actor: c.user.id })
    return {}
  })
  const catRow = (r) => ({ id: r.id, name: r.name, about: r.about, place: r.place, hidden: r.hidden, projects: r.projects, files: r.files, built: r.built })
  routes.add('GET', '/market/manage/categories', (c) => { staff(c); const n = new Map(db.all('SELECT v.category AS id, COUNT(*) AS n FROM market_items i JOIN market_versions v ON v.item_id = i.id AND v.n = COALESCE(i.live, 1) GROUP BY v.category').map((r) => [r.id, r.n])); return { items: categories().map((x) => ({ ...catRow(x), n: n.get(x.id) ?? 0 })) } })
  routes.add('PUT', '/market/manage/categories/:id', async (c) => {
    boss(c)
    const b = await c.json(), cid = text(c.params.id, 'Category', { min: 2, max: 40 }), had = categories().find((x) => x.id === cid)
    if (!/^[a-z0-9-]+$/.test(cid)) throw new Refused(400, 'Category is not valid.')
    if (!had && categories().length >= 60) throw new Refused(409, 'There are enough categories.')
    const pick = (v, all) => (Array.isArray(v) ? v.filter((x) => all.includes(x)) : []), row = { id: cid, name: text(b.name ?? had?.name, 'Name', { min: 2, max: 40 }), about: text(b.about ?? had?.about ?? '', 'Description', { max: 200 }), accepts: had?.built ? null : JSON.stringify({ projects: pick(b.projects ?? had?.projects, PROJECTS), files: pick(b.files ?? had?.files, Object.keys(FILES)) }), place: num(b.place ?? had?.place ?? 999, 'Place', 0, 10_000), hidden: (b.hidden ?? had?.hidden) ? 1 : 0 }
    if (!had && !JSON.parse(row.accepts).projects.length && !JSON.parse(row.accepts).files.length) throw new Refused(400, 'Choose what this category takes.')
    db.tx(() => { db.run('DELETE FROM market_categories WHERE id = ?', cid); db.insert('market_categories', row) }); resetShelf()
    log(c, 'category changed', { name: row.name, hidden: !!row.hidden })
    return { items: categories().map(catRow) }
  })
  routes.add('DELETE', '/market/manage/categories/:id', (c) => {
    boss(c)
    const cid = c.params.id, had = categories().find((x) => x.id === cid)
    if (!had) throw missing('This category')
    if (!had.built && db.get('SELECT 1 FROM market_versions WHERE category = ?', cid)) throw new Refused(409, 'Resources still use this category. Hide it instead.')
    db.run('DELETE FROM market_categories WHERE id = ?', cid); resetShelf()
    log(c, 'category changed', { name: had.name, reset: true })
    return { items: categories().map(catRow) }
  })
  routes.add('GET', '/market/manage/collections', (c) => { staff(c); return { items: db.all("SELECT * FROM market_collections WHERE kind <> 'creator' ORDER BY updated_at DESC").map((r) => collectionCard(r, 100)) } })
  routes.add('GET', '/market/manage/staff', (c) => { staff(c); return { admins: db.all('SELECT id FROM users WHERE admin = 1').map((r) => people.publicUser(r.id)), reviewers: db.all('SELECT user_id AS id FROM market_staff ORDER BY at').map((r) => people.publicUser(r.id)) } })
  routes.add('PUT', '/market/manage/staff', async (c) => {
    boss(c); limit.take(`market-staff:${c.user.id}`, 60, 3600)
    const b = await c.json(), who = text(b.who, 'Email address or username', { min: 1, max: 254 }).toLowerCase(), u = db.get('SELECT id, name FROM users WHERE email = ? OR username = ?', who, who.replace(/^@/, ''))
    if (!u) throw missing('This person')
    db.run('INSERT INTO market_staff (user_id, added_by, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', u.id, c.user.id, Date.now()); log(c, 'reviewer added', { name: u.name })
    events.notify([u.id], 'market-staff', { actor: c.user.id })
    return {}
  })
  routes.add('DELETE', '/market/manage/staff/:id', (c) => { boss(c); const u = people.publicUser(asId(c.params.id)); db.run('DELETE FROM market_staff WHERE user_id = ?', c.params.id); log(c, 'reviewer removed', { name: u?.name ?? '' }); return {} })
  routes.add('GET', '/market/manage/log', (c) => { staff(c); return { items: db.all("SELECT at, action, user_id, detail FROM audit WHERE action LIKE 'market %' ORDER BY at DESC, rowid DESC LIMIT 200").map((r) => ({ at: r.at, action: r.action.slice(7), by: r.user_id ? people.publicUser(r.user_id)?.name ?? 'Someone who left' : 'Visitor', detail: JSON.parse(r.detail) })) } })
}
