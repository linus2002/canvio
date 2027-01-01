import { matches } from './filetypes.mjs'
import { Refused, email, missing, text } from './http.mjs'
import { checkPassword, hashPassword, randomToken, sha, uid } from './secrets.mjs'

const DAY = 86_400_000
const LIFE = 30 * DAY
const COOKIE = 'canvio_session'
const HANDLE = /^[a-z0-9_]{3,30}$/
const TAKEN = new Set(['admin', 'administrator', 'canvio', 'support', 'help', 'security', 'system', 'everyone', 'team', 'root'])

export const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => { const i = c.indexOf('='); return [c.slice(0, i).trim(), c.slice(i + 1).trim()] }).filter(([k]) => k))

export function accounts({ db, routes, events, live, limit, mail, signIn, files, sweepFiles, options }) {
  const publicUser = (id) => { const u = db.get('SELECT id, name, username, picture FROM users WHERE id = ?', id); return u ? { ...u } : null }
  const mine = (u) => ({
    id: u.id, name: u.name, username: u.username, picture: u.picture, email: u.email, emailOk: !!u.email_ok, bio: u.bio, createdAt: u.created_at, hasPassword: !!u.password, admin: !!u.admin,
    settings: { email: false, ...JSON.parse(u.settings) }, providers: db.all('SELECT provider FROM identities WHERE user_id = ?', u.id).map((p) => p.provider),
  })
  const cookie = (c, value, age, path = '/', name = COOKIE) => `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${age}${c.secure ? '; Secure' : ''}`

  function begin(c, userId) {
    // A new session every time, so one planted beforehand is worth nothing.
    const token = randomToken(), now = Date.now()
    db.insert('sessions', { id: sha(token), user_id: userId, created_at: now, seen_at: now, expires_at: now + LIFE, agent: String(c.req.headers['user-agent'] ?? '').slice(0, 200) })
    db.run('DELETE FROM sessions WHERE expires_at < ?', now)
    c.setCookie(cookie(c, token, LIFE / 1000))
  }
  function end(sessionId) { db.run('DELETE FROM sessions WHERE id = ?', sessionId); live.closeSession(sessionId) }

  /** Who is asking, from the session cookie. */
  function whoIs(req) {
    const token = cookies(req)[COOKIE]
    if (!token) return null
    const s = db.get('SELECT * FROM sessions WHERE id = ?', sha(token)), now = Date.now()
    if (!s || s.expires_at < now) return null
    // For the list of devices. Use does not make a session last longer, so a stolen one ends as well.
    if (now - s.seen_at > 3_600_000) db.run('UPDATE sessions SET seen_at = ? WHERE id = ?', now, s.id)
    const user = db.get('SELECT * FROM users WHERE id = ?', s.user_id)
    return user ? { user, sessionId: s.id } : null
  }

  function handle(v) {
    const s = text(v, 'Username', { min: 3, max: 30 }).replace(/^@/, '').toLowerCase()
    if (!HANDLE.test(s)) throw new Refused(400, 'A username can have small letters, numbers and _ (3 to 30).')
    if (TAKEN.has(s)) throw new Refused(409, 'This username is taken.', 'username')
    return s
  }
  const password = (v) => {
    if (typeof v !== 'string' || v.length < 10) throw new Refused(400, 'Use at least 10 characters for the password.')
    if (v.length > 200) throw new Refused(400, 'The password can have at most 200 characters.')
    if (/^(.)\1+$/.test(v) || /^(password|qwertyuiop|1234567890|0123456789)/i.test(v)) throw new Refused(400, 'This password is easy to guess. Choose another one.')
    return v
  }
  function freeHandle(from) {
    const base = (from.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 22) || 'maker').padEnd(3, '0')
    for (let i = 0; ; i++) { const h = i ? `${base}_${i + 1}` : base; if (!TAKEN.has(h) && !db.get('SELECT 1 FROM users WHERE username = ?', h)) return h }
  }
  function add(row) {
    const u = { id: uid(), email_ok: 0, bio: '', picture: null, password: null, settings: '{}', created_at: Date.now(), ...row }
    db.insert('users', u)
    return u
  }
  function oneTime(kind, userId, data, life) {
    const token = randomToken()
    db.run('DELETE FROM tokens WHERE kind = ? AND user_id = ?', kind, userId)
    db.insert('tokens', { id: sha(token), kind, user_id: userId, data, expires_at: Date.now() + life })
    return token
  }
  const useToken = (kind, token) => {
    const t = db.get('SELECT * FROM tokens WHERE id = ? AND kind = ?', sha(String(token ?? '')), kind)
    if (!t || t.expires_at < Date.now()) throw new Refused(400, 'This link has already been used or is too old. Ask for a new one.')
    db.run('DELETE FROM tokens WHERE id = ?', t.id)
    return t
  }
  const confirmEmail = (u) => mail.send({ to: u.email, subject: 'Confirm your email address', text: `Open this link to confirm your address for CANVIO:\n${mail.origin}/account/confirm#${oneTime('email', u.id, u.email, 2 * DAY)}\n\nIf you did not create this account, ignore this message.` })

  const session = (c) => ({ user: c.user ? mine(c.user) : null, providers: signIn.list, mail: mail.on })
  routes.add('GET', '/session', { guest: true }, session)

  routes.add('POST', '/auth/register', { guest: true }, async (c) => {
    limit.take(`register:${c.ip}`, options.signUpsPerHour ?? 10, 3600)
    const b = await c.json(), address = email(b.email), name = text(b.name, 'Name', { min: 1, max: 80 })
    const username = b.username ? handle(b.username) : freeHandle(name), pass = password(b.password)
    if (pass.toLowerCase().includes(address.split('@')[0]) && address.split('@')[0].length > 5) throw new Refused(400, 'Leave your email address out of the password.')
    const hash = await hashPassword(pass)
    if (db.get('SELECT 1 FROM users WHERE email = ?', address)) throw new Refused(409, 'There is already an account with this email address. Sign in instead.', 'email')
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) throw new Refused(409, 'This username is taken.', 'username')
    const u = add({ email: address, username, name, password: hash })
    begin(c, u.id)
    events.audit('registered', { user: u.id, ip: c.ip })
    if (mail.on) void confirmEmail(u)
    return { ...session(c), user: mine(u) }
  })

  routes.add('POST', '/auth/login', { guest: true }, async (c) => {
    const b = await c.json(), who = text(b.email, 'Email address or username', { min: 1, max: 254 }).toLowerCase()
    const key = `login:${c.ip}:${who}`
    limit.take(key, 8, 900); limit.take(`login:${c.ip}`, 60, 900); limit.take(`login:${who}`, 40, 3600)
    const u = db.get('SELECT * FROM users WHERE email = ? OR username = ?', who, who.replace(/^@/, ''))
    if (!(await checkPassword(String(b.password ?? '').slice(0, 200), u?.password))) {
      events.audit('sign-in failed', { user: u?.id, ip: c.ip })
      throw new Refused(401, 'The email address or password is not right.')
    }
    limit.clear(key)
    begin(c, u.id)
    events.audit('signed in', { user: u.id, ip: c.ip })
    return { ...session(c), user: mine(u) }
  })

  routes.add('POST', '/auth/logout', (c) => { end(c.sessionId); c.setCookie(cookie(c, '', 0)); events.audit('signed out', { user: c.user.id, ip: c.ip }); return {} })

  routes.add('POST', '/auth/forgot', { guest: true }, async (c) => {
    limit.take(`forgot:${c.ip}`, 6, 3600)
    const address = email((await c.json()).email)
    if (!mail.on) throw new Refused(409, 'Email is not set up on this server. Ask the person who runs it for a reset link.', 'no-mail')
    const u = db.get('SELECT * FROM users WHERE email = ?', address)
    if (u) void mail.send({ to: u.email, subject: 'Choose a new password', text: `Open this link within an hour to choose a new CANVIO password:\n${mail.origin}/signin/reset#${oneTime('reset', u.id, null, 3_600_000)}\n\nIf you did not ask for this, ignore this message.` })
    // The same answer either way, so nobody can find out who has an account.
    return {}
  })
  routes.add('POST', '/auth/reset', { guest: true }, async (c) => {
    limit.take(`reset:${c.ip}`, 20, 3600)
    const b = await c.json(), hash = await hashPassword(password(b.password)), t = useToken('reset', b.token)
    db.run('UPDATE users SET password = ? WHERE id = ?', hash, t.user_id)
    for (const s of db.all('SELECT id FROM sessions WHERE user_id = ?', t.user_id)) end(s.id)
    begin(c, t.user_id)
    events.audit('password reset', { user: t.user_id, ip: c.ip })
    return { ...session(c), user: mine(db.get('SELECT * FROM users WHERE id = ?', t.user_id)) }
  })
  routes.add('POST', '/auth/confirm', { guest: true }, async (c) => {
    limit.take(`confirm:${c.ip}`, 30, 3600)
    const t = useToken('email', (await c.json()).token)
    db.run('UPDATE users SET email_ok = 1 WHERE id = ? AND email = ?', t.user_id, t.data)
    return {}
  })
  routes.add('POST', '/me/confirm-email', async (c) => {
    limit.take(`confirm:${c.user.id}`, 5, 3600)
    if (!mail.on) throw new Refused(409, 'Email is not set up on this server.', 'no-mail')
    if (!(await confirmEmail(c.user))) throw new Refused(502, 'The message could not be sent. Try again later.')
    return {}
  })

  /* Other providers */

  const KEEP = 'canvio_signin'
  const back = (c, id) => `${c.origin}/api/workspace/auth/${id}/callback`
  const redirect = (c, to) => { c.res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', ...(c.cookies.length ? { 'Set-Cookie': c.cookies } : {}) }); c.res.end(); return c.done }
  routes.add('GET', '/auth/:provider/start', { guest: true }, (c) => {
    limit.take(`provider:${c.ip}`, 30, 900)
    const p = signIn.get(c.params.provider), { url, keep } = signIn.begin(p, back(c, p.id))
    // Only places inside the app, or the sign-in could be used to send people elsewhere.
    const next = /^\/(?![/\\])[^\s\\]*$/.test(c.query.get('next') ?? '') ? c.query.get('next') : '/'
    c.setCookie(cookie(c, Buffer.from(JSON.stringify({ ...keep, provider: p.id, next })).toString('base64url'), 600, '/api/workspace/auth', KEEP))
    return redirect(c, url)
  })
  routes.add('GET', '/auth/:provider/callback', { guest: true }, async (c) => {
    const p = signIn.get(c.params.provider)
    let keep
    try { keep = JSON.parse(Buffer.from(cookies(c.req)[KEEP] ?? '', 'base64url').toString()) } catch { /* Handled below. */ }
    c.setCookie(cookie(c, '', 0, '/api/workspace/auth', KEEP))
    const fail = (why) => redirect(c, `/signin?problem=${encodeURIComponent(why)}`)
    if (!keep || keep.provider !== p.id || !keep.state || keep.state !== c.query.get('state') || !c.query.get('code')) return fail(`Signing in with ${p.name} was not completed.`)
    let who
    try { who = await signIn.finish(p, back(c, p.id), c.query.get('code'), keep) } catch (e) { return fail(e instanceof Refused ? e.message : 'Signing in did not work. Try again.') }
    const known = db.get('SELECT user_id FROM identities WHERE provider = ? AND subject = ?', p.id, who.subject)?.user_id
    if (c.user) {
      if (known && known !== c.user.id) return redirect(c, `/account?problem=${encodeURIComponent(`This ${p.name} account belongs to another CANVIO account.`)}`)
      if (!known) db.insert('identities', { provider: p.id, subject: who.subject, user_id: c.user.id })
      if (who.emailOk && who.email === c.user.email.toLowerCase()) db.run('UPDATE users SET email_ok = 1 WHERE id = ?', c.user.id)
      events.audit('provider connected', { user: c.user.id, ip: c.ip, detail: { provider: p.id } })
      return redirect(c, keep.next)
    }
    let userId = known
    if (!userId) {
      if (!who.email || !who.emailOk) return fail(`${p.name} did not share a confirmed email address.`)
      const same = db.get('SELECT * FROM users WHERE email = ?', who.email)
      // An unconfirmed address proves nothing: someone else may have registered it first.
      if (same && !same.email_ok) return fail(`There is already an account with this email address. Sign in with its password, then connect ${p.name} in your account settings.`)
      userId = same?.id ?? add({ email: who.email, email_ok: 1, name: who.name || who.email.split('@')[0], username: freeHandle(who.name || who.email.split('@')[0]) }).id
      db.insert('identities', { provider: p.id, subject: who.subject, user_id: userId })
    }
    begin(c, userId)
    events.audit('signed in', { user: userId, ip: c.ip, detail: { provider: p.id } })
    return redirect(c, keep.next)
  })
  routes.add('DELETE', '/me/providers/:provider', (c) => {
    if (!c.user.password && db.all('SELECT 1 FROM identities WHERE user_id = ?', c.user.id).length < 2) throw new Refused(409, 'Set a password first, or you could not sign in again.')
    db.run('DELETE FROM identities WHERE user_id = ? AND provider = ?', c.user.id, c.params.provider)
    return mine(c.user)
  })

  /* Profile and settings */

  const reread = (c) => mine((c.user = db.get('SELECT * FROM users WHERE id = ?', c.user.id)))
  routes.add('PATCH', '/me', async (c) => {
    const b = await c.json(), next = {}
    if ('name' in b) next.name = text(b.name, 'Name', { min: 1, max: 80 })
    if ('bio' in b) next.bio = text(b.bio, 'About you', { max: 400, multiline: true })
    if ('username' in b) {
      next.username = handle(b.username)
      if (db.get('SELECT 1 FROM users WHERE username = ? AND id != ?', next.username, c.user.id)) throw new Refused(409, 'This username is taken.', 'username')
    }
    if (b.settings) next.settings = JSON.stringify({ ...JSON.parse(c.user.settings), ...('email' in b.settings ? { email: !!b.settings.email } : {}) })
    db.update('users', c.user.id, next)
    live.renamed(c.user.id)
    return reread(c)
  })
  routes.add('POST', '/me/email', async (c) => {
    limit.take(`password:${c.user.id}`, 10, 900)
    const b = await c.json(), address = email(b.email)
    if (c.user.password && !(await checkPassword(String(b.password ?? ''), c.user.password))) throw new Refused(403, 'The password is not right.')
    if (db.get('SELECT 1 FROM users WHERE email = ? AND id != ?', address, c.user.id)) throw new Refused(409, 'Another account uses this email address.', 'email')
    if (address !== c.user.email.toLowerCase()) { db.update('users', c.user.id, { email: address, email_ok: 0 }); events.audit('email changed', { user: c.user.id, ip: c.ip }) }
    const me = reread(c)
    if (mail.on && !me.emailOk) void confirmEmail(c.user)
    return me
  })
  routes.add('POST', '/me/password', async (c) => {
    limit.take(`password:${c.user.id}`, 10, 900)
    const b = await c.json()
    if (c.user.password && !(await checkPassword(String(b.current ?? ''), c.user.password))) throw new Refused(403, 'The current password is not right.')
    db.update('users', c.user.id, { password: await hashPassword(password(b.password)) })
    // Whoever else was signed in with the old password is out.
    for (const s of db.all('SELECT id FROM sessions WHERE user_id = ? AND id != ?', c.user.id, c.sessionId)) end(s.id)
    events.audit('password changed', { user: c.user.id, ip: c.ip })
    return reread(c)
  })
  const picture = async (c, table, rowId, column) => {
    if (!/^image\/(webp|png|jpeg)$/.test(c.req.headers['content-type'] ?? '')) throw new Refused(415, 'Choose a PNG, JPG or WebP picture.')
    const { hash } = await files.put(c.req, 1024 * 1024)
    if (!matches(c.req.headers['content-type'], await files.head(hash))) { sweepFiles(); throw new Refused(415, 'Choose a PNG, JPG or WebP picture.') }
    db.update(table, rowId, { [column]: hash })
    sweepFiles()
    return hash
  }
  routes.add('PUT', '/me/picture', async (c) => { await picture(c, 'users', c.user.id, 'picture'); live.renamed(c.user.id); return reread(c) })
  routes.add('DELETE', '/me/picture', (c) => { db.update('users', c.user.id, { picture: null }); sweepFiles(); live.renamed(c.user.id); return reread(c) })

  routes.add('GET', '/me/sessions', (c) => db.all('SELECT id, created_at, seen_at, agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY seen_at DESC', c.user.id, Date.now()).map((s) => ({ id: s.id.slice(0, 16), createdAt: s.created_at, seenAt: s.seen_at, agent: s.agent, current: s.id === c.sessionId })))
  routes.add('DELETE', '/me/sessions/:id', (c) => {
    const s = db.all('SELECT id FROM sessions WHERE user_id = ?', c.user.id).find((x) => x.id.startsWith(c.params.id) && c.params.id.length === 16)
    if (!s) throw missing('This session')
    end(s.id)
    events.audit('session ended', { user: c.user.id, ip: c.ip })
    return {}
  })
  routes.add('POST', '/me/delete', async (c) => {
    limit.take(`password:${c.user.id}`, 10, 900)
    const b = await c.json()
    if (c.user.password ? !(await checkPassword(String(b.password ?? ''), c.user.password)) : b.username !== c.user.username) throw new Refused(403, c.user.password ? 'The password is not right.' : 'Type your username to confirm.')
    const own = db.all("SELECT t.id, t.name, (SELECT COUNT(*) FROM team_members WHERE team_id = t.id) AS n FROM teams t JOIN team_members m ON m.team_id = t.id WHERE m.user_id = ? AND m.role = 'owner'", c.user.id)
    const busy = own.find((t) => t.n > 1)
    if (busy) throw new Refused(409, `You own "${busy.name}". Hand it to someone else or delete it first.`)
    const projects = db.all('SELECT id FROM projects WHERE owner_id = ? AND (team_id IS NULL OR team_id IN (SELECT team_id FROM team_members WHERE user_id = ? AND role = ?))', c.user.id, c.user.id, 'owner')
    for (const p of projects) live.closeProject(p.id)
    db.tx(() => {
      for (const p of projects) db.run('DELETE FROM projects WHERE id = ?', p.id)
      for (const t of own) db.run('DELETE FROM teams WHERE id = ?', t.id)
      for (const p of db.all('SELECT id, team_id FROM projects WHERE owner_id = ?', c.user.id)) db.run("UPDATE projects SET owner_id = (SELECT user_id FROM team_members WHERE team_id = ? AND role = 'owner') WHERE id = ?", p.team_id, p.id)
      db.run('DELETE FROM users WHERE id = ?', c.user.id)
    })
    live.closeSession(c.sessionId); live.closeUser(c.user.id)
    sweepFiles()
    c.setCookie(cookie(c, '', 0))
    events.audit('account deleted', { user: c.user.id, ip: c.ip })
    return {}
  })

  /** Finds one person by their exact username, or by an email address they have confirmed. Nothing is listed. */
  routes.add('GET', '/people', (c) => {
    limit.take(`people:${c.user.id}`, 60, 60)
    const q = text(c.query.get('q') ?? '', 'Name', { max: 254 }).toLowerCase().replace(/^@/, '')
    const u = db.get('SELECT id FROM users WHERE username = ? OR (email = ? AND email_ok = 1)', q, q)
    return { person: u ? publicUser(u.id) : null }
  })
  routes.add('GET', '/pictures/:hash', { guest: true }, (c) => {
    // The name is the picture's own fingerprint, so only someone who was given it can ask.
    if (!db.get('SELECT 1 FROM users WHERE picture = ?1 UNION SELECT 1 FROM teams WHERE logo = ?1', c.params.hash) || !files.has(c.params.hash)) throw missing('This picture')
    return c.file(c.params.hash, 'image/webp', 'public, max-age=31536000, immutable')
  })

  /** For whoever runs the server, when email is not set up. */
  const resetLink = (who) => { const u = db.get('SELECT id FROM users WHERE email = ? OR username = ?', who, who); return u ? `/signin/reset#${oneTime('reset', u.id, null, DAY)}` : null }

  /** Only somebody at the server itself can make an administrator. There is no page or address for it. */
  const setAdmin = (who, on) => { const u = db.get('SELECT id, name FROM users WHERE email = ? OR username = ?', who, who); if (!u) return null; db.run('UPDATE users SET admin = ? WHERE id = ?', on ? 1 : 0, u.id); events.audit(on ? 'administrator added' : 'administrator removed', { user: u.id }); return u.name }

  return { whoIs, publicUser, picture, resetLink, setAdmin, handle, HANDLE }
}
