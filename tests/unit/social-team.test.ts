import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { KEYS } from '../platforms.mjs'
import { backup } from '../../server/data.mjs'
import { ann, at, connect, film, find, make, out, pic, settled, setUp } from './social.kit'
import { Person, until, type Any } from './workspace.kit'

setUp()

describe('in a team', () => {
  let team: string, ed: Person, rev: Person, vic: Person, x: Any
  beforeEach(async () => {
    team = await ann.team(); [ed, rev, vic] = await Promise.all(['Ed', 'Rev', 'Vic'].map((n) => Person.join(at, n)))
    await ann.bring(team, ed, 'editor'); await ann.bring(team, rev, 'commenter'); await ann.bring(team, vic, 'viewer')
    x = (await connect(ann, 'x', team))[0]
  })
  const draft = (p: Person, extra = {}) => make(p, { team, text: 'Team post', targets: [{ accountId: x.id }], ...extra }), review = (p: Person, id: string, action: string, text = '') => p.post(`/social/posts/${id}/review`, { action, text, whenApproved: true })
  it('lets each role do its part and no more', async () => {
    const p = await draft(ed), out_ = await Person.join(at, 'Out')
    expect((await vic.post('/social/posts', { team, text: 'x' })).status).toBe(403)
    expect((await rev.patch(`/social/posts/${p.id}`, { text: 'x' })).status).toBe(403)
    expect((await ed.post(`/social/posts/${p.id}/publish`)).status).toBe(403)
    expect((await ed.post('/social/connect/x', { team })).status).toBe(403)
    expect((await ed.del(`/social/accounts/${x.id}`)).status).toBe(403)
    expect((await vic.get(`/social/posts/${p.id}`)).status).toBe(200)
    expect((await vic.post(`/social/posts/${p.id}/notes`, { text: 'hi' })).status).toBe(403)
    expect((await rev.post(`/social/posts/${p.id}/notes`, { text: 'hi' })).status).toBe(200)
    for (const r of [await out_.get(`/social/posts/${p.id}`), await out_.get(`/social?team=${team}`), await out_.del(`/social/accounts/${x.id}`), await out_.post(`/social/posts/${p.id}/publish`)]) expect(r.status).toBe(404)
    // An account of the team cannot be used from a personal space, not even by its own members.
    expect((await ed.post('/social/posts', { text: 'x', targets: [{ accountId: x.id }] })).status).toBe(404)
    await ann.patch('/social/settings', { team, publishers: [ed.me.id] })
    expect((await ed.post(`/social/posts/${p.id}/publish`)).status).toBe(200)
  })
  it('sends only after every step has approved, at the planned time', async () => {
    await ann.patch('/social/settings', { team, stages: [{ name: 'Words', people: [rev.me.id] }, { name: 'Final', people: [ann.me.id] }] })
    const p = await draft(ed, { publishAt: Date.now() + 1500, zone: 'UTC' })
    expect((await ann.post(`/social/posts/${p.id}/publish`)).body.code).toBe('review')
    expect((await review(ed, p.id, 'ask')).body).toMatchObject({ review: 'pending', stage: 0 })
    expect((await review(ed, p.id, 'approve')).status).toBe(403)
    expect((await review(ann, p.id, 'approve')).status).toBe(403)
    expect((await review(rev, p.id, 'approve')).body).toMatchObject({ review: 'pending', stage: 1 })
    expect(JSON.stringify((await ann.get('/notifications')).body)).toContain('social-review')
    expect((await review(ann, p.id, 'approve')).body).toMatchObject({ review: 'approved', status: 'scheduled' })
    expect(out.posts).toHaveLength(0)
    expect((await settled(ed, p.id)).status).toBe('published')
    expect(JSON.stringify((await ed.get('/notifications')).body)).toContain('social-approved')
  })
  it('asks for changes and rejects with a reason, and a changed post needs approval again', async () => {
    await ann.patch('/social/settings', { team, stages: [{ name: 'Check', people: [ann.me.id] }] })
    const p = await draft(ed)
    await review(ed, p.id, 'ask')
    expect((await review(ann, p.id, 'changes')).status).toBe(400)
    expect((await review(ann, p.id, 'changes', 'Shorter please')).body.review).toBe('changes')
    expect(JSON.stringify((await ed.get('/notifications')).body)).toContain('Shorter please')
    await ed.patch(`/social/posts/${p.id}`, { text: 'Short' }); await review(ed, p.id, 'ask')
    expect((await review(ann, p.id, 'approve')).body.review).toBe('approved')
    expect((await ed.patch(`/social/posts/${p.id}`, { text: 'Short' })).body.review).toBe('approved')
    const changed = (await ed.patch(`/social/posts/${p.id}`, { text: 'Something else' })).body
    expect([changed.review, changed.message]).toEqual(['none', expect.stringMatching(/approval again/)])
    expect((await ann.post(`/social/posts/${p.id}/publish`)).status).toBe(409)
    await review(ed, p.id, 'ask')
    expect((await review(ann, p.id, 'reject', 'Not our style')).body.review).toBe('rejected')
  })
  it('asks the assigned reviewer where a team has no fixed steps', async () => {
    const p = await draft(ed, { reviewers: [rev.me.id], assigneeId: ed.me.id })
    await review(ed, p.id, 'ask')
    expect((await review(rev, p.id, 'approve')).body.review).toBe('approved')
    expect((await ed.post(`/social/posts/${p.id}/publish`)).status).toBe(403)
    expect((await ann.post(`/social/posts/${p.id}/publish`)).status).toBe(200)
  })
  it('refuses changes that would overwrite someone else\'s', async () => {
    const p = await draft(ed)
    await ann.patch(`/social/posts/${p.id}`, { rev: p.rev, text: 'Ann was here' })
    expect((await ed.patch(`/social/posts/${p.id}`, { rev: p.rev, text: 'Ed too' })).body.code).toBe('changed')
  })
})

