import { PlatformError, short } from '../net.mjs'

const API = 'https://api.linkedin.com/rest', VERSION = '202611'
const PERSON = ['openid', 'profile', 'w_member_social'], PAGES = ['r_organization_social', 'w_organization_social', 'rw_organization_admin']
function fail({ status, data }) {
  if (status < 400) return null
  const o = { code: data.code ?? data.error ?? status }, says = short(data.message ?? data.error_description ?? '')
  if (status === 401 || data.error === 'invalid_grant') return new PlatformError('auth', 'The connection to LinkedIn has ended. Connect the account again.', o)
  if (status === 429) return new PlatformError('limit', 'LinkedIn asks to wait before sending more.', o)
  if (status >= 500) return null
  if (/duplicate/i.test(says)) return new PlatformError('refused', 'LinkedIn already has a post with exactly this content.', o)
  return new PlatformError('refused', status === 403 ? 'LinkedIn did not allow this. The app may miss a permission for this account.' : `LinkedIn did not accept this: ${says || status}`, o)
}
const head = (keys) => ({ Authorization: `Bearer ${keys.access}`, 'Linkedin-Version': VERSION, 'X-Restli-Protocol-Version': '2.0.0' })
const keysFrom = (d) => ({ keys: { access: d.access_token, refresh: d.refresh_token }, accessUntil: Date.now() + (d.expires_in ?? 5_184_000) * 1000, refreshUntil: d.refresh_token_expires_in ? Date.now() + d.refresh_token_expires_in * 1000 : null, scopes: String(d.scope ?? '').split(/[ ,]+/).filter(Boolean) })
const scopes = (env) => [...PERSON, ...(env.CANVIO_LINKEDIN_PAGES === '1' ? PAGES : [])]

