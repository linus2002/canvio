import { createHash } from 'node:crypto'
import { tokens, isWord } from '../../shared/words.mjs'
import { Refused, oneOf, text } from '../workspace/http.mjs'
import { catalogue } from './catalogue.mjs'
import { COLLECTIONS, SETS, iconify } from './iconify.mjs'
import { open } from './open.mjs'
import { stock } from './stock.mjs'
import { licenceOf } from './licences.mjs'

/**
 * Outside libraries of pictures, icons, films and fonts. The browser asks this server, which asks them:
 * keys stay here, answers are kept for a day, and nothing about the person searching is passed on.
 */
const DAY = 86_400_000, FONTS = 'https://api.fontsource.org/v1/fonts', FONT_FILES = 'cdn.jsdelivr.net'
const KINDS = ['photo', 'video', 'graphic', 'illustration', 'sticker', 'background', 'audio', 'icon'], SORTS = ['best', 'popular', 'new', 'name'], SHAPES = ['landscape', 'portrait', 'square'], LARGEST = 200 * 1024 * 1024
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

export function library(shared) {
  const { db, routes, limit, log, env, sign, options } = shared
  const cache = new Map(), waiting = new Map(), busy = new Map(), rest = new Map()
  const ask = options.fetch ?? fetch

  /** Each service gets a small number of requests at once, and is left alone when it says so. */
  async function outside(url, headers = {}, body) {
    const host = new URL(url).host
    if ((rest.get(host) ?? 0) > Date.now()) throw new Refused(503, 'This library is busy. Try again in a minute.', 'library-busy')
    while ((busy.get(host) ?? 0) >= 4) await pause(30)
    busy.set(host, (busy.get(host) ?? 0) + 1)
    try {
      const r = await ask(url, { ...(body ? { method: 'POST', body } : {}), headers: { Accept: 'application/json', 'User-Agent': 'design-editor/1.0', ...headers }, redirect: 'error', signal: AbortSignal.timeout(options.libraryTimeout ?? 12_000) })
      if (r.status === 429 || r.status === 503) { rest.set(host, Date.now() + Math.min(600, Number(r.headers.get('retry-after')) || 30) * 1000); throw new Refused(503, 'This library is busy. Try again in a minute.', 'library-busy') }
      if (r.status === 401 || r.status === 403) throw Object.assign(new Refused(502, 'This library did not accept its key. Tell the person who runs this server.', 'library-key'), { note: r.status })
      if (!r.ok) throw Object.assign(new Refused(502, 'This library cannot be reached right now.', 'library'), { note: r.status })
      return await r.json()
    } catch (e) {
      const say = e instanceof Refused ? e : new Refused(502, 'This library cannot be reached right now.', 'library')
      // The address may hold a key, so only the host is written down.
      log.warn('library failed', { host, why: e.note ?? e.code ?? e.name })
      throw say
    } finally { busy.set(host, busy.get(host) - 1) }
  }
  /** Kept for a day. People who ask the same thing at the same time share one request. */
  async function get(url, headers) {
    const key = createHash('sha256').update(url).digest('hex'), have = cache.get(key)
    if (have && have.until > Date.now()) { cache.delete(key); cache.set(key, have); return have.value }
    if (waiting.has(key)) return waiting.get(key)
    const p = outside(url, headers).then((value) => { cache.set(key, { value, until: Date.now() + DAY }); while (cache.size > 400) cache.delete(cache.keys().next().value); return value }).finally(() => waiting.delete(key))
    waiting.set(key, p)
    return p
  }

  const icons = iconify(get), photos = stock(env, get, outside), { own, boss } = catalogue(shared)
  /** Every collection this server can ask. A new one only has to be added to one of these lists. */
  const all = { own, ...open(get), ...photos }
  const hosts = new Set(Object.values(all).flatMap((p) => p.hosts))
  /** Switched off by an administrator. Two of them are asked by the browser or have a route of their own. */
  const off = () => new Set(db.all('SELECT id FROM library_sources WHERE off = 1').map((r) => r.id))
  const BESIDE = { icons: { name: 'Iconify', about: 'Icons, graphics and stickers from open collections', link: 'https://iconify.design' }, commons: { name: 'Wikimedia Commons', about: 'Photos, drawings, videos and sounds', link: 'https://commons.wikimedia.org' } }
  const KEYED = { unsplash: ['Unsplash', ['CANVIO_UNSPLASH_KEY']], pexels: ['Pexels', ['CANVIO_PEXELS_KEY']], pixabay: ['Pixabay', ['CANVIO_PIXABAY_KEY']], openverse: ['Openverse', ['CANVIO_OPENVERSE_ID', 'CANVIO_OPENVERSE_SECRET']] }
  const health = new Map()
  /** Remembers when each collection last answered, for the administrator. */
  const watch = async (id, work) => { const h = health.get(id) ?? {}; health.set(id, h); try { const r = await work; h.ok = Date.now(); return r } catch (e) { h.failed = Date.now(); h.why = e instanceof Refused ? e.message : 'It did not answer.'; throw e } }
  /** The browser may only fetch files this server named itself. */
  const seal = (url) => sign.make('found', createHash('sha256').update(url).digest('hex').slice(0, 40)), genuine = (url, seal_) => sign.read('found', seal_) === createHash('sha256').update(url).digest('hex').slice(0, 40)
  const sealed = ({ used, ...i }) => (i.file.startsWith('/') ? i : { ...i, seal: seal(i.file), ...(used ? { used, usedSeal: seal(used) } : {}) })
  const slow = (c, what, n) => limit.take(`${what}:${c.user?.id ?? c.ip}`, n, 60)

  /** Sends a file on, byte by byte, from a short list of hosts. */
  async function pass(c, url, allowed, types, headers = {}) {
    const u = new URL(url)
    if (u.protocol !== 'https:' || !allowed.has(u.hostname) || u.port) throw new Refused(400, 'This file is not available.')
    const stop = new AbortController()
    c.res.on('close', () => { if (!c.res.writableFinished) stop.abort() })
    let r
    try { r = await ask(url, { redirect: 'error', headers: { 'User-Agent': 'design-editor/1.0' }, signal: stop.signal }) } catch { throw new Refused(502, 'The file could not be fetched. Try again.', 'library') }
    const mime = (r.headers.get('content-type') ?? '').split(';')[0], size = Number(r.headers.get('content-length')) || 0
    if (!r.ok || !types.test(mime) || size > LARGEST) { await r.body?.cancel().catch(() => {}); throw new Refused(502, 'The file could not be fetched. Try again.', 'library') }
    c.res.writeHead(200, { 'Content-Type': mime, ...(size && !r.headers.get('content-encoding') ? { 'Content-Length': size } : {}), 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'attachment', ...headers })
    let sent = 0
    try {
      for await (const part of r.body) { if ((sent += part.length) > LARGEST) throw new Error('too large'); if (!c.res.write(part)) await new Promise((ok) => { c.res.once('drain', ok); c.res.once('close', ok) }); if (c.res.destroyed) break }
      c.res.end()
    } catch { c.res.destroy() }
    return c.done
  }

  const guest = { guest: true }
  routes.add('GET', '/library', guest, () => {
    const no = off(), facts = own.facts()
    return {
      icons: !no.has('icons'), fonts: true, commons: !no.has('commons'), stock: Object.fromEntries(Object.entries(photos).filter(([k]) => !no.has(k)).map(([k, p]) => [k, p.kinds])),
      sources: Object.entries(all).filter(([k]) => !no.has(k) && (k !== 'own' || facts.items)).map(([id, p]) => ({ id, name: p.name, about: p.about, link: p.link, kinds: p.kinds, sorts: p.sorts, blank: !!p.blank })),
      collections: COLLECTIONS, own: facts,
    }
  })

  routes.add('GET', '/library/search/:from', guest, async (c) => {
    slow(c, 'find', 300)
    const v = (k) => c.query.get(k) ?? undefined, from = c.params.from
    const o = { q: text(v('q'), 'Search', { max: 100 }), sort: oneOf(v('sort') ?? 'best', SORTS, 'Order'), page: Math.min(100, Math.max(1, Math.floor(Number(v('page')) || 1))), size: Math.min(60, Math.max(8, Math.floor(Number(v('size')) || 30))) }
    if (from === 'icons') {
      if (off().has('icons')) throw new Refused(409, 'This library is not connected to this server.', 'no-library')
      if (!o.q) return { total: 0, more: false, items: [] }
      return watch('icons', icons.search({ ...o, set: oneOf(v('set') ?? 'icon', Object.keys(SETS), 'Collection'), only: v('only') && oneOf(v('only'), COLLECTIONS.map((x) => x.id), 'Collection'), line: v('line') && oneOf(v('line'), ['outline', 'filled'], 'Style') }))
    }
    const p = Object.hasOwn(all, from) && !off().has(from) ? all[from] : undefined, kind = oneOf(v('kind') ?? 'photo', KINDS, 'Type')
    if (!p) throw new Refused(409, 'This library is not connected to this server.', 'no-library')
    // Most need a word to look for. Asking for an order it cannot give would show a wrong one.
    if (!p.kinds.includes(kind) || (!o.q && !p.blank) || (o.sort !== 'best' && !p.sorts.includes(o.sort))) return { total: 0, more: false, items: [] }
    if (p.pause) { const last = rest.get(`turn:${from}`) ?? 0, at = Math.max(Date.now(), last + p.pause); rest.set(`turn:${from}`, at); await pause(at - Date.now()) }
    const r = await watch(from, p.search({ ...o, kind, group: v('group') && text(v('group'), 'Topic', { max: 40 }), look: v('look') && text(v('look'), 'Style', { max: 20 }), min: v('min') && oneOf(v('min'), ['hd', 'large'], 'Size'), public: v('public') === '1', tier: v('tier') && oneOf(v('tier'), ['free', 'paid'], 'Plan'), featured: v('featured') === '1', orientation: v('orientation') && oneOf(v('orientation'), SHAPES, 'Orientation'), color: v('color') && text(v('color'), 'Colour', { max: 12 }) }))
    return { ...r, items: r.items.map(sealed) }
  })
  /** Particular ones by their ids: what was used, saved or is popular. */
  routes.add('GET', '/library/some/:from', guest, async (c) => {
    slow(c, 'find', 300)
    const from = c.params.from, ids = text(c.query.get('ids') ?? undefined, 'Elements', { min: 1, max: 5000 }).split(',').slice(0, 60), p = from === 'icons' ? icons : Object.hasOwn(all, from) ? all[from] : undefined
    if (!p?.some || off().has(from)) return { items: [] }
    return { items: (await watch(from, p.some(ids))).map((i) => (from === 'icons' ? i : sealed(i))) }
  })

  routes.add('GET', '/library/file', guest, (c) => {
    slow(c, 'found-file', 60)
    const url = text(c.query.get('url') ?? undefined, 'File', { min: 1, max: 2000 })
    if (!genuine(url, c.query.get('seal'))) throw new Refused(400, 'This file is not available.')
    return pass(c, url, hosts, /^(image\/(jpeg|png|webp|svg\+xml)|video\/mp4|audio\/mpeg)$/)
  })
  routes.add('POST', '/library/used', guest, async (c) => {
    slow(c, 'found-used', 60)
    const b = await c.json(), url = text(b.used, 'File', { min: 1, max: 2000 })
    if (!genuine(url, b.seal) || new URL(url).host !== 'api.unsplash.com' || !photos.unsplash) throw new Refused(400, 'This file is not available.')
    await photos.unsplash.used(url).catch(() => undefined)
    return {}
  })

  routes.add('GET', '/library/words', guest, async (c) => {
    slow(c, 'words', 120)
    const q = text(c.query.get('q') ?? undefined, 'Search', { min: 2, max: 30 }).toLowerCase()
    return { words: /^[a-z0-9 -]+$/.test(q) ? await icons.words(q).catch(() => []) : [] }
  })

  /* What people search for, as a count per word. Only words from CANVIO's own list are counted, so a name or anything else private never is. */
  routes.add('GET', '/library/popular', guest, () => ({ words: db.all('SELECT word FROM searches WHERE n >= 3 AND at > ? ORDER BY n DESC, word LIMIT 12', Date.now() - 90 * DAY).map((r) => r.word) }))
  routes.add('POST', '/library/searched', guest, async (c) => {
    slow(c, 'searched', 30)
    const q = text((await c.json()).q, 'Search', { min: 1, max: 60 }), list = tokens(q)
    if (list.length && list.length <= 3 && list.every(isWord)) db.run('INSERT INTO searches (word, n, at) VALUES (?, 1, ?) ON CONFLICT (word) DO UPDATE SET n = n + 1, at = excluded.at', list.join(' '), Date.now())
    return {}
  })

  /* For the administrator: which collections are asked, and whether they answer. */
  const source = (id) => {
    const p = all[id] ?? BESIDE[id], keyed = KEYED[id]
    return { id, name: p?.name ?? keyed[0], about: p?.about ?? '', link: p?.link ?? '', kinds: p?.kinds ?? [], keys: keyed?.[1] ?? [], connected: !!p, off: off().has(id), browser: id === 'commons', ...health.get(id) }
  }
  const SOURCES = [...new Set(['own', 'icons', 'commons', ...Object.keys(all), ...Object.keys(KEYED)])], known = (c) => oneOf(c.params.id, SOURCES, 'Source')
  routes.add('GET', '/library/manage/sources', (c) => { boss(c); return { list: SOURCES.map(source) } })
  routes.add('PATCH', '/library/manage/sources/:id', async (c) => {
    boss(c)
    const id = known(c), no = (await c.json()).off ? 1 : 0
    db.run('INSERT INTO library_sources (id, off) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET off = excluded.off', id, no)
    shared.events.audit('element source switched', { user: c.user.id, ip: c.ip, detail: { id, off: no } })
    return source(id)
  })
  routes.add('POST', '/library/manage/sources/:id/check', async (c) => {
    boss(c)
    slow(c, 'check', 30)
    const id = known(c), p = all[id]
    if (!p && !BESIDE[id]) throw new Refused(409, 'This library has no key yet.', 'no-library')
    // Asked directly, so an answer kept from earlier cannot hide that it is gone.
    const at = p?.check ?? { icons: 'https://api.iconify.design/collections?prefixes=mdi', commons: 'https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json' }[id]
    await watch(id, id === 'own' ? Promise.resolve() : at ? outside(at) : p.search({ q: 'flower', kind: p.kinds[0], page: 1, size: 8, sort: 'best' })).catch(() => undefined)
    return source(id)
  })

  /* Fonts from the open Google Fonts collection, as packed by Fontsource. */
  const fontList = async () => (await get(FONTS)).filter((f) => f.type === 'google' && f.category !== 'icons' && licenceOf({ OFL: 'OFL-1.1', 'OFL-1.1': 'OFL-1.1', Apache: 'Apache-2.0', 'Apache-2.0': 'Apache-2.0' }[f.license] ?? f.license) && f.subsets?.includes('latin') && /^[a-z0-9-]+$/.test(f.id))
  const fontFile = (f, weight, italic) => `https://${FONT_FILES}/fontsource/fonts/${f.id}${f.variable ? ':vf' : ''}@latest/latin-${f.variable ? 'wght' : weight}-${italic ? 'italic' : 'normal'}.woff2`
  routes.add('GET', '/library/fonts', guest, async (c) => {
    slow(c, 'fonts', 120)
    const q = text(c.query.get('q') ?? undefined, 'Search', { max: 60 }).toLowerCase(), cat = c.query.get('category'), start = Math.max(0, Math.floor(Number(c.query.get('start')) || 0))
    const all = (await fontList()).filter((f) => (!q || f.family.toLowerCase().includes(q)) && (!cat || f.category === cat)).sort((a, b) => Number(b.family.toLowerCase().startsWith(q)) - Number(a.family.toLowerCase().startsWith(q)) || a.family.localeCompare(b.family))
    return { total: all.length, items: all.slice(start, start + 30).map((f) => ({ id: f.id, family: f.family, category: f.category, weights: f.weights, italic: f.styles?.includes('italic'), variable: !!f.variable, licence: licenceOf(/apache/i.test(f.license) ? 'Apache-2.0' : 'OFL-1.1')?.name })) }
  })
  routes.add('GET', '/library/fonts/:id', guest, async (c) => {
    slow(c, 'font-file', 90)
    const f = (await fontList()).find((x) => x.id === c.params.id)
    if (!f) throw new Refused(404, 'This font was not found.')
    const wish = Number(c.query.get('weight')) || 400, weight = f.weights.reduce((a, b) => (Math.abs(b - wish) < Math.abs(a - wish) ? b : a))
    return pass(c, fontFile(f, weight, false), new Set([FONT_FILES]), /^(font\/woff2|application\/font-woff2|application\/octet-stream)$/)
  })
}

/** Hosts whose previews the page shows straight from the source. Only those that are switched on. */
export const pictureHosts = (env) => [...new Set(Object.values({ ...open(() => undefined), ...stock(env) }).flatMap((p) => p.pictures ?? p.hosts.map((h) => `https://${h}`)))]