describe('organising and measuring', () => {
  it('keeps campaigns, saved texts and files', async () => {
    const c = (await ann.post('/social/campaigns', { name: 'Spring', startsAt: 1000, endsAt: 2000, tags: ['#Spring'] })).body
    expect((await ann.patch(`/social/campaigns/${c.id}`, { endsAt: 500 })).status).toBe(400)
    const f = await pic(ann, `?campaign=${c.id}`), [x] = await connect(ann, 'x'), p = await make(ann, { text: 'a', campaignId: c.id, media: [f], targets: [{ accountId: x.id }] })
    expect((await ann.get('/social/media')).body[0]).toMatchObject({ id: f.id, campaigns: [c.id], platforms: ['x'], posts: [{ id: p.id }] })
    await ann.post('/social/saved', { type: 'hashtags', name: 'Bread', data: { tags: ['#bread', 'sour dough', 'bread'] } })
    expect((await ann.post('/social/saved', { type: 'label', name: 'New', data: { color: 'red' } })).status).toBe(400)
    const s = (await ann.get('/social')).body
    expect(s.saved[0].data.tags).toEqual(['bread', 'sourdough'])
    expect(s.campaigns[0].posts).toEqual({ draft: 1 })
    await ann.del(`/social/campaigns/${c.id}`)
    expect((await ann.get(`/social/posts/${p.id}`)).body.campaignId).toBeNull()
  })
  it('keeps files that a post uses, and clears those nothing uses', async () => {
    const used = await pic(ann), loose = await pic(ann), p = await make(ann, { media: [used] })
    at.work.db.run('UPDATE assets SET updated_at = 1'); at.work.db.run('UPDATE social_media SET at = 1')
    await at.work.tidy()
    expect((await ann.get(`/social/media/${used.id}`)).status).toBe(200)
    expect((await ann.get(`/social/media/${loose.id}`)).status).toBe(404)
    const copy = (await ann.post(`/social/posts/${p.id}/copy`)).body
    await ann.del(`/social/posts/${p.id}`)
    expect((await ann.get(`/social/media/${used.id}`)).status).toBe(200)
    expect(copy.media[0].id).toBe(used.id)
    const ben = await Person.join(at, 'Ben')
    expect((await ben.get(`/social/media/${used.id}`)).status).toBe(404)
    expect((await ben.post('/social/posts', { media: [{ id: used.id }] })).status).toBe(404)
  })
  it('collects the numbers a platform gives and leaves the others open', async () => {
    await connect(ann, 'youtube'); const l = await connect(ann, 'linkedin'), p = await make(ann, { text: 'Count', media: [await film(ann)], targets: [{ accountId: find(l, 'youtube').id, options: { title: 'Count', madeForKids: false } }, { accountId: find(l, 'linkedin').id }] })
    await ann.post(`/social/posts/${p.id}/publish`); await settled(ann, p.id)
    for (const a of l) expect((await ann.post(`/social/accounts/${a.id}/numbers`)).status).toBe(200)
    const { posts, followers } = (await ann.get('/social/numbers')).body, of = (x: string) => posts.find((q: Any) => q.platform === x)
    expect(of('youtube').numbers).toMatchObject({ views: 1500, likes: 90, engagement: 101, reach: null })
    expect(of('linkedin').none).toMatch(/personal profiles/)
    expect(Object.values(of('linkedin').numbers).every((v) => v === null)).toBe(true)
    expect(followers.find((f: Any) => f.accountId === find(l, 'youtube').id).days[0].followers).toBe(1200)
  })
  it('takes messages only with a valid signature', async () => {
    const [t] = await connect(ann, 'tiktok'), body = JSON.stringify({ event: 'authorization.removed', user_openid: 'tt-1' }), when = Math.floor(Date.now() / 1000), sign = (s: number, k = KEYS.CANVIO_TIKTOK_CLIENT_SECRET) => `t=${s},s=${createHmac('sha256', k).update(`${s}.${body}`).digest('hex')}`
    const hook = (sig: string) => fetch(`${at.url}/api/workspace/social/hooks/tiktok`, { method: 'POST', headers: { 'tiktok-signature': sig }, body }).then((r) => r.status)
    expect(await hook(sign(when, 'wrong'))).toBe(403)
    expect(await hook(sign(when - 4000))).toBe(403)
    out.expire('tiktok'); out.trouble.push({ match: /oauth\/token/, times: 9, status: 400, body: { error: 'invalid_grant' } })
    expect(await hook(sign(when))).toBe(200)
    await until(async () => (await ann.get('/social')).body.accounts.find((a: Any) => a.id === t.id).status === 'expired', 'the account to end')
    const meta = (q: string) => fetch(`${at.url}/api/workspace/social/hooks/meta?${q}`)
    expect(await (await meta('hub.mode=subscribe&hub.verify_token=verify-me-0123456789&hub.challenge=42')).text()).toBe('42')
    expect((await meta('hub.mode=subscribe&hub.verify_token=no&hub.challenge=42')).status).toBe(403)
  })
  it('leaves no keys in a backup that also holds the secret', async () => {
    await connect(ann, 'x')
    const into = mkdtempSync(join(tmpdir(), 'canvio-backup-')), b = await backup(at.dir, into), db = new DatabaseSync(join(b.folder, 'canvio.db'), { readOnly: true })
    expect({ ...db.prepare('SELECT secrets, status FROM social_accounts').get() }).toEqual({ secrets: null, status: 'expired' })
    db.close(); rmSync(into, { recursive: true, force: true })
    expect((await ann.get('/social')).body.accounts[0].status).toBe('ok')
  })
})
