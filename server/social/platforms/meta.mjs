import { createHmac } from 'node:crypto'
import { PlatformError, short } from '../net.mjs'

/* Facebook Pages and Instagram professional accounts, both through Meta's Graph API and one login. */

const V = 'v27.0', G = `https://graph.facebook.com/${V}`
const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'publish_video', 'read_insights', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights']
const LIMITS = new Set([4, 9, 17, 32, 341, 613, 80001, 80002])

function fail({ data }) {
  const e = data?.error
  if (!e) return null
  const code = Number(e.code), o = { code: e.error_subcode ? `${code}/${e.error_subcode}` : code }, says = short(e.error_user_msg || e.message)
  if (code === 190 || code === 102) return new PlatformError('auth', 'The connection to Facebook has ended. Connect the account again.', o)
  if (LIMITS.has(code)) return new PlatformError('limit', 'Meta asks to wait before sending more.', o)
  if (e.is_transient || code === 1 || code === 2 || code === 9007) return new PlatformError('temporary', 'Meta has a problem at the moment.', o)
  if (code === 10 || (code >= 200 && code < 300)) return new PlatformError('refused', `A permission is missing: ${says}`, o)
  return new PlatformError('refused', `Meta did not accept this: ${says}`, o)
}
/** Shows that the request comes from the owner of the app, so a stolen token alone is of no use when the app demands it. */
const signed = (keys, app, more = {}) => ({ ...more, access_token: keys.access, appsecret_proof: createHmac('sha256', app.secret).update(keys.access).digest('hex') })

export const meta = {
  id: 'meta', name: 'Meta', settings: ['CANVIO_META_APP_ID', 'CANVIO_META_APP_SECRET'], fail, scopes: SCOPES,
  authorize: ({ app, redirect, state }) => `https://www.facebook.com/${V}/dialog/oauth?${new URLSearchParams({ client_id: app.id, redirect_uri: redirect, state, response_type: 'code', scope: SCOPES.join(',') })}`,
  async connect({ call, app, redirect, code }) {
    const once = (await call(`${G}/oauth/access_token`, { method: 'POST', form: { client_id: app.id, client_secret: app.secret, redirect_uri: redirect, code } })).data
    // The first key lasts an hour or two. Keys for Pages that are made from a long-lived one have no end date.
    const long = (await call(`${G}/oauth/access_token`, { method: 'POST', form: { grant_type: 'fb_exchange_token', client_id: app.id, client_secret: app.secret, fb_exchange_token: once.access_token } })).data
    const me = { access: long.access_token }, who = (await call(`${G}/me`, { query: signed(me, app, { fields: 'id' }) })).data
    const granted = ((await call(`${G}/me/permissions`, { query: signed(me, app) })).data.data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission)
    const out = []
    let after
    do {
      const r = (await call(`${G}/me/accounts`, { query: signed(me, app, { fields: 'id,name,username,link,access_token,tasks,instagram_business_account{id,username,name}', limit: 100, after }) })).data
      for (const p of r.data ?? []) {
        const keys = { access: p.access_token, user: long.access_token }, may = !p.tasks || p.tasks.includes('CREATE_CONTENT')
        out.push({ platform: 'facebook', kind: 'page', remoteId: p.id, name: p.name, handle: p.username ?? '', url: p.link ?? `https://www.facebook.com/${p.id}`, keys, scopes: granted, data: { login: who.id }, blocked: may ? '' : 'Your role on this Page does not allow posting.' })
        const ig = p.instagram_business_account
        if (ig) out.push({ platform: 'instagram', kind: 'professional', remoteId: ig.id, name: ig.name || ig.username, handle: ig.username ?? '', url: `https://www.instagram.com/${ig.username}/`, keys, scopes: granted, data: { login: who.id, page: p.id }, blocked: granted.includes('instagram_content_publish') ? '' : 'Posting to Instagram was not allowed during the login.' })
      }
      after = r.paging?.next ? r.paging.cursors?.after : undefined
    } while (after && out.length < 400)
    return out
  },
  async revoke({ call, app, keys, account }) { if (keys.user) await call(`${G}/${account.data.login}/permissions`, { method: 'DELETE', query: signed({ access: keys.user }, app) }) },
  async check({ call, app, keys, account }) { await call(`${G}/${account.remoteId}`, { query: signed(keys, app, { fields: 'id' }) }) },
}

