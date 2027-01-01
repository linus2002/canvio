import { PlatformError, short } from '../net.mjs'

const API = 'https://www.googleapis.com/youtube/v3', UPLOAD = 'https://www.googleapis.com/upload/youtube/v3', PART = 8 * 1024 * 1024
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']
function fail({ status, data }) {
  if (status < 400) return null
  const e = data.error, reason = e?.errors?.[0]?.reason ?? (typeof e === 'string' ? e : ''), o = { code: reason || status }
  if (status === 401 || reason === 'invalid_grant' || reason === 'authError') return new PlatformError('auth', 'The connection to YouTube has ended. Connect the channel again.', o)
  if (['quotaExceeded', 'dailyLimitExceeded', 'uploadLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(reason) || status === 429) return new PlatformError('limit', 'The number of videos or requests YouTube allows for today is used up.', { ...o, after: /rate/i.test(reason) ? 60 : 3 * 3600 })
  if (status >= 500) return null
  return new PlatformError('refused', `YouTube did not accept this: ${short(String(e?.message ?? data.error_description ?? status).replace(/<[^>]+>/g, ''))}`, o)
}
const auth = (keys) => ({ Authorization: `Bearer ${keys.access}` })
const keysFrom = (d) => ({ keys: { access: d.access_token, refresh: d.refresh_token }, accessUntil: Date.now() + (d.expires_in ?? 3600) * 1000, refreshUntil: d.refresh_token_expires_in ? Date.now() + d.refresh_token_expires_in * 1000 : null, scopes: String(d.scope ?? '').split(' ').filter(Boolean) })
const TOKEN = 'https://oauth2.googleapis.com/token'

export const youtubeLogin = {
  id: 'youtube', name: 'YouTube', settings: ['CANVIO_YOUTUBE_CLIENT_ID', 'CANVIO_YOUTUBE_CLIENT_SECRET'], fail, scopes: SCOPES,
  authorize: ({ app, redirect, state }) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: app.id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), state, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false' })}`,
  async connect({ call, app, redirect, code }) {
    const t = keysFrom((await call(TOKEN, { method: 'POST', form: { client_id: app.id, client_secret: app.secret, code, grant_type: 'authorization_code', redirect_uri: redirect } })).data)
    const list = (await call(`${API}/channels`, { headers: auth(t.keys), query: { part: 'snippet', mine: 'true' } })).data.items ?? []
    if (!list.length) throw new PlatformError('refused', 'This Google account has no YouTube channel yet.')
    return list.map((c) => ({ platform: 'youtube', kind: 'channel', remoteId: c.id, name: c.snippet.title, handle: (c.snippet.customUrl ?? '').replace(/^@/, ''), url: `https://www.youtube.com/channel/${c.id}`, ...t, data: { login: c.id }, blocked: t.scopes.includes(SCOPES[0]) ? '' : 'Uploading was not allowed during the login.' }))
  },
  refresh: async ({ call, app, keys }) => { const t = keysFrom((await call(TOKEN, { method: 'POST', form: { client_id: app.id, client_secret: app.secret, refresh_token: keys.refresh, grant_type: 'refresh_token' } })).data); t.keys.refresh ??= keys.refresh; return t },
  async revoke({ call, keys }) { await call('https://oauth2.googleapis.com/revoke', { method: 'POST', form: { token: keys.refresh ?? keys.access } }) },
  async check({ call, keys }) { await call(`${API}/channels`, { headers: auth(keys), query: { part: 'id', mine: 'true' } }) },
}

const FAILED = { codec: 'the way it is encoded', conversion: 'an error during conversion', emptyFile: 'an empty file', invalidFile: 'a file that is not a video', tooSmall: 'a file that is too small', uploadAborted: 'a broken upload', claim: 'a copyright claim', copyright: 'copyright', duplicate: 'a video that is already there', inappropriate: 'its content', legal: 'legal reasons', length: 'its length', termsOfUse: 'the terms of use', trademark: 'a trademark', uploaderAccountClosed: 'a closed account', uploaderAccountSuspended: 'a suspended account' }
export const youtube = {
  id: 'youtube', connector: youtubeLogin,
  async advance({ call, keys, media, words, options: o, step, save, blob, cover, tooLong, name }) {
    const h = auth(keys), [m] = media, privacy = o.privacy || 'public'
    if (step.at === 'wait') {
      tooLong(step, 360)
      const v = (await call(`${API}/videos`, { headers: h, query: { part: 'status', id: step.id } })).data.items?.[0]
      if (!v) return { after: 60, step }
      const s = v.status, why = FAILED[s.failureReason ?? s.rejectionReason]
      if (s.uploadStatus === 'failed' || s.uploadStatus === 'rejected' || s.uploadStatus === 'deleted') throw new PlatformError('refused', `YouTube turned the video down${why ? ` because of ${why}` : ''}.`, { code: s.failureReason ?? s.rejectionReason ?? s.uploadStatus })
      if (s.uploadStatus !== 'processed') return { after: 30, step }
      const notes = [s.privacyStatus !== privacy ? `YouTube set the video to ${s.privacyStatus} instead of ${privacy}. New apps have to be checked by YouTube first.` : '', step.note ?? ''].filter(Boolean)
      return { done: true, remoteId: step.id, url: `https://www.youtube.com/watch?v=${step.id}`, note: notes.join(' ') }
    }
    if (step.at !== 'send') {
      const r = await call(`${UPLOAD}/videos`, { method: 'POST', query: { uploadType: 'resumable', part: 'snippet,status' }, headers: { ...h, 'X-Upload-Content-Length': String(m.size), 'X-Upload-Content-Type': m.mime }, json: { snippet: { title: o.title, description: words, ...(o.tags ? { tags: o.tags.split(',').map((t) => t.trim()).filter(Boolean) } : {}) }, status: { privacyStatus: privacy, selfDeclaredMadeForKids: o.madeForKids } } })
      const to = r.headers.get('location')
      if (!to) throw new PlatformError('temporary', 'YouTube did not open the upload.')
      return { after: 0, step: { at: 'send', to } }
    }
    // The upload can be asked how far it came, so a broken connection neither loses it nor sends it twice.
    const put = (from, body, range) => call(step.to, { method: 'PUT', headers: { ...h, 'Content-Range': range }, body, ms: 600_000, bare: true })
    const file = await blob(m)
    let r = await put(0, undefined, `bytes */${m.size}`), at = 0
    for (;;) {
      if (r.status === 308) { const got = /-(\d+)$/.exec(r.headers.get('range') ?? ''); at = got ? Number(got[1]) + 1 : 0 }
      else if (r.ok) break
      else if (r.status === 404 || r.status === 410) return { after: 5, step: {} }
      else { const e = fail(r); throw e ?? new PlatformError('temporary', `${name} has a problem at the moment.`) }
      const to = Math.min(m.size, at + PART)
      r = await put(at, file.slice(at, to, m.mime), `bytes ${at}-${to - 1}/${m.size}`)
      await save(step)
    }
    const id = r.data.id
    let note = ''
    if (cover) await call(`${UPLOAD}/thumbnails/set`, { method: 'POST', query: { videoId: id }, headers: { ...h, 'Content-Type': cover.mime }, body: await blob(cover), ms: 120_000 }).catch(() => { note = 'YouTube did not take the thumbnail. The channel may have to be verified first.' })
    return { after: 15, step: { at: 'wait', id, since: Date.now(), note } }
  },
  async numbers({ call, keys, target }) {
    const s = (await call(`${API}/videos`, { headers: auth(keys), query: { part: 'statistics', id: target.remoteId } })).data.items?.[0]?.statistics, n = (v) => (v === undefined ? null : Number(v))
    return s ? { views: n(s.viewCount), likes: n(s.likeCount), comments: n(s.commentCount) } : { gone: true }
  },
  async accountNumbers({ call, keys }) { const s = (await call(`${API}/channels`, { headers: auth(keys), query: { part: 'statistics', mine: 'true' } })).data.items?.[0]?.statistics; return { followers: s && !s.hiddenSubscriberCount ? Number(s.subscriberCount) : null } },
}
