import { createHash } from 'node:crypto'
import { PlatformError, short } from '../net.mjs'

const API = 'https://api.x.com/2', SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'], PART = 4 * 1024 * 1024
function fail({ status, data }) {
  if (status < 400) return null
  const o = { code: data.type?.split('/').at(-1) ?? data.error ?? status }, says = short(data.detail ?? data.errors?.[0]?.message ?? data.error_description ?? data.title ?? '')
  if (status === 401 || data.error === 'invalid_grant' || data.error === 'invalid_request' && /token/i.test(says)) return new PlatformError('auth', 'The connection to X has ended. Connect the account again.', o)
  if (status === 402) return new PlatformError('refused', 'The developer account behind this app has no credit left at X.', o)
  if (status === 429) return new PlatformError('limit', 'X asks to wait before sending more.', o)
  if (status >= 500) return null
  return new PlatformError('refused', /duplicate/i.test(says) ? 'X already has a post with exactly this text. Change it a little.' : `X did not accept this: ${says || status}`, o)
}
const auth = (keys) => ({ Authorization: `Bearer ${keys.access}` }), basic = (app) => ({ Authorization: `Basic ${Buffer.from(`${encodeURIComponent(app.id)}:${encodeURIComponent(app.secret)}`).toString('base64')}` })
const keysFrom = (d) => ({ keys: { access: d.access_token, refresh: d.refresh_token }, accessUntil: Date.now() + (d.expires_in ?? 7200) * 1000, refreshUntil: null, scopes: String(d.scope ?? '').split(' ').filter(Boolean) })

export const xLogin = {
  id: 'x', name: 'X', settings: ['CANVIO_X_CLIENT_ID', 'CANVIO_X_CLIENT_SECRET'], fail, scopes: SCOPES,
  authorize: ({ app, redirect, state, verifier }) => `https://x.com/i/oauth2/authorize?${new URLSearchParams({ response_type: 'code', client_id: app.id, redirect_uri: redirect, scope: SCOPES.join(' '), state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })}`,
  async connect({ call, app, redirect, code, verifier }) {
    const t = keysFrom((await call(`${API}/oauth2/token`, { method: 'POST', headers: basic(app), form: { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier } })).data)
    const u = (await call(`${API}/users/me`, { headers: auth(t.keys) })).data.data
    return [{ platform: 'x', kind: 'account', remoteId: u.id, name: u.name, handle: u.username, url: `https://x.com/${u.username}`, ...t, data: { login: u.id } }]
  },
  refresh: async ({ call, app, keys }) => { const t = keysFrom((await call(`${API}/oauth2/token`, { method: 'POST', headers: basic(app), form: { grant_type: 'refresh_token', refresh_token: keys.refresh } })).data); t.keys.refresh ??= keys.refresh; return t },
  async revoke({ call, app, keys }) { await call(`${API}/oauth2/revoke`, { method: 'POST', headers: basic(app), form: { token: keys.refresh ?? keys.access, token_type_hint: keys.refresh ? 'refresh_token' : 'access_token' } }) },
  // Every question costs money here, so the account is only looked at when something is sent.
  check: null,
}

export const x = {
  id: 'x', connector: xLogin, paidReads: true,
  async advance({ call, keys, account, media, words, step, save, blob, tooLong, targetId }) {
    const h = auth(keys), ids = step.ids ?? []
    if (step.wait) {
      tooLong(step, 60)
      const i = (await call(`${API}/media/upload`, { headers: h, query: { command: 'STATUS', media_id: step.wait } })).data.data?.processing_info
      if (i?.state === 'failed') throw new PlatformError('refused', `X could not process this file: ${short(i.error?.message ?? 'no reason given')}`)
      if (i && i.state !== 'succeeded') return { after: Math.max(5, i.check_after_secs ?? 10), step }
      ids.push(step.wait)
    }
    for (const m of media.slice(ids.length)) {
      const film = m.mime.startsWith('video/'), file = await blob(m)
      const id = (await call(`${API}/media/upload/initialize`, { method: 'POST', headers: h, json: { media_type: m.mime, total_bytes: m.size, media_category: film ? 'tweet_video' : m.mime === 'image/gif' ? 'tweet_gif' : 'tweet_image' } })).data.data.id
      for (let i = 0; i * PART < m.size; i++) { const f = new FormData(); f.append('segment_index', String(i)); f.append('media', file.slice(i * PART, Math.min(m.size, (i + 1) * PART), m.mime), 'part'); await call(`${API}/media/upload/${id}/append`, { method: 'POST', headers: h, body: f, ms: 300_000 }) }
      const d = (await call(`${API}/media/upload/${id}/finalize`, { method: 'POST', headers: h })).data.data
      if (d?.processing_info && d.processing_info.state !== 'succeeded') return { after: Math.max(3, d.processing_info.check_after_secs ?? 5), step: { ids, wait: id, since: Date.now() } }
      ids.push(id)
      await save({ ids })
    }
    await save({ ids, at: 'sent' })
    const r = (await call(`${API}/tweets`, { method: 'POST', headers: { ...h, 'Idempotency-Key': targetId }, final: true, json: { ...(words ? { text: words } : {}), ...(ids.length ? { media: { media_ids: ids } } : {}) } })).data.data
    return { done: true, remoteId: r.id, url: `https://x.com/${account.handle}/status/${r.id}` }
  },
  async numbers({ call, keys, target }) {
    const m = (await call(`${API}/tweets/${target.remoteId}`, { headers: auth(keys), query: { 'tweet.fields': 'public_metrics' } })).data.data?.public_metrics
    return m ? { impressions: m.impression_count ?? null, likes: m.like_count ?? null, comments: m.reply_count ?? null, shares: (m.retweet_count ?? 0) + (m.quote_count ?? 0), saves: m.bookmark_count ?? null } : { gone: true }
  },
  async accountNumbers({ call, keys }) { return { followers: (await call(`${API}/users/me`, { headers: auth(keys), query: { 'user.fields': 'public_metrics' } })).data.data?.public_metrics?.followers_count ?? null } },
}