const videoUrl = (id) => `https://www.facebook.com/${id}`
export const facebook = {
  id: 'facebook', connector: meta,
  async advance({ call, app, keys, account, media, words, link, options, step, save, blob, tooLong }) {
    const page = `${G}/${account.remoteId}`
    if (step.at === 'video') {
      tooLong(step, 180)
      const { status } = (await call(`${G}/${step.id}`, { query: signed(keys, app, { fields: 'status' }) })).data, s = status?.video_status
      if (s === 'error' || s === 'expired' || s === 'upload_failed') throw new PlatformError('refused', 'Facebook could not process this video.')
      const out = status?.publishing_phase?.publish_status
      return s === 'ready' && (!out || out === 'published') ? { done: true, remoteId: step.id, url: videoUrl(step.id) } : { after: 20, step }
    }
    if (step.at === 'look') {
      tooLong(step, 30)
      const p = (await call(`${G}/${step.id}`, { query: signed(keys, app, { fields: 'permalink_url,is_published' }) })).data
      return p.id && p.is_published !== false ? { done: true, remoteId: step.id, url: p.permalink_url ?? `https://www.facebook.com/${step.id}` } : { after: 20, step }
    }
    if (media[0]?.mime.startsWith('video/')) {
      const f = new FormData()
      for (const [k, v] of Object.entries(signed(keys, app, { description: words, ...(options.title ? { title: options.title } : {}) }))) f.append(k, v)
      f.append('source', await blob(media[0]), 'video.mp4')
      await save({ at: 'sent' })
      const r = (await call(`https://graph-video.facebook.com/${V}/${account.remoteId}/videos`, { method: 'POST', body: f, final: true, ms: 1_800_000 })).data
      return { after: 15, step: { at: 'video', id: r.id, since: Date.now() } }
    }
    const photos = step.photos ?? []
    for (const m of media.slice(photos.length)) {
      const f = new FormData()
      for (const [k, v] of Object.entries(signed(keys, app, { published: 'false' }))) f.append(k, v)
      f.append('source', await blob(m), `picture.${m.mime.split('/')[1]}`)
      photos.push((await call(`${page}/photos`, { method: 'POST', body: f, ms: 300_000 })).data.id)
      await save({ photos })
    }
    const form = signed(keys, app, { ...(words ? { message: words } : {}), ...(link && !photos.length ? { link } : {}) })
    photos.forEach((id, i) => { form[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }) })
    await save({ photos, at: 'sent' })
    const r = (await call(`${page}/feed`, { method: 'POST', form, final: true })).data
    return { after: 0, step: { at: 'look', id: r.id, since: Date.now() } }
  },
  async numbers({ call, app, keys, target }) {
    // A video has its own id, and Meta does not document how to get from there to its post.
    if (!target.remoteId.includes('_')) return { none: 'Facebook gives apps no numbers for videos sent this way.' }
    const n = {}, r = (await call(`${G}/${target.remoteId}`, { query: signed(keys, app, { fields: 'shares,reactions.limit(0).summary(true),comments.limit(0).summary(true)' }) })).data
    n.shares = r.shares?.count ?? 0; n.likes = r.reactions?.summary?.total_count ?? null; n.comments = r.comments?.summary?.total_count ?? null
    const i = (await call(`${G}/${target.remoteId}/insights`, { query: signed(keys, app, { metric: 'post_media_view,post_total_media_view_unique,post_clicks' }) })).data.data ?? []
    const of = (name) => { const v = i.find((x) => x.name === name)?.values?.[0]?.value; return typeof v === 'number' ? v : null }
    return { ...n, views: of('post_media_view'), reach: of('post_total_media_view_unique'), clicks: of('post_clicks') }
  },
  async accountNumbers({ call, app, keys, account }) { return { followers: (await call(`${G}/${account.remoteId}`, { query: signed(keys, app, { fields: 'followers_count' }) })).data.followers_count ?? null } },
}

