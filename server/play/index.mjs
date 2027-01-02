import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { filled, grade, canGrade, inWords, isAsked, oddity, rightWords, tally } from '../../shared/player.mjs'
import { blocksOf, cleanAnswer, cleanShow, filesOf, nameSides, WATCHED, withoutAnswers } from '../../shared/show.mjs'
import { knownType, matches } from '../workspace/filetypes.mjs'
import { Refused, missing, num, oneOf, text } from '../workspace/http.mjs'
import { checkPassword, hashPassword, sha, uid, vault as makeVault } from '../workspace/secrets.mjs'
import { page, scripts, font } from './page.mjs'

/* Interactive projects on a page of their own: who may open it, what they answer, and how it is used. */

const DAY = 86_400_000, PASS_LIFE = 12 * 3600_000
export const MODES = ['link', 'public', 'password', 'people'], KEEP = [30, 90, 180, 365, 0]
const LARGEST_SHOW = 12 * 1024 * 1024, LARGEST_ALL = 400 * 1024 * 1024, LARGEST_ANSWER_FILE = 10 * 1024 * 1024, MOST_ANSWERS = 50_000, MOST_ANSWER_FILES = 1024 * 1024 * 1024, READ_AT_ONCE = 5000
const pack = (v) => gzipSync(JSON.stringify(v)), unpack = (b) => JSON.parse(gunzipSync(Buffer.from(b)).toString('utf8'))
/** Kinds of files people may send with an answer. Nothing a browser could run. */
const ANSWER_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
/** Letters and digits that are not mistaken for each other when read out. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('').replace(/^(.{4})/, '$1-')

export function play(shared) {
  const { db, routes, access, events, live, files, sign, limit, sweepFiles, finishUpload, options, room, secret, publicOrigin } = shared
  const vault = makeVault(secret), now = () => Date.now(), today = () => Math.floor(now() / DAY)
  const playOf = (projectId) => db.get('SELECT * FROM plays WHERE project_id = ?', projectId)
  /** Shows are large and read by every visitor, so the last few are kept unpacked. */
  const ready = new Map()
  const showOf = (p) => {
    const key = `${p.id}:${p.version}`
    if (!ready.has(key)) { const full = unpack(p.show); ready.set(key, { full, open: withoutAnswers(full), blocks: blocksOf(full), pages: new Map((full.film ? WATCHED : full.pages).map((x) => [x.id, x])), pageOf: new Map(full.pages.flatMap((x) => x.layers.map((l) => [l.id, x]))), acts: new Set(full.pages.flatMap((x) => x.layers.filter((l) => l.act?.length).map((l) => l.id))) }) }
    const s = ready.get(key)
    ready.delete(key); ready.set(key, s)
    if (ready.size > 20) ready.delete(ready.keys().next().value)
    return s
  }
  const collecting = (p) => !!p.collect && (!p.closes_at || p.closes_at > now())

  /* For the people who make it */

  /** What is on the page of a film, so that its words can change without making the film again. */
  const filmOf = (p) => { const f = p.show && showOf(p).full.film, at = JSON.parse(p.files); return f ? { film: { ...f, hash: at[f.video] ?? null, poster: f.poster && at[f.poster] ? f.poster : undefined, posterHash: at[f.poster] ?? null } } : {} }
  const settings = (p) => ({
    ...filmOf(p),
    slug: p.slug, mode: p.mode, hasPassword: !!p.password, live: !!p.live, collect: !!p.collect, embed: !!p.embed, counts: !!p.counts, agree: !!p.agree, notice: p.notice, keepDays: p.keep_days, closesAt: p.closes_at, stamp: p.stamp, version: p.version, publishedAt: p.published_at,
    by: p.by_user ? shared.people.publicUser(p.by_user) : null, size: db.get('SELECT COALESCE(SUM(size), 0) AS n FROM play_files WHERE play_id = ?', p.id).n, answers: db.get('SELECT COUNT(*) AS n FROM play_answers WHERE play_id = ?', p.id).n,
  })
  /** A project has one page. It is made with the first file that is sent for it, and opens when it is published. */
  function begin(project, user) {
    const has = playOf(project.id)
    if (has) return has
    db.insert('plays', { id: uid(), project_id: project.id, slug: randomBytes(12).toString('base64url').replace(/^-/, 'a'), mode: 'link', by_user: user, created_at: now() })
    return playOf(project.id)
  }
  const mine = (c, need = 'manage') => access.project(c.params.id, c.user.id, need)
  const had = (c, need) => { const project = mine(c, need), p = playOf(project.id); if (!p) throw new Refused(404, 'This project was not published yet.', 'unpublished'); return { project, p } }

  routes.add('GET', '/projects/:id/play', (c) => { const p = playOf(mine(c, 'view').id); return { play: p?.version ? settings(p) : null } })
  /** Which published projects this person can look after, for the list of projects. */
  routes.add('GET', '/plays', (c) => access.projectsOf(c.user.id).flatMap((x) => { const p = x.trashed_at ? null : playOf(x.id); return p?.version ? [{ projectId: x.id, live: !!p.live, answers: db.get('SELECT COUNT(*) AS n FROM play_answers WHERE play_id = ?', p.id).n }] : [] }))
  /** Says which pictures and sounds are not here yet. */
  routes.add('POST', '/projects/:id/play/files', async (c) => {
    const project = mine(c), b = await c.json(), p = playOf(project.id)
    if (!Array.isArray(b.hashes) || b.hashes.length > 5000) throw new Refused(400, 'The files could not be read.')
    return { need: b.hashes.filter((h) => typeof h === 'string' && !(p && db.get('SELECT 1 FROM play_files WHERE play_id = ? AND hash = ?', p.id, h))) }
  })
  routes.add('PUT', '/projects/:id/play/files/:key', async (c) => {
    const project = mine(c), mime = text(String(c.req.headers['content-type'] === 'application/octet-stream' || c.req.headers['x-upload'] ? c.req.headers['x-type'] ?? '' : c.req.headers['content-type'] ?? ''), 'File type', { min: 3, max: 100 }).split(';')[0].toLowerCase()
    limit.take(`play-file:${c.user.id}`, 4000, 3600)
    if (!knownType(mime) || !/^(image|video|audio)\//.test(mime) || mime === 'image/svg+xml') throw new Refused(415, 'This kind of file cannot be on a published page.', 'type')
    // What is on the page now stays until the new version replaces it, so it takes no room from what arrives.
    const p = begin(project, c.user.id), here = new Set(Object.values(JSON.parse(p.files || '{}'))), used = db.all('SELECT hash, size FROM play_files WHERE play_id = ?', p.id).reduce((n, f) => (here.has(f.hash) ? n : n + f.size), 0), left = Math.min(options.largestFile, LARGEST_ALL - used, room(project.owner_id, project.team_id))
    const full = () => new Refused(413, 'There is not enough room for this project. Use shorter or smaller videos and sounds.', 'full')
    if (left <= 0) throw full()
    const { hash, size } = c.req.headers['x-upload'] ? await finishUpload(c.req.headers['x-upload'], c.user.id, left) : await files.put(c.req, left).catch((e) => { throw e.code === 'too-large' ? full() : e })
    const refuse = (e) => { sweepFiles(); throw e }
    if (!matches(mime, await files.head(hash))) refuse(new Refused(415, 'The contents of this file do not match its type.', 'type'))
    if (c.req.headers['x-sha256'] && c.req.headers['x-sha256'] !== hash) refuse(new Refused(422, 'This file was damaged on the way. Send it again.', 'damaged'))
    db.run('INSERT INTO play_files (play_id, hash, mime, size, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at', p.id, hash, mime, size, now())
    return { hash }
  })

  /** Takes over the settings that are there, and leaves the others as they are. */
  async function wishes(b, p) {
    const out = {}
    if ('mode' in b) out.mode = oneOf(b.mode, MODES, 'Access')
    if (b.password) out.password = await hashPassword(text(b.password, 'Password', { min: 4, max: 200 }))
    for (const k of ['collect', 'embed', 'counts', 'agree']) if (k in b) out[k] = b[k] ? 1 : 0
    if ('notice' in b) out.notice = text(b.notice, 'Note', { max: 1000, multiline: true })
    if ('keepDays' in b) out.keep_days = oneOf(b.keepDays, KEEP, 'How long answers are kept')
    if ('closesAt' in b) out.closes_at = b.closesAt === null ? null : num(b.closesAt, 'Last day', now() - DAY, now() + 3660 * DAY)
    if ((out.mode ?? p.mode) === 'password' && !out.password && !p.password) throw new Refused(400, 'Choose a password first.')
    if ((out.mode ?? p.mode) !== 'password') out.password = null
    if ((out.mode ?? p.mode) === 'people') out.embed = 0
    return out
  }
  routes.add('PUT', '/projects/:id/play', async (c) => {
    const project = mine(c)
    limit.take(`publish:${c.user.id}`, 120, 3600)
    const b = await c.json(LARGEST_SHOW), show = cleanShow(b.show)
    if (!show) throw new Refused(400, 'The project could not be read. Reload the page and publish again.')
    const p = begin(project, c.user.id), set = await wishes(b.settings && typeof b.settings === 'object' ? b.settings : {}, p), map = {}
    for (const key of filesOf(show)) { const hash = Object.hasOwn(b.files ?? {}, key) ? b.files[key] : undefined; if (hash === undefined) continue; if (!db.get('SELECT 1 FROM play_files WHERE play_id = ? AND hash = ?', p.id, String(hash))) throw new Refused(409, 'A picture or sound has not arrived. Publish again.', 'files'); map[key] = hash }
    // The same name every time, so somebody who is still answering can send it after a change.
    nameSides(show, (pair) => createHmac('sha256', secret).update(`side:${p.id}:${pair}`).digest('hex').slice(0, 16))
    if (show.film && !/^video\//.test(db.get('SELECT mime FROM play_files WHERE play_id = ? AND hash = ?', p.id, String(map[show.film.video]))?.mime ?? '')) throw new Refused(400, 'The video has not arrived. Publish again.')
    const sizes = new Map(db.all('SELECT hash, size FROM play_files WHERE play_id = ?', p.id).map((f) => [f.hash, f.size]))
    if ([...new Set(Object.values(map))].reduce((n, h) => n + sizes.get(h), 0) > LARGEST_ALL) throw new Refused(413, 'There is not enough room for this project. Use shorter or smaller videos and sounds.', 'full')
    const first = !p.version, version = p.version + 1, at = now(), keep = new Set(Object.values(map))
    db.tx(() => {
      db.update('plays', p.id, { ...set, show: pack(show), files: JSON.stringify(map), title: show.title, version, live: 1, by_user: c.user.id, published_at: at, stamp: /^[0-9a-f]{16}$/.test(b.stamp) ? b.stamp : null })
      for (const f of db.all('SELECT hash FROM play_files WHERE play_id = ?', p.id)) if (!keep.has(f.hash)) db.run('DELETE FROM play_files WHERE play_id = ? AND hash = ?', p.id, f.hash)
      // Questions that are gone stay known for as long as there are answers to them.
      let place = 0
      for (const [id, q] of blocksOf(show)) if (q.kind === 'question') db.run('INSERT INTO play_questions (play_id, id, version, place, block) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET version = excluded.version, place = excluded.place, block = excluded.block', p.id, id, version, place++, JSON.stringify(q))
      if (!db.get('SELECT 1 FROM play_answers WHERE play_id = ?', p.id)) db.run('DELETE FROM play_questions WHERE play_id = ? AND version < ?', p.id, version)
    })
    sweepFiles()
    if (first || !p.live) events.record('published', { actor: c.user.id, team: project.team_id, project: project.id, data: { title: project.title } })
    events.audit('page published', { user: c.user.id, team: project.team_id, project: project.id, ip: c.ip, detail: { mode: set.mode ?? p.mode, version } })
    return { play: settings(playOf(project.id)) }
  })
  routes.add('PATCH', '/projects/:id/play', async (c) => {
    const { project, p } = had(c), b = await c.json(), set = await wishes(b, p)
    if ('live' in b) { if (b.live && !p.show) throw new Refused(409, 'Publish the project first.'); set.live = b.live ? 1 : 0 }
    db.update('plays', p.id, set)
    if ('live' in set && set.live !== p.live) events.record(set.live ? 'published' : 'unpublished', { actor: c.user.id, team: project.team_id, project: project.id, data: { title: project.title } })
    events.audit('page changed', { user: c.user.id, team: project.team_id, project: project.id, ip: c.ip, detail: Object.fromEntries(Object.entries(set).map(([k, v]) => [k, k === 'password' ? !!v : v])) })
    return { play: settings(playOf(project.id)) }
  })
  /** A new address. The old one stops working, for everybody who has it. */
  routes.add('POST', '/projects/:id/play/address', (c) => {
    const { project, p } = had(c)
    db.update('plays', p.id, { slug: randomBytes(12).toString('base64url').replace(/^-/, 'a') })
    events.audit('page address changed', { user: c.user.id, team: project.team_id, project: project.id, ip: c.ip })
    return { play: settings(playOf(project.id)) }
  })

  /* For visitors */

  const passKind = (p) => `play-${sha(p.password ?? '').slice(0, 16)}`
  const passFor = (p) => sign.make(passKind(p), `${p.id}-${(now() + PASS_LIFE).toString(36)}`)
  const passFits = (p, token) => { const [id, until] = (sign.read(passKind(p), token) ?? '').split('-'); return id === p.id && parseInt(until, 36) > now() }
  /** The page behind an address, and what stands between this visitor and it. */
  function door(slug, { user, pass } = {}) {
    const p = typeof slug === 'string' && slug.length < 40 ? db.get('SELECT * FROM plays WHERE slug = ?', slug) : null
    const project = p && p.live && p.show ? db.get('SELECT * FROM projects WHERE id = ?', p.project_id) : null
    if (!project || project.trashed_at) return { p: null, shut: 'gone' }
    if (p.mode === 'password' && !passFits(p, pass)) return { p, shut: 'password' }
    if (p.mode === 'people' && access.levelFor(project, user?.id).level === 'none') return { p, shut: user ? 'people' : 'sign-in' }
    return { p, project, shut: null }
  }
  const enter = (c) => {
    const d = door(c.params.slug, { user: c.user, pass: c.req.headers['x-pass'] ?? c.query.get('k') })
    if (d.shut === 'password') throw new Refused(401, 'The password is needed again. Reload the page.', 'password')
    if (d.shut) throw missing('This page')
    return d
  }
  const fileUrls = (p, pass) => Object.fromEntries(Object.entries(JSON.parse(p.files)).map(([k, h]) => [k, `/p/${p.slug}/f/${h}${pass ? `?k=${encodeURIComponent(pass)}` : ''}`]))
  /** Everything the page needs to begin. */
  const boot = (p, pass = null) => ({
    slug: p.slug, title: p.title, show: showOf(p).open, files: fileUrls(p, pass), pass, version: p.version, collect: collecting(p), counts: !!p.counts, agree: !!p.agree && collecting(p), notice: p.notice, keepDays: p.keep_days, closed: !!p.collect && !collecting(p),
  })
  routes.add('POST', '/play/:slug/open', { guest: true }, async (c) => {
    limit.take(`play-open:${c.ip}`, 20, 600); limit.take(`play-open:${c.params.slug}`, 300, 600)
    const b = await c.json(4096), { p } = door(c.params.slug)
    if (!p || p.mode !== 'password') throw missing('This page')
    if (!(await checkPassword(text(b.password, 'Password', { min: 1, max: 200 }), p.password))) throw new Refused(403, 'This is not the right password.', 'wrong')
    limit.clear(`play-open:${c.ip}`)
    return boot(p, passFor(p))
  })

  /** Changes every day and is never written down, so nobody can be followed from one day to the next. */
  let salt = { day: 0, key: null }
  function visitorOf(c, p) {
    if (c.req.headers.dnt === '1' || c.req.headers['sec-gpc'] === '1') return null
    if (salt.day !== today()) salt = { day: today(), key: randomBytes(32) }
    return createHmac('sha256', salt.key).update(`${p.id}|${c.ip}|${c.req.headers['user-agent'] ?? ''}`).digest('base64url').slice(0, 16)
  }
  const count = (p, kind, item, n) => db.run('INSERT INTO play_counts (play_id, day, kind, item, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n', p.id, today(), kind, item, n)
  routes.add('POST', '/play/:slug/visit', { guest: true }, async (c) => {
    limit.take(`play-visit:${c.ip}`, 400, 600)
    const { p } = enter(c), b = await c.json(64 * 1024), s = showOf(p)
    if (!p.counts) return {}
    const known = (v, fits) => Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 500).filter(([k, n]) => fits(k) && Number.isInteger(n) && n > 0).map(([k, n]) => [k, Math.min(n, 50)])
    const views = known(b.views, (k) => s.pages.has(k)), clicks = known(b.clicks, (k) => s.acts.has(k)), sum = (l) => l.reduce((n, [, x]) => n + x, 0)
    return db.tx(() => {
      const old = b.visit ? sign.read('visit', b.visit) : null, v = old && db.get('SELECT * FROM play_visits WHERE id = ? AND play_id = ?', old, p.id), at = now()
      const id = v?.id ?? uid()
      if (!v) db.insert('play_visits', { id, play_id: p.id, visitor: visitorOf(c, p), day: today(), at, last_at: at, screen: oneOf(b.screen, ['computer', 'tablet', 'phone'], 'Screen'), views: sum(views), clicks: sum(clicks), ended: b.ended ? 1 : 0 })
      else if (v.views < 5000 && v.clicks < 5000) db.update('play_visits', id, { last_at: at, views: v.views + sum(views), clicks: v.clicks + sum(clicks), ended: v.ended || b.ended ? 1 : 0 })
      else return {}
      for (const [k, n] of views) count(p, 'page', k, n)
      for (const [k, n] of clicks) count(p, 'click', k, n)
      return v ? {} : { visit: sign.make('visit', id) }
    })
  })

  /** A file that goes with an answer. It waits for the answer for a day. */
  routes.add('PUT', '/play/:slug/files/:question', { guest: true }, async (c) => {
    limit.take(`play-upload:${c.ip}`, 30, 3600)
    const { p, project } = enter(c), b = showOf(p).blocks.get(c.params.question), mime = String(c.req.headers['content-type'] ?? '').split(';')[0].toLowerCase()
    if (b?.type !== 'file') throw missing('This question')
    if (!collecting(p)) throw new Refused(409, 'This page does not take answers any more.', 'closed')
    if (!ANSWER_TYPES.includes(mime)) throw new Refused(415, 'Send a picture, a PDF, a sound, a video or an Office file.', 'type')
    let name
    try { name = text(decodeURIComponent(String(c.req.headers['x-name'] ?? '')), 'File name', { min: 1, max: 200 }) } catch (e) { throw e instanceof Refused ? e : new Refused(400, 'The name of the file could not be read.') }
    const used = db.get('SELECT COALESCE(SUM(size), 0) AS n FROM play_uploads WHERE play_id = ?', p.id).n, left = Math.min(MOST_ANSWER_FILES - used, room(project.owner_id, project.team_id))
    if (left < LARGEST_ANSWER_FILE) throw new Refused(413, 'This page has no room for more files. Tell its maker.', 'full')
    const { hash, size } = await files.put(c.req, LARGEST_ANSWER_FILE)
    if (!size || !matches(mime, await files.head(hash))) { sweepFiles(); throw new Refused(415, 'The contents of this file do not match its type.', 'type') }
    const id = uid()
    db.insert('play_uploads', { id, play_id: p.id, answer_id: null, question: c.params.question, hash, name, mime, size, at: now() })
    return { id: sign.make('play-upload', id), name }
  })

  routes.add('POST', '/play/:slug/answers', { guest: true }, async (c) => {
    limit.take(`play-answer:${c.ip}`, 40, 600); limit.take(`play-answer:${c.params.slug}`, 6000, 3600)
    const { p, project } = enter(c), b = await c.json(1024 * 1024), s = showOf(p), keep = collecting(p), given = b.answers && typeof b.answers === 'object' ? b.answers : {}
    const answers = new Map(), sent = []
    for (const [id, q] of s.blocks) {
      if (q.kind !== 'question' || !Object.hasOwn(given, id)) continue
      let v = cleanAnswer(q, given[id])
      if (q.type === 'file' && v) {
        v = v.flatMap((f) => { const u = sign.read('play-upload', f.id), r = u && db.get('SELECT * FROM play_uploads WHERE id = ? AND play_id = ? AND question = ? AND answer_id IS NULL', u, p.id, id); if (!r) return []; sent.push(r.id); return [{ id: r.id, name: r.name, size: r.size }] })
        if (!v.length) v = undefined
      }
      if (v !== undefined) answers.set(id, v)
    }
    const seen = new Set(Array.isArray(b.seen) ? b.seen : []), everybody = s.full.play.nav !== 'buttons'
    const met = (id) => { const x = s.pageOf.get(id); return seen.has(x.id) || (everybody && !x.popup && !x.hidden) }
    // The browser checks this too, but the server does not have to believe it.
    if (!b.timed) for (const [id, q] of s.blocks) if (q.kind === 'question' && met(id) && isAsked(q, s.blocks, answers)) { const why = filled(q, answers.get(id)) ? oddity(q, answers.get(id)) : q.required ? 'This question needs an answer.' : null; if (why) throw new Refused(422, `${q.title}: ${why}`, 'incomplete') }
    if (keep && p.agree && b.agree !== true) throw new Refused(422, 'Agree to how your answers are used first.', 'agree')
    const t = tally(s.blocks, answers, met), pass = t.share === null ? null : t.share * 100 >= s.full.play.pass - 1e-9
    const review = [...s.blocks.values()].some((x) => x.kind === 'finish' && x.review)
    const out = {
      points: t.points, of: t.of, pass, kept: false, code: null,
      rows: review ? t.rows.filter((r) => canGrade(r.b)).map((r) => ({ id: r.id, right: r.right, points: r.points, of: r.of, yours: inWords(r.b, r.v), good: rightWords(r.b), why: r.b.why ?? '' })) : null,
    }
    if (!keep) return out
    if (db.get('SELECT COUNT(*) AS n FROM play_answers WHERE play_id = ?', p.id).n >= MOST_ANSWERS) throw new Refused(409, 'This page cannot take more answers. Tell its maker.', 'full')
    const visit = b.visit ? sign.read('visit', b.visit) : null, v = visit && db.get('SELECT * FROM play_visits WHERE id = ? AND play_id = ?', visit, p.id), id = uid(), code = newCode()
    db.tx(() => {
      // Only what was asked is kept: an answer that no longer counts is nobody's business.
      const data = Object.fromEntries(t.rows.filter((r) => r.v !== undefined).map((r) => [r.id, r.v]))
      db.insert('play_answers', { id, play_id: p.id, code, at: now(), version: p.version, data: vault.lock(data, id), points: t.points, most: t.of, passed: pass === null ? null : pass ? 1 : 0, timed: b.timed ? 1 : 0, seconds: v ? Math.round((now() - v.at) / 1000) : null })
      const used = new Set(Object.values(data).flatMap((x) => (Array.isArray(x) ? x.map((f) => f?.id) : [])))
      for (const u of sent) if (used.has(u)) db.update('play_uploads', u, { answer_id: id })
      if (v) db.update('play_visits', v.id, { answered: 1, last_at: now() })
    })
    tellMakers(p, project)
    return { ...out, kept: true, code }
  })
  /** One message for all the answers since the last look, and not one for each. */
  function tellMakers(p, project) {
    if (!p.by_user) return
    const open = db.get("SELECT * FROM notifications WHERE user_id = ? AND project_id = ? AND type = 'answers' AND read_at IS NULL", p.by_user, project.id)
    if (open) { db.update('notifications', open.id, { data: JSON.stringify({ n: (JSON.parse(open.data).n ?? 1) + 1 }), at: now() }); live.toUser(p.by_user, { type: 'answers', projectId: project.id }) }
    else if (access.levelFor(project, p.by_user).level !== 'none') { events.notify([p.by_user], 'answers', { team: project.team_id, project: project.id, data: { n: 1 } }); live.toUser(p.by_user, { type: 'answers', projectId: project.id }) }
  }

  /* Results */

  const asked = (p) => db.all('SELECT * FROM play_questions WHERE play_id = ? ORDER BY version DESC, place', p.id).map((q) => ({ id: q.id, gone: q.version < p.version, b: JSON.parse(q.block) }))
  const since = (c) => { const d = Number(c.query.get('days') ?? 30); return today() - oneOf(d, [7, 30, 90, 365], 'Period') + 1 }
  routes.add('GET', '/projects/:id/play/numbers', (c) => {
    const { p } = had(c, 'edit'), from = since(c), s = showOf(p), one = (sql, ...a) => db.get(sql, ...a)
    const v = one(`SELECT COUNT(*) AS visits, COUNT(DISTINCT CASE WHEN visitor IS NULL THEN NULL ELSE day || visitor END) AS visitors, COALESCE(SUM(visitor IS NULL), 0) AS unknown, COALESCE(SUM(ended), 0) AS ended, COALESCE(SUM(answered), 0) AS answered, COALESCE(SUM(clicks), 0) AS clicks, COALESCE(SUM(views), 0) AS views, AVG(last_at - at) / 1000 AS seconds FROM play_visits WHERE play_id = ? AND day >= ?`, p.id, from)
    const a = one('SELECT COUNT(*) AS n, AVG(CASE WHEN most > 0 THEN points / most END) AS score, SUM(passed = 1) AS passed, SUM(passed IS NOT NULL) AS graded, SUM(timed) AS timed FROM play_answers WHERE play_id = ? AND at >= ?', p.id, from * DAY)
    const sums = (kind) => new Map(db.all('SELECT item, SUM(n) AS n FROM play_counts WHERE play_id = ? AND kind = ? AND day >= ? GROUP BY item', p.id, kind, from).map((r) => [r.item, r.n])), pages = sums('page'), clicks = sums('click')
    const layers = new Map(s.full.pages.flatMap((x) => x.layers.map((l) => [l.id, l])))
    return {
      play: settings(p), from: from * DAY, pass: s.full.play.pass, ...v, answers: a.n, score: a.score, passed: a.passed ?? 0, graded: a.graded ?? 0, timed: a.timed ?? 0,
      days: db.all('SELECT day, COUNT(*) AS visits, SUM(answered) AS answered FROM play_visits WHERE play_id = ? AND day >= ? GROUP BY day ORDER BY day', p.id, from).map((r) => ({ at: r.day * DAY, visits: r.visits, answered: r.answered })),
      screens: db.all('SELECT screen, COUNT(*) AS n FROM play_visits WHERE play_id = ? AND day >= ? GROUP BY screen', p.id, from),
      pages: [...s.pages.values()].map((x) => ({ id: x.id, name: x.name, popup: !!x.popup, n: pages.get(x.id) ?? 0 })),
      clicks: [...clicks].filter(([id]) => layers.has(id)).map(([id, n]) => ({ id, name: layers.get(id).alt || layers.get(id).name, page: s.pageOf.get(id).name, n })).sort((x, y) => y.n - x.n).slice(0, 50),
      scores: db.all('SELECT MIN(9, CAST(points * 10 / most AS INTEGER)) AS part, COUNT(*) AS n FROM play_answers WHERE play_id = ? AND at >= ? AND most > 0 GROUP BY part', p.id, from * DAY),
    }
  })
  const readRow = (r) => ({ id: r.id, code: r.code, at: r.at, points: r.points, of: r.most, passed: r.passed === null ? null : !!r.passed, timed: !!r.timed, seconds: r.seconds, answers: vault.open(r.data, r.id) })
  /** The newest answers first, a page at a time, with the questions they belong to. */
  routes.add('GET', '/projects/:id/play/answers', (c) => {
    const { p } = had(c, 'edit'), before = Number(c.query.get('before')) || Number.MAX_SAFE_INTEGER, n = Math.min(1000, Math.max(1, Number(c.query.get('n')) || 100)), code = c.query.get('code')
    const rows = code ? db.all('SELECT * FROM play_answers WHERE play_id = ? AND code = ?', p.id, String(code).toUpperCase().trim()) : db.all('SELECT * FROM play_answers WHERE play_id = ? AND at < ? ORDER BY at DESC LIMIT ?', p.id, before, n)
    return { play: settings(p), questions: asked(p), all: db.get('SELECT COUNT(*) AS n FROM play_answers WHERE play_id = ?', p.id).n, rows: rows.map(readRow) }
  })
  /** How often each answer was given. The words people wrote are only shown with the single answers. */
  routes.add('GET', '/projects/:id/play/summary', (c) => {
    const { p } = had(c, 'edit'), rows = db.all('SELECT * FROM play_answers WHERE play_id = ? ORDER BY at DESC LIMIT ?', p.id, READ_AT_ONCE).map(readRow), questions = asked(p)
    return {
      play: settings(p), read: rows.length, all: db.get('SELECT COUNT(*) AS n FROM play_answers WHERE play_id = ?', p.id).n,
      questions: questions.flatMap(({ id, b, gone }) => {
        const got = rows.map((r) => r.answers?.[id]).filter((v) => filled(b, v))
        if (gone && !got.length) return []
        const marks = canGrade(b) ? got.map((v) => grade(b, v)) : [], tallied = (b.options ?? []).map((o) => ({ id: o.id, text: o.text, right: canGrade(b) && !!o.right, n: got.filter((v) => (Array.isArray(v) ? v.includes(o.id) : v === o.id)).length })), numbers = b.type === 'number' ? got.map((v) => Number(String(v).trim().replace(/\s/g, '').replace(',', '.'))).sort((x, y) => x - y) : []
        return [{ id, gone, title: b.title, type: b.type, n: got.length, right: canGrade(b) ? marks.filter((m) => m.right).length : null, share: marks.length ? marks.reduce((n, m) => n + (m.of ? m.points / m.of : 0), 0) / marks.length : null, ...(['one', 'many', 'list'].includes(b.type) ? { options: tallied } : {}), ...(numbers.length ? { low: numbers[0], high: numbers.at(-1), middle: numbers[Math.floor((numbers.length - 1) / 2)], mean: numbers.reduce((n, x) => n + x, 0) / numbers.length } : {}) }]
      }),
    }
  })
  routes.add('DELETE', '/projects/:id/play/answers', async (c) => {
    const { project, p } = had(c), b = await c.json(), which = b.all === true ? db.all('SELECT id FROM play_answers WHERE play_id = ?', p.id).map((r) => r.id) : Array.isArray(b.ids) ? b.ids.filter((x) => typeof x === 'string').slice(0, 1000) : []
    let n = 0
    db.tx(() => { for (const id of which) n += Number(db.run('DELETE FROM play_answers WHERE id = ? AND play_id = ?', id, p.id).changes) })
    if (n) { sweepFiles(); events.audit('answers deleted', { user: c.user.id, team: project.team_id, project: project.id, ip: c.ip, detail: { n } }) }
    return { deleted: n }
  })
  routes.add('GET', '/projects/:id/play/uploads/:upload', (c) => {
    const { p } = had(c, 'edit'), u = db.get('SELECT * FROM play_uploads WHERE id = ? AND play_id = ? AND answer_id IS NOT NULL', c.params.upload, p.id)
    if (!u) throw missing('This file')
    return c.file(u.hash, u.mime, 'private, no-store')
  })

  /* The page itself, outside of the app */

  async function serve(req, res) {
    const reply = (status, body, headers) => { res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers, 'Content-Length': Buffer.byteLength(body) }); res.end(req.method === 'HEAD' ? undefined : body) }
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, '', { Allow: 'GET, HEAD' })
    const url = new URL(req.url, 'http://x'), [, , slug, what, hash] = url.pathname.split('/')
    if (slug === '-') {
      const script = scripts.find((x) => x.name === what)
      if (script) return reply(200, script.body, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable' })
      const f = font(what)
      return f ? reply(200, f, { 'Content-Type': 'font/woff2', 'Cache-Control': 'public, max-age=31536000, immutable' }) : reply(404, '', {})
    }
    const who = shared.people.whoIs(req), d = door(slug, { user: who?.user, pass: url.searchParams.get('k') })
    if (what === 'f') {
      const f = !d.shut && db.get('SELECT * FROM play_files WHERE play_id = ? AND hash = ?', d.p.id, String(hash))
      const film = f && url.searchParams.has('save') && showOf(d.p).full.film, save = film?.download && JSON.parse(d.p.files)[film.video] === f.hash
      return f ? part(req, res, f, d.p.mode === 'public' || d.p.mode === 'link', save ? `${d.p.title || 'Video'}.${f.mime.split('/')[1]}` : null) : reply(404, '', {})
    }
    if (what) return reply(404, '', {})
    const at = publicOrigin || `http://${req.headers.host}`, out = page({ door: d, boot: d.shut ? null : boot(d.p), film: !!d.p && !!showOf(d.p).full.film, address: `${at}/p/${slug}` })
    reply(d.shut === 'gone' ? 404 : d.shut === 'people' || d.shut === 'sign-in' ? 403 : 200, out.html, out.headers)
  }
  /** A file, or the part of it that a player asks for, which films need to be able to jump. */
  function part(req, res, f, open, saveAs) {
    const size = files.size(f.hash), m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '')), headers = { 'Content-Type': f.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': `${open ? 'public' : 'private'}, max-age=${open ? 86400 : 3600}`, 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; sandbox", ...(saveAs ? { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(saveAs).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}` } : {}) }
    let from = 0, to = size - 1, status = 200
    if (m && (m[1] || m[2])) {
      if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])) } else from = Math.max(0, size - Number(m[2]))
      if (from > to) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return void res.end() }
      status = 206; headers['Content-Range'] = `bytes ${from}-${to}/${size}`
    }
    res.writeHead(status, { ...headers, 'Content-Length': to - from + 1 })
    if (req.method === 'HEAD') return void res.end()
    files.read(f.hash, { start: from, end: to }).on('error', () => res.destroy()).pipe(res)
  }
  return { serve }
}
