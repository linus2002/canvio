import { createHash } from 'node:crypto'
import { PlatformError, short } from '../net.mjs'

const API = 'https://open.tiktokapis.com/v2', MB = 1024 * 1024
const SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.publish', 'video.list']
const SAYS = {
  unaudited_client_can_only_post_to_private_accounts: 'TikTok has not reviewed this app yet. Until then it only takes posts for private accounts, set to "Only me".',
  url_ownership_unverified: 'The address of this server is not confirmed in the TikTok developer settings, so TikTok does not fetch pictures from it.',
  privacy_level_option_mismatch: 'This account does not allow the chosen audience any more. Choose who can see the post again.',
  spam_risk_user_banned_from_posting: 'TikTok does not let this account post at the moment.', reached_active_user_cap: 'This app has reached the number of people TikTok lets post in one day.',
}
function fail({ data }) {
  const code = data?.error?.code ?? (typeof data?.error === 'string' ? data.error : null)
  if (!code || code === 'ok') return null
  const o = { code }
  if (['access_token_invalid', 'scope_not_authorized', 'invalid_grant', 'token_not_authorized_for_specified_scope'].includes(code)) return new PlatformError('auth', 'The connection to TikTok has ended. Connect the account again.', o)
  if (code === 'rate_limit_exceeded') return new PlatformError('limit', 'TikTok asks to wait before sending more.', { ...o, after: 60 })
  if (code === 'spam_risk_too_many_posts') return new PlatformError('limit', 'This account has reached the number of posts TikTok allows in one day.', { ...o, after: 6 * 3600 })
  if (code === 'internal_error') return new PlatformError('temporary', 'TikTok has a problem at the moment.', o)
  return new PlatformError('refused', SAYS[code] ?? `TikTok did not accept this: ${short(data.error?.message || data.error_description || code)}`, o)
}
const auth = (keys) => ({ Authorization: `Bearer ${keys.access}`, 'Content-Type': 'application/json; charset=UTF-8' })
const keysFrom = (d) => ({ keys: { access: d.access_token, refresh: d.refresh_token }, accessUntil: Date.now() + (d.expires_in ?? 86_400) * 1000, refreshUntil: d.refresh_expires_in ? Date.now() + d.refresh_expires_in * 1000 : null, scopes: String(d.scope ?? '').split(',').filter(Boolean) })
const local = (redirect) => new URL(redirect).protocol === 'http:'

export const tiktokLogin = {
  id: 'tiktok', name: 'TikTok', settings: ['CANVIO_TIKTOK_CLIENT_KEY', 'CANVIO_TIKTOK_CLIENT_SECRET'], fail, scopes: SCOPES,
  // Only apps of the kind "desktop" may return to this computer. They have to send a check code, which TikTok wants in hex.
  authorize: ({ app, redirect, state, verifier }) => `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: app.id, scope: SCOPES.join(','), response_type: 'code', redirect_uri: redirect, state, ...(local(redirect) ? { code_challenge: createHash('sha256').update(verifier).digest('hex'), code_challenge_method: 'S256' } : {}) })}`,
  async connect({ call, app, redirect, code, verifier }) {
    const t = keysFrom((await call(`${API}/oauth/token/`, { method: 'POST', form: { client_key: app.id, client_secret: app.secret, code, grant_type: 'authorization_code', redirect_uri: redirect, code_verifier: local(redirect) ? verifier : undefined } })).data)
    const fields = ['open_id', 'display_name', ...(t.scopes.includes('user.info.profile') ? ['username', 'profile_deep_link'] : [])]
    const u = (await call(`${API}/user/info/`, { headers: auth(t.keys), query: { fields: fields.join(',') } })).data.data.user
    return [{ platform: 'tiktok', kind: 'creator', remoteId: u.open_id, name: u.display_name, handle: u.username ?? '', url: u.username ? `https://www.tiktok.com/@${u.username}` : '', ...t, data: { login: u.open_id }, blocked: t.scopes.includes('video.publish') ? '' : 'Posting was not allowed during the login.' }]
  },
  refresh: async ({ call, app, keys }) => keysFrom((await call(`${API}/oauth/token/`, { method: 'POST', form: { client_key: app.id, client_secret: app.secret, grant_type: 'refresh_token', refresh_token: keys.refresh } })).data),
  async revoke({ call, app, keys }) { await call(`${API}/oauth/revoke/`, { method: 'POST', form: { client_key: app.id, client_secret: app.secret, token: keys.access } }) },
  async check({ call, keys }) { await call(`${API}/user/info/`, { headers: auth(keys), query: { fields: 'open_id' } }) },
}

const creator = async ({ call, keys }) => (await call(`${API}/post/publish/creator_info/query/`, { method: 'POST', headers: auth(keys), json: {} })).data.data
const statusOf = async ({ call, keys }, id) => (await call(`${API}/post/publish/status/fetch/`, { method: 'POST', headers: auth(keys), json: { publish_id: id } })).data.data
const linkOf = (account, id) => (account.handle ? `https://www.tiktok.com/@${account.handle}/video/${id}` : null)
/** Files up to 64 MB go in one piece. Larger ones in parts of 32 MB, where the last part also takes the rest. */
const pieces = (size) => (size <= 64 * MB ? { chunk: size, count: 1 } : { chunk: 32 * MB, count: Math.floor(size / (32 * MB)) })

