import { nextTime, problems, wordsFor } from '../../shared/social.mjs'
import { uid } from '../workspace/secrets.mjs'
import { PlatformError, net, short } from './net.mjs'
import { LOGINS, POSTS } from './platforms/index.mjs'

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
/** Waits between tries when a platform has trouble. After the last one the post counts as failed. */
const WAITS = [1, 5, 15, 60, 180].map((m) => m * MINUTE)
/** A post that could not start within this time stays unsent: a late greeting can be worse than none. */
const LATE = HOUR
const LOCK = 2 * MINUTE, AT_ONCE = 4

/**
 * Sends posts at their time. The plan is in the database, so it survives a restart and needs no open
 * browser. This part knows nothing about any one platform: those are in `platforms/`.
 */
export function engine({ db, files, events, live, log, options, env, vault, sign, publicOrigin }) {
  // Stand-ins answer at once, so tests do not sit through the pauses the real platforms need. Planned times are never changed.
  const pace = options.socialPace ?? (env.CANVIO_SOCIAL_TEST_HOST ? 0.02 : 1)
  const web = net({ ask: options.fetch, testHost: env.CANVIO_SOCIAL_TEST_HOST, log, timeout: options.socialTimeout })
  const running = new Map(), renewing = new Map()
  let timer, closed = false

  /* Accounts and their keys */

  const parse = (r) => r && ({ id: r.id, teamId: r.team_id, userId: r.user_id, connectedBy: r.connected_by, platform: r.platform, kind: r.kind, remoteId: r.remote_id, name: r.name, handle: r.handle, url: r.url, status: r.status, note: r.note, scopes: JSON.parse(r.scopes), data: JSON.parse(r.data), accessUntil: r.access_until, refreshUntil: r.refresh_until, restUntil: r.rest_until, checkedAt: r.checked_at, warnedAt: r.warned_at, createdAt: r.created_at })
  const account = (id) => parse(db.get('SELECT * FROM social_accounts WHERE id = ?', id))
  const appOf = (login) => { const [id, secret] = login.settings.map((k) => env[k]); return id && secret ? { id, secret } : null }
  const callTo = (login, name = login.name) => (url, o = {}) => web.call(name, url, { fail: login.fail, ...o })
  const tell = (a) => (a.teamId ? live.toTeam(a.teamId, { type: 'social', teamId: a.teamId }) : live.toUser(a.userId, { type: 'social', teamId: null }))
  const adminsOf = (teamId) => db.all("SELECT user_id AS id FROM team_members WHERE team_id = ? AND role IN ('owner', 'admin')", teamId).map((r) => r.id)
  const keepersOf = (a) => (a.teamId ? [a.connectedBy, ...adminsOf(a.teamId)].filter(Boolean) : [a.userId])

  function ended(a, note) {
    if (account(a.id)?.status !== 'ok') return
    db.update('social_accounts', a.id, { status: 'expired', note, updated_at: Date.now() })
    events.notify(keepersOf(a), 'social-account', { team: a.teamId, data: { platform: a.platform, account: a.name } })
    events.audit('social connection ended', { team: a.teamId, user: a.userId, detail: { platform: a.platform, account: a.id } })
    tell(a)
  }
  const storeKeys = (id, t) => db.update('social_accounts', id, { secrets: vault.lock(t.keys, id), access_until: t.accessUntil ?? null, refresh_until: t.refreshUntil ?? null, updated_at: Date.now() })

  /** The keys of an account, renewed first when they are about to run out. */
  async function keysOf(a, force = false) {
    const row = db.get('SELECT secrets, access_until, refresh_until FROM social_accounts WHERE id = ?', a.id), keys = row?.secrets && vault.open(row.secrets, a.id), login = POSTS[a.platform].connector, app = appOf(login)
    if (!app) throw new PlatformError('auth', `${login.name} is not set up on this server any more.`)
    if (!keys) throw new PlatformError('auth', `The stored connection to ${login.name} cannot be read. Connect the account again.`)
    if (!force && (!row.access_until || row.access_until - Date.now() > 5 * MINUTE)) return keys
    if (!login.refresh || !keys.refresh) {
      if (!force && row.access_until > Date.now()) return keys
      throw new PlatformError('auth', `The connection to ${login.name} has ended. Connect the account again.`)
    }
    // Some platforms take each renewal key once, so two renewals must never run side by side.
    if (!renewing.has(a.id)) renewing.set(a.id, (async () => {
      const t = await login.refresh({ call: callTo(login), app, keys, env }).catch((e) => {
        // A renewal that is turned down will not work later either, unless the app itself is set up wrongly.
        throw e.kind === 'refused' && !/client/.test(String(e.code)) ? new PlatformError('auth', `The connection to ${login.name} has ended. Connect the account again.`, { code: e.code }) : e
      })
      // One login can stand behind several accounts here. They share its keys.
      for (const o of db.all('SELECT * FROM social_accounts WHERE platform = ? AND COALESCE(team_id, user_id) = ?', a.platform, a.teamId ?? a.userId).map(parse)) if (o.id === a.id || (a.data.login && o.data.login === a.data.login)) storeKeys(o.id, { ...t, refreshUntil: t.refreshUntil ?? row.refresh_until })
      return t.keys
    })().finally(() => renewing.delete(a.id)))
    return renewing.get(a.id)
  }
  /** Does something with an account. If its key turns out to be worthless, it is renewed once. */
  async function withAccount(a, work) {
    const platform = POSTS[a.platform], login = platform.connector, base = { call: callTo(login), app: appOf(login), account: a, env, name: login.name }
    const keys = await keysOf(a)
    try { return await work({ ...base, keys }) } catch (e) {
      if (e.kind !== 'auth' || !login.refresh || !keys.refresh) throw e
      return work({ ...base, keys: await keysOf(a, true) })
    }
  }
  async function guarded(a, work) { try { return await withAccount(a, work) } catch (e) { if (e.kind === 'auth') ended(a, e.message); throw e } }

  /* Posts */

  const media = (raw) => JSON.parse(raw).map((m) => ({ ...m, ...(db.get('SELECT hash, mime, size FROM assets WHERE id = ?', m.id) ?? { hash: null }) }))
  const post = (id) => { const r = db.get('SELECT * FROM social_posts WHERE id = ?', id); return r && { ...r, media: media(r.media), repeat: r.repeat ? JSON.parse(r.repeat) : null } }
  const targetsOf = (postId) => db.all('SELECT * FROM social_targets WHERE post_id = ? ORDER BY rowid', postId)
  const write = (postId, text, { level = 'info', target = null, actor = null } = {}) => db.insert('social_log', { post_id: postId, target_id: target, at: Date.now(), level, text: short(text, 500), actor_id: actor })
  const say = (p) => (p.team_id ? live.toTeam(p.team_id, { type: 'social', teamId: p.team_id, postId: p.id }) : live.toUser(p.user_id, { type: 'social', teamId: null, postId: p.id }))
  const peopleOf = (p) => [p.created_by, p.assignee_id, p.asked_by].filter((x, i, l) => x && l.indexOf(x) === i && (!p.team_id || db.get('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?', p.team_id, x)))
  const nameOf = (p) => p.title || short(p.text, 60) || 'Post'
  const serverFacts = (a) => ({ publicMedia: publicOrigin.startsWith('https://') || !!env.CANVIO_SOCIAL_TEST_HOST, longest: a?.data?.longest })

  /** Lets a platform fetch one file for a few hours, without an account and without a guessable address. */
  const publicUrl = (m) => `${publicOrigin || 'https://stand-in.example'}/api/workspace/social/out/${sign.make('social-file', `${m.id}-${Math.floor((Date.now() + 6 * HOUR) / 1000).toString(36)}`)}`

  const add = (kind, runAt, ids = {}) => { db.insert('social_jobs', { id: uid(), kind, post_id: ids.post ?? null, target_id: ids.target ?? null, account_id: ids.account ?? null, run_at: Math.round(runAt), created_at: Date.now() }); wake() }
  const drop = (postId) => db.run('DELETE FROM social_jobs WHERE post_id = ? OR target_id IN (SELECT id FROM social_targets WHERE post_id = ?)', postId, postId)

  function plan(p, at, remind) {
    drop(p.id)
    db.update('social_posts', p.id, { status: 'scheduled', publish_at: at, updated_at: Date.now() })
    add('post', at, { post: p.id })
    if (remind > 0 && at - remind * MINUTE > Date.now() + MINUTE) add('remind', at - remind * MINUTE, { post: p.id })
  }

  /** What the parts of a post add up to. */
  function settle(postId) {
    const p = post(postId), list = targetsOf(postId)
    if (!p || p.status !== 'publishing' || list.some((t) => ['waiting', 'publishing', 'checking'].includes(t.status))) return p && say(p)
    const good = list.filter((t) => t.status === 'published'), all = good.length === list.length
    db.update('social_posts', postId, { status: all ? 'published' : 'failed', published_at: good.length ? Math.max(...good.map((t) => t.published_at)) : null, updated_at: Date.now() })
    const data = { post: postId, title: nameOf(p), accounts: list.length, published: good.length, error: list.find((t) => t.status === 'failed')?.error ?? '' }
    events.notify(peopleOf(p), all ? 'social-published' : 'social-failed', { team: p.team_id, data })
    events.record(all ? 'social-published' : 'social-failed', { actor: p.created_by, team: p.team_id, data })
    if (p.campaign_id && p.team_id) {
      const c = db.get('SELECT * FROM social_campaigns WHERE id = ?', p.campaign_id), left = db.get("SELECT COUNT(*) AS n FROM social_posts WHERE campaign_id = ? AND status NOT IN ('published')", p.campaign_id).n
      if (c && !left) events.notify([c.created_by], 'social-campaign', { team: p.team_id, data: { campaign: c.id, name: c.name, what: 'done' } })
    }
    say(p)
  }
  function fail(t, message, code) {
    db.update('social_targets', t.id, { status: 'failed', error: message, code })
    write(t.post_id, message, { level: 'error', target: t.id })
    log.warn('social post failed', { platform: t.platform, why: code })
  }

  /** The next one of a repeating post: a copy with its own time, so each has its own result and numbers. */
  function repeat(p) {
    if (!p.repeat) return
    let at = p.publish_at
    do at = nextTime(at, p.zone, p.repeat); while (at && at <= Date.now())
    if (!at) return
    const row = db.get('SELECT * FROM social_posts WHERE id = ?', p.id), id = uid(), now = Date.now()
    db.tx(() => {
      db.insert('social_posts', { ...row, id, status: 'scheduled', publish_at: at, published_at: null, series_id: row.series_id ?? row.id, rev: 1, created_at: now, updated_at: now })
      if (!row.series_id) db.update('social_posts', row.id, { series_id: row.id })
      for (const t of targetsOf(p.id)) if (t.account_id) db.insert('social_targets', { ...t, id: uid(), post_id: id, status: 'waiting', step: null, remote_id: null, url: null, error: null, code: null, note: null, published_at: null })
      for (const m of db.all('SELECT * FROM social_media WHERE post_id = ?', p.id)) db.insert('social_media', { asset_id: m.asset_id, user_id: m.user_id, team_id: m.team_id, post_id: id, at: now })
    })
    write(id, 'Planned as the next in a series')
    plan({ id }, at, remindFor(p))
  }
  const settingsOf = (scope) => JSON.parse(db.get('SELECT data FROM social_settings WHERE scope = ?', scope)?.data ?? '{}')
  const remindFor = (p) => settingsOf(p.team_id ?? p.user_id).remind ?? 60

  function start(postId, { late = false } = {}) {
    const p = post(postId)
    if (!p) return
    db.run("DELETE FROM social_jobs WHERE post_id = ? AND kind IN ('post', 'remind')", postId)
    db.update('social_posts', postId, { status: 'publishing', updated_at: Date.now() })
    const list = targetsOf(postId).filter((t) => t.status !== 'published')
    if (late) for (const t of list) fail(t, 'CANVIO was not running at the planned time, so this was not sent. Choose a new time, or send it now.', 'missed')
    else { write(postId, 'Sending started'); for (const t of list) { db.update('social_targets', t.id, { status: 'waiting', error: null, code: null, note: null }); add('target', Date.now(), { target: t.id, account: t.account_id }) } }
    settle(postId)
  }

  async function send(job) {
    const t = db.get('SELECT * FROM social_targets WHERE id = ?', job.target_id), p = t && post(t.post_id)
    if (!p || p.status !== 'publishing' || ['published', 'failed'].includes(t.status)) return
    const a = t.account_id && account(t.account_id), o = JSON.parse(t.options), stop = (m, code) => { fail(t, m, code); settle(p.id) }
    if (!a) return stop('This account is no longer connected.', 'auth')
    if (a.status !== 'ok') return stop(`The connection to ${a.name} has ended. Connect it again, then try again.`, 'auth')
    if (p.media.some((m) => !m.hash || !files.has(m.hash))) return stop('A picture or video of this post is no longer stored.', 'file')
    let step = t.step ? (vault.open(t.step, t.id) ?? {}) : {}
    if (!t.step) {
      const wrong = problems(a.platform, p, { text: t.text, format: t.format, options: o }, serverFacts(a)).find((x) => x.level === 'stop')
      if (wrong) return stop(wrong.text, 'content')
    }
    const save = (s) => { step = s; db.update('social_targets', t.id, { step: vault.lock(s, t.id) }) }
    // The server stopped after the last request left and before the answer was stored.
    if (step.at === 'sent') { save({ ...step, at: undefined }); return stop('CANVIO was interrupted while sending, so it is not certain whether the post went out. Look at the account before you try again.', 'unsure') }
    if (!t.step) write(p.id, `Sending to ${a.name}`, { target: t.id })
    db.update('social_targets', t.id, { status: t.status === 'checking' ? 'checking' : 'publishing' })
    say(p)
    const cover = o.coverId && db.get('SELECT hash, mime, size FROM assets WHERE id = ? AND id IN (SELECT asset_id FROM social_media WHERE post_id = ?)', o.coverId, p.id)
    const tooLong = (s, minutes) => { if (Date.now() - (s.since ?? Date.now()) > minutes * MINUTE) throw new PlatformError('unsure', `${POSTS[a.platform].connector.name} did not finish processing in time. Look at the account before you try again.`) }
    try {
      for (;;) {
        const r = await guarded(a, (c) => POSTS[a.platform].advance({ ...c, targetId: t.id, media: p.media, words: wordsFor(a.platform, p, { text: t.text }), link: p.link, format: t.format, options: o, step, save, cover, tooLong, publicUrl, blob: (m) => files.blob(m.hash, m.mime) }))
        if (!r.done) save(r.step)
        // Someone may have stopped it, or the server is closing.
        if (closed || !db.get('SELECT 1 FROM social_targets WHERE id = ?', t.id)) return
        if (r.done) {
          db.update('social_targets', t.id, { status: 'published', remote_id: r.remoteId, url: r.url ?? null, note: r.note || null, step: null, error: null, code: null, published_at: Date.now() })
          write(p.id, `${POSTS[a.platform].connector.name === 'Meta' ? (a.platform === 'facebook' ? 'Facebook' : 'Instagram') : POSTS[a.platform].connector.name} confirmed the post on ${a.name}${r.note ? `. ${r.note}` : ''}`, { target: t.id })
          db.update('social_accounts', a.id, { checked_at: Date.now() })
          if (!POSTS[a.platform].paidReads) add('numbers', Date.now() + HOUR * pace, { account: a.id })
          return settle(p.id)
        }
        if (r.after) { db.update('social_targets', t.id, { status: 'checking' }); say(p); return { again: r.after * 1000 * pace } }
      }
    } catch (e) {
      if (closed) return
      const known = e instanceof PlatformError
      if (!known) log.error('social post broke', { platform: a.platform, error: e })
      // The platform answered, so nothing was published by this request.
      if (step.at === 'sent') save({ ...step, at: undefined })
      const kind = known ? e.kind : 'temporary', message = known ? e.message : 'Something went wrong while sending.'
      if (kind === 'limit') db.update('social_accounts', a.id, { rest_until: Date.now() + e.after * 1000 * pace })
      const wait = kind === 'limit' ? e.after * 1000 : WAITS[job.tries]
      if ((kind === 'limit' && job.tries < 8) || (kind === 'temporary' && wait)) {
        write(p.id, `${message} Next try ${kind === 'limit' ? 'when the platform allows it' : `in ${Math.round(wait / MINUTE)} min`}.`, { level: 'warn', target: t.id })
        say(p)
        return { again: wait * pace, tried: true }
      }
      // What the platform turned down starts from the beginning. What took too long is looked at again, not sent again.
      if (kind === 'refused') { step = {}; db.update('social_targets', t.id, { step: null }) }
      else if (kind === 'unsure' && step.since) save({ ...step, since: Date.now() })
      stop(message, kind)
    }
  }

  /* Numbers */

  const total = (n) => { const l = [n.likes, n.comments, n.shares, n.saves].filter((v) => typeof v === 'number'); return l.length ? l.reduce((x, y) => x + y, 0) : null }
  async function numbers(accountId, { byHand = false } = {}) {
    const a = account(accountId), platform = a && POSTS[a.platform], now = Date.now(), day = Math.floor(now / DAY)
    if (!a || a.status !== 'ok' || (platform.paidReads && !byHand)) return
    db.run("DELETE FROM social_jobs WHERE kind = 'numbers' AND account_id = ? AND state = 'ready'", a.id)
    const list = db.all("SELECT t.* FROM social_targets t WHERE t.account_id = ? AND t.status = 'published' AND t.published_at > ? ORDER BY t.published_at DESC LIMIT 100", a.id, now - 90 * DAY)
    let failed = null
    for (const t of list) {
      const last = db.get('SELECT at FROM social_numbers WHERE target_id = ? ORDER BY day DESC LIMIT 1', t.id)?.at ?? 0
      if (!byHand && now - t.published_at > 7 * DAY && now - last < DAY - HOUR) continue
      try {
        const { gone, remoteId, url, ...n } = await guarded(a, (c) => platform.numbers({ ...c, target: { remoteId: t.remote_id, format: t.format, publishedAt: t.published_at } }))
        if (remoteId) db.update('social_targets', t.id, { remote_id: remoteId, url: url ?? null, note: null })
        // What was counted before stays, also when the post itself is gone.
        if (gone) { if (t.format !== 'story') db.update('social_targets', t.id, { note: 'This post is not on the platform any more.' }); continue }
        if (!n.none) n.engagement ??= total(n)
        db.run('INSERT INTO social_numbers (target_id, day, at, numbers) VALUES (?, ?, ?, ?) ON CONFLICT (target_id, day) DO UPDATE SET at = excluded.at, numbers = excluded.numbers', t.id, day, Date.now(), JSON.stringify(n))
      } catch (e) { failed = e; if (e.kind !== 'refused') break }
    }
    if (!failed || failed.kind === 'refused') {
      try { const n = await guarded(a, (c) => platform.accountNumbers(c)); db.run('INSERT INTO social_account_numbers (account_id, day, at, numbers) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, day) DO UPDATE SET at = excluded.at, numbers = excluded.numbers', a.id, day, Date.now(), JSON.stringify(n)) } catch (e) { failed = e }
    }
    if (failed && !(failed instanceof PlatformError)) log.error('social numbers broke', { platform: a.platform, error: failed })
    if (!platform.paidReads && account(a.id)?.status === 'ok') add('numbers', Date.now() + Math.max(6 * HOUR, failed?.after ? failed.after * 1000 : 0), { account: a.id })
    tell(a)
    if (failed && byHand) throw failed
  }

  /** Once a day: is the connection still there, and will it be tomorrow? */
  async function look(accountId) {
    const a = account(accountId)
    if (!a) return
    add('account', Date.now() + DAY, { account: a.id })
    if (a.status !== 'ok') return
    const login = POSTS[a.platform].connector, end = a.refreshUntil ?? (login.refresh ? null : a.accessUntil)
    try {
      // Renewing now and then keeps connections alive that end when nobody uses them.
      if (login.refresh && a.accessUntil && a.accessUntil - Date.now() < 7 * DAY && !['x'].includes(a.platform)) await keysOf(a, a.accessUntil - Date.now() > DAY).catch((e) => { if (e.kind === 'auth') ended(a, e.message); throw e })
      if (login.check) await guarded(a, (c) => login.check(c))
      db.update('social_accounts', a.id, { checked_at: Date.now() })
    } catch (e) { if (!(e instanceof PlatformError)) log.error('social check broke', { platform: a.platform, error: e }) }
    if (end && end - Date.now() < 7 * DAY && account(a.id)?.status === 'ok' && !(a.warnedAt > Date.now() - 7 * DAY)) {
      db.update('social_accounts', a.id, { warned_at: Date.now() })
      events.notify(keepersOf(a), 'social-ending', { team: a.teamId, data: { platform: a.platform, account: a.name, until: end } })
    }
  }

  function remind(postId) {
    const p = post(postId)
    if (p?.status === 'scheduled') events.notify(peopleOf(p), 'social-soon', { team: p.team_id, data: { post: p.id, title: nameOf(p), at: p.publish_at, zone: p.zone } })
  }

  /* The queue */

  async function work(job) {
    if (job.kind === 'post') { const p = post(job.post_id); if (p?.status !== 'scheduled') return; repeat(p); return start(p.id, { late: Date.now() - job.run_at > LATE }) }
    if (job.kind === 'target') return send(job)
    if (job.kind === 'numbers') return numbers(job.account_id)
    if (job.kind === 'account') return look(job.account_id)
    if (job.kind === 'remind') return remind(job.post_id)
  }
  const claim = (now) => db.get(`UPDATE social_jobs SET state = 'running', locked_until = ?1 WHERE id = (
      SELECT j.id FROM social_jobs j LEFT JOIN social_accounts a ON a.id = j.account_id WHERE j.state = 'ready' AND j.run_at <= ?2 AND COALESCE(a.rest_until, 0) <= ?2
        AND (j.account_id IS NULL OR NOT EXISTS (SELECT 1 FROM social_jobs r WHERE r.state = 'running' AND r.account_id = j.account_id))
      ORDER BY CASE j.kind WHEN 'post' THEN 0 WHEN 'target' THEN 1 ELSE 2 END, j.run_at LIMIT 1) AND state = 'ready' RETURNING *`, now + LOCK, now)

  function tick() {
    if (closed) return
    try {
      // Jobs of a server that stopped halfway through come back once their lock runs out.
      db.run("UPDATE social_jobs SET state = 'ready', locked_until = NULL WHERE state = 'running' AND locked_until < ?", Date.now())
      while (running.size < AT_ONCE) {
        const job = claim(Date.now())
        if (!job) break
        const beat = setInterval(() => { if (!closed) db.run('UPDATE social_jobs SET locked_until = ? WHERE id = ?', Date.now() + LOCK, job.id) }, LOCK / 4)
        beat.unref()
        const p = work(job).then((r) => { if (closed) return; if (r?.again !== undefined) db.run("UPDATE social_jobs SET state = 'ready', locked_until = NULL, run_at = ?, tries = ? WHERE id = ?", Math.round(Date.now() + r.again), r.tried ? job.tries + 1 : 0, job.id); else db.run('DELETE FROM social_jobs WHERE id = ?', job.id) })
          .catch((e) => { if (closed) return; log.error('social job broke', { kind: job.kind, error: e }); if (job.tries >= 5) db.run('DELETE FROM social_jobs WHERE id = ?', job.id); else db.run("UPDATE social_jobs SET state = 'ready', locked_until = NULL, run_at = ?, tries = tries + 1 WHERE id = ?", Date.now() + 5 * MINUTE, job.id) })
          .finally(() => { clearInterval(beat); running.delete(job.id); wake() })
        running.set(job.id, p)
      }
    } catch (e) { if (!closed) log.error('social queue broke', { error: e }) }
    // What is due and was not taken waits for another job of the same account.
    wake(500)
  }
  function wake(least = 10) {
    if (closed) return
    clearTimeout(timer)
    let next = null
    try { next = db.get("SELECT MIN(MAX(j.run_at, COALESCE(a.rest_until, 0))) AS at FROM social_jobs j LEFT JOIN social_accounts a ON a.id = j.account_id WHERE j.state = 'ready'")?.at } catch { return }
    // Looks again after at most half a minute, so a computer that slept catches up by itself.
    timer = setTimeout(tick, running.size >= AT_ONCE ? 1000 : Math.min(30_000, Math.max(least, (next ?? Infinity) - Date.now())))
    timer.unref()
  }
  timer = setTimeout(tick, 50)
  timer.unref()

  return {
    LOGINS, POSTS, appOf, callTo, place: web.place, account, parse, storeKeys, guarded, keepersOf, tell, post, targetsOf, write, say, settle, serverFacts, plan, start, drop, add, numbers, look, nameOf, settingsOf, remindFor, peopleOf, adminsOf, publicUrl,
    queue: () => ({ waiting: db.get("SELECT COUNT(*) AS n FROM social_jobs WHERE kind IN ('post', 'target') AND state = 'ready'").n, running: running.size, late: db.get("SELECT COUNT(*) AS n FROM social_jobs WHERE kind = 'post' AND state = 'ready' AND run_at < ?", Date.now() - MINUTE).n }),
    async close() { closed = true; clearTimeout(timer) },
  }
}
