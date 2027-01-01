import { PlatformError, short } from '../net.mjs'

const API = 'https://api.pinterest.com/v5', SCOPES = ['boards:read', 'boards:write', 'pins:read', 'pins:write', 'user_accounts:read']
function fail({ status, data }) {
  if (status < 400) return null
  const o = { code: data.code ?? status }
  if (status === 401 || data.error === 'invalid_grant') return new PlatformError('auth', 'The connection to Pinterest has ended. Connect the account again.', o)
  if (status === 429) return new PlatformError('limit', 'Pinterest asks to wait before sending more.', o)
  if (status >= 500) return null
  return new PlatformError('refused', `Pinterest did not accept this: ${short(data.message ?? data.error_description ?? status)}`, o)
}
const auth = (keys) => ({ Authorization: `Bearer ${keys.access}` }), basic = (app) => ({ Authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString('base64')}` })
const keysFrom = (d) => ({ keys: { access: d.access_token, refresh: d.refresh_token }, accessUntil: Date.now() + (d.expires_in ?? 2_592_000) * 1000, refreshUntil: d.refresh_token_expires_in ? Date.now() + d.refresh_token_expires_in * 1000 : null, scopes: String(d.scope ?? '').split(/[ ,]+/).filter(Boolean) })
const day = (t) => new Date(t).toISOString().slice(0, 10)

export const pinterestLogin = {
  id: 'pinterest', name: 'Pinterest', settings: ['CANVIO_PINTEREST_APP_ID', 'CANVIO_PINTEREST_APP_SECRET'], fail, scopes: SCOPES,
  authorize: ({ app, redirect, state }) => `https://www.pinterest.com/oauth/?${new URLSearchParams({ client_id: app.id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(','), state })}`,
  async connect({ call, app, redirect, code }) {
    const t = keysFrom((await call(`${API}/oauth/token`, { method: 'POST', headers: basic(app), form: { grant_type: 'authorization_code', code, redirect_uri: redirect, continuous_refresh: 'true' } })).data)
    const u = (await call(`${API}/user_account`, { headers: auth(t.keys) })).data
    return [{ platform: 'pinterest', kind: String(u.account_type ?? 'account').toLowerCase(), remoteId: u.id ?? u.username, name: u.business_name || u.username, handle: u.username, url: `https://www.pinterest.com/${u.username}/`, ...t, data: { login: u.id ?? u.username } }]
  },
  refresh: async ({ call, app, keys }) => { const t = keysFrom((await call(`${API}/oauth/token`, { method: 'POST', headers: basic(app), form: { grant_type: 'refresh_token', refresh_token: keys.refresh } })).data); t.keys.refresh ??= keys.refresh; return t },
  async revoke({ call, app, keys }) { await call(`${API}/oauth/token/revoke`, { method: 'POST', headers: basic(app), form: { token: keys.refresh ?? keys.access } }) },
  async check({ call, keys }) { await call(`${API}/user_account`, { headers: auth(keys) }) },
}

export const pinterest = {
  id: 'pinterest', connector: pinterestLogin,
  async choices({ call, keys }) {
    const boards = []
    let bookmark
    do { const r = (await call(`${API}/boards`, { headers: auth(keys), query: { page_size: 100, bookmark } })).data; boards.push(...(r.items ?? []).map((b) => ({ id: b.id, name: b.name }))); bookmark = r.bookmark || undefined } while (bookmark && boards.length < 1000)
    return { boards }
  },
  async advance({ call, keys, media, words, link, options: o, step, save, blob, cover, tooLong }) {
    const h = auth(keys), b64 = async (m) => Buffer.from(await (await blob(m)).arrayBuffer()).toString('base64')
    let source
    if (media[0].mime.startsWith('video/')) {
      if (!step.media) {
        const r = (await call(`${API}/media`, { method: 'POST', headers: h, json: { media_type: 'video' } })).data, f = new FormData()
        for (const [k, v] of Object.entries(r.upload_parameters)) f.append(k, v)
        f.append('file', await blob(media[0]), 'video.mp4')
        await call(r.upload_url, { method: 'POST', body: f, ms: 1_800_000 })
        return { after: 15, step: { media: r.media_id, since: Date.now() } }
      }
      tooLong(step, 120)
      const s = (await call(`${API}/media/${step.media}`, { headers: h })).data.status
      if (s === 'failed') throw new PlatformError('refused', 'Pinterest could not process this video.')
      if (s !== 'succeeded') return { after: 15, step }
      source = { source_type: 'video_id', media_id: step.media, ...(cover ? { cover_image_content_type: cover.mime, cover_image_data: await b64(cover) } : { cover_image_key_frame_time: 0 }) }
    } else if (media.length > 1) source = { source_type: 'multiple_image_base64', items: await Promise.all(media.map(async (m) => ({ content_type: m.mime, data: await b64(m) }))) }
    else source = { source_type: 'image_base64', content_type: media[0].mime, data: await b64(media[0]) }
    await save({ ...step, at: 'sent' })
    const r = (await call(`${API}/pins`, { method: 'POST', headers: h, final: true, ms: 300_000, json: { board_id: o.boardId, ...(o.title ? { title: o.title } : {}), ...(words ? { description: words } : {}), ...(link ? { link } : {}), ...(o.altText ? { alt_text: o.altText.slice(0, 500) } : {}), media_source: source } })).data
    return { done: true, remoteId: r.id, url: `https://www.pinterest.com/pin/${r.id}/` }
  },
  async numbers({ call, keys, target }) {
    // Pinterest answers for at most 90 days back, and not for the day itself.
    const from = Math.max(target.publishedAt, Date.now() - 89 * 86_400_000)
    const r = (await call(`${API}/pins/${target.remoteId}/analytics`, { headers: auth(keys), query: { start_date: day(from), end_date: day(Date.now()), metric_types: 'IMPRESSION,SAVE,PIN_CLICK,OUTBOUND_CLICK,TOTAL_COMMENTS,TOTAL_REACTIONS' } })).data
    const a = r.all ?? Object.values(r)[0] ?? {}, sum = a.summary_metrics ?? {}, life = a.lifetime_metrics ?? {}, n = (...v) => v.find((x) => typeof x === 'number') ?? null
    return { impressions: n(sum.IMPRESSION), saves: n(sum.SAVE), clicks: n(sum.OUTBOUND_CLICK), comments: n(life.TOTAL_COMMENTS, sum.TOTAL_COMMENTS), likes: n(life.TOTAL_REACTIONS, sum.TOTAL_REACTIONS) }
  },
  async accountNumbers({ call, keys }) { return { followers: (await call(`${API}/user_account`, { headers: auth(keys) })).data.follower_count ?? null } },
}
