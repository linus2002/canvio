import { describe, expect, it } from 'vitest'
import { ann, at, connect, env, film, find, login, make, out, pic, restart, settled, setUp } from './social.kit'
import { Person, sleep, type Any } from './workspace.kit'

setUp()

describe('connecting', () => {
  it('connects chosen Pages with Instagram, and keeps their keys out of answers and readable storage', async () => {
    const q = await login(ann, 'meta'), { accounts } = (await ann.get(`/social/choices/${q.get('choose')}`)).body
    expect(accounts.map((a: Any) => [a.platform, a.name, !!a.blocked])).toEqual([['facebook', 'Corner Bakery', false], ['instagram', 'Corner Bakery', false], ['facebook', 'Old Page', true]])
    await ann.post(`/social/choices/${q.get('choose')}`, { accounts: ['facebook:111', 'facebook:112'] })
    const { body, status } = await ann.get('/social')
    expect(status).toBe(200)
    expect(body.accounts.map((a: Any) => a.name)).toEqual(['Corner Bakery'])
    expect(JSON.stringify(body)).not.toMatch(/tok-|secret/)
    const row = at.work.db.get('SELECT * FROM social_accounts')
    expect(Buffer.from(row.secrets).toString('latin1')).not.toContain('tok-')
    expect(Object.values(row).filter((v) => typeof v === 'string').join()).not.toContain('tok-')
    expect((await ann.get(`/social/choices/${q.get('choose')}`)).status).toBe(404)
  })
  it.each([['tiktok', 'tiktok'], ['linkedin', 'linkedin'], ['pinterest', 'pinterest'], ['youtube', 'youtube'], ['x', 'x']])('connects %s', async (name, id) => { expect(find(await connect(ann, name), id)?.status).toBe('ok') })
  it('stops when someone says no, and refuses a login that belongs to someone else', async () => {
    expect((await login(ann, 'x', undefined, false)).get('problem')).toMatch(/not allowed/)
    const ben = await Person.join(at, 'Ben'), { url } = (await ann.post('/social/connect/x')).body, state = new URL(url).searchParams.get('state')
    const r = await fetch(`${at.url}/api/workspace/social/connect/x/callback?code=c&state=${state}`, { redirect: 'manual', headers: { cookie: ben.cookie } })
    expect(r.headers.get('location')).toMatch(/problem=/)
    expect(at.work.db.get('SELECT COUNT(*) AS n FROM social_accounts').n).toBe(0)
  })
  it('says what is missing when a platform is not set up', async () => {
    await at.stop(); await restart({ env: { CANVIO_X_CLIENT_ID: 'a' }, fresh: true })
    const r = await ann.post('/social/connect/x')
    expect([r.status, r.body.code]).toEqual([409, 'not-set-up'])
    expect((await ann.get('/social')).body.platforms.every((p: Any) => !p.ready)).toBe(true)
  })
  it('ends the connection at the platform too, and puts planned posts back', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'Later', targets: [{ accountId: x.id }] })
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 86_400_000, zone: 'UTC' })
    const r = await ann.del(`/social/accounts/${x.id}`)
    expect(r.body).toMatchObject({ told: true, back: 1 })
    expect(out.revoked).toEqual(['x'])
    expect((await ann.get(`/social/posts/${p.id}`)).body).toMatchObject({ status: 'draft', targets: [] })
  })
})

