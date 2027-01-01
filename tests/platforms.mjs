import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

/**
 * Stand-ins for the social platforms, for tests. They answer the way the official documentation describes
 * and refuse requests that do not follow it, so a wrong header or a missing step fails a test. The server
 * sends `https://host/path` here as `/host/path` when CANVIO_SOCIAL_TEST_HOST is set.
 */
export async function platforms(port = 0) {
  const posts = [], calls = [], trouble = [], S = { posts, calls, trouble, tokens: new Map(), codes: new Map(), containers: new Map(), videos: new Map(), uploads: new Map(), media: new Map(), refreshed: 0, revoked: [], slow: {}, processing: 1, privacy: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'] }
  let n = 1000
  const next = () => String(++n)
  const token = (who, life = 7200) => { const t = `tok-${who}-${next()}`; S.tokens.set(t, { who, until: Date.now() + life * 1000 }); return t }
  const valid = (t) => { const x = S.tokens.get(t); return x && x.until > Date.now() ? x : null }

  const read = (req) => new Promise((ok) => { const l = []; req.on('data', (d) => l.push(d)); req.on('end', () => ok(Buffer.concat(l))) })
  async function parse(req, raw) {
    const type = req.headers['content-type'] ?? ''
    if (/json/.test(type)) return raw.length ? JSON.parse(raw.toString()) : {}
    if (/urlencoded/.test(type)) return Object.fromEntries(new URLSearchParams(raw.toString()))
    if (/multipart/.test(type)) { const f = await new Response(raw, { headers: { 'content-type': type } }).formData(), o = {}; for (const [k, v] of f) o[k] = typeof v === 'string' ? v : { size: v.size, type: v.type, name: v.name }; return o }
    return {}
  }
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), [, host, ...rest] = u.pathname.split('/'), path = `/${rest.join('/')}`, q = Object.fromEntries(u.searchParams), raw = await read(req), b = await parse(req, raw).catch(() => ({}))
    const say = (status, body = {}, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
    // Tests in another process look in and change how the stand-ins behave through here.
    if (host === 'test') {
      const { trouble: more, expire, clear, ...set } = b
      if (clear) trouble.length = 0
      if (more) trouble.push(...more.map((x) => ({ ...x, match: new RegExp(x.match) })))
      if (expire) for (const [, x] of S.tokens) if (x.who === expire) x.until = 0
      Object.assign(S, set)
      return say(200, { posts, revoked: S.revoked })
    }
    calls.push({ method: req.method, host, path, q, b, size: raw.length, headers: req.headers })
    // A test can ask for one bad answer: { match: /regex/, times, status, body, drop }
    const t = trouble.find((x) => x.match.test(`${req.method} ${host}${path}`) && x.times !== 0)
    if (t) { t.times = (t.times ?? 1) - 1; if (!t.after) { if (t.drop) return req.socket.destroy(); return say(t.status, t.body ?? {}, t.headers) } }
    try { if (!(await answer())) say(404, { error: { message: `stand-in: ${req.method} ${host}${path}`, code: 100 } }) } catch (e) { say(500, { standin: String(e.stack) }) }
    if (t?.after && t.drop) return undefined

    async function answer() {
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1], page = () => { const x = q.access_token ?? b.access_token, ok = valid(x), proof = q.appsecret_proof ?? b.appsecret_proof; if (!ok || !/^[0-9a-f]{64}$/.test(proof ?? '')) { say(400, { error: { message: 'Error validating access token', type: 'OAuthException', code: 190, error_subcode: 463 } }); return null } return ok }

      /* Pages people see when they connect an account */
      const consent = (to, state, extra = '') => { const code = `code-${next()}`; S.codes.set(code, { q, extra }); const url = `${to}${to.includes('?') ? '&' : '?'}${new URLSearchParams({ code, state })}`; res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>Stand-in</title><h1>${host}</h1><a id="allow" href="${url}">Allow</a> <a id="deny" href="${to}?${new URLSearchParams({ error: 'access_denied', state })}">Deny</a>`); return true }
      if ((host === 'www.facebook.com' && path === '/v27.0/dialog/oauth') || (host === 'www.tiktok.com' && path === '/v2/auth/authorize/') || (host === 'www.linkedin.com' && path === '/oauth/v2/authorization') || (host === 'www.pinterest.com' && path === '/oauth/') || (host === 'accounts.google.com' && path === '/o/oauth2/v2/auth') || (host === 'x.com' && path === '/i/oauth2/authorize')) return consent(q.redirect_uri, q.state)

      const grant = () => {
        if ((b.grant_type ?? 'authorization_code') !== 'authorization_code') return true
        const c = S.codes.get(b.code)
        S.codes.delete(b.code)
        if (!c || c.q.redirect_uri !== b.redirect_uri) return false
        if (c.q.code_challenge) { const hash = createHash('sha256').update(b.code_verifier ?? '').digest(host === 'open.tiktokapis.com' ? 'hex' : 'base64url'); return hash === c.q.code_challenge }
        return true
      }

      /* Meta */
      if (host === 'graph.facebook.com' || host === 'graph-video.facebook.com') {
        const p = path.replace('/v27.0', '')
        if (p === '/oauth/access_token') { if (b.client_secret !== 'meta-secret-0123456789') return say(400, { error: { message: 'bad secret', code: 1 } }), true; if (b.grant_type === 'fb_exchange_token') return say(200, { access_token: token('user', 5_184_000) }), true; return grant() ? say(200, { access_token: token('user') }) : say(400, { error: { message: 'This authorization code has been used.', code: 100 } }), true }
        if (!page()) return true
        if (p === '/me') return say(200, { id: 'meta-user-1' }), true
        if (p === '/me/permissions') return say(200, { data: ['pages_show_list', 'pages_manage_posts', 'pages_read_engagement', 'publish_video', 'read_insights', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights'].map((permission) => ({ permission, status: 'granted' })) }), true
        if (p === '/me/accounts') return say(200, { data: [{ id: '111', name: 'Corner Bakery', username: 'cornerbakery', link: 'https://www.facebook.com/cornerbakery', access_token: token('page-111', 99_999_999), tasks: ['CREATE_CONTENT', 'ANALYZE'], instagram_business_account: { id: '1711', username: 'cornerbakery', name: 'Corner Bakery' } }, { id: '112', name: 'Old Page', access_token: token('page-112'), tasks: ['ANALYZE'] }] }), true
        if (p === '/meta-user-1/permissions' && req.method === 'DELETE') { S.revoked.push('meta'); return say(200, { success: true }), true }
        if (p === '/111/photos') { if (b.source?.type === undefined || b.published !== 'false') return say(400, { error: { message: 'bad photo', code: 100 } }), true; const id = next(); S.media.set(id, b.source); return say(200, { id }), true }
        if (p === '/111/feed') { const id = `111_${next()}`, photos = Object.keys(b).filter((k) => k.startsWith('attached_media')); posts.push({ platform: 'facebook', id, text: b.message, link: b.link, media: photos.map((k) => S.media.get(JSON.parse(b[k]).media_fbid)) }); if (t?.after) return res.socket.destroy(), true; return say(200, { id }), true }
        if (host === 'graph-video.facebook.com' && p === '/111/videos') { const id = next(); S.videos.set(id, S.processing); posts.push({ platform: 'facebook', id, text: b.description, video: b.source }); return say(200, { id }), true }
        if (/^\/1711\/content_publishing_limit$/.test(p)) return say(200, { data: [{ quota_usage: S.quota ?? 1, config: { quota_total: 50, quota_duration: 86400 } }] }), true
        if (p === '/1711/media' && req.method === 'POST') {
          if (b.upload_type !== 'resumable' && !b.children && !/^https:\/\//.test(b.image_url ?? b.video_url ?? '')) return say(400, { error: { message: 'Media URI does not meet our requirements', code: 9004 } }), true
          const id = next(); S.containers.set(id, { form: b, left: S.processing, status: 'IN_PROGRESS', uploaded: b.upload_type !== 'resumable' }); return say(200, { id, ...(b.upload_type === 'resumable' ? { uri: `https://rupload.facebook.com/ig-api-upload/v27.0/${id}` } : {}) }), true
        }
        if (p === '/1711/media' && req.method === 'GET') return say(200, { data: posts.filter((x) => x.platform === 'instagram').toReversed().map((x) => ({ id: x.id })) }), true
        if (p === '/1711/media_publish') { const c = S.containers.get(b.creation_id); if (c?.status !== 'FINISHED') return say(400, { error: { message: 'Media ID is not available', code: 9007 } }), true; c.status = 'PUBLISHED'; const id = next(); posts.push({ platform: 'instagram', id, text: c.form.caption, type: c.form.media_type ?? 'IMAGE', children: c.form.children?.split(',').length, url: c.form.image_url }); if (t?.after) return res.socket.destroy(), true; return say(200, { id }), true }
        if (/\/insights$/.test(p)) { const l = q.metric.split(','); return say(200, { data: l.map((name, i) => ({ name, period: 'lifetime', values: [{ value: 100 + i }] })) }), true }
        const id = p.slice(1), c = S.containers.get(id), post = posts.find((x) => x.id === id)
        if (c) { if (c.uploaded && c.status === 'IN_PROGRESS' && c.left-- <= 0) c.status = S.broken ? 'ERROR' : 'FINISHED'; return say(200, { id, status_code: c.status }), true }
        if (S.videos.has(id)) { const left = S.videos.get(id); S.videos.set(id, left - 1); return say(200, { id, status: { video_status: left > 0 ? 'processing' : S.broken ? 'error' : 'ready' } }), true }
        if (post) return say(200, { id, permalink_url: `https://www.facebook.com/cornerbakery/posts/${id}`, permalink: `https://www.instagram.com/p/${id}/`, is_published: true, shares: { count: 3 }, reactions: { summary: { total_count: 12 } }, comments: { summary: { total_count: 4 } } }), true
        if (id === '111' || id === '1711') return say(200, { id, followers_count: 321 }), true
        return false
      }
      if (host === 'rupload.facebook.com') { const c = S.containers.get(path.split('/').at(-1)); if (!/^OAuth tok-/.test(req.headers.authorization ?? '') || Number(req.headers.file_size) !== raw.length) return say(400, { error: { message: 'bad upload', code: 100 } }), true; c.uploaded = true; return say(200, { success: true }), true }

      /* TikTok */
      if (host === 'open.tiktokapis.com' || host === 'open-upload.tiktokapis.com') {
        const good = (data) => say(200, { data, error: { code: 'ok', message: '' } }), bad = (code, status = 400) => say(status, { data: {}, error: { code, message: code } })
        if (path === '/v2/oauth/token/') { if (b.grant_type === 'refresh_token') S.refreshed++; return grant() ? say(200, { access_token: token('tiktok', 86400), refresh_token: `ref-${next()}`, expires_in: 86400, refresh_expires_in: 31_536_000, open_id: 'tt-1', scope: 'user.info.basic,user.info.profile,user.info.stats,video.publish,video.list' }) : say(400, { error: 'invalid_grant', error_description: 'bad code' }), true }
        if (path === '/v2/oauth/revoke/') { S.revoked.push('tiktok'); return say(200), true }
        if (host === 'open-upload.tiktokapis.com') { const up = S.uploads.get(path.split('/').at(-1)); if (!/^bytes \d+-\d+\/\d+$/.test(req.headers['content-range'] ?? '')) return say(400), true; up.got += raw.length; return say(up.got >= up.size ? 201 : 206), true }
        if (!valid(bearer)) return bad('access_token_invalid', 401), true
        if (path === '/v2/user/info/') return good({ user: { open_id: 'tt-1', display_name: 'Corner Bakery', username: 'corner.bakery', follower_count: 77 } }), true
        if (path === '/v2/post/publish/creator_info/query/') return good({ creator_nickname: 'Corner Bakery', creator_username: 'corner.bakery', privacy_level_options: S.privacy, comment_disabled: false, duet_disabled: true, stitch_disabled: false, max_video_post_duration_sec: 300 }), true
        if (path === '/v2/post/publish/video/init/') { if (S.unaudited && b.post_info.privacy_level !== 'SELF_ONLY') return bad('unaudited_client_can_only_post_to_private_accounts', 403), true; const id = `v_pub~${next()}`; S.uploads.set(id, { size: b.source_info.video_size, got: 0, info: b.post_info, left: S.processing }); return good({ publish_id: id, upload_url: `https://open-upload.tiktokapis.com/video/${id}` }), true }
        if (path === '/v2/post/publish/content/init/') { if (!b.source_info.photo_images.every((x) => /^https:/.test(x))) return bad('url_ownership_unverified', 403), true; const id = `p_pub~${next()}`; S.uploads.set(id, { size: 0, got: 0, info: b.post_info, left: S.processing, photos: b.source_info.photo_images }); return good({ publish_id: id }), true }
        if (path === '/v2/post/publish/status/fetch/') {
          const up = S.uploads.get(b.publish_id)
          if (up.got < up.size) return good({ status: 'PROCESSING_UPLOAD' }), true
          if (S.broken) return good({ status: 'FAILED', fail_reason: 'picture_size_check_failed' }), true
          if (up.left-- > 0) return good({ status: 'PROCESSING_UPLOAD' }), true
          if (!up.id) { up.id = next(); posts.push({ platform: 'tiktok', id: up.id, text: up.info.title, privacy: up.info.privacy_level, info: up.info, bytes: up.got }) }
          return good({ status: 'PUBLISH_COMPLETE', ...(up.info.privacy_level === 'PUBLIC_TO_EVERYONE' ? { publicaly_available_post_id: [Number(up.id)] } : {}) }), true
        }
        if (path === '/v2/video/query/') return good({ videos: b.filters.video_ids.map((id) => ({ id, view_count: 500, like_count: 40, comment_count: 5, share_count: 6 })) }), true
        return false
      }

      /* LinkedIn */
      if (host === 'www.linkedin.com' && path === '/oauth/v2/accessToken') return b.client_secret === 'linkedin-secret-0123456789' && grant() ? say(200, { access_token: token('linkedin', 5_184_000), expires_in: 5_184_000, scope: 'openid,profile,w_member_social' }) : say(400, { error: 'invalid_grant', error_description: 'bad' }), true
      if (host === 'www.linkedin.com' && path.startsWith('/dms-uploads/')) { S.media.set(path.split('/').at(-1), raw.length); return say(201, '', { etag: `etag-${next()}` }), true }
      if (host === 'api.linkedin.com') {
        if (!valid(bearer)) return say(401, { code: 'EXPIRED_ACCESS_TOKEN', message: 'expired' }), true
        if (path === '/v2/userinfo') return say(200, { sub: 'abc', name: 'Sam Baker' }), true
        if (req.headers['linkedin-version'] !== '202611' || req.headers['x-restli-protocol-version'] !== '2.0.0') return say(426, { message: 'version' }), true
        if (path === '/rest/organizationAcls') return say(200, { elements: [{ organization: 'urn:li:organization:55' }] }), true
        if (path === '/rest/organizations/55') return say(200, { localizedName: 'Bakery Inc', vanityName: 'bakery-inc' }), true
        if (path === '/rest/images' && q.action === 'initializeUpload') { const id = next(); return say(200, { value: { image: `urn:li:image:${id}`, uploadUrl: `https://www.linkedin.com/dms-uploads/${id}` } }), true }
        if (path === '/rest/videos' && q.action === 'initializeUpload') { const size = b.initializeUploadRequest.fileSizeBytes, id = next(), part = 4 * 1024 * 1024, l = []; for (let i = 0; i < size; i += part) l.push({ uploadUrl: `https://www.linkedin.com/dms-uploads/${id}-${i}`, firstByte: i, lastByte: Math.min(size, i + part) - 1 }); return say(200, { value: { video: `urn:li:video:${id}`, uploadInstructions: l, uploadToken: '' } }), true }
        if (path === '/rest/videos' && q.action === 'finalizeUpload') return b.finalizeUploadRequest.uploadedPartIds.every((x) => /^etag/.test(x)) ? say(200, '') : say(400, { message: 'parts' }), true
        if (/^\/rest\/(images|videos)\//.test(path)) return say(200, { status: 'AVAILABLE' }), true
        if (path === '/rest/posts') { if (posts.some((x) => x.platform === 'linkedin' && x.text === b.commentary)) return say(422, { code: 'DUPLICATE_POST', message: 'Content is a duplicate of urn:li:share:1' }), true; const id = `urn:li:share:${next()}`; posts.push({ platform: 'linkedin', id, text: b.commentary, content: b.content, author: b.author }); return say(201, '', { 'x-restli-id': id }), true }
        if (path === '/rest/organizationalEntityShareStatistics') return say(200, { elements: [{ totalShareStatistics: { impressionCount: 900, uniqueImpressionsCount: 700, likeCount: 20, commentCount: 3, shareCount: 2, clickCount: 15 } }] }), true
        if (path.startsWith('/rest/networkSizes/')) return say(200, { firstDegreeSize: 88 }), true
        return false
      }

      /* Pinterest */
      if (host === 'api.pinterest.com') {
        if (path === '/v5/oauth/token') { if (req.headers.authorization !== `Basic ${Buffer.from('pin-id:pinterest-secret-0123456789').toString('base64')}`) return say(401, { code: 2, message: 'Authentication failed.' }), true; if (b.grant_type === 'refresh_token') S.refreshed++; return grant() ? say(200, { access_token: token('pinterest', 2_592_000), refresh_token: `ref-${next()}`, expires_in: 2_592_000, refresh_token_expires_in: 5_184_000, scope: 'boards:read boards:write pins:read pins:write user_accounts:read' }) : say(400, { code: 283, message: 'bad code' }), true }
        if (path === '/v5/oauth/token/revoke') { S.revoked.push('pinterest'); return say(200), true }
        if (!valid(bearer)) return say(401, { code: 2, message: 'Authentication failed.' }), true
        if (path === '/v5/user_account') return say(200, { id: 'pin-1', username: 'cornerbakery', account_type: 'BUSINESS', follower_count: 45 }), true
        if (path === '/v5/boards') return say(200, { items: [{ id: 'board-1', name: 'Bread' }, { id: 'board-2', name: 'Cakes' }], bookmark: null }), true
        if (path === '/v5/media' && req.method === 'POST') { const id = next(); S.videos.set(id, S.processing); return say(201, { media_id: id, media_type: 'video', upload_url: 'https://pinterest-media-upload.s3-accelerate.amazonaws.com/', upload_parameters: { key: id, policy: 'p' } }), true }
        if (/^\/v5\/media\//.test(path)) { const id = path.split('/').at(-1), left = S.videos.get(id); S.videos.set(id, left - 1); return say(200, { media_id: id, status: left > 0 ? 'processing' : 'succeeded' }), true }
        if (path === '/v5/pins') { if (!b.board_id || !b.media_source) return say(400, { code: 1, message: 'missing' }), true; const id = next(); posts.push({ platform: 'pinterest', id, text: b.description, title: b.title, link: b.link, board: b.board_id, source: b.media_source }); return say(201, { id }), true }
        if (/analytics$/.test(path)) return say(200, { all: { summary_metrics: { IMPRESSION: 60, SAVE: 7, PIN_CLICK: 8, OUTBOUND_CLICK: 2 }, lifetime_metrics: { TOTAL_COMMENTS: 1, TOTAL_REACTIONS: 4 }, daily_metrics: [] } }), true
        return false
      }
      if (host === 'pinterest-media-upload.s3-accelerate.amazonaws.com') return say(b.file?.size && b.key ? 204 : 400, ''), true

      /* YouTube */
      if (host === 'oauth2.googleapis.com') { if (path === '/revoke') { S.revoked.push('youtube'); return say(200), true } if (b.grant_type === 'refresh_token') S.refreshed++; return grant() ? say(200, { access_token: token('google', S.googleLife ?? 3600), ...(b.grant_type === 'authorization_code' ? { refresh_token: `ref-${next()}` } : {}), expires_in: S.googleLife ?? 3600, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly' }) : say(400, { error: 'invalid_grant' }), true }
      if (host === 'www.googleapis.com') {
        if (!valid(bearer)) return say(401, { error: { code: 401, message: 'Invalid Credentials', errors: [{ reason: 'authError' }] } }), true
        if (path === '/youtube/v3/channels') return say(200, { items: [{ id: 'UC1', snippet: { title: 'Bakery TV', customUrl: '@bakerytv' }, statistics: { subscriberCount: '1200', viewCount: '5', videoCount: '2' } }] }), true
        if (path === '/upload/youtube/v3/videos' && q.uploadType === 'resumable' && req.method === 'POST') { if (!b.snippet.title || typeof b.status.selfDeclaredMadeForKids !== 'boolean') return say(400, { error: { message: 'bad', errors: [{ reason: 'invalidTitle' }] } }), true; const id = next(); S.uploads.set(id, { size: Number(req.headers['x-upload-content-length']), got: 0, b }); return say(200, '', { location: `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=${id}` }), true }
        if (path === '/upload/youtube/v3/videos' && req.method === 'PUT') {
          const up = S.uploads.get(q.upload_id), r = req.headers['content-range']
          if (!/^bytes \*\//.test(r)) { const [, from] = /bytes (\d+)-/.exec(r); if (Number(from) !== up.got) return say(400, { error: { message: 'gap' } }), true; up.got += raw.length }
          if (up.got < up.size) return res.writeHead(308, up.got ? { range: `bytes=0-${up.got - 1}` } : {}), res.end(), true
          if (!up.id) { up.id = `yt${next()}`; S.videos.set(up.id, S.processing); posts.push({ platform: 'youtube', id: up.id, title: up.b.snippet.title, text: up.b.snippet.description, privacy: up.b.status.privacyStatus, kids: up.b.status.selfDeclaredMadeForKids, bytes: up.got }) }
          return say(200, { id: up.id }), true
        }
        if (path === '/upload/youtube/v3/thumbnails/set') { posts.find((x) => x.id === q.videoId).cover = raw.length; return say(200, {}), true }
        if (path === '/youtube/v3/videos') { const p = posts.find((x) => x.id === q.id), left = S.videos.get(q.id); if (q.part === 'status') { S.videos.set(q.id, left - 1); return say(200, { items: [{ id: q.id, status: { uploadStatus: left > 0 ? 'uploaded' : S.broken ? 'rejected' : 'processed', rejectionReason: S.broken ? 'copyright' : undefined, privacyStatus: S.forcePrivate ? 'private' : p.privacy } }] }), true } return say(200, { items: p ? [{ statistics: { viewCount: '1500', likeCount: '90', commentCount: '11' } }] : [] }), true }
        return false
      }

      /* X */
      if (host === 'api.x.com') {
        if (path === '/2/oauth2/token') { if (b.grant_type === 'refresh_token') { S.refreshed++; if (S.usedX?.has(b.refresh_token)) return say(400, { error: 'invalid_request', error_description: 'Value passed for the token was invalid.' }), true; (S.usedX ??= new Set()).add(b.refresh_token) } return grant() ? say(200, { access_token: token('x', S.xLife ?? 7200), refresh_token: `ref-${next()}`, expires_in: S.xLife ?? 7200, scope: 'tweet.read tweet.write users.read media.write offline.access' }) : say(400, { error: 'invalid_grant' }), true }
        if (path === '/2/oauth2/revoke') { S.revoked.push('x'); return say(200, { revoked: true }), true }
        if (!valid(bearer)) return say(401, { title: 'Unauthorized', status: 401 }), true
        if (path === '/2/users/me') return say(200, { data: { id: '9', name: 'Bakery', username: 'cornerbakery', public_metrics: { followers_count: 12 } } }), true
        if (path === '/2/media/upload/initialize') { const id = next(); S.uploads.set(id, { size: b.total_bytes, got: 0, type: b.media_type }); return say(200, { data: { id } }), true }
        const m = /^\/2\/media\/upload\/(\d+)\/(append|finalize)$/.exec(path)
        if (m?.[2] === 'append') { S.uploads.get(m[1]).got += b.media.size; return say(200, { data: {} }), true }
        if (m) { const up = S.uploads.get(m[1]); if (up.got !== up.size) return say(400, { detail: 'incomplete' }), true; S.videos.set(m[1], S.processing); return say(200, { data: { id: m[1], ...(up.type.startsWith('video') ? { processing_info: { state: 'pending', check_after_secs: 1 } } : {}) } }), true }
        if (path === '/2/media/upload') { const left = S.videos.get(q.media_id); S.videos.set(q.media_id, left - 1); return say(200, { data: { id: q.media_id, processing_info: { state: left > 0 ? 'in_progress' : 'succeeded', check_after_secs: 1 } } }), true }
        if (path === '/2/tweets') { if (posts.some((x) => x.platform === 'x' && x.text === b.text)) return say(403, { detail: 'You are not allowed to create a Tweet with duplicate content.', title: 'Forbidden' }), true; const id = next(); posts.push({ platform: 'x', id, text: b.text, media: b.media?.media_ids, key: req.headers['idempotency-key'] }); return say(201, { data: { id, text: b.text } }), true }
        if (/^\/2\/tweets\//.test(path)) return say(200, { data: { public_metrics: { impression_count: 200, like_count: 9, reply_count: 1, retweet_count: 2, quote_count: 1, bookmark_count: 3 } } }), true
      }

      /* Services that send email */
      if (host === 'us21.api.mailchimp.com') {
        if (bearer !== MAIL_KEYS.mailchimp) return say(401, { title: 'API Key Invalid', status: 401, detail: "Your API key may be invalid, or you've attempted to access the wrong datacenter." }), true
        if (path === '/3.0/') return say(200, { account_id: 'a1', login_id: '5', account_name: 'Corner Bakery' }), true
        if (path === '/3.0/file-manager/files') { if (!b.name || !/^[A-Za-z0-9+/=]+$/.test(b.file_data ?? '')) return say(400, { detail: 'bad file' }), true; const id = next(); return say(200, { id, full_size_url: `https://mcusercontent.com/a1/images/${id}.jpg` }), true }
        if (path === '/3.0/templates') { if (!b.name || b.name.length > 50 || !b.html) return say(400, { detail: 'The resource submitted could not be validated.', errors: [{ field: 'name', message: 'too long' }] }), true; const id = Number(next()); posts.push({ platform: 'mailchimp', id, title: b.name, html: b.html }); return say(200, { id, name: b.name }), true }
        return false
      }
      if (host === 'api.brevo.com') {
        if (req.headers['api-key'] !== MAIL_KEYS.brevo) return say(401, { code: 'unauthorized', message: 'Key not found' }), true
        if (path === '/v3/account') return say(200, { companyName: 'Corner Bakery', email: 'owner@bakery.example' }), true
        if (path === '/v3/senders') return say(200, { senders: [{ id: 1, name: 'Bakery', email: 'news@bakery.example', active: true }, { id: 2, name: 'Old', email: 'old@bakery.example', active: false }] }), true
        if (b.sender?.email !== 'news@bakery.example') return say(400, { code: 'invalid_parameter', message: 'Sender is invalid / inactive' }), true
        if (path === '/v3/smtp/templates') { const id = Number(next()); posts.push({ platform: 'brevo', id, title: b.templateName, subject: b.subject, html: b.htmlContent, active: b.isActive }); return say(201, { id }), true }
        if (path === '/v3/smtp/email') { const id = `<${next()}@smtp-relay.mailin.fr>`; posts.push({ platform: 'brevo', id, test: true, to: b.to[0].email, subject: b.subject, html: b.htmlContent, text: b.textContent }); return say(201, { messageId: id }), true }
        return false
      }
      if (host === 'api.sendgrid.com') {
        if (bearer !== MAIL_KEYS.sendgrid) return say(401, { errors: [{ message: 'authorization required', field: null }] }), true
        if (path === '/v3/scopes') return say(200, { scopes: S.scopes ?? ['mail.send', 'templates.create', 'templates.read'] }), true
        if (path === '/v3/verified_senders') return say(200, { results: [{ id: 1, from_email: 'news@bakery.example', from_name: 'Bakery', verified: true }, { id: 2, from_email: 'new@bakery.example', verified: false }] }), true
        if (path === '/v3/templates') return b.generation === 'dynamic' && b.name ? say(201, { id: `d-${next()}` }) : say(400, { errors: [{ message: 'bad' }] }), true
        const v = /^\/v3\/templates\/(d-\d+)\/versions$/.exec(path)
        if (v) { posts.push({ platform: 'sendgrid', id: v[1], title: b.name, subject: b.subject, html: b.html_content, text: b.plain_content }); return say(201, { id: next() }), true }
        if (path === '/v3/mail/send') {
          if (b.content[0].type !== 'text/plain' || b.content[1].type !== 'text/html' || !b.content.every((x) => x.value)) return say(400, { errors: [{ message: 'The content value must be a string at least one character in length.', field: 'content' }] }), true
          const id = next(); posts.push({ platform: 'sendgrid', id, test: true, to: b.personalizations[0].to[0].email, from: b.from.email, subject: b.subject, html: b.content[1].value, files: (b.attachments ?? []).map((f) => [f.content_id, f.type, f.disposition]) }); return say(202, '', { 'x-message-id': id }), true
        }
        return false
      }

      /* Websites that links in an email lead to */
      if (host === 'site.example') {
        if (path === '/' || path === '/shop') return say(200, 'hello'), true
        if (path === '/moved') return say(301, '', { location: 'https://site.example/shop' }), true
        if (path === '/round') return say(302, '', { location: '/round' }), true
        if (path === '/inside') return say(302, '', { location: 'http://192.168.0.1/admin' }), true
        if (path === '/picky') return say(req.method === 'HEAD' ? 405 : 200, ''), true
        if (path === '/members') return say(403, ''), true
        if (path === '/broken') return say(500, ''), true
        return say(404, ''), true
      }
      return false
    }
  })
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok))
  return Object.assign(S, { url: `http://127.0.0.1:${server.address().port}`, expire: (who) => { for (const [, t] of S.tokens) if (t.who === who) t.until = 0 }, stop: () => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)) } })
}
/** Made up, and put together here so that they never look like a real key that leaked. */
export const MAIL_KEYS = { mailchimp: `${'0a'.repeat(16)}-us21`, brevo: ['xkeysib', 'test'.repeat(8)].join('-'), sendgrid: ['SG', 'test'.repeat(5), 'test'.repeat(10)].join('.') }
export const KEYS = { CANVIO_META_APP_ID: 'meta-id', CANVIO_META_APP_SECRET: 'meta-secret-0123456789', CANVIO_TIKTOK_CLIENT_KEY: 'tt-id', CANVIO_TIKTOK_CLIENT_SECRET: 'tiktok-secret-0123456789', CANVIO_LINKEDIN_CLIENT_ID: 'li-id', CANVIO_LINKEDIN_CLIENT_SECRET: 'linkedin-secret-0123456789', CANVIO_PINTEREST_APP_ID: 'pin-id', CANVIO_PINTEREST_APP_SECRET: 'pinterest-secret-0123456789', CANVIO_YOUTUBE_CLIENT_ID: 'yt-id', CANVIO_YOUTUBE_CLIENT_SECRET: 'youtube-secret-0123456789', CANVIO_X_CLIENT_ID: 'x-id', CANVIO_X_CLIENT_SECRET: 'x-secret-01234567890' }