export const instagram = {
  id: 'instagram', connector: meta,
  async advance({ call, app, keys, account, media, words, format, step, save, blob, publicUrl, tooLong }) {
    const ig = `${G}/${account.remoteId}`, get = async (url, fields) => (await call(url, { query: signed(keys, app, { fields }) })).data
    const state = async (id) => (await get(`${G}/${id}`, 'status_code')).status_code
    const make = async (form) => (await call(`${ig}/media`, { method: 'POST', form: signed(keys, app, form) })).data
    const film = (m) => m.mime.startsWith('video/')
    const publish = async (id) => {
      await save({ at: 'resolve', id, since: Date.now() })
      try {
        const r = (await call(`${ig}/media_publish`, { method: 'POST', form: signed(keys, app, { creation_id: id }), final: true })).data
        return { after: 0, step: { at: 'link', media: r.id, since: Date.now() } }
      } catch (e) {
        // Instagram can be asked what became of it, so a lost answer is no reason to give up.
        if (e.kind === 'unsure') return { after: 20, step: { at: 'resolve', id, since: Date.now() } }
        throw e
      }
    }
    if (step.at === 'link') { const m = await get(`${G}/${step.media}`, 'permalink'); return { done: true, remoteId: step.media, url: m.permalink ?? null } }
    if (step.at === 'resolve') {
      tooLong(step, 30)
      const s = await state(step.id)
      if (s === 'FINISHED') return publish(step.id)
      if (s !== 'PUBLISHED') return { after: 30, step }
      const last = (await get(`${ig}/media`, 'id,timestamp')).data?.[0]
      return last ? { after: 0, step: { at: 'link', media: last.id } } : { after: 30, step }
    }
    if (step.at === 'wait') {
      tooLong(step, 120)
      for (const id of step.parts ?? [step.id]) {
        const s = await state(id)
        if (s === 'ERROR' || s === 'EXPIRED') throw new PlatformError('refused', 'Instagram could not process this file.')
        if (s !== 'FINISHED' && s !== 'PUBLISHED') return { after: 30, step }
      }
      if (!step.parts) return publish(step.id)
      const all = await make({ media_type: 'CAROUSEL', children: step.parts.join(','), caption: words })
      return { after: 5, step: { at: 'wait', id: all.id, since: Date.now() } }
    }
    const q = (await get(`${ig}/content_publishing_limit`, 'quota_usage,config')).data?.[0]
    if (q?.config?.quota_total && q.quota_usage >= q.config.quota_total) throw new PlatformError('limit', `This account has reached Instagram's limit of ${q.config.quota_total} posts in 24 hours.`, { after: 3600 })
    if (media.length > 1) {
      const parts = []
      for (const m of media) parts.push((await make({ is_carousel_item: 'true', ...(film(m) ? { media_type: 'VIDEO', video_url: publicUrl(m) } : { image_url: publicUrl(m) }) })).id)
      return { after: media.some(film) ? 30 : 5, step: { at: 'wait', parts, since: Date.now() } }
    }
    const [m] = media, kind = format === 'story' ? { media_type: 'STORIES' } : film(m) ? { media_type: 'REELS', caption: words, share_to_feed: 'true' } : { caption: words }
    if (!film(m)) { const c = await make({ ...kind, image_url: publicUrl(m) }); return { after: 5, step: { at: 'wait', id: c.id, since: Date.now() } } }
    const c = await make({ ...kind, upload_type: 'resumable' })
    await call(c.uri ?? `https://rupload.facebook.com/ig-api-upload/${V}/${c.id}`, { method: 'POST', headers: { Authorization: `OAuth ${keys.access}`, offset: '0', file_size: String(m.size), 'Content-Type': 'application/octet-stream' }, body: await blob(m), ms: 1_800_000 })
    return { after: 30, step: { at: 'wait', id: c.id, since: Date.now() } }
  },
  async numbers({ call, app, keys, target }) {
    if (target.format === 'story' && Date.now() - target.publishedAt > 86_400_000) return { gone: true }
    const list = target.format === 'story' ? ['reach', 'views', 'shares', 'replies', 'total_interactions'] : ['reach', 'views', 'likes', 'comments', 'shares', 'saved', 'total_interactions']
    const r = (await call(`${G}/${target.remoteId}/insights`, { query: signed(keys, app, { metric: list.join(',') }) })).data.data ?? []
    const of = (name) => { const x = r.find((y) => y.name === name), v = x?.values?.[0]?.value ?? x?.total_value?.value; return typeof v === 'number' ? v : null }
    return { views: of('views'), reach: of('reach'), likes: of('likes'), comments: target.format === 'story' ? of('replies') : of('comments'), shares: of('shares'), saves: of('saved'), engagement: of('total_interactions') }
  },
  async accountNumbers({ call, app, keys, account }) { return { followers: (await call(`${G}/${account.remoteId}`, { query: signed(keys, app, { fields: 'followers_count' }) })).data.followers_count ?? null } },
}