export const linkedinLogin = {
  id: 'linkedin', name: 'LinkedIn', settings: ['CANVIO_LINKEDIN_CLIENT_ID', 'CANVIO_LINKEDIN_CLIENT_SECRET'], fail, scopes: PERSON,
  authorize: ({ app, redirect, state, env }) => `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({ response_type: 'code', client_id: app.id, redirect_uri: redirect, state, scope: scopes(env).join(' ') })}`,
  async connect({ call, app, redirect, code, env }) {
    const t = keysFrom((await call('https://www.linkedin.com/oauth/v2/accessToken', { method: 'POST', form: { grant_type: 'authorization_code', code, client_id: app.id, client_secret: app.secret, redirect_uri: redirect } })).data)
    const me = (await call('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${t.keys.access}` } })).data
    const out = [{ platform: 'linkedin', kind: 'person', remoteId: `urn:li:person:${me.sub}`, name: me.name ?? 'LinkedIn profile', handle: '', url: '', ...t, data: { login: me.sub } }]
    if (env.CANVIO_LINKEDIN_PAGES === '1') {
      const list = (await call(`${API}/organizationAcls`, { headers: head(t.keys), query: { q: 'roleAssignee', role: 'ADMINISTRATOR', state: 'APPROVED', count: 100 } })).data.elements ?? []
      for (const { organization } of list) {
        const o = (await call(`${API}/organizations/${String(organization).split(':').at(-1)}`, { headers: head(t.keys) })).data
        out.push({ platform: 'linkedin', kind: 'organisation', remoteId: organization, name: o.localizedName ?? 'Company page', handle: o.vanityName ?? '', url: o.vanityName ? `https://www.linkedin.com/company/${o.vanityName}/` : '', ...t, data: { login: me.sub } })
      }
    }
    return out
  },
  refresh: async ({ call, app, keys }) => { const t = keysFrom((await call('https://www.linkedin.com/oauth/v2/accessToken', { method: 'POST', form: { grant_type: 'refresh_token', refresh_token: keys.refresh, client_id: app.id, client_secret: app.secret } })).data); t.keys.refresh ??= keys.refresh; return t },
  // LinkedIn describes no way for an app to end a connection. People do it in their LinkedIn settings.
  async check({ call, keys }) { await call('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${keys.access}` } }) },
}

/** Signs with a meaning of their own in LinkedIn's text format are marked as plain. Hashtags become real ones. */
export const little = (s) => s.split(/((?:^|(?<=[^\p{L}\p{N}_&/#]))#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*)/u).map((part, i) => (i % 2 ? `{hashtag|\\#|${part.slice(1).replace(/_/g, '\\_')}}` : part.replace(/[\\|{}@[\]()<>#*_~]/g, '\\$&'))).join('')

export const linkedin = {
  id: 'linkedin', connector: linkedinLogin,
  async advance({ call, keys, account, media, words, link, options, step, save, blob, tooLong }) {
    const h = head(keys), owner = account.remoteId, film = media[0]?.mime.startsWith('video/')
    const ids = step.ids ?? []
    if (film && !ids.length) {
      const [m] = media, file = await blob(m)
      const v = (await call(`${API}/videos`, { method: 'POST', query: { action: 'initializeUpload' }, headers: h, json: { initializeUploadRequest: { owner, fileSizeBytes: m.size, uploadCaptions: false, uploadThumbnail: false } } })).data.value, tags = []
      for (const p of v.uploadInstructions) { const r = await call(p.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file.slice(p.firstByte, p.lastByte + 1, 'application/octet-stream'), ms: 600_000 }); tags.push(r.headers.get('etag') ?? '') }
      await call(`${API}/videos`, { method: 'POST', query: { action: 'finalizeUpload' }, headers: h, json: { finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken ?? '', uploadedPartIds: tags } } })
      return { after: 15, step: { ids: [v.video], since: Date.now() } }
    }
    if (!film && ids.length < media.length) {
      for (const m of media.slice(ids.length)) {
        const v = (await call(`${API}/images`, { method: 'POST', query: { action: 'initializeUpload' }, headers: h, json: { initializeUploadRequest: { owner } } })).data.value
        await call(v.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${keys.access}`, 'Content-Type': m.mime }, body: await blob(m), ms: 300_000 })
        ids.push(v.image)
        await save({ ids })
      }
      return { after: 3, step: { ids, since: Date.now() } }
    }
    if (ids.length && !step.ready) {
      tooLong(step, 120)
      for (const id of ids) {
        const s = (await call(`${API}/${film ? 'videos' : 'images'}/${encodeURIComponent(id)}`, { headers: h })).data.status
        if (s === 'PROCESSING_FAILED') throw new PlatformError('refused', 'LinkedIn could not process this file.')
        if (s !== 'AVAILABLE') return { after: 15, step }
      }
    }
    const alt = options.altText ? { altText: options.altText } : {}
    const content = film ? { media: { id: ids[0], ...(options.title ? { title: options.title } : {}) } } : ids.length > 1 ? { multiImage: { images: ids.map((id) => ({ id, ...alt })) } } : ids.length ? { media: { id: ids[0], ...alt } } : link ? { article: { source: link, title: options.title || new URL(link).hostname } } : null
    await save({ ids, ready: true, at: 'sent' })
    const r = await call(`${API}/posts`, { method: 'POST', headers: h, final: true, json: { author: owner, commentary: little(words), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, ...(content ? { content } : {}), lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false } })
    const urn = r.headers.get('x-restli-id')
    if (!urn) throw new PlatformError('unsure', 'LinkedIn did not say which post it made. Look at the account before you try again.')
    return { done: true, remoteId: urn, url: `https://www.linkedin.com/feed/update/${urn}/` }
  },
  async numbers({ call, keys, account, target }) {
    if (account.kind === 'person') return { none: 'LinkedIn gives apps no numbers for posts on personal profiles.' }
    const kind = target.remoteId.includes(':share:') ? 'shares' : 'ugcPosts'
    const r = (await call(`${API}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(account.remoteId)}&${kind}=List(${encodeURIComponent(target.remoteId)})`, { headers: head(keys) })).data.elements?.[0]?.totalShareStatistics
    return r ? { impressions: r.impressionCount ?? null, reach: r.uniqueImpressionsCount ?? null, likes: r.likeCount ?? null, comments: r.commentCount ?? null, shares: r.shareCount ?? null, clicks: r.clickCount ?? null } : {}
  },
  async accountNumbers({ call, keys, account }) { return account.kind === 'person' ? { followers: null } : { followers: (await call(`${API}/networkSizes/${encodeURIComponent(account.remoteId)}`, { headers: head(keys), query: { edgeType: 'COMPANY_FOLLOWED_BY_MEMBER' } })).data.firstDegreeSize ?? null } },
}
