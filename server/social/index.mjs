import { createHmac, timingSafeEqual } from 'node:crypto'
import { METRICS, PLATFORMS, PLATFORM_IDS, EVERY, formatOf, isZone, problems } from '../../shared/social.mjs'
import { teamCan } from '../workspace/access.mjs'
import { Refused, denied, id as asId, isId, missing, num, oneOf, readBody, text } from '../workspace/http.mjs'
import { matches } from '../workspace/filetypes.mjs'
import { randomToken, sha, uid, vault as makeVault } from '../workspace/secrets.mjs'
import { engine as makeEngine } from './engine.mjs'
import { PlatformError } from './net.mjs'

const MINUTE = 60_000, DAY = 86_400_000
const OPEN = ['draft', 'failed'], SAVED = ['hashtags', 'caption', 'category', 'label', 'template'], CAMPAIGN = ['planned', 'active', 'paused', 'done']
const PRIVACY = { youtube: ['public', 'unlisted', 'private'], tiktok: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'] }
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const list = (v, max, fn) => (Array.isArray(v) ? v : []).slice(0, max).map(fn)

/** Social accounts, posts, approval, campaigns and numbers. Who may do what is decided here, on every request. */
export function social(shared) {
  const { db, routes, access, events, live, files, limit, sign, sweepFiles, env, log, secret, people, projects } = shared
  const vault = makeVault(secret), engine = makeEngine({ ...shared, vault })
  const { LOGINS, POSTS } = engine

  /* Whose workspace, and what someone may do in it */

  const settings = (s) => ({ remind: 60, zone: '', publishers: [], stages: [], ...engine.settingsOf(s.teamId ?? s.userId) })
  function scope(c, teamId, need = 'view') {
    if (!teamId) return { teamId: null, userId: c.user.id, me: c.user.id, can: ['view', 'comment', 'create', 'publish', 'accounts'] }
    const t = access.team(String(teamId), c.user.id, 'view'), rights = teamCan(t.role), s = { teamId: t.id, userId: null, me: c.user.id, role: t.role }
    s.can = ['view', ...(t.role !== 'viewer' ? ['comment'] : []), ...(rights.includes('create') ? ['create'] : []), ...(rights.includes('settings') ? ['publish', 'accounts'] : rights.includes('create') && settings(s).publishers.includes(c.user.id) ? ['publish'] : [])]
    if (!s.can.includes(need)) throw denied(need === 'publish' ? 'You can prepare posts and send them for review. Someone who may publish sends them.' : 'Your role in this team does not allow this.')
    return s
  }
  const own = (s) => ({ user_id: s.userId, team_id: s.teamId }), mine = (r, s) => r && (s.teamId ? r.team_id === s.teamId : r.user_id === s.userId)
  const where = (s) => (s.teamId ? 'team_id = ?' : 'user_id = ?'), who = (s) => s.teamId ?? s.userId
  const say = (s, more = {}) => (s.teamId ? live.toTeam(s.teamId, { type: 'social', teamId: s.teamId, ...more }) : live.toUser(s.userId, { type: 'social', teamId: null, ...more }))
  /** A record together with the right to touch it. What someone cannot see does not exist for them. */
  function find(c, table, rid, need, what) {
    const r = isId(rid) && db.get(`SELECT * FROM ${table} WHERE id = ?`, rid)
    if (!r || (r.team_id ? !access.roleIn(r.team_id, c.user.id) : r.user_id !== c.user.id)) throw missing(what)
    return { r, s: scope(c, r.team_id, need) }
  }
  const person = (uid_) => (uid_ ? people.publicUser(uid_) ?? { id: uid_, name: 'Someone who left', username: '', picture: null } : null)
  /** A platform's refusal, as an answer to a request. */
  const asked = async (work) => { try { return await work() } catch (e) { if (e instanceof PlatformError) throw new Refused(e.kind === 'limit' ? 429 : e.kind === 'auth' ? 409 : 502, e.message, `social-${e.kind}`); throw e } }

  /* What the page needs first */

  const accountCard = (a) => ({ id: a.id, platform: a.platform, kind: a.kind, name: a.name, handle: a.handle, url: a.url, status: a.status, note: a.note, createdAt: a.createdAt, checkedAt: a.checkedAt, restUntil: a.restUntil > Date.now() ? a.restUntil : null, endsAt: a.refreshUntil ?? (POSTS[a.platform].connector.refresh ? null : a.accessUntil), connectedBy: person(a.connectedBy), scopes: a.scopes, missing: a.scopes.length ? POSTS[a.platform].connector.scopes.filter((x) => !a.scopes.includes(x)) : [], paidNumbers: !!POSTS[a.platform].paidReads, longest: a.data.longest ?? null, numbers: JSON.parse(db.get('SELECT numbers FROM social_account_numbers WHERE account_id = ? ORDER BY day DESC LIMIT 1', a.id)?.numbers ?? 'null') })
  const accountsOf = (s) => db.all(`SELECT * FROM social_accounts WHERE ${where(s)} ORDER BY platform, name COLLATE NOCASE`, who(s)).map(engine.parse)
  const campaignCard = (r) => ({ id: r.id, name: r.name, description: r.description, objective: r.objective, color: r.color, status: r.status, startsAt: r.starts_at, endsAt: r.ends_at, accounts: JSON.parse(r.accounts), tags: JSON.parse(r.tags), createdBy: person(r.created_by), posts: Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM social_posts WHERE campaign_id = ? GROUP BY status', r.id).map((x) => [x.status, x.n])) })
  const savedCard = (r) => ({ id: r.id, type: r.type, name: r.name, data: JSON.parse(r.data), updatedAt: r.updated_at })
  const platformCards = () => PLATFORM_IDS.map((p) => { const login = POSTS[p].connector; return { id: p, login: login.id, ready: !!engine.appOf(login), settings: login.settings } })

  routes.add('GET', '/social', (c) => {
    const s = scope(c, c.query.get('team'))
    return {
      can: s.can, settings: settings(s), platforms: platformCards(), publicMedia: engine.serverFacts().publicMedia, accounts: accountsOf(s).map(accountCard), now: Date.now(),
      campaigns: db.all(`SELECT * FROM social_campaigns WHERE ${where(s)} ORDER BY updated_at DESC`, who(s)).map(campaignCard), saved: db.all(`SELECT * FROM social_saved WHERE ${where(s)} ORDER BY name COLLATE NOCASE`, who(s)).map(savedCard),
      counts: Object.fromEntries(db.all(`SELECT status, COUNT(*) AS n FROM social_posts WHERE ${where(s)} GROUP BY status`, who(s)).map((r) => [r.status, r.n])), waiting: db.get(`SELECT COUNT(*) AS n FROM social_posts WHERE ${where(s)} AND review = 'pending'`, who(s)).n, queue: engine.queue(),
    }
  })
  routes.add('PATCH', '/social/settings', async (c) => {
    const b = await c.json(), s = scope(c, b.team, 'accounts'), next = { ...engine.settingsOf(who(s)) }
    const members = (v) => list(v, 50, (x) => asId(x, 'Person')).filter((x) => access.roleIn(s.teamId, x))
    if ('remind' in b) next.remind = num(b.remind, 'Reminder', 0, 10080)
    if ('zone' in b) { if (b.zone && !isZone(b.zone)) throw new Refused(400, 'This time zone is not known.'); next.zone = b.zone }
    if (s.teamId && 'publishers' in b) next.publishers = members(b.publishers)
    if (s.teamId && 'stages' in b) next.stages = list(b.stages, 5, (x) => { const people_ = members(x?.people); if (!people_.length) throw new Refused(400, 'Every step needs at least one person who decides.'); return { name: text(x?.name, 'Name of the step', { min: 1, max: 60 }), people: people_ } })
    db.run('INSERT INTO social_settings (scope, data) VALUES (?, ?) ON CONFLICT (scope) DO UPDATE SET data = excluded.data', who(s), JSON.stringify(next))
    events.audit('social settings changed', { user: c.user.id, team: s.teamId, ip: c.ip, detail: { fields: Object.keys(b).filter((k) => k !== 'team') } })
    say(s)
    return settings(s)
  })

  /* Connecting accounts */

  const returnTo = (c, login) => `${c.origin}/api/workspace/social/connect/${login.id}/callback`
  const loginOf = (v) => { const l = Object.hasOwn(LOGINS, v) && LOGINS[v]; if (!l) throw new Refused(404, 'This platform is not known.'); return l }
  const keep = (kind, userId, data, life) => { const token = randomToken(), key = sha(token); db.insert('tokens', { id: key, kind, user_id: userId, data: vault.lock(data, key).toString('base64'), expires_at: Date.now() + life }); return token }
  const kept = (kind, token, userId, use = false) => { const key = sha(String(token ?? '')), r = db.get('SELECT * FROM tokens WHERE id = ? AND kind = ? AND user_id = ? AND expires_at > ?', key, kind, userId, Date.now()); if (r && use) db.run('DELETE FROM tokens WHERE id = ?', key); return r ? vault.open(Buffer.from(r.data, 'base64'), key) : null }

  routes.add('POST', '/social/connect/:login', async (c) => {
    limit.take(`social-connect:${c.user.id}`, 30, 3600)
    const login = loginOf(c.params.login), app = engine.appOf(login), s = scope(c, (await c.json()).team, 'accounts')
    if (!app) throw new Refused(409, `${login.name} is not set up on this server. It needs ${login.settings.join(' and ')}.`, 'not-set-up')
    const verifier = randomToken(), state = keep('social-login', c.user.id, { login: login.id, team: s.teamId, verifier }, 15 * MINUTE)
    return { url: engine.place(login.authorize({ app, redirect: returnTo(c, login), state, verifier, env })) }
  })
  /** The platform sends the browser back here with a code. The keys it stands for go straight into the vault. */
  routes.add('GET', '/social/connect/:login/callback', async (c) => {
    const go = (q) => { c.res.writeHead(302, { Location: `/social/accounts?${new URLSearchParams(q)}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); c.res.end(); return c.done }
    limit.take(`social-back:${c.user.id}`, 30, 3600)
    const login = loginOf(c.params.login), was = kept('social-login', c.query.get('state'), c.user.id, true), team = was?.team ? { team: was.team } : {}
    if (!was || was.login !== login.id) return go({ problem: 'This login was started somewhere else or took too long. Try again.' })
    const code = c.query.get('code')
    if (!code) return go({ ...team, problem: /denied|cancel/i.test(`${c.query.get('error')} ${c.query.get('error_reason')}`) ? 'The connection was not allowed, so nothing changed.' : `${login.name} did not complete the login.` })
    try {
      const s = scope(c, was.team, 'accounts')
      const found = await login.connect({ call: engine.callTo(login), app: engine.appOf(login), redirect: returnTo(c, login), code, verifier: was.verifier, env })
      if (!found.length) return go({ ...team, problem: login.id === 'meta' ? 'No Facebook Page was shared with CANVIO. Choose at least one Page during the login.' : 'No account was found.' })
      if (found.length === 1 && !found[0].blocked) return go({ ...team, connected: addAccounts(c, s, found)[0].name })
      return go({ ...team, choose: keep('social-choice', c.user.id, { team: s.teamId, found }, 15 * MINUTE) })
    } catch (e) {
      if (!(e instanceof PlatformError) && !(e instanceof Refused)) log.error('social login broke', { platform: login.id, error: e })
      return go({ ...team, problem: e instanceof PlatformError || e instanceof Refused ? e.message : 'The connection could not be made. Try again.' })
    }
  })
  routes.add('GET', '/social/choices/:key', (c) => {
    const k = kept('social-choice', c.params.key, c.user.id)
    if (!k) throw new Refused(404, 'This choice has run out. Connect again.')
    const s = scope(c, k.team, 'accounts'), has = accountsOf(s)
    return { accounts: k.found.map((f) => ({ platform: f.platform, kind: f.kind, remoteId: f.remoteId, name: f.name, handle: f.handle, blocked: f.blocked || '', connected: has.some((a) => a.platform === f.platform && a.remoteId === f.remoteId) })) }
  })
  routes.add('POST', '/social/choices/:key', async (c) => {
    const b = await c.json(), k = kept('social-choice', c.params.key, c.user.id, true)
    if (!k) throw new Refused(404, 'This choice has run out. Connect again.')
    const s = scope(c, k.team, 'accounts'), want = new Set(list(b.accounts, 400, String))
    return addAccounts(c, s, k.found.filter((f) => !f.blocked && want.has(`${f.platform}:${f.remoteId}`))).map(accountCard)
  })
  function addAccounts(c, s, found) {
    const out = []
    for (const f of found) {
      const has = db.get(`SELECT id, created_at FROM social_accounts WHERE ${where(s)} AND platform = ? AND remote_id = ?`, who(s), f.platform, String(f.remoteId)), aid = has?.id ?? uid(), now = Date.now()
      const row = { connected_by: c.user.id, kind: f.kind, name: String(f.name ?? '').slice(0, 200) || PLATFORMS[f.platform].name, handle: String(f.handle ?? '').slice(0, 200), url: /^https:\/\//.test(f.url ?? '') ? f.url : '', status: 'ok', note: '', scopes: JSON.stringify(f.scopes ?? []), data: JSON.stringify(f.data ?? {}), rest_until: 0, warned_at: null, checked_at: now, updated_at: now }
      if (has) db.update('social_accounts', aid, row)
      else db.insert('social_accounts', { id: aid, ...own(s), platform: f.platform, remote_id: String(f.remoteId), ...row, created_at: now })
      engine.storeKeys(aid, f)
      db.run("DELETE FROM social_jobs WHERE account_id = ? AND kind IN ('account', 'numbers')", aid)
      engine.add('account', now + DAY, { account: aid })
      if (!POSTS[f.platform].paidReads) engine.add('numbers', now + 1000, { account: aid })
      events.audit(has ? 'social account reconnected' : 'social account connected', { user: c.user.id, team: s.teamId, ip: c.ip, detail: { platform: f.platform, account: aid } })
      if (!has) events.record('social-connected', { actor: c.user.id, team: s.teamId, data: { platform: f.platform, account: row.name } })
      out.push(engine.account(aid))
    }
    say(s)
    return out
  }
  const accountFor = (c, need) => { const { r, s } = find(c, 'social_accounts', c.params.id, need, 'This account'); return { a: engine.parse(r), s } }
  routes.add('POST', '/social/accounts/:id/check', async (c) => {
    const { a } = accountFor(c, 'accounts')
    limit.take(`social-check:${a.id}`, 10, 600)
    const login = POSTS[a.platform].connector
    if (login.check) { await asked(() => engine.guarded(a, (x) => login.check(x))); db.update('social_accounts', a.id, { checked_at: Date.now() }) }
    return accountCard(engine.account(a.id))
  })
  /** What has to be chosen for each post and only the platform knows: boards, or who may see it. */
  routes.add('GET', '/social/accounts/:id/choices', async (c) => {
    const { a } = accountFor(c, 'create'), platform = POSTS[a.platform]
    limit.take(`social-choices:${c.user.id}`, 60, 300)
    if (!platform.choices) return {}
    const v = await asked(() => engine.guarded(a, (x) => platform.choices(x)))
    if (v.longest) db.update('social_accounts', a.id, { data: JSON.stringify({ ...a.data, longest: v.longest }) })
    return v
  })
  routes.add('POST', '/social/accounts/:id/numbers', async (c) => {
    const { a } = accountFor(c, 'create')
    limit.take(`social-numbers:${a.id}`, 4, 900)
    await asked(() => engine.numbers(a.id, { byHand: true }))
    return accountCard(engine.account(a.id))
  })
  routes.add('DELETE', '/social/accounts/:id', async (c) => {
    const { a, s } = accountFor(c, 'accounts'), login = POSTS[a.platform].connector
    const busy = db.get("SELECT COUNT(*) AS n FROM social_targets WHERE account_id = ? AND status IN ('publishing', 'checking')", a.id).n
    if (busy) throw new Refused(409, 'A post is being sent to this account right now. Try again in a moment.')
    // The platform is only told to forget CANVIO when no other account here depends on the same login.
    const others = db.all('SELECT data FROM social_accounts WHERE id != ?', a.id).some((o) => a.data.login && JSON.parse(o.data).login === a.data.login)
    let told = false
    if (!others && login.revoke && a.status === 'ok') { try { await engine.guarded(a, (x) => login.revoke(x)); told = true } catch (e) { log.warn('social revoke failed', { platform: a.platform, why: e.kind ?? e.name }) } }
    // Planned posts that would now go nowhere return to the drafts.
    const planned = db.all("SELECT DISTINCT p.id FROM social_posts p JOIN social_targets t ON t.post_id = p.id WHERE t.account_id = ? AND p.status = 'scheduled'", a.id)
    db.tx(() => { for (const t of db.all("SELECT id, post_id FROM social_targets WHERE account_id = ? AND status != 'published'", a.id)) { engine.write(t.post_id, `${a.name} was disconnected`, { level: 'warn', actor: c.user.id }); db.run('DELETE FROM social_targets WHERE id = ?', t.id) } db.run('DELETE FROM social_accounts WHERE id = ?', a.id) })
    let back = 0
    for (const { id } of planned) if (!engine.targetsOf(id).length) { engine.drop(id); db.update('social_posts', id, { status: 'draft', updated_at: Date.now() }); back++ }
    events.audit('social account disconnected', { user: c.user.id, team: s.teamId, ip: c.ip, detail: { platform: a.platform, told } })
    events.record('social-disconnected', { actor: c.user.id, team: s.teamId, data: { platform: a.platform, account: a.name } })
    say(s)
    return { told, back, others }
  })

  /* Pictures and films */

  const canSee = (c, assetId) => db.all('SELECT user_id, team_id FROM social_media WHERE asset_id = ?', assetId).some((m) => (m.team_id ? access.roleIn(m.team_id, c.user.id) : m.user_id === c.user.id))
  const assetOf = (c, aid) => { const a = isId(aid) && canSee(c, aid) ? db.get('SELECT * FROM assets WHERE id = ?', aid) : null; if (!a) throw missing('This file'); return a }
  const fileCard = (a) => { const i = JSON.parse(a.info); return { id: a.id, name: a.name, mime: a.mime, size: a.size, width: i.width ?? null, height: i.height ?? null, duration: i.duration ?? null, thumb: !!a.thumb } }
  routes.add('PUT', '/social/media/:asset', async (c) => {
    const s = scope(c, c.query.get('team'), 'create'), campaign = c.query.get('campaign') ? find(c, 'social_campaigns', c.query.get('campaign'), 'create', 'This campaign').r : null
    if (!/^[a-zA-Z0-9_-]{8,24}$/.test(c.params.asset)) throw new Refused(400, 'File is not valid.')
    if (campaign && !mine(campaign, s)) throw missing('This campaign')
    const a = await projects.receive(c, c.params.asset, null)
    if (!/^(image\/(jpeg|png|gif)|video\/mp4)$/.test(a.mime)) { db.run('DELETE FROM assets WHERE id = ? AND id NOT IN (SELECT asset_id FROM kept_assets)', a.id); sweepFiles(); throw new Refused(415, 'Posts take JPG, PNG, GIF and MP4 files.', 'type') }
    db.run('INSERT OR IGNORE INTO social_media (asset_id, user_id, team_id, campaign_id, at) VALUES (?, ?, ?, ?, ?)', a.id, s.userId, s.teamId, campaign?.id ?? null, Date.now())
    return fileCard(a)
  })
  routes.add('PUT', '/social/media/:asset/thumbnail', async (c) => {
    const a = assetOf(c, c.params.asset), type = c.req.headers['content-type'] ?? ''
    if (a.owner_id !== c.user.id) throw denied()
    if (!/^image\/(webp|png|jpeg)$/.test(type)) throw new Refused(415, 'Only pictures are accepted here.')
    const { hash } = await files.put(c.req, 1024 * 1024)
    if (!matches(type, await files.head(hash))) { sweepFiles(); throw new Refused(415, 'This is not a picture.', 'type') }
    db.update('assets', a.id, { thumb: hash })
    return {}
  })
  routes.add('GET', '/social/media/:asset', (c) => {
    const a = assetOf(c, c.params.asset), thumb = c.query.get('part') === 'thumb' && a.thumb, hash = thumb || a.hash
    if (!files.has(hash)) throw missing('This file')
    return c.file(hash, thumb ? 'image/webp' : a.mime, 'private, max-age=86400')
  })
  /** Everything used in posts and campaigns, with where it is used. */
  routes.add('GET', '/social/media', (c) => {
    const s = scope(c, c.query.get('team')), out = new Map()
    for (const m of db.all(`SELECT m.asset_id, m.post_id, m.campaign_id, p.title, p.text, p.status, p.campaign_id AS pc FROM social_media m LEFT JOIN social_posts p ON p.id = m.post_id WHERE m.${where(s)} AND (m.post_id IS NOT NULL OR m.campaign_id IS NOT NULL) ORDER BY m.at DESC LIMIT 2000`, who(s))) {
      const a = out.get(m.asset_id) ?? { ...fileCard(db.get('SELECT * FROM assets WHERE id = ?', m.asset_id)), posts: [], campaigns: [], platforms: [] }
      if (m.post_id) { a.posts.push({ id: m.post_id, title: engine.nameOf(m), status: m.status }); for (const t of engine.targetsOf(m.post_id)) if (!a.platforms.includes(t.platform)) a.platforms.push(t.platform) }
      for (const x of [m.campaign_id, m.pc]) if (x && !a.campaigns.includes(x)) a.campaigns.push(x)
      out.set(m.asset_id, a)
    }
    return [...out.values()]
  })
  routes.add('DELETE', '/social/campaigns/:id/media/:asset', (c) => { const { r, s } = find(c, 'social_campaigns', c.params.id, 'create', 'This campaign'); db.run('DELETE FROM social_media WHERE campaign_id = ? AND asset_id = ?', r.id, c.params.asset); say(s); return {} })

  /** For platforms that fetch pictures themselves. The address is signed and works for a few hours. */
  const out = (c) => {
    limit.take(`social-out:${c.ip}`, 600, 60)
    const key = sign.read('social-file', c.params.token), cut = key?.lastIndexOf('-') ?? -1
    if (cut < 1 || parseInt(key.slice(cut + 1), 36) * 1000 < Date.now()) throw missing('This file')
    const a = db.get('SELECT hash, mime FROM assets WHERE id = ?', key.slice(0, cut))
    if (!a || !files.has(a.hash)) throw missing('This file')
    return c.file(a.hash, a.mime, 'private, max-age=600')
  }
  routes.add('GET', '/social/out/:token', { guest: true }, out)
  routes.add('HEAD', '/social/out/:token', { guest: true }, out)

  /* Posts */

  const targetCard = (t) => ({ id: t.id, accountId: t.account_id, platform: t.platform, kind: t.kind, accountName: t.account_name, format: t.format, text: t.text, options: JSON.parse(t.options), status: t.status, url: t.url, error: t.error, code: t.code, note: t.note, publishedAt: t.published_at })
  const postCard = (r) => ({
    id: r.id, teamId: r.team_id, title: r.title, text: r.text, link: r.link, media: engine.post(r.id).media.map(({ hash, ...m }) => ({ ...m, missing: !hash, thumb: !!db.get('SELECT thumb FROM assets WHERE id = ?', m.id)?.thumb })), labels: JSON.parse(r.labels), category: r.category, design: r.design ? JSON.parse(r.design) : null, campaignId: r.campaign_id,
    status: r.status, review: r.review, stage: r.stage, stages: JSON.parse(r.stages), reviewers: JSON.parse(r.reviewers), whenApproved: !!r.when_approved, askedBy: r.asked_by, createdBy: person(r.created_by), assignee: person(r.assignee_id),
    publishAt: r.publish_at, zone: r.zone, repeat: r.repeat ? JSON.parse(r.repeat) : null, seriesId: r.series_id, publishedAt: r.published_at, rev: r.rev, createdAt: r.created_at, updatedAt: r.updated_at, targets: engine.targetsOf(r.id).map(targetCard),
  })
  const noteCard = (n) => ({ id: n.id, kind: n.kind, stage: n.stage, text: n.text, at: n.at, editedAt: n.edited_at, author: person(n.author_id) })
  const fullCard = (r, s) => ({ ...postCard(r), can: { edit: s.can.includes('create'), publish: s.can.includes('publish'), decide: mayDecide(r, s) }, notes: db.all('SELECT * FROM social_notes WHERE post_id = ? ORDER BY at, rowid', r.id).map(noteCard), log: db.all('SELECT * FROM social_log WHERE post_id = ? ORDER BY id DESC LIMIT 200', r.id).map((l) => ({ id: l.id, at: l.at, level: l.level, text: l.text, targetId: l.target_id, actor: person(l.actor_id) })), series: r.series_id ? db.all('SELECT id, status, publish_at AS publishAt FROM social_posts WHERE series_id = ? ORDER BY publish_at', r.series_id) : [] })
  const reread = (rid) => db.get('SELECT * FROM social_posts WHERE id = ?', rid)
  const postFor = (c, need) => find(c, 'social_posts', c.params.id, need, 'This post')

  routes.add('GET', '/social/posts', (c) => {
    const s = scope(c, c.query.get('team')), q = (k) => c.query.get(k), and = [where(s)], v = [who(s)]
    const add = (sql, ...x) => { and.push(sql); v.push(...x) }
    if (q('status')) { const l = q('status').split(',').filter((x) => /^[a-z]+$/.test(x)); add(`status IN (${l.map(() => '?').join()})`, ...l) }
    if (q('review')) add('review = ?', q('review'))
    if (q('campaign')) add('campaign_id = ?', q('campaign'))
    if (q('from')) add('COALESCE(published_at, publish_at) >= ?', Number(q('from')) || 0)
    if (q('to')) add('COALESCE(published_at, publish_at) < ?', Number(q('to')) || 0)
    if (q('q')) { const like = `%${q('q').slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`; add("(title LIKE ? ESCAPE '\\' OR text LIKE ? ESCAPE '\\' OR labels LIKE ? ESCAPE '\\')", like, like, like) }
    const start = Math.max(0, Math.floor(Number(q('start')) || 0)), size = Math.min(500, Math.max(1, Math.floor(Number(q('size')) || 60)))
    const order = q('sort') === 'soon' ? 'publish_at' : q('from') ? 'COALESCE(published_at, publish_at)' : q('status') === 'published' ? 'published_at DESC' : 'updated_at DESC'
    return { total: db.get(`SELECT COUNT(*) AS n FROM social_posts WHERE ${and.join(' AND ')}`, ...v).n, posts: db.all(`SELECT * FROM social_posts WHERE ${and.join(' AND ')} ORDER BY ${order}, id LIMIT ? OFFSET ?`, ...v, size, start).map(postCard) }
  })
  routes.add('GET', '/social/posts/:id', (c) => { const { r, s } = postFor(c, 'view'); return fullCard(r, s) })

  const str = (v, label, max) => (v === undefined || v === null || v === '' ? undefined : text(v, label, { max }))
  function options(platform, o = {}) {
    const flag = (k) => (typeof o[k] === 'boolean' ? { [k]: o[k] } : {}), out_ = { title: str(o.title, 'Title', 200), altText: str(o.altText, 'Description of the picture', 500) }
    if (platform === 'pinterest') Object.assign(out_, { boardId: str(o.boardId, 'Board', 100), boardName: str(o.boardName, 'Board', 200) })
    if (PRIVACY[platform] && o.privacy) out_.privacy = oneOf(o.privacy, PRIVACY[platform], 'Audience')
    if (platform === 'youtube') Object.assign(out_, flag('madeForKids'), { tags: str(o.tags, 'Tags', 500) })
    if (platform === 'tiktok') Object.assign(out_, ...['allowComments', 'allowDuet', 'allowStitch', 'commercial', 'ownBrand', 'branded', 'agreed', 'madeByAi'].map(flag))
    if (['youtube', 'pinterest'].includes(platform) && o.coverId) out_.coverId = asId(o.coverId, 'Cover')
    return Object.fromEntries(Object.entries(out_).filter(([, v]) => v !== undefined))
  }
  /** Reads the parts of a post out of a request. Only what is named there changes. */
  function read(c, s, b) {
    const n = {}
    if ('title' in b) n.title = text(b.title ?? '', 'Title', { max: 200 })
    if ('text' in b) n.text = text(b.text ?? '', 'Text', { max: 70_000, multiline: true })
    if ('link' in b) { n.link = text(b.link ?? '', 'Link', { max: 2048 }); if (n.link) { let u; try { u = new URL(n.link) } catch { /* below */ } if (!u || !/^https?:$/.test(u.protocol)) throw new Refused(400, 'The link has to start with http:// or https://.') } }
    if ('labels' in b) n.labels = JSON.stringify([...new Set(list(b.labels, 20, (x) => text(x, 'Label', { min: 1, max: 40 })))])
    if ('category' in b) n.category = text(b.category ?? '', 'Category', { max: 60 })
    if ('campaignId' in b) { if (b.campaignId && !mine(db.get('SELECT * FROM social_campaigns WHERE id = ?', String(b.campaignId)), s)) throw missing('This campaign'); n.campaign_id = b.campaignId || null }
    if ('design' in b) n.design = b.design ? JSON.stringify({ id: asId(b.design.id, 'Design'), title: text(b.design.title ?? '', 'Design', { max: 200 }), kind: text(b.design.kind ?? 'design', 'Design', { max: 20 }), online: !!b.design.online, pages: list(b.design.pages, 60, (x) => text(x, 'Page', { max: 60 })), media: list(b.design.media, 40, (x) => asId(x, 'File')), film: !!b.design.film, at: Number(b.design.at) || Date.now() }) : null
    if ('assigneeId' in b) { if (b.assigneeId && !(s.teamId ? access.roleIn(s.teamId, String(b.assigneeId)) : b.assigneeId === s.userId)) throw missing('This person'); n.assignee_id = b.assigneeId || null }
    if ('reviewers' in b) n.reviewers = JSON.stringify(s.teamId ? [...new Set(list(b.reviewers, 20, (x) => asId(x, 'Person')))].filter((x) => !['viewer', null].includes(access.roleIn(s.teamId, x))) : [])
    if ('publishAt' in b) n.publish_at = b.publishAt === null ? null : Math.round(num(b.publishAt, 'Time', 0, 4_102_444_800_000))
    if ('zone' in b) { if (!isZone(b.zone)) throw new Refused(400, 'This time zone is not known.'); n.zone = b.zone }
    if ('repeat' in b) n.repeat = b.repeat ? JSON.stringify({ every: oneOf(b.repeat.every, EVERY, 'Repeat'), interval: num(b.repeat.interval ?? 1, 'Repeat', 1, 52), ...(b.repeat.every === 'week' ? { days: [...new Set(list(b.repeat.days, 7, (d) => num(d, 'Day', 0, 6)))] } : {}), ...(b.repeat.every === 'month' && b.repeat.day ? { day: num(b.repeat.day, 'Day', 1, 31) } : {}), until: b.repeat.until ? num(b.repeat.until, 'End', 0, 4_102_444_800_000) : null }) : null
    if ('media' in b) n.media = list(b.media, 40, (m) => { const a = assetOf(c, String(m?.id)); const { thumb: _, ...f } = fileCard(a); return f })
    if ('targets' in b) n.targets = list(b.targets, 40, (t) => {
      const a = db.get('SELECT * FROM social_accounts WHERE id = ?', String(t?.accountId))
      if (!mine(a, s)) throw missing('This account')
      return { accountId: a.id, platform: a.platform, kind: a.kind, name: a.name, format: oneOf(t.format ?? PLATFORMS[a.platform].formats[0].id, PLATFORMS[a.platform].formats.map((f) => f.id), 'Format'), text: typeof t.text === 'string' ? text(t.text, 'Text', { max: 70_000, multiline: true }) : null, options: options(a.platform, t.options) }
    })
    if (n.targets && new Set(n.targets.map((t) => `${t.accountId}:${t.format}`)).size !== n.targets.length) throw new Refused(400, 'An account is chosen twice for the same format.')
    return n
  }
  function store(pid, s, n) {
    const { media, targets, ...row } = n, now = Date.now()
    const covers = targets?.map((t) => t.options.coverId).filter(Boolean)
    if (media) row.media = JSON.stringify(media)
    db.update('social_posts', pid, { ...row, updated_at: now })
    if (media || covers) {
      const use = new Set([...JSON.parse(reread(pid).media).map((m) => m.id), ...(covers ?? engine.targetsOf(pid).map((t) => JSON.parse(t.options).coverId).filter(Boolean))])
      for (const m of db.all('SELECT id, asset_id FROM social_media WHERE post_id = ?', pid)) if (!use.has(m.asset_id)) db.run('DELETE FROM social_media WHERE id = ?', m.id)
      for (const a of use) { db.run('INSERT OR IGNORE INTO social_media (asset_id, user_id, team_id, post_id, at) VALUES (?, ?, ?, ?, ?)', a, s.userId, s.teamId, pid, now); db.run('DELETE FROM social_media WHERE asset_id = ? AND post_id IS NULL AND campaign_id IS NULL', a) }
    }
    if (targets) {
      const has = engine.targetsOf(pid), left = new Set(has.map((t) => t.id))
      for (const t of targets) {
        const h = has.find((x) => x.account_id === t.accountId && x.format === t.format && left.has(x.id))
        if (h) { left.delete(h.id); if (h.status !== 'published') db.update('social_targets', h.id, { text: t.text, options: JSON.stringify(t.options), step: null }) }
        else db.insert('social_targets', { id: uid(), post_id: pid, account_id: t.accountId, platform: t.platform, kind: t.kind, account_name: t.name, format: t.format, text: t.text, options: JSON.stringify(t.options) })
      }
      for (const t of has) if (left.has(t.id) && t.status !== 'published') db.run('DELETE FROM social_targets WHERE id = ?', t.id)
    }
    // A changed post is sent from the beginning.
    if (media || 'text' in n || 'link' in n) db.run("UPDATE social_targets SET step = NULL WHERE post_id = ? AND status NOT IN ('published', 'publishing', 'checking')", pid)
  }

  routes.add('POST', '/social/posts', async (c) => {
    const b = await c.json(), s = scope(c, b.team, 'create')
    limit.take(`social-post:${c.user.id}`, 300, 3600)
    const n = read(c, s, b), pid = uid(), now = Date.now()
    db.tx(() => { db.insert('social_posts', { id: pid, ...own(s), created_by: c.user.id, zone: n.zone ?? 'UTC', created_at: now, updated_at: now }); store(pid, s, n) })
    engine.write(pid, 'Created', { actor: c.user.id })
    if (n.assignee_id) events.notify([n.assignee_id], 'social-assigned', { actor: c.user.id, team: s.teamId, data: { post: pid, title: engine.nameOf(reread(pid)) } })
    events.record('social-created', { actor: c.user.id, team: s.teamId, data: { post: pid, title: engine.nameOf(reread(pid)) } })
    say(s, { postId: pid })
    return fullCard(reread(pid), s)
  })

  const steps = (s) => (s.teamId ? settings(s).stages : []), CONTENT = ['text', 'link', 'media', 'targets', 'title']
  /** In a team with approval steps nothing goes out without them. Without steps, whoever may publish decides. */
  const needsReview = (s, r) => !!s.teamId && r.review !== 'approved' && (steps(s).length > 0 || !s.can.includes('publish'))

  routes.add('PATCH', '/social/posts/:id', async (c) => {
    const { r, s } = postFor(c, 'create'), b = await c.json()
    if (['publishing', 'published'].includes(r.status) && Object.keys(b).some((k) => !['rev', 'campaignId', 'labels', 'category'].includes(k))) throw new Refused(409, r.status === 'publishing' ? 'This post is being sent and cannot be changed now.' : 'This post is already out. Make a copy to use it again.', 'sent')
    if (typeof b.rev === 'number' && b.rev !== r.rev) throw new Refused(409, 'Someone else changed this post in the meantime.', 'changed')
    const n = read(c, s, b)
    // The same content sent again is no change, so autosave never takes an approval away by itself.
    const before = postCard(r), touched = CONTENT.filter((k) => k in b && JSON.stringify(k === 'media' ? n.media.map((m) => m.id) : k === 'targets' ? n.targets.map((t) => [t.accountId, t.format, t.text, t.options]) : n[k]) !== JSON.stringify(k === 'media' ? before.media.map((m) => m.id) : k === 'targets' ? before.targets.map((t) => [t.accountId, t.format, t.text, t.options]) : before[k]))
    if (r.status === 'scheduled' && ('publish_at' in n || 'repeat' in n)) throw new Refused(409, 'Use "Reschedule" to change the time of a planned post.')
    let note = ''
    db.tx(() => {
      store(r.id, s, { ...n, rev: r.rev + 1 })
      if (!touched.length) return
      const now = reread(r.id)
      if (s.teamId && (r.review === 'approved' || r.review === 'pending') && (steps(s).length || !s.can.includes('publish'))) {
        db.update('social_posts', r.id, { review: 'none', stage: 0, when_approved: 0, ...(r.status === 'scheduled' ? { status: 'draft' } : {}) })
        if (r.status === 'scheduled') engine.drop(r.id)
        note = r.status === 'scheduled' ? 'The post changed, so it needs approval again and is no longer planned.' : 'The post changed, so it needs approval again.'
      } else if (r.status === 'scheduled') {
        const wrong = stops(now)
        if (wrong.length) { engine.drop(r.id); db.update('social_posts', r.id, { status: 'draft' }); note = `The post is no longer planned: ${wrong[0]}` }
      }
      if (note) engine.write(r.id, note, { level: 'warn', actor: c.user.id })
    })
    if (n.assignee_id && n.assignee_id !== r.assignee_id) events.notify([n.assignee_id], 'social-assigned', { actor: c.user.id, team: s.teamId, data: { post: r.id, title: engine.nameOf(reread(r.id)) } })
    say(s, { postId: r.id })
    return { ...fullCard(reread(r.id), s), message: note }
  })
  routes.add('DELETE', '/social/posts/:id', (c) => {
    const { r, s } = postFor(c, 'create')
    if (r.status === 'publishing') throw new Refused(409, 'This post is being sent. Wait until it is done.')
    if (r.status === 'scheduled' && !s.can.includes('publish')) throw denied('Only people who may publish can delete a planned post.')
    if (r.status === 'published' && !s.can.includes('publish')) throw denied('Only people who may publish can delete the record of a sent post.')
    db.run('DELETE FROM social_posts WHERE id = ?', r.id)
    db.run('DELETE FROM assets WHERE team_id IS NULL AND id NOT IN (SELECT asset_id FROM kept_assets) AND owner_id = ? AND updated_at < ?', r.created_by ?? '', Date.now() - DAY)
    sweepFiles()
    events.audit('social post deleted', { user: c.user.id, team: s.teamId, ip: c.ip, detail: { status: r.status } })
    say(s, { postId: r.id })
    return {}
  })
  routes.add('POST', '/social/posts/:id/copy', async (c) => {
    const { r, s } = postFor(c, 'create'), pid = uid(), now = Date.now()
    db.tx(() => {
      db.insert('social_posts', { ...r, id: pid, created_by: c.user.id, status: 'draft', review: 'none', stage: 0, stages: '[]', asked_by: null, when_approved: 0, publish_at: null, repeat: null, series_id: null, published_at: null, rev: 1, title: r.title ? text(`${r.title.slice(0, 190)} copy`, 'Title') : '', created_at: now, updated_at: now })
      for (const t of engine.targetsOf(r.id)) if (t.account_id) { const { agreed: _, ...o } = JSON.parse(t.options); db.insert('social_targets', { id: uid(), post_id: pid, account_id: t.account_id, platform: t.platform, kind: t.kind, account_name: t.account_name, format: t.format, text: t.text, options: JSON.stringify(o) }) }
      for (const m of db.all('SELECT asset_id FROM social_media WHERE post_id = ?', r.id)) db.insert('social_media', { asset_id: m.asset_id, ...own(s), post_id: pid, at: now })
    })
    engine.write(pid, 'Created as a copy', { actor: c.user.id })
    say(s, { postId: pid })
    return fullCard(reread(pid), s)
  })

  /** Reasons why a post cannot go out, for all its accounts. */
  function stops(r) {
    const p = engine.post(r.id), out_ = [], all = engine.targetsOf(r.id).filter((t) => t.status !== 'published')
    if (!all.length) return ['Choose at least one account.']
    for (const t of all) {
      const a = t.account_id && engine.account(t.account_id)
      if (!a || a.status !== 'ok') { out_.push(`Connect ${t.account_name} (${PLATFORMS[t.platform].name}) again first.`); continue }
      for (const x of problems(t.platform, p, { text: t.text, format: t.format, options: JSON.parse(t.options) }, engine.serverFacts(a))) if (x.level === 'stop') out_.push(`${PLATFORMS[t.platform].name} (${a.name}): ${x.text}`)
    }
    if (p.media.some((m) => !m.hash)) out_.push('A picture or video of this post is no longer stored.')
    return [...new Set(out_)]
  }
  const ready = (r) => { const wrong = stops(r); if (wrong.length) throw new Refused(422, wrong.length === 1 ? wrong[0] : `${wrong[0]} There ${wrong.length === 2 ? 'is 1 more problem' : `are ${wrong.length - 1} more problems`}.`, 'content') }
  const open = (r) => { if (!OPEN.includes(r.status) && r.status !== 'scheduled') throw new Refused(409, r.status === 'publishing' ? 'This post is being sent.' : 'This post is already out. Make a copy to use it again.', 'sent') }

  function schedule(c, s, r, at) {
    if (at < Date.now() - MINUTE) throw new Refused(400, 'This time has passed. Choose a later one.', 'past')
    engine.plan(r, at, settings(s).remind)
    engine.write(r.id, r.status === 'scheduled' ? 'Moved to another time' : 'Planned', { actor: c.user.id })
    events.record('social-scheduled', { actor: c.user.id, team: s.teamId, data: { post: r.id, title: engine.nameOf(r), at } })
  }
  routes.add('POST', '/social/posts/:id/schedule', async (c) => {
    const { r, s } = postFor(c, 'publish'), n = read(c, s, await c.json().then(({ publishAt, zone, repeat }) => ({ ...(publishAt !== undefined ? { publishAt } : {}), ...(zone !== undefined ? { zone } : {}), ...(repeat !== undefined ? { repeat } : {}) })))
    open(r)
    if (needsReview(s, r)) throw new Refused(409, 'This post needs approval before it can be planned.', 'review')
    ready(r)
    const at = n.publish_at ?? r.publish_at
    if (!at) throw new Refused(400, 'Choose a time.')
    if (at < Date.now() - MINUTE) throw new Refused(400, 'This time has passed. Choose a later one.', 'past')
    db.update('social_posts', r.id, { ...n, rev: r.rev + 1 })
    schedule(c, s, r, at)
    say(s, { postId: r.id })
    return fullCard(reread(r.id), s)
  })
  routes.add('POST', '/social/posts/:id/publish', async (c) => {
    const { r, s } = postFor(c, 'publish')
    open(r)
    limit.take(`social-publish:${c.user.id}`, 60, 3600)
    if (needsReview(s, r)) throw new Refused(409, 'This post needs approval before it can go out.', 'review')
    ready(r)
    // Sent earlier than planned: the rest of the series keeps its own times.
    db.update('social_posts', r.id, { rev: r.rev + 1, ...(r.status !== 'scheduled' ? { repeat: null } : {}) })
    engine.write(r.id, r.status === 'failed' ? 'Sent again by hand' : 'Sent by hand', { actor: c.user.id })
    events.audit('social post sent', { user: c.user.id, team: s.teamId, ip: c.ip, detail: { post: r.id } })
    engine.start(r.id)
    return fullCard(reread(r.id), s)
  })
  routes.add('POST', '/social/posts/:id/cancel', (c) => {
    const { r, s } = postFor(c, 'publish')
    if (r.status !== 'scheduled') throw new Refused(409, 'Only planned posts can be called off.')
    engine.drop(r.id)
    db.update('social_posts', r.id, { status: 'draft', rev: r.rev + 1, updated_at: Date.now() })
    engine.write(r.id, 'Called off. It is a draft again', { actor: c.user.id })
    say(s, { postId: r.id })
    return fullCard(reread(r.id), s)
  })

  /* Approval */

  /** The step a post is at, with the people who decide there. */
  function stageOf(r) {
    const all = JSON.parse(r.stages), now = all[r.stage]
    if (!now) return null
    const left = now.people.filter((p) => access.roleIn(r.team_id, p))
    // If everyone who could decide has left the team, its admins take over.
    return { ...now, people: left.length ? left : engine.adminsOf(r.team_id), last: r.stage >= all.length - 1 }
  }
  const mayDecide = (r, s) => { if (r.review !== 'pending' || !s.teamId) return false; const st = stageOf(r); return !!st?.people.includes(s.me) && (r.asked_by !== s.me || st.people.length === 1) }

  routes.add('POST', '/social/posts/:id/review', async (c) => {
    const b = await c.json(), action = oneOf(b.action, ['ask', 'withdraw', 'approve', 'changes', 'reject'], 'Action'), { r, s } = postFor(c, action === 'ask' || action === 'withdraw' ? 'create' : 'comment')
    if (!s.teamId) throw new Refused(409, 'Approval is for posts in a team.')
    const say_ = text(b.text ?? '', 'Note', { max: 2000, multiline: true }), title = engine.nameOf(r), about = { actor: c.user.id, team: s.teamId, data: { post: r.id, title, text: say_ } }
    const note = (kind, stage = null) => db.insert('social_notes', { id: uid(), post_id: r.id, author_id: c.user.id, kind, stage, text: say_, at: Date.now() })
    if (action === 'ask') {
      if (!OPEN.includes(r.status)) throw new Refused(409, 'Only drafts can be sent for review.')
      ready(r)
      const picked = JSON.parse(r.reviewers), stages = steps(s).length ? steps(s) : [{ name: 'Review', people: picked.length ? picked : engine.adminsOf(s.teamId) }]
      db.update('social_posts', r.id, { review: 'pending', stage: 0, stages: JSON.stringify(stages), asked_by: c.user.id, when_approved: b.whenApproved && r.publish_at ? 1 : 0, updated_at: Date.now() })
      note('asked', stages[0].name)
      engine.write(r.id, `Sent for review (${stages[0].name})`, { actor: c.user.id })
      const one = stageOf(reread(r.id)).people, chosen = one.filter((x) => picked.includes(x))
      events.notify(chosen.length ? chosen : one, 'social-review', about)
    } else if (action === 'withdraw') {
      if (r.review !== 'pending') throw new Refused(409, 'This post is not waiting for review.')
      db.update('social_posts', r.id, { review: 'none', stage: 0, updated_at: Date.now() })
      engine.write(r.id, 'Taken back from review', { actor: c.user.id })
    } else {
      if (r.review !== 'pending') throw new Refused(409, 'Someone already decided on this post, or it was taken back.', 'decided')
      if (!mayDecide(r, s)) throw denied(r.asked_by === s.me ? 'Someone else has to decide on a post you sent for review.' : 'You are not one of the people who decide at this step.')
      const st = stageOf(r)
      if (action === 'approve') {
        note('approved', st.name)
        engine.write(r.id, `Approved (${st.name})`, { actor: c.user.id })
        if (!st.last) {
          db.update('social_posts', r.id, { stage: r.stage + 1, updated_at: Date.now() })
          events.notify(stageOf(reread(r.id)).people, 'social-review', about)
        } else {
          db.update('social_posts', r.id, { review: 'approved', updated_at: Date.now() })
          let planned = false
          if (r.when_approved && r.publish_at > Date.now()) { const wrong = stops(reread(r.id)); if (!wrong.length) { schedule(c, s, reread(r.id), r.publish_at); planned = true } else engine.write(r.id, wrong[0], { level: 'warn' }) }
          events.notify([r.asked_by, r.created_by, r.assignee_id].filter(Boolean), 'social-approved', { ...about, data: { ...about.data, planned: planned ? r.publish_at : null } })
        }
      } else {
        if (!say_) throw new Refused(400, action === 'changes' ? 'Say what has to change.' : 'Say why this is rejected.')
        note(action === 'changes' ? 'changes' : 'rejected', st.name)
        db.update('social_posts', r.id, { review: action === 'changes' ? 'changes' : 'rejected', stage: 0, when_approved: 0, updated_at: Date.now() })
        engine.write(r.id, `${action === 'changes' ? 'Changes requested' : 'Rejected'} (${st.name})`, { level: 'warn', actor: c.user.id })
        events.notify([r.asked_by, r.created_by, r.assignee_id].filter(Boolean), action === 'changes' ? 'social-changes' : 'social-rejected', about)
      }
      events.record(`social-${{ approve: 'approved', changes: 'changes', reject: 'rejected' }[action]}`, { ...about, data: { post: r.id, title } })
    }
    say(s, { postId: r.id })
    return fullCard(reread(r.id), s)
  })
  routes.add('POST', '/social/posts/:id/notes', async (c) => {
    const { r, s } = postFor(c, 'comment'), body = text((await c.json()).text, 'Comment', { min: 1, max: 4000, multiline: true })
    limit.take(`comment:${c.user.id}`, 40, 60)
    db.insert('social_notes', { id: uid(), post_id: r.id, author_id: c.user.id, kind: 'comment', text: body, at: Date.now() })
    const names = new Set([...body.matchAll(/(?:^|[^\w@])@([a-z0-9_]{3,30})/gi)].map((m) => m[1].toLowerCase())), named = s.teamId && names.size ? db.all('SELECT u.id, u.username FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ?', s.teamId).filter((u) => names.has(u.username.toLowerCase())).map((u) => u.id) : []
    const before = db.all('SELECT DISTINCT author_id AS id FROM social_notes WHERE post_id = ?', r.id).map((x) => x.id)
    events.notify([...engine.peopleOf(r), ...before, ...named].filter((x) => x && (!s.teamId || access.roleIn(s.teamId, x))), 'social-comment', { actor: c.user.id, team: s.teamId, data: { post: r.id, title: engine.nameOf(r), text: body.slice(0, 140) } })
    say(s, { postId: r.id })
    return fullCard(r, s)
  })
  const noteFor = (c) => { const { r, s } = postFor(c, 'comment'), n = db.get("SELECT * FROM social_notes WHERE id = ? AND post_id = ? AND kind = 'comment'", c.params.note, r.id); if (!n) throw missing('This comment'); if (n.author_id !== c.user.id) throw denied('You can only change your own comments.'); return { r, s, n } }
  routes.add('PATCH', '/social/posts/:id/notes/:note', async (c) => { const { r, s, n } = noteFor(c); db.update('social_notes', n.id, { text: text((await c.json()).text, 'Comment', { min: 1, max: 4000, multiline: true }), edited_at: Date.now() }); say(s, { postId: r.id }); return fullCard(r, s) })
  routes.add('DELETE', '/social/posts/:id/notes/:note', (c) => { const { r, s, n } = noteFor(c); db.run('DELETE FROM social_notes WHERE id = ?', n.id); say(s, { postId: r.id }); return fullCard(r, s) })

  /* Campaigns, and what is saved for later */

  function readCampaign(s, b) {
    const n = {}
    if ('name' in b) n.name = text(b.name, 'Name', { min: 1, max: 100 })
    if ('description' in b) n.description = text(b.description ?? '', 'Description', { max: 2000, multiline: true })
    if ('objective' in b) n.objective = text(b.objective ?? '', 'Objective', { max: 200 })
    if ('color' in b) { if (!/^#[0-9a-f]{6}$/i.test(b.color)) throw new Refused(400, 'Colour is not valid.'); n.color = b.color }
    if ('status' in b) n.status = oneOf(b.status, CAMPAIGN, 'Status')
    for (const [k, col] of [['startsAt', 'starts_at'], ['endsAt', 'ends_at']]) if (k in b) n[col] = b[k] === null ? null : num(b[k], 'Date', 0, 4_102_444_800_000)
    if ('tags' in b) n.tags = JSON.stringify(list(b.tags, 30, (x) => text(String(x).replace(/^#/, ''), 'Hashtag', { min: 1, max: 100 })))
    if ('accounts' in b) n.accounts = JSON.stringify(list(b.accounts, 100, String).filter((x) => mine(db.get('SELECT * FROM social_accounts WHERE id = ?', x), s)))
    return n
  }
  const dates = (r) => { if (r.starts_at && r.ends_at && r.ends_at < r.starts_at) throw new Refused(400, 'The campaign ends before it starts.') }
  routes.add('POST', '/social/campaigns', async (c) => {
    const b = await c.json(), s = scope(c, b.team, 'create'), now = Date.now(), r = { id: uid(), ...own(s), color: '#7100D6', status: 'planned', ...readCampaign(s, { name: '', ...b }), created_by: c.user.id, created_at: now, updated_at: now }
    dates(r)
    db.insert('social_campaigns', r)
    events.record('social-campaign', { actor: c.user.id, team: s.teamId, data: { campaign: r.id, name: r.name } })
    say(s)
    return campaignCard(db.get('SELECT * FROM social_campaigns WHERE id = ?', r.id))
  })
  routes.add('PATCH', '/social/campaigns/:id', async (c) => {
    const { r, s } = find(c, 'social_campaigns', c.params.id, 'create', 'This campaign'), n = readCampaign(s, await c.json())
    dates({ ...r, ...n })
    db.update('social_campaigns', r.id, { ...n, updated_at: Date.now() })
    if (s.teamId && ((n.status && n.status !== r.status) || ('starts_at' in n && n.starts_at !== r.starts_at) || ('ends_at' in n && n.ends_at !== r.ends_at))) events.notify([r.created_by, ...db.all('SELECT DISTINCT created_by AS id FROM social_posts WHERE campaign_id = ?', r.id).map((x) => x.id)].filter((x) => x && access.roleIn(s.teamId, x)), 'social-campaign', { actor: c.user.id, team: s.teamId, data: { campaign: r.id, name: n.name ?? r.name, what: n.status && n.status !== r.status ? n.status : 'dates' } })
    say(s)
    return campaignCard(db.get('SELECT * FROM social_campaigns WHERE id = ?', r.id))
  })
  routes.add('DELETE', '/social/campaigns/:id', (c) => { const { r, s } = find(c, 'social_campaigns', c.params.id, 'create', 'This campaign'); db.run('DELETE FROM social_campaigns WHERE id = ?', r.id); events.audit('social campaign deleted', { user: c.user.id, team: s.teamId, ip: c.ip }); say(s); return {} })

  function readSaved(b, type) {
    const n = {}
    if ('name' in b) n.name = text(b.name, 'Name', { min: 1, max: 80 })
    if ('data' in b) {
      const d = b.data ?? {}
      if (type === 'hashtags') n.data = { tags: [...new Set(list(d.tags, 60, (x) => text(String(x).replace(/^#+/, ''), 'Hashtag', { min: 1, max: 100 }).replace(/\s+/g, '')))], group: text(d.group ?? '', 'Collection', { max: 60 }) }
      else if (type === 'caption') n.data = { text: text(d.text, 'Caption', { min: 1, max: 70_000, multiline: true }) }
      else if (type === 'template') n.data = { text: text(d.text ?? '', 'Text', { max: 70_000, multiline: true }), link: text(d.link ?? '', 'Link', { max: 2048 }), labels: list(d.labels, 20, (x) => text(x, 'Label', { max: 40 })), category: text(d.category ?? '', 'Category', { max: 60 }), targets: list(d.targets, 40, (t) => { const p = oneOf(t?.platform, PLATFORM_IDS, 'Platform'); return { platform: p, format: formatOf(p, t.format).id, text: typeof t.text === 'string' ? text(t.text, 'Text', { max: 70_000, multiline: true }) : null, options: (({ agreed: _, coverId: _c, ...o }) => o)(options(p, t.options)) } }) }
      else { if (!/^#[0-9a-f]{6}$/i.test(d.color)) throw new Refused(400, 'Colour is not valid.'); n.data = { color: d.color } }
      n.data = JSON.stringify(n.data)
    }
    return n
  }
  routes.add('POST', '/social/saved', async (c) => {
    const b = await c.json(), s = scope(c, b.team, 'create'), type = oneOf(b.type, SAVED, 'Type')
    if (db.get(`SELECT COUNT(*) AS n FROM social_saved WHERE ${where(s)}`, who(s)).n >= 1000) throw new Refused(409, 'You can keep at most 1,000 of these.')
    const r = { id: uid(), ...own(s), type, ...readSaved({ name: '', data: null, ...b }, type), created_by: c.user.id, updated_at: Date.now() }
    if (['label', 'category'].includes(type) && db.get(`SELECT 1 FROM social_saved WHERE ${where(s)} AND type = ? AND name = ? COLLATE NOCASE`, who(s), type, r.name)) throw new Refused(409, 'There is already one with this name.')
    db.insert('social_saved', r)
    say(s)
    return savedCard(r)
  })
  routes.add('PATCH', '/social/saved/:id', async (c) => { const { r, s } = find(c, 'social_saved', c.params.id, 'create', 'This'); db.update('social_saved', r.id, { ...readSaved(await c.json(), r.type), updated_at: Date.now() }); say(s); return savedCard(db.get('SELECT * FROM social_saved WHERE id = ?', r.id)) })
  routes.add('DELETE', '/social/saved/:id', (c) => { const { r, s } = find(c, 'social_saved', c.params.id, 'create', 'This'); db.run('DELETE FROM social_saved WHERE id = ?', r.id); say(s); return {} })

  /* Numbers */

  routes.add('GET', '/social/numbers', (c) => {
    const s = scope(c, c.query.get('team')), from = Number(c.query.get('from')) || 0, to = Number(c.query.get('to')) || Date.now() + DAY, account = c.query.get('account'), campaign = c.query.get('campaign')
    const rows = db.all(`SELECT t.*, p.title, p.text AS words, p.campaign_id, p.design, p.created_by FROM social_targets t JOIN social_posts p ON p.id = t.post_id WHERE p.${where(s)} AND t.status = 'published' AND t.published_at >= ? AND t.published_at < ? ${account ? 'AND t.account_id = ?' : ''} ${campaign ? 'AND p.campaign_id = ?' : ''} ORDER BY t.published_at DESC LIMIT 2000`, ...[who(s), from, to, account, campaign].filter((x) => x !== null && x !== undefined && x !== ''))
    const posts = rows.map((t) => {
      const last = db.get('SELECT * FROM social_numbers WHERE target_id = ? ORDER BY day DESC LIMIT 1', t.id), n = last ? JSON.parse(last.numbers) : {}
      return { id: t.id, postId: t.post_id, title: engine.nameOf({ title: t.title, text: t.words }), platform: t.platform, kind: t.kind, accountId: t.account_id, accountName: t.account_name, format: t.format, publishedAt: t.published_at, url: t.url, note: t.note, campaignId: t.campaign_id, design: t.design ? JSON.parse(t.design) : null, remoteId: t.remote_id?.startsWith('publish:') ? null : t.remote_id, at: last?.at ?? null, none: n.none ?? null, numbers: Object.fromEntries(METRICS.map((m) => [m, typeof n[m] === 'number' ? n[m] : null])) }
    })
    const accounts = accountsOf(s).filter((a) => !account || a.id === account)
    return { posts, followers: accounts.map((a) => ({ accountId: a.id, days: db.all('SELECT day, numbers FROM social_account_numbers WHERE account_id = ? AND day >= ? AND day <= ? ORDER BY day', a.id, Math.floor(from / DAY), Math.floor(to / DAY)).map((r) => ({ day: r.day * DAY, followers: JSON.parse(r.numbers).followers ?? null })) })), sent: db.all(`SELECT status, COUNT(*) AS n FROM social_posts WHERE ${where(s)} AND COALESCE(published_at, publish_at, updated_at) >= ? AND COALESCE(published_at, publish_at, updated_at) < ? ${campaign ? 'AND campaign_id = ?' : ''} GROUP BY status`, ...[who(s), from, to, campaign].filter((x) => x !== null && x !== undefined && x !== '')).reduce((o, r) => ({ ...o, [r.status]: r.n }), {}) }
  })
  /** How a post did over time. */
  routes.add('GET', '/social/posts/:id/numbers', (c) => { const { r } = postFor(c, 'view'); return engine.targetsOf(r.id).map((t) => ({ targetId: t.id, days: db.all('SELECT day, at, numbers FROM social_numbers WHERE target_id = ? ORDER BY day', t.id).map((x) => ({ day: x.day * DAY, at: x.at, numbers: JSON.parse(x.numbers) })) })) })

  /* Messages from the platforms. They only make CANVIO look again: what a message claims is never taken as true. */

  routes.add('GET', '/social/hooks/meta', { guest: true }, (c) => {
    limit.take(`social-hook:${c.ip}`, 60, 60)
    const want = env.CANVIO_META_WEBHOOK_TOKEN
    if (!want || c.query.get('hub.mode') !== 'subscribe' || !same(c.query.get('hub.verify_token'), want)) throw denied('This is not allowed.')
    c.res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' })
    c.res.end(String(c.query.get('hub.challenge') ?? '').replace(/[^\w-]/g, '').slice(0, 200))
    return c.done
  })
  routes.add('POST', '/social/hooks/:login', { guest: true, signed: true }, async (c) => {
    limit.take(`social-hook:${c.ip}`, 600, 60)
    const login = loginOf(c.params.login), app = engine.appOf(login), raw = await readBody(c.req, 256 * 1024), mac = (v) => createHmac('sha256', app.secret).update(v)
    let good = false
    if (app && login.id === 'meta') good = same(c.req.headers['x-hub-signature-256'] ?? '', `sha256=${mac(raw).digest('hex')}`)
    if (app && login.id === 'tiktok') { const p = Object.fromEntries(String(c.req.headers['tiktok-signature'] ?? '').split(',').map((x) => x.trim().split('='))); good = Math.abs(Date.now() / 1000 - Number(p.t)) < 300 && same(p.s ?? '', mac(Buffer.concat([Buffer.from(`${p.t}.`), raw])).digest('hex')) }
    if (!good) { log.warn('social message refused', { platform: login.id }); throw denied('This is not allowed.') }
    let b
    try { b = JSON.parse(raw.toString('utf8')) } catch { throw new Refused(400, 'The request could not be read.') }
    const ids = login.id === 'tiktok' ? [b.user_openid] : list(b.entry, 100, (e) => e?.id), at = Date.now()
    for (const rid of ids.filter(Boolean)) for (const a of db.all(`SELECT id FROM social_accounts WHERE remote_id = ? AND platform IN (${login.id === 'meta' ? "'facebook', 'instagram'" : "'tiktok'"})`, String(rid))) {
      if (b.event === 'authorization.removed') { db.run("DELETE FROM social_jobs WHERE kind = 'account' AND account_id = ? AND state = 'ready'", a.id); engine.add('account', at, { account: a.id }) }
      else {
        // A post that is being processed is looked at now, instead of at the next turn.
        const n = db.run("UPDATE social_jobs SET run_at = ? WHERE account_id = ? AND kind = 'target' AND state = 'ready' AND run_at > ? AND target_id IN (SELECT id FROM social_targets WHERE status = 'checking')", at, a.id, at).changes
        if (!n) db.run("UPDATE social_jobs SET run_at = MIN(run_at, ?) WHERE account_id = ? AND kind = 'numbers' AND state = 'ready'", at + 10 * MINUTE, a.id)
      }
    }
    return {}
  })

  return { engine, close: engine.close }
}
