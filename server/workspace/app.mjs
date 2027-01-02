import { mkdirSync } from 'node:fs'
import { library } from '../library/index.mjs'
import { logger } from '../log.mjs'
import { social as socialPosts } from '../social/index.mjs'
import { access as accessRules } from './access.mjs'
import { accounts } from './accounts.mjs'
import { ai } from './ai.mjs'
import { comments } from './comments.mjs'
import { sheetRoutes } from './sheets.mjs'
import { email } from '../email/index.mjs'
import { reviews } from './review.mjs'
import { market } from '../market/index.mjs'
import { play } from '../play/index.mjs'
import { printShop } from '../print/index.mjs'
import { openDatabase } from './db.mjs'
import { events as eventLog } from './events.mjs'
import { diskFiles } from './files.mjs'
import { Refused, limiter, readJson, router, send, text } from './http.mjs'
import { live as liveRooms } from './live.mjs'
import { mailer } from './mail.mjs'
import { projects as projectRoutes } from './projects.mjs'
import { providers } from './providers.mjs'
import { serverSecret, signer } from './secrets.mjs'
import { teams } from './teams.mjs'
import { upkeep } from './upkeep.mjs'
import { uploads } from './uploads.mjs'

export const BASE = '/api/workspace'
/** Published pages have short addresses of their own, outside of the app. */
export const isPage = (url) => /^\/p\/[^/?]/.test(url ?? '')

/**
 * A browser only reads an answer once it has sent its file. So the rest of a refused upload is taken
 * in and thrown away, up to a size and time that cannot be used to keep the server busy.
 */
const letIn = (req) => new Promise((ok) => {
  if (req.complete || req.destroyed) return ok()
  let n = 0
  const done = () => { clearTimeout(t); req.off('data', count).off('end', done).off('close', done); ok() }, count = (d) => { if ((n += d.length) > 32 * 1024 * 1024) done() }
  const t = setTimeout(done, 5000)
  req.on('data', count).on('end', done).on('close', done)
  req.resume()
})

/**
 * Accounts, teams, sharing and live editing behind one address. `dir` holds everything it keeps: the
 * database, the shared files and the signing secret.
 */
