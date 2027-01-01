import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FAST, ann, at, connect, film, find, make, out, pic, restart, settled, setUp } from './social.kit'
import { sleep, until, type Any } from './workspace.kit'

setUp()

describe('when something goes wrong', () => {
  const ready = async (extra = {}) => { const [x] = await connect(ann, 'x'); return make(ann, { text: 'Hello', targets: [{ accountId: x.id }], ...extra }) }
  it('tries again after trouble at the platform', async () => {
    const p = await ready({ media: [await pic(ann)] })
    out.trouble.push({ match: /media\/upload\/initialize/, times: 2, status: 503 })
    await ann.post(`/social/posts/${p.id}/publish`)
    const done = await settled(ann, p.id)
    expect(done.status).toBe('published')
    expect(done.log.filter((l: Any) => /Next try/.test(l.text))).toHaveLength(2)
  })
  it('waits when a platform asks it to', async () => {
    const p = await ready()
    out.trouble.push({ match: /POST api.x.com\/2\/tweets/, status: 429, headers: { 'retry-after': '60' } })
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).status).toBe('published')
    expect(out.posts).toHaveLength(1)
  })
  it('never says published, and never sends twice, when the answer gets lost', async () => {
    const [li] = await connect(ann, 'linkedin'), p = await make(ann, { text: 'Lost', targets: [{ accountId: li.id }] })
    out.trouble.push({ match: /rest\/posts/, drop: true })
    await ann.post(`/social/posts/${p.id}/publish`)
    const done = await settled(ann, p.id)
    expect([done.status, done.targets[0].code]).toEqual(['failed', 'unsure'])
    expect(done.targets[0].error).toMatch(/not certain/)
    expect(out.calls.filter((c) => c.path === '/rest/posts')).toHaveLength(1)
  })
  it('asks Instagram what became of a lost answer', async () => {
    const l = await connect(ann, 'meta'), p = await make(ann, { text: 'Lost reel', media: [await film(ann)], targets: [{ accountId: find(l, 'instagram').id, format: 'reel' }] })
    out.trouble.push({ match: /media_publish/, drop: true, after: true })
    await ann.post(`/social/posts/${p.id}/publish`)
    const done = await settled(ann, p.id)
    expect([done.status, out.posts.length]).toEqual(['published', 1])
    expect(done.targets[0].url).toContain('instagram.com/p/')
  })
  it('does not send again after a crash in the middle of the last step', async () => {
    const p = await ready(), t = p.targets[0].id, dir = at.dir
    // The server dies right after sending: a taken job, and a step that says "sent". The answer never comes.
    const held = new Promise<never>(() => undefined), was = globalThis.fetch
    await at.stop(true)
    await restart({ dir, options: { ...FAST, fetch: async (u: string, o: Any) => { if (String(u).includes('/2/tweets')) await held; return was(u, o) } } })
    await ann.post(`/social/posts/${p.id}/publish`)
    await until(() => at.work.db.get('SELECT step FROM social_targets WHERE id = ?', t)?.step, 'the last step')
    await at.stop(true)
    const db = new DatabaseSync(join(dir, 'canvio.db')); db.exec('UPDATE social_jobs SET locked_until = 1'); db.close()
    await restart({ dir })
    const done = await settled(ann, p.id)
    expect([done.targets[0].code, out.posts.length]).toEqual(['unsure', 0])
    // Whoever has looked at the account can decide to send it after all.
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).status).toBe('published')
  })
  it('asks to connect again when a renewal is turned down without a reason', async () => {
    const p = await ready()
    for (const t of out.tokens.values()) t.until = 0
    out.trouble.push({ match: /oauth2\/token/, status: 400 })
    await ann.post(`/social/posts/${p.id}/publish`)
    const done = await settled(ann, p.id), [a] = (await ann.get('/social')).body.accounts
    expect([done.status, done.targets[0].code, a.status === 'ok']).toEqual(['failed', 'auth', false])
    expect(done.targets[0].error).toMatch(/Connect the account again/)
  })
  it('renews a key that ran out, once for all, and carries on', async () => {
    const [x] = await connect(ann, 'x'), a = await make(ann, { text: 'One', targets: [{ accountId: x.id }] }), b = await make(ann, { text: 'Two', targets: [{ accountId: x.id }] })
    out.expire('x')
    await Promise.all([a, b].map((p) => ann.post(`/social/posts/${p.id}/publish`)))
    expect((await Promise.all([a, b].map((p) => settled(ann, p.id)))).map((p) => p.status)).toEqual(['published', 'published'])
    expect(out.refreshed).toBe(1)
  })
  it('says that an account has to be connected again, and sends after that', async () => {
    const [li] = await connect(ann, 'linkedin'), p = await make(ann, { text: 'Hello', targets: [{ accountId: li.id }] })
    out.expire('linkedin')
    await ann.post(`/social/posts/${p.id}/publish`)
    const done = await settled(ann, p.id)
    expect([done.status, done.targets[0].code]).toEqual(['failed', 'auth'])
    expect((await ann.get('/social')).body.accounts[0].status).toBe('expired')
    expect(JSON.stringify((await ann.get('/notifications')).body)).toContain('social-account')
    expect((await ann.post(`/social/posts/${p.id}/publish`)).status).toBe(422)
    await connect(ann, 'linkedin')
    expect((await ann.get('/social')).body.accounts).toHaveLength(1)
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).status).toBe('published')
  })
  it('reports a refusal in plain words, and a retry only sends what is missing', async () => {
    await connect(ann, 'meta'); const l = await connect(ann, 'youtube'), p = await make(ann, { text: 'Film', media: [await film(ann)], targets: [{ accountId: find(l, 'facebook').id }, { accountId: find(l, 'youtube').id, options: { title: 'Film', madeForKids: false } }] })
    out.trouble.push({ match: /upload\/youtube\/v3\/videos/, status: 403, body: { error: { code: 403, message: 'no', errors: [{ reason: 'forbidden' }] } } })
    await ann.post(`/social/posts/${p.id}/publish`)
    let done = await settled(ann, p.id)
    expect(done.targets.map((t: Any) => t.status)).toEqual(['published', 'failed'])
    expect(done.targets[1].error).toMatch(/YouTube did not accept/)
    await ann.post(`/social/posts/${p.id}/publish`)
    done = await until(async () => { const { body } = await ann.get(`/social/posts/${p.id}`); return body.status === 'published' && body }, 'the retry')
    expect(out.posts.map((x) => x.platform)).toEqual(['facebook', 'youtube'])
  })
  it('explains the limits of an app TikTok has not reviewed', async () => {
    const [t] = await connect(ann, 'tiktok'), p = await make(ann, { text: 'Clip', media: [await film(ann)], targets: [{ accountId: t.id, options: { privacy: 'PUBLIC_TO_EVERYONE', agreed: true } }] })
    out.unaudited = true
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).targets[0].error).toMatch(/not reviewed this app/)
  })
  it('says when YouTube made a video private', async () => {
    const [y] = await connect(ann, 'youtube'), p = await make(ann, { text: 'Clip', media: [await film(ann)], targets: [{ accountId: y.id, options: { title: 'Clip', madeForKids: true } }] })
    out.forcePrivate = true
    await ann.post(`/social/posts/${p.id}/publish`)
    expect((await settled(ann, p.id)).targets[0].note).toMatch(/private instead of public/)
  })
  it('calls off and moves planned posts', async () => {
    const p = await ready(), when = Date.now() + 300
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: when, zone: 'UTC' })
    expect((await ann.post(`/social/posts/${p.id}/cancel`)).body.status).toBe('draft')
    await sleep(500)
    expect(out.posts).toHaveLength(0)
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 1e7, zone: 'UTC' })
    await ann.post(`/social/posts/${p.id}/schedule`, { publishAt: Date.now() + 300, zone: 'UTC' })
    expect((await settled(ann, p.id)).status).toBe('published')
    expect(out.posts).toHaveLength(1)
  })
})