describe('sending', () => {
  it('sends one post to seven platforms, each in its own way', async () => {
    let list: Any[] = []
    for (const p of ['meta', 'tiktok', 'linkedin', 'pinterest', 'youtube', 'x']) list = await connect(ann, p)
    const v = await film(ann, 9_000_000), p = await make(ann, {
      text: 'Fresh bread (today) #bakery', link: 'https://example.com/bread', media: [v],
      targets: [{ accountId: find(list, 'facebook').id }, { accountId: find(list, 'instagram').id, format: 'reel' }, { accountId: find(list, 'tiktok').id, options: { privacy: 'PUBLIC_TO_EVERYONE', agreed: true, allowComments: true } }, { accountId: find(list, 'linkedin').id }, { accountId: find(list, 'pinterest').id, options: { boardId: 'board-1', title: 'Bread' } }, { accountId: find(list, 'youtube').id, format: 'short', options: { title: 'Bread', madeForKids: false } }, { accountId: find(list, 'x').id, text: 'Bread!' }],
    })
    expect((await ann.post(`/social/posts/${p.id}/publish`)).body.status).toBe('publishing')
    const done = await settled(ann, p.id)
    expect(done.targets.map((t: Any) => [t.platform, t.status, t.error])).toEqual(['facebook', 'instagram', 'tiktok', 'linkedin', 'pinterest', 'youtube', 'x'].map((x) => [x, 'published', null]))
    expect(done.targets.every((t: Any) => /^https:\/\//.test(t.url))).toBe(true)
    const of = (id: string) => out.posts.find((x) => x.platform === id)
    expect(of('youtube')).toMatchObject({ title: 'Bread', bytes: 9_000_000, kids: false })
    expect(of('tiktok')).toMatchObject({ bytes: 9_000_000, info: { disable_comment: false, disable_duet: true } })
    expect(of('linkedin').text).toContain('\\(today\\) {hashtag|\\#|bakery}')
    expect(of('x').text).toBe('Bread!\n\nhttps://example.com/bread')
    expect(of('pinterest')).toMatchObject({ board: 'board-1', link: 'https://example.com/bread' })
    expect(out.posts).toHaveLength(7)
    const notes = (await ann.get('/notifications')).body
    expect(JSON.stringify(notes)).toContain('social-published')
  })
  it('sends pictures: several to Facebook, a carousel to Instagram through signed addresses', async () => {
    await at.stop(); await restart({ env: env({ CANVIO_PUBLIC_URL: 'https://canvio.example' }), fresh: true })
    const l = await connect(ann, 'meta'), p = await make(ann, { text: 'Two', media: [await pic(ann), await pic(ann)], targets: [{ accountId: find(l, 'facebook').id }, { accountId: find(l, 'instagram').id, format: 'feed' }] })
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).status).toBe('published')
    expect(out.posts.find((x) => x.platform === 'facebook').media).toHaveLength(2)
    expect(out.posts.find((x) => x.platform === 'instagram')).toMatchObject({ type: 'CAROUSEL', children: 2 })
    const url = new URL(out.calls.find((c) => c.b.image_url)!.b.image_url)
    expect(url.origin).toBe('https://canvio.example')
    const got = await fetch(at.url + url.pathname)
    expect([got.status, got.headers.get('content-type')]).toEqual([200, 'image/jpeg'])
    expect((await fetch(at.url + url.pathname, { method: 'HEAD' })).status).toBe(200)
    expect((await fetch(`${at.url}${url.pathname.slice(0, -3)}abc`)).status).toBe(404)
  })
  it('sends at the planned time by itself, once', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'On time', targets: [{ accountId: x.id }] }), when = Date.now() + 700
    expect((await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: when, zone: 'Europe/Amsterdam' })).body.status).toBe('scheduled')
    await sleep(300)
    expect(out.posts).toHaveLength(0)
    const done = await settled(ann, p.id)
    expect(done.publishedAt).toBeGreaterThanOrEqual(when)
    await sleep(200)
    expect(out.posts).toHaveLength(1)
    expect(at.work.db.get("SELECT COUNT(*) AS n FROM social_jobs WHERE post_id = ? OR kind = 'target'", p.id).n).toBe(0)
  })
  it('keeps the plan through a restart', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'After a restart', targets: [{ accountId: x.id }] })
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 500, zone: 'UTC' })
    const dir = at.dir
    await at.stop(true)
    await sleep(700)
    expect(out.posts).toHaveLength(0)
    await restart({ dir })
    expect((await settled(ann, p.id)).status).toBe('published')
    expect(out.posts).toHaveLength(1)
  })
  it('does not send a post that is hours late, and says so', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'Good morning', targets: [{ accountId: x.id }] })
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 86_400_000, zone: 'UTC' })
    at.work.db.run('UPDATE social_jobs SET run_at = ? WHERE post_id = ?', Date.now() - 3 * 3_600_000, p.id)
    at.work.social.add('account', Date.now() + 1e9)
    const done = await settled(ann, p.id)
    expect([done.status, done.targets[0].code, out.posts.length]).toEqual(['failed', 'missed', 0])
  })
  it('makes the next post of a series', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'Every day', targets: [{ accountId: x.id }] })
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 200, zone: 'UTC', repeat: { every: 'day', interval: 1 } })
    await settled(ann, p.id)
    const { posts } = (await ann.get('/social/posts?status=scheduled')).body
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ text: 'Every day', seriesId: p.id, repeat: { every: 'day' } })
    expect(posts[0].publishAt - Date.now()).toBeGreaterThan(23 * 3_600_000)
  })
  it('refuses what a platform would refuse before anything is sent', async () => {
    const [x] = await connect(ann, 'x'), p = await make(ann, { text: 'a'.repeat(300), targets: [{ accountId: x.id }] }), r = await ann.post(`/social/posts/${p.id}/publish`)
    expect([r.status, r.body.code]).toEqual([422, 'content'])
    expect((await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 1e6, zone: 'UTC' })).status).toBe(422)
  })
})
