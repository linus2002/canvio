import { rank } from '../../shared/rank.mjs'
import { Refused, denied, id as okId, missing, num, oneOf, text } from '../workspace/http.mjs'
import { uid } from '../workspace/secrets.mjs'
import { knownType, matches } from '../workspace/filetypes.mjs'
import { safeSvg } from './iconify.mjs'

/*
 * CANVIO's own collection: files the people who run this server add themselves, or that others offer and
 * they accept. Facts are rows in the database and files lie beside it, so the list can grow to thousands.
 */
const DAY = 86_400_000
export const TYPES = ['graphic', 'illustration', 'photo', 'icon', 'sticker', 'video', 'audio', 'background']
export const TIERS = ['free', 'premium', 'subscription', 'licensed']
const FITS = { video: /^video\/(mp4|webm)$/, audio: /^audio\/(mpeg|wav)$/, icon: /^image\/svg\+xml$/ }, PICTURE = /^image\/(png|jpeg|webp|gif|svg\+xml)$/
/** What may be named by its id alone, because CANVIO can always find it again. */
export const COUNTED = /^(canvio|lucide|fluent|ambientcg|own):[A-Za-z0-9:_-]{1,90}$|^iconify:[a-z0-9-]{1,40}:[a-z0-9-]{1,60}$/