export const tiktok = {
  id: 'tiktok', connector: tiktokLogin,
  /** What this account allows right now. TikTok wants people to see this before every post. */
  async choices(ctx) {
    const c = await creator(ctx)
    return { nickname: c.creator_nickname, username: c.creator_username, privacy: c.privacy_level_options ?? [], commentsOff: !!c.comment_disabled, duetOff: !!c.duet_disabled, stitchOff: !!c.stitch_disabled, longest: c.max_video_post_duration_sec ?? null }
  },
  async advance(ctx) {
    const { call, keys, account, media, words, format, options: o, step, save, blob, publicUrl, tooLong } = ctx
    const again = (s) => { if ((s.starts ?? 0) >= 2) throw new PlatformError('refused', 'The upload to TikTok was broken off several times.'); return { after: 30, step: { starts: (s.starts ?? 0) + 1 } } }
    if (step.at === 'wait') {
      tooLong(step, 180)
      const s = await statusOf(ctx, step.id), id = s.publicaly_available_post_id?.[0]
      if (s.status === 'FAILED') throw new PlatformError('refused', SAYS[s.fail_reason] ?? `TikTok could not publish this: ${short(String(s.fail_reason ?? 'no reason given').replaceAll('_', ' '))}.`, { code: s.fail_reason })
      if (s.status !== 'PUBLISH_COMPLETE') return { after: 20, step }
      return { done: true, remoteId: id ? String(id) : `publish:${step.id}`, url: id ? linkOf(account, id) : null, note: id ? '' : o.privacy === 'SELF_ONLY' ? 'The post is private, so there is no public link.' : 'TikTok has published it. The link follows once its check is over.' }
    }
    if (step.at === 'send') {
      const [m] = media, { chunk, count } = pieces(m.size), file = await blob(m)
      for (let i = step.sent; i < count; i++) {
        const from = i * chunk, to = i === count - 1 ? m.size : from + chunk
        const r = await call(step.to, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${from}-${to - 1}/${m.size}` }, body: file.slice(from, to, 'video/mp4'), ms: 900_000, bare: true })
        if (r.status >= 500) throw new PlatformError('temporary', 'TikTok has a problem at the moment.')
        // The address for the upload has run out. If nothing was published yet, it starts over.
        if (r.status >= 400) { const s = await statusOf(ctx, step.id); if (s.status === 'PROCESSING_UPLOAD' || s.status === 'FAILED') return again(step); break }
        await save({ ...step, sent: i + 1 })
      }
      return { after: 15, step: { at: 'wait', id: step.id, since: Date.now() } }
    }
    const c = await creator(ctx)
    if (!c.privacy_level_options?.includes(o.privacy)) throw new PlatformError('refused', SAYS.privacy_level_option_mismatch)
    const info = { privacy_level: o.privacy, disable_comment: c.comment_disabled || !o.allowComments, brand_content_toggle: !!(o.commercial && o.branded), brand_organic_toggle: !!(o.commercial && o.ownBrand) }
    if (format === 'photo') {
      await save({ at: 'sent' })
      const r = (await call(`${API}/post/publish/content/init/`, { method: 'POST', headers: auth(keys), final: true, json: { media_type: 'PHOTO', post_mode: 'DIRECT_POST', post_info: { ...info, title: o.title ?? '', description: words }, source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: media.map(publicUrl) } } })).data.data
      return { after: 15, step: { at: 'wait', id: r.publish_id, since: Date.now() } }
    }
    const [m] = media, { chunk, count } = pieces(m.size)
    const r = (await call(`${API}/post/publish/video/init/`, { method: 'POST', headers: auth(keys), json: { post_info: { ...info, title: words, disable_duet: c.duet_disabled || !o.allowDuet, disable_stitch: c.stitch_disabled || !o.allowStitch, is_aigc: !!o.madeByAi }, source_info: { source: 'FILE_UPLOAD', video_size: m.size, chunk_size: chunk, total_chunk_count: count } } })).data.data
    return { after: 0, step: { at: 'send', id: r.publish_id, to: r.upload_url, sent: 0, starts: step.starts } }
  },
  async numbers(ctx) {
    const { call, keys, account, target } = ctx
    let id = target.remoteId, found = {}
    if (id.startsWith('publish:')) {
      id = (await statusOf(ctx, id.slice(8))).publicaly_available_post_id?.[0]
      if (!id) return { none: 'TikTok gives numbers once the post is public.' }
      found = { remoteId: String(id), url: linkOf(account, id) }
    }
    const v = (await call(`${API}/video/query/`, { method: 'POST', headers: auth(keys), query: { fields: 'id,share_url,view_count,like_count,comment_count,share_count' }, json: { filters: { video_ids: [String(id)] } } })).data.data?.videos?.[0]
    return v ? { ...found, views: v.view_count ?? null, likes: v.like_count ?? null, comments: v.comment_count ?? null, shares: v.share_count ?? null } : { ...found, gone: true }
  },
  async accountNumbers({ call, keys, account }) { return account.scopes.includes('user.info.stats') ? { followers: (await call(`${API}/user/info/`, { headers: auth(keys), query: { fields: 'follower_count' } })).data.data.user.follower_count ?? null } : { followers: null } },
}