export function createWorkspace({ dir, env = {}, options = {}, log = logger({ level: 'warn' }), address = '' }) {
  mkdirSync(dir, { recursive: true })
  const db = openDatabase(dir), files = diskFiles(dir), secret = serverSecret(dir, env.CANVIO_SECRET), sign = signer(secret)
  const routes = router(), limit = limiter(), access = accessRules(db, sign), signIn = providers(env)
  const publicOrigin = env.CANVIO_PUBLIC_URL ? new URL(env.CANVIO_PUBLIC_URL).origin : '', behindProxy = env.CANVIO_TRUST_PROXY === '1'
  const mail = mailer({ url: env.CANVIO_MAIL_URL, token: env.CANVIO_MAIL_TOKEN, origin: publicOrigin || address || 'http://localhost:4300' })
  const o = { largestFile: 500 * 1024 ** 2, quota: (Number(env.CANVIO_QUOTA_GB) || 5) * 1024 ** 3, signUpsPerHour: Number(env.CANVIO_SIGNUPS_PER_HOUR) || 10, ...options }

  let hooks
  const live = liveRooms({ db, access, onEdited: (...a) => hooks?.edited(...a), onIdle: (...a) => hooks?.idle(...a), log: (e) => log.error('live connection failed', { error: e }) })
  const ref = {}
  const events = eventLog(db, live, mail, (id) => ref.people.publicUser(id))

  /** Removes bytes nothing points to any more. Runs a little later, and once for many deletions. */
  let sweeping
  const mark = () => db.all('SELECT picture AS h FROM users WHERE picture IS NOT NULL UNION SELECT logo FROM teams WHERE logo IS NOT NULL UNION SELECT thumbnail FROM projects WHERE thumbnail IS NOT NULL UNION SELECT hash FROM assets UNION SELECT thumb FROM assets WHERE thumb IS NOT NULL UNION SELECT hash FROM library_items WHERE hash IS NOT NULL UNION SELECT thumb FROM library_items WHERE thumb IS NOT NULL UNION SELECT hash FROM play_files UNION SELECT hash FROM play_uploads UNION SELECT hash FROM market_files UNION SELECT cover FROM market_creators WHERE cover IS NOT NULL')
  const sweepFiles = () => {
    clearTimeout(sweeping)
    sweeping = setTimeout(() => void files.sweep(new Set(mark().map((r) => r.h))).catch((e) => log.warn('clearing files failed', { error: e })), o.sweepAfter ?? 60_000)
    sweeping.unref()
  }

  /** How many bytes a person, or a team, may still store. */
  /** Published pages, and the files people sent with their answers, take room too. */
  const pagesOf = (userId, teamId) => { const on = `JOIN plays y ON y.id = f.play_id JOIN projects p ON p.id = y.project_id WHERE ${teamId ? 'p.team_id = ?1' : 'p.owner_id = ?1 AND p.team_id IS NULL'}`; return db.get(`SELECT COALESCE((SELECT SUM(f.size) FROM play_files f ${on}), 0) + COALESCE((SELECT SUM(f.size) FROM play_uploads f ${on}), 0) AS n`, teamId ?? userId).n }
  /** What somebody offers in the marketplace is kept apart from their projects, so it counts as theirs. */
  const offers = (userId, teamId) => (teamId ? 0 : db.get('SELECT COALESCE(SUM(f.size), 0) AS n FROM market_files f JOIN market_items i ON i.id = f.item_id WHERE i.creator_id = ?', userId).n)
  const room = (userId, teamId) => o.quota - pagesOf(userId, teamId) - offers(userId, teamId) - db.get(teamId ? 'SELECT COALESCE(SUM(size), 0) AS n FROM assets WHERE team_id = ?' : 'SELECT COALESCE(SUM(size), 0) AS n FROM assets WHERE owner_id = ? AND team_id IS NULL', teamId ?? userId).n
  const shared = { db, routes, access, events, live, files, sign, mail, limit, signIn, sweepFiles, options: o, room, log, env }
  shared.finishUpload = uploads(shared)
  ai(shared)
  library(shared)
  const people = (ref.people = accounts(shared))
  live.setPublicUser(people.publicUser)
  const projects = projectRoutes({ ...shared, people })
  hooks = projects.hooks
  teams({ ...shared, people, projects })
  comments({ ...shared, people })
  sheetRoutes({ ...shared, people })
  const social = socialPosts({ ...shared, people, projects, secret, publicOrigin })
  reviews({ ...shared, people, projects })
  email({ ...shared, people, projects, secret })
  printShop({ ...shared, secret })
  const pages = play({ ...shared, people, secret, publicOrigin })
  market({ ...shared, people, secret })

  /** For whoever watches over the server. It says that things work and nothing about what is in them. */
  routes.add('GET', '/health', { guest: true }, () => { db.get('SELECT 1'); return { ok: true, uptime: Math.round(process.uptime()) } })
  /** Errors in the browser. The page's address is cut down to its kind, since addresses can hold keys. */
  routes.add('POST', '/problems', { guest: true }, async (c) => {
    limit.take(`problem:${c.ip}`, 20, 300)
    const b = await c.json(), kind = String(b.kind).slice(0, 20)
    log[kind === 'slow' ? 'warn' : 'error'](`browser: ${/^[a-z -]+$/.test(kind) ? kind : 'error'}`, { message: text(String(b.message ?? ''), 'Message', { max: 5000, multiline: true }).slice(0, 500), stack: String(b.stack ?? '').slice(0, 1500), place: String(b.place ?? '').split('/')[1]?.slice(0, 30) ?? '', browser: String(c.req.headers['user-agent'] ?? '').slice(0, 160) })
    return {}
  })

  const tidy = upkeep(shared), tend = () => void tidy().then(sweepFiles).catch((e) => log.error('upkeep failed', { error: e }))
  const soon = setTimeout(tend, o.upkeepAfter ?? 60_000), daily = setInterval(tend, 86_400_000)
  soon.unref(); daily.unref()

  const secureOf = (req) => !!req.socket.encrypted || (behindProxy && String(req.headers['x-forwarded-proto'] ?? '').split(',')[0] === 'https') || publicOrigin.startsWith('https://')
  const originOf = (req) => publicOrigin || `${secureOf(req) ? 'https' : 'http'}://${req.headers.host}`
  const ipOf = (req) => (behindProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || req.socket.remoteAddress || ''
  /** A page on another site can make a browser send requests, but it cannot fake where they come from. */
  const sameSite = (req) => { const from = req.headers.origin; if (!from) return true; try { return new URL(from).host === req.headers.host || from === publicOrigin } catch { return false } }

  async function handle(req, res) {
    let url
    try { url = new URL(req.url, 'http://x') } catch { return void send(res, 400, { error: 'The request could not be read.', code: '' }) }
    const path = url.pathname.slice(BASE.length) || '/', began = Date.now()
    let route = 'unknown'
    const c = {
      req, res, query: url.searchParams, ip: ipOf(req), secure: secureOf(req), origin: originOf(req), link: req.headers['x-canvio-link'] || url.searchParams.get('link') || null, cookies: [], user: null, sessionId: null,
      done: Symbol('done'), setCookie: (v) => c.cookies.push(v), json: (max) => readJson(req, max),
      file(hash, mime, cache) {
        const safe = /^(image|video|audio|font)\/[\w.+-]+$|^application\/(pdf|json|vnd\.[\w.+-]+)$/.test(mime) ? mime : 'application/octet-stream'
        // Files come from other people, so a browser that opens one directly must not run anything in it.
        res.writeHead(200, { 'Content-Type': safe, 'Content-Length': files.size(hash), 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'Content-Disposition': safe.startsWith('image/') && safe !== 'image/svg+xml' ? 'inline' : 'attachment', 'Cross-Origin-Resource-Policy': 'same-origin' })
        files.read(hash).on('error', () => res.destroy()).pipe(res)
        return c.done
      },
    }
    try {
      const r = routes.find(req.method, path)
      if (!r) throw new Refused(404, 'There is nothing here.')
      route = `${r.method} ${r.path}`
      if (!['GET', 'HEAD'].includes(req.method) && !r.options.signed && (req.headers['x-canvio'] !== '1' || !sameSite(req))) throw new Refused(403, 'This request did not come from CANVIO.')
      const who = people.whoIs(req)
      if (who) Object.assign(c, who)
      limit.take(`all:${who?.user.id ?? c.ip}`, o.perMinute ?? 1200, 60)
      if (!r.options.guest && !who) throw new Refused(401, 'Sign in to continue.', 'sign-in')
      c.params = r.params
      const out = await r.handler(c)
      const ms = Date.now() - began
      if (ms > 2000 && !/^PUT|\/ai\//.test(route)) log.warn('slow request', { route, ms })
      if (out !== c.done) send(res, 200, out, c.cookies.length ? { 'Set-Cookie': c.cookies } : {})
    } catch (e) {
      const known = e instanceof Refused
      // A visitor who leaves halfway through is not an error of ours.
      if (!known && (req.destroyed && !req.complete || e?.code === 'ECONNRESET')) return void res.destroy()
      if (!known) log.error('request failed', { route, error: e })
      else if ([401, 429, 413, 415, 422].includes(e.status) && (c.user || e.status !== 401)) log.info('request refused', { route, status: e.status, code: e.code })
      if (known && e.status === 403 && c.user) events.audit('refused', { user: c.user.id, ip: c.ip, detail: { route } })
      if (res.headersSent) return void res.destroy()
      await letIn(req)
      send(res, known ? e.status : 500, { error: known ? e.message : 'Something went wrong on the server.', code: known ? e.code : 'server' }, { ...(e.retry ? { 'Retry-After': String(e.retry) } : {}), ...(!req.complete ? { Connection: 'close' } : {}) })
      // Lets the answer out before the rest of a refused upload is thrown away.
      if (!req.complete) req.resume()
    }
  }

  /** A published page, or a part of one. */
  async function visit(req, res) {
    try { limit.take(`page:${ipOf(req)}`, 3000, 60); await pages.serve(req, res) } catch (e) {
      const known = e instanceof Refused
      if (!known) log.error('published page failed', { error: e })
      if (res.headersSent) return void res.destroy()
      send(res, known ? e.status : 500, { error: known ? e.message : 'Something went wrong on the server.' })
    }
  }

  function upgrade(req, socket, head) {
    // Without this, a connection that breaks at the wrong moment would take the whole server down.
    socket.on('error', () => socket.destroy())
    let url
    try { url = new URL(req.url, 'http://x') } catch { socket.destroy(); return true }
    if (url.pathname !== `${BASE}/live`) return false
    if (!req.headers.origin || !sameSite(req)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return true }
    try { limit.take(`live:${ipOf(req)}`, 240, 60) } catch { socket.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return true }
    live.accept(req, socket, head, { who: people.whoIs(req), projectId: url.searchParams.get('project'), token: url.searchParams.get('link') })
    return true
  }

  return { handle, visit, upgrade, resetLink: people.resetLink, setAdmin: people.setAdmin, db, live, routes, files, tidy, usedFiles: () => new Set(mark().map((r) => r.h)), social: social.engine, close() { social.close(); clearTimeout(sweeping); clearTimeout(soon); clearInterval(daily); live.close(); limit.close(); db.close() } }
}