export function catalogue({ db, routes, limit, files, events, sweepFiles, finishUpload, options }) {
  let list
  const changed = () => { list = undefined }
  const card = (r) => ({
    id: r.id, name: r.name, type: r.type, group: r.topic, tags: r.tags, author: r.author, authorUrl: r.author_url, page: r.page, licence: { name: r.licence, url: r.licence_url, credit: !!r.credit }, tier: r.tier, featured: !!r.featured, look: r.look || undefined,
    width: r.width ?? undefined, height: r.height ?? undefined, duration: r.duration ?? undefined, mime: r.mime, size: r.size, added: r.created_at, updated: r.updated_at, set: 'CANVIO collection',
    thumb: r.thumb ? `/library/items/${r.id}/thumb?v=${r.thumb.slice(0, 8)}` : `/library/items/${r.id}/file?v=${r.hash?.slice(0, 8)}`, preview: `/library/items/${r.id}/file?v=${r.hash?.slice(0, 8)}`, file: `/library/items/${r.id}/file?v=${r.hash?.slice(0, 8)}`,
  })
  /** Only facts are held in memory, and only until something changes. */
  const live = () => (list ??= db.all("SELECT * FROM library_items WHERE status = 'live' AND hash IS NOT NULL ORDER BY created_at DESC, rowid DESC").map(card))
  const uses = () => new Map(db.all('SELECT item, SUM(n) AS n FROM library_uses WHERE day > ? GROUP BY item', Math.floor(Date.now() / DAY) - 90).map((r) => [r.item, r.n]))

  const own = {
    name: 'CANVIO collection', about: 'Chosen by the people who run this CANVIO', kinds: TYPES, sorts: ['popular', 'new', 'name'], blank: true, hosts: [], local: true,
    async search({ q, kind, group, sort, page, size, tier, featured }) {
      let all = live().filter((i) => i.type === kind && (!tier || (tier === 'free') === (i.tier === 'free')) && (!featured || i.featured))
      // What was filed under the topic comes first, then what is simply about it.
      const here = group ? all.filter((i) => i.group === group) : []
      if (q) all = [...here, ...rank(q, all.filter((i) => !here.includes(i))).items]
      else if (group) all = here
      if (sort === 'name') all = [...all].sort((a, b) => a.name.localeCompare(b.name))
      if (sort === 'new') all = [...all].sort((a, b) => b.added - a.added)
      if (sort === 'popular') { const n = uses(); all = [...all].sort((a, b) => (n.get(`own:${b.id}`) ?? 0) - (n.get(`own:${a.id}`) ?? 0)) }
      return { total: all.length, more: all.length > page * size, items: all.slice((page - 1) * size, page * size) }
    },
    some: async (ids) => live().filter((i) => ids.includes(i.id)),
    facts: () => { const all = live(); return { items: all.length, premium: all.filter((i) => i.tier !== 'free').length, featured: all.filter((i) => i.featured).map((i) => i.id).slice(0, 60), newest: all.slice(0, 24).map((i) => i.id) } },
  }

  /* What is used, as a number per thing and day. Nothing says by whom. */
  routes.add('POST', '/library/count', { guest: true }, async (c) => {
    limit.take(`count:${c.user?.id ?? c.ip}`, 120, 60)
    const item = text((await c.json()).id, 'Element', { min: 3, max: 120 })
    if (COUNTED.test(item)) db.run('INSERT INTO library_uses (item, day, n) VALUES (?, ?, 1) ON CONFLICT (item, day) DO UPDATE SET n = n + 1', item, Math.floor(Date.now() / DAY))
    return {}
  })
  routes.add('GET', '/library/top', { guest: true }, () => {
    const today = Math.floor(Date.now() / DAY), top = (from, to, n) => db.all('SELECT item, SUM(n) AS n FROM library_uses WHERE day > ? AND day <= ? GROUP BY item ORDER BY n DESC, item LIMIT ?', from, to, n)
    // Trending: used more in the last week than in the three weeks before, week by week.
    const before = new Map(top(today - 28, today - 7, 2000).map((r) => [r.item, r.n / 3]))
    const trending = top(today - 7, today, 200).filter((r) => r.n >= 2 && r.n > (before.get(r.item) ?? 0)).sort((a, b) => b.n - (before.get(b.item) ?? 0) - (a.n - (before.get(a.item) ?? 0)))
    return { popular: top(today - 90, today, 40).filter((r) => r.n >= 2).map((r) => r.item), trending: trending.slice(0, 24).map((r) => r.item) }
  })

  /* What somebody saved, kept with their account so it follows them to another computer. */
  routes.add('GET', '/me/library', (c) => { const r = db.get('SELECT data, updated_at FROM library_saved WHERE user_id = ?', c.user.id); return r ? { data: JSON.parse(r.data), at: r.updated_at } : { data: null, at: 0 } })
  routes.add('PUT', '/me/library', async (c) => {
    limit.take(`saved:${c.user.id}`, 120, 600)
    const b = await c.json(3 * 1024 * 1024), at = Date.now(), now = db.get('SELECT updated_at FROM library_saved WHERE user_id = ?', c.user.id)?.updated_at ?? 0
    if (!b.data || typeof b.data !== 'object') throw new Refused(400, 'The list could not be read.')
    // Somebody else, or another window, saved in the meantime: the browser joins both and sends again.
    if (now !== (b.at ?? 0)) throw new Refused(409, 'Your saved elements changed on another computer.', 'newer')
    db.run('INSERT INTO library_saved (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at', c.user.id, JSON.stringify(b.data), Math.max(at, now + 1))
    return { at: Math.max(at, now + 1) }
  })

  /* Looking after the collection */

  const boss = (c) => { if (!c.user.admin) throw denied('Only an administrator of this CANVIO can do this.') }
  const row = (c) => { const r = db.get('SELECT * FROM library_items WHERE id = ?', okId(c.params.item, 'Element')); if (!r) throw missing('This element'); return r }
  const full = (r) => ({ ...card(r), status: r.status, offeredBy: r.added_by ? db.get('SELECT name FROM users WHERE id = ?', r.added_by)?.name ?? null : null, uses: db.get('SELECT COALESCE(SUM(n), 0) AS n FROM library_uses WHERE item = ?', `own:${r.id}`).n })
  const link = (v, label) => { const s = text(v ?? '', label, { max: 500 }); if (s && !/^https:\/\/[^\s"<>]+$/.test(s)) throw new Refused(400, `${label} has to start with https://`); return s }
  const facts = (b, some = false) => {
    const o = {}, has = (k) => !some || k in b
    if (has('name')) o.name = text(b.name, 'Name', { min: 1, max: 120 })
    if (has('type')) o.type = oneOf(b.type, TYPES, 'Category')
    if (has('group')) o.topic = text(b.group ?? '', 'Topic', { max: 40 }).toLowerCase()
    if (has('look')) o.look = text(b.look ?? '', 'Style', { max: 20 })
    if (has('tags')) o.tags = text(b.tags ?? '', 'Tags', { max: 500 })
    if (has('author')) o.author = text(b.author ?? '', 'Maker', { max: 120 })
    if (has('authorUrl')) o.author_url = link(b.authorUrl, 'The link to the maker')
    if (has('page')) o.page = link(b.page, 'The link to the source')
    // Nothing is called free because nobody said otherwise: the licence has to be filled in.
    if (has('licence')) o.licence = text(b.licence, 'Licence', { min: 2, max: 120 })
    if (has('licenceUrl')) o.licence_url = link(b.licenceUrl, 'The link to the licence')
    if (has('credit')) o.credit = b.credit ? 1 : 0
    if (has('tier')) o.tier = oneOf(b.tier ?? 'free', TIERS, 'Plan')
    return o
  }

  routes.add('GET', '/library/manage/items', (c) => {
    boss(c)
    const q = text(c.query.get('q') ?? '', 'Search', { max: 80 }), status = c.query.get('status'), page = Math.max(1, Math.floor(Number(c.query.get('page')) || 1)), size = 40
    let all = db.all('SELECT * FROM library_items WHERE hash IS NOT NULL ORDER BY created_at DESC, rowid DESC')
    const count = Object.fromEntries(['live', 'waiting', 'hidden'].map((s) => [s, all.filter((r) => r.status === s).length]))
    if (status) all = all.filter((r) => r.status === status)
    if (q) all = rank(q, all.map((r) => ({ ...r, group: r.topic }))).items
    return { total: all.length, count, items: all.slice((page - 1) * size, page * size).map(full) }
  })
  /** An administrator's elements appear at once. Everybody else's wait to be looked at. */
  routes.add('POST', '/library/items', async (c) => {
    limit.take(`offer:${c.user.id}`, c.user.admin ? 3000 : 30, 3600)
    const b = await c.json(), now = Date.now()
    if (!c.user.admin && db.get("SELECT COUNT(*) AS n FROM library_items WHERE added_by = ? AND status = 'waiting'", c.user.id).n >= 50) throw new Refused(409, 'Fifty of your elements are still waiting to be looked at.')
    const r = { id: uid(), ...facts(b), status: c.user.admin ? 'live' : 'waiting', featured: c.user.admin && b.featured ? 1 : 0, added_by: c.user.id, created_at: now, updated_at: now }
    if (!c.user.admin) r.tier = 'free'
    db.insert('library_items', r)
    return { id: r.id }
  })
  const mayFill = (c) => { const r = row(c); if (!c.user.admin && (r.added_by !== c.user.id || r.status !== 'waiting' || r.hash)) throw missing('This element'); return r }
  const failed = (name, why) => { db.insert('library_failures', { at: Date.now(), name, why }); db.run('DELETE FROM library_failures WHERE id NOT IN (SELECT id FROM library_failures ORDER BY id DESC LIMIT 200)') }
  routes.add('PUT', '/library/items/:item/file', async (c) => {
    const r = mayFill(c), most = c.user.admin ? options.largestFile : 25 * 1024 * 1024
    const refuse = (status, why) => { failed(r.name, why); if (!r.hash) db.run('DELETE FROM library_items WHERE id = ?', r.id); sweepFiles(); return new Refused(status, why, 'type') }
    let info
    try { info = JSON.parse(decodeURIComponent(String(c.req.headers['x-asset'] ?? ''))) } catch { throw new Refused(400, 'The description of the file could not be read.') }
    const mime = text(info?.mime, 'File type', { min: 3, max: 100 }).toLowerCase()
    if (!knownType(mime) || !(FITS[r.type] ?? PICTURE).test(mime)) throw refuse(415, 'This kind of file does not fit this category.')
    const { hash, size } = c.req.headers['x-upload'] ? await finishUpload(c.req.headers['x-upload'], c.user.id, most) : await files.put(c.req, most)
    if (!matches(mime, await files.head(hash))) throw refuse(415, 'The contents of this file do not match its type.')
    if (mime === 'image/svg+xml') {
      if (size > 1024 * 1024) throw refuse(415, 'This drawing is too large. It can have at most 1 MB.')
      let body = ''
      for await (const part of files.read(hash)) body += part
      if (!pure(body)) throw refuse(415, 'This drawing holds code or links, so it cannot be offered to others.')
    }
    const n = (v, max) => (v === undefined || v === null ? null : num(v, 'Size', 0, max))
    db.update('library_items', r.id, { hash, mime, size, width: n(info.width, 100_000), height: n(info.height, 100_000), duration: n(info.duration, 86_400), updated_at: Date.now() })
    changed()
    if (!r.hash) events.audit(c.user.admin ? 'library element added' : 'library element offered', { user: c.user.id, ip: c.ip, detail: { name: r.name } })
    return full(row(c))
  })
  routes.add('PUT', '/library/items/:item/thumb', async (c) => {
    const r = row(c)
    if (!c.user.admin && (r.added_by !== c.user.id || r.status !== 'waiting')) throw missing('This element')
    const type = c.req.headers['content-type'] ?? ''
    if (!/^image\/(webp|png|jpeg)$/.test(type)) throw new Refused(415, 'Only pictures are accepted here.')
    const { hash } = await files.put(c.req, 1024 * 1024)
    if (!matches(type, await files.head(hash))) { sweepFiles(); throw new Refused(415, 'This is not a picture.', 'type') }
    db.update('library_items', r.id, { thumb: hash, thumb_mime: type })
    changed()
    return {}
  })
  routes.add('PATCH', '/library/items/:item', async (c) => {
    boss(c)
    const r = row(c), b = await c.json(), next = { ...facts(b, true), updated_at: Date.now() }
    if ('status' in b) next.status = oneOf(b.status, ['live', 'waiting', 'hidden'], 'State')
    if ('featured' in b) next.featured = b.featured ? 1 : 0
    db.update('library_items', r.id, next)
    changed()
    events.audit('library element changed', { user: c.user.id, ip: c.ip, detail: { name: r.name, what: Object.keys(b).join(' ').slice(0, 100) } })
    return full(row(c))
  })
  routes.add('DELETE', '/library/items/:item', (c) => {
    boss(c)
    const r = row(c)
    db.run('DELETE FROM library_items WHERE id = ?', r.id)
    changed(); sweepFiles()
    events.audit('library element deleted', { user: c.user.id, ip: c.ip, detail: { name: r.name } })
    return {}
  })
  /** Hidden and waiting ones can only be seen by an administrator. */
  const serve = (part) => (c) => {
    const r = db.get('SELECT * FROM library_items WHERE id = ?', okId(c.params.item, 'Element'))
    if (!r || (r.status !== 'live' && !c.user?.admin)) throw missing('This element')
    const hash = part === 'thumb' ? r.thumb : r.hash
    if (!hash || !files.has(hash)) throw missing('This element')
    return c.file(hash, part === 'thumb' ? r.thumb_mime : r.mime, 'private, max-age=3600')
  }
  routes.add('GET', '/library/items/:item/file', { guest: true }, serve('file'))
  routes.add('GET', '/library/items/:item/thumb', { guest: true }, serve('thumb'))
  routes.add('GET', '/library/manage/failures', (c) => { boss(c); return { list: db.all('SELECT id, at, name, why FROM library_failures ORDER BY id DESC LIMIT 100') } })
  routes.add('DELETE', '/library/manage/failures', (c) => { boss(c); db.run('DELETE FROM library_failures'); return {} })

  return { own, boss }
}

/** A drawing that can be shown to anybody: no code, nothing from elsewhere, no page inside it. */
export const pure = (svg) => /<svg[\s>]/i.test(svg) && !/<!ENTITY|<\?xml-stylesheet/i.test(svg) && safeSvg(svg, 1024 * 1024 + 1)
