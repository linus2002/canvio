/**
 * Why something did not work at a platform, in a form the queue can act on.
 *   auth       the connection has to be renewed by a person
 *   limit      asked too often; `after` says how many seconds to wait
 *   temporary  worth another try
 *   refused    the platform will not take this, however often it is sent
 *   unsure     the request may have arrived, so sending it again could post twice
 */
export class PlatformError extends Error {
  constructor(kind, message, { after = 0, code = '' } = {}) { super(message); this.kind = kind; this.after = after; this.code = String(code) }
}
export const short = (v, n = 300) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s }

/** With these the request never left, so trying again is safe. */
const NEVER_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'])

const wait = (r) => { const v = r.headers.get('retry-after') ?? '', n = Number(v); if (v && Number.isFinite(n)) return Math.min(86_400, Math.max(1, n)); const d = Date.parse(v); return Number.isFinite(d) ? Math.min(86_400, Math.max(1, Math.round((d - Date.now()) / 1000))) : 0 }

/**
 * The only way out to the platforms. `testHost` sends everything, logins too, to a stand-in for tests, which the
 * settings check refuses on a real server.
 */
export function net({ ask = fetch, testHost = '', log, timeout = 30_000 }) {
  const place = (url) => { const u = new URL(url); return testHost ? `${testHost.replace(/\/+$/, '')}/${u.host}${u.pathname}${u.search}` : u.href }
  /** An upload address comes from the platform's own answer. It still may only lead to the open web. */
  const outside = (url) => { let u; try { u = new URL(url) } catch { /* below */ } if (u?.protocol !== 'https:' || u.username || !/\.[a-z]{2,}$/i.test(u.hostname)) throw new PlatformError('temporary', 'The platform answered with an address that cannot be used.'); return u.href }

  /**
   * `final` marks the request that makes a post public. If its answer gets lost, nobody can say whether
   * the post is there, so it is not simply sent again.
   */
  async function call(name, url, { method = 'GET', query, headers = {}, form, json, body, fail, final = false, ms = timeout, bare = false } = {}) {
    const u = new URL(outside(url))
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) u.searchParams.set(k, String(v))
    const send = form ? new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])) : json !== undefined ? JSON.stringify(json) : body
    const lost = (why) => { log.warn('social request failed', { platform: name, host: u.host, method, why }); return final && !NEVER_SENT.has(why) ? new PlatformError('unsure', `${name} did not answer in time, so it is not certain whether the post went out. Look at the account before you try again.`) : new PlatformError('temporary', `${name} cannot be reached right now.`) }
    let r, raw
    try {
      r = await ask(place(u.href), { method, body: send, redirect: 'manual', signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json', 'User-Agent': 'design-editor/1.0', ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers } })
      raw = await r.text()
    } catch (e) { throw lost(e?.cause?.code ?? e?.name) }
    let data = null
    try { data = raw ? JSON.parse(raw) : null } catch { /* Some answers are plain text. */ }
    const out = { status: r.status, ok: r.ok, headers: r.headers, data: data ?? {}, raw }
    if (bare) return out
    // The platform's own reading of its errors comes first; some send them with status 200.
    const known = fail?.(out)
    if (known) { log.warn('social request refused', { platform: name, host: u.host, status: r.status, code: known.code }); if (known.kind === 'limit') known.after ||= wait(r) || 900; throw known }
    if (r.ok) return out
    log.warn('social request refused', { platform: name, host: u.host, status: r.status })
    if (r.status === 429) throw new PlatformError('limit', `${name} asks to wait before sending more.`, { after: wait(r) || 900 })
    if (r.status >= 500) throw final ? lost(r.status) : new PlatformError('temporary', `${name} has a problem at the moment.`)
    if (r.status === 401) throw new PlatformError('auth', `The connection to ${name} has ended. Connect the account again.`)
    if (r.status === 403) throw new PlatformError('refused', `${name} did not allow this. The app or the account may miss a permission.`)
    throw new PlatformError('refused', `${name} did not accept this (${r.status}).`)
  }
  return { call, outside, place }
}
