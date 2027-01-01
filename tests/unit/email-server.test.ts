import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isPublic, linkChecker } from '../../server/email/links.mjs'
import { MAIL_KEYS, platforms, type Platforms } from '../platforms.mjs'
import { Person, rewind, run, until, type Any, type Running } from './workspace.kit'

/* Emails on the server: connections to sending services, the link check and approval. The services are stand-ins. */

let at: Running, out: Platforms, ann: Person
beforeEach(async () => { out = await platforms(); at = await run({ env: { CANVIO_SOCIAL_TEST_HOST: out.url } }); ann = await Person.join(at, 'Ann') })
afterEach(async () => { await at.stop(); await out.stop() })

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64')
const html = '<!doctype html><html><body><table role="presentation"><tr><td>Hello reader</td></tr></table></body></html>'
const withPicture = html.replace('Hello', '<img src="cid:picture1@email" alt="A cake"> Hello'), files = [{ cid: 'picture1@email', name: 'cake.png', mime: 'image/png', data: PNG }]
const mail = (extra: object = {}) => ({ title: 'Spring news', subject: 'Spring is here', html, text: 'Hello reader', from: 'news@bakery.example', ...extra })
const connect = async (p: Person, service: keyof typeof MAIL_KEYS, teamId?: string): Promise<Any> => { const r = await p.post('/email/services', { service, key: MAIL_KEYS[service], teamId }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return r.body }
const face = { title: 'Spring news', width: 600, height: 750, pageCount: 1 }
const doc = (words: string) => ({ email: { subject: words, blocks: [] } })
const emailOf = (p: Person, extra: object = {}) => p.project({ kind: 'email', categoryId: 'email', title: 'Spring news', width: 600, height: 750, content: doc('first'), ...extra })

describe('connections to sending services', () => {
  it('prove the key first, and never give it back', async () => {
    const c = await connect(ann, 'brevo')
    expect(c).toMatchObject({ service: 'brevo', name: 'Brevo', account: 'Corner Bakery', can: ['template', 'test'], pictures: 'web', broken: false })
    expect(c.senders).toEqual([{ email: 'news@bakery.example', name: 'Bakery' }]) // only senders the service has confirmed
    const list = (await ann.get('/email/services')).body
    expect(list).toHaveLength(1)
    expect(JSON.stringify([c, list])).not.toContain(MAIL_KEYS.brevo.slice(0, 16))
    const db = new DatabaseSync(join(at.dir, 'canvio.db')), row = db.prepare('SELECT * FROM email_services').get() as Any, log = db.prepare('SELECT * FROM audit').all()
    db.close()
    expect(Buffer.from(row.secret).includes(MAIL_KEYS.brevo)).toBe(false)
    expect(JSON.stringify(log)).not.toContain(MAIL_KEYS.brevo); expect(JSON.stringify(log)).toContain('email service connected')
  })
  it('refuse keys that are wrong, in words that say what to do', async () => {
    expect((await ann.post('/email/services', { service: 'brevo', key: 'something else entirely' })).body.error).toMatch(/does not look like a key from Brevo/)
    expect(out.calls).toHaveLength(0) // nothing was asked with it
    const r = await ann.post('/email/services', { service: 'mailchimp', key: `${'ff'.repeat(16)}-us21` })
    expect([r.status, r.body.error]).toEqual([422, 'Mailchimp did not accept the key. Make a new one and connect again.'])
    expect((await ann.post('/email/services', { service: 'pigeons', key: 'a'.repeat(30) })).status).toBe(400)
    await out.trouble.push({ match: /scopes/, times: 1, status: 200, body: { scopes: ['stats.read'] } })
    expect((await ann.post('/email/services', { service: 'sendgrid', key: MAIL_KEYS.sendgrid })).body.error).toMatch(/may not send mail or make templates/)
    expect((await ann.get('/email/services')).body).toEqual([])
  })
  it('belong to one person, or to a team where roles decide', async () => {
    const own = await connect(ann, 'brevo'), bob = await Person.join(at, 'Bob'), eve = await Person.join(at, 'Eve'), cas = await Person.join(at, 'Cas'), team = await ann.team()
    await ann.bring(team, bob, 'editor'); await ann.bring(team, cas, 'viewer')
    expect((await bob.post(`/email/services/${own.id}/test`, mail({ to: 'a@b.example' }))).status).toBe(404)
    expect((await bob.del(`/email/services/${own.id}`)).status).toBe(404)
    const c = await connect(ann, 'sendgrid', team)
    expect((await bob.post('/email/services', { service: 'sendgrid', key: MAIL_KEYS.sendgrid, teamId: team })).status).toBe(403)
    expect((await bob.get(`/email/services?team=${team}`)).body).toMatchObject([{ id: c.id, mine: false }])
    expect((await bob.post(`/email/services/${c.id}/template`, mail())).status).toBe(200)
    expect((await bob.del(`/email/services/${c.id}`)).status).toBe(403)
    expect((await cas.post(`/email/services/${c.id}/template`, mail())).status).toBe(403)
    expect((await eve.get(`/email/services?team=${team}`)).status).toBe(404)
    expect((await eve.post(`/email/services/${c.id}/template`, mail())).status).toBe(404)
    expect((await new Person(at).get('/email/services')).status).toBe(401)
    expect((await ann.del(`/email/services/${c.id}`)).status).toBe(200)
    expect((await bob.get(`/email/services?team=${team}`)).body).toEqual([])
  })
  it('survive a restart, and ask for a new key when the old one ends', async () => {
    const c = await connect(ann, 'brevo')
    await at.stop(true); at = await run({ dir: at.dir, env: { CANVIO_SOCIAL_TEST_HOST: out.url } }); ann.at = at
    expect((await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example' }))).body).toMatchObject({ accepted: true })
    out.trouble.push({ match: /brevo/, times: 1, status: 401, body: { message: 'Key not found' } })
    const r = await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example' }))
    expect([r.status, r.body.code]).toEqual([409, 'reconnect']); expect((await ann.get('/email/services')).body[0].broken).toBe(true)
    expect((await ann.post('/email/services', { service: 'brevo', key: MAIL_KEYS.brevo, replace: c.id })).body).toMatchObject({ id: c.id, broken: false })
  })
})

describe('what goes to a service', () => {
  it('Mailchimp keeps the pictures and gets a template that uses them', async () => {
    const c = await connect(ann, 'mailchimp'), r = await ann.post(`/email/services/${c.id}/template`, mail({ html: withPicture, files, title: 'A name that is far longer than the fifty letters Mailchimp takes' }))
    expect(r.status).toBe(200)
    const p = out.posts.find((x) => x.platform === 'mailchimp') as Any
    expect(p.html).toMatch(/<img src="https:\/\/mcusercontent\.com\/a1\/images\/\d+\.jpg" alt="A cake">/); expect(p.title).toHaveLength(50)
    expect((await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example' }))).body.error).toMatch(/Mailchimp cannot do this/)
  })
  it('Brevo gets a template that is not active, and pictures have to be on the web', async () => {
    const c = await connect(ann, 'brevo')
    expect((await ann.post(`/email/services/${c.id}/template`, mail({ html: withPicture, files }))).body.error).toMatch(/Put them on the web first/)
    expect((await ann.post(`/email/services/${c.id}/template`, mail({ from: '' }))).body.error).toMatch(/who the email comes from/)
    expect((await ann.post(`/email/services/${c.id}/template`, mail({ from: 'boss@other.example' }))).body.error).toMatch(/confirmed/)
    expect((await ann.post(`/email/services/${c.id}/template`, mail())).status).toBe(200)
    expect(out.posts).toMatchObject([{ platform: 'brevo', title: 'Spring news', subject: 'Spring is here', active: false }])
  })
  it('SendGrid attaches the pictures of a test and sends it to one address', async () => {
    const c = await connect(ann, 'sendgrid'), r = await ann.post(`/email/services/${c.id}/test`, mail({ html: withPicture, files, to: 'me@home.example' }))
    expect(r.body).toEqual({ accepted: true, id: expect.any(String) })
    expect(out.posts).toMatchObject([{ platform: 'sendgrid', test: true, to: 'me@home.example', from: 'news@bakery.example', files: [['picture1@email', 'image/png', 'inline']] }])
    expect((await ann.post(`/email/services/${c.id}/template`, mail())).body).toMatchObject({ id: expect.stringMatching(/^d-/) })
  })
  it('is never called sent when the service did not say so, and is not sent twice', async () => {
    const c = await connect(ann, 'sendgrid')
    out.trouble.push({ match: /mail\/send/, times: 1, drop: true })
    const r = await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example' }))
    expect([r.status, r.body.code]).toEqual([502, 'unsure']); expect(r.body.accepted).toBeUndefined()
    expect(out.calls.filter((x) => x.path === '/v3/mail/send')).toHaveLength(1)
    out.trouble.length = 0
    out.trouble.push({ match: /mail\/send/, times: 1, status: 429, headers: { 'retry-after': '30' } })
    expect((await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example' }))).status).toBe(429)
  })
  it('is looked through before it leaves', async () => {
    const c = await connect(ann, 'sendgrid'), send = async (x: object) => (await ann.post(`/email/services/${c.id}/test`, mail({ to: 'me@home.example', ...x }))).status
    expect(await send({ html: html.replace('Hello', '<script>alert(1)</script>') })).toBe(400)
    expect(await send({ html: html.replace('<td>', '<td onclick="x()">') })).toBe(400)
    expect(await send({ html: 'short' })).toBe(400)
    expect(await send({ to: 'nobody' })).toBe(400)
    expect(await send({ files: [{ ...files[0], data: Buffer.from('<svg onload=x>').toString('base64') }] })).toBe(400)
    expect(await send({ files: [{ ...files[0], cid: '../x' }] })).toBe(400)
    expect(await send({ files: [{ ...files[0], mime: 'text/html' }] })).toBe(400)
    expect(await send({ subject: '' })).toBe(400)
    expect(out.posts).toHaveLength(0)
  })
})

describe('the link check', () => {
  it('opens every address and says what is wrong with it', async () => {
    const S = 'https://site.example', r = await ann.post('/email/links', { links: [`${S}/`, `${S}/moved`, `${S}/gone`, `${S}/round`, `${S}/inside`, `${S}/picky`, `${S}/members`, `${S}/broken`, 'http://127.0.0.1/', 'http://localhost:5173/', 'https://user:pass@site.example/', 'file:///etc/passwd', 'nonsense', 5] })
    const by = Object.fromEntries(r.body.links.map((l: Any) => [l.url.replace(S, ''), l]))
    expect(Object.entries(by).filter(([, l]) => (l as Any).ok).map(([u]) => u)).toEqual(['/', '/moved', '/picky', '/members'])
    expect(by['/gone'].why).toMatch(/does not exist/); expect(by['/round'].why).toMatch(/keeps sending/); expect(by['/inside'].why).toMatch(/cannot be checked/); expect(by['/broken'].why).toMatch(/problem/); expect(by['/members'].why).toMatch(/does not let CANVIO look/)
    expect(out.calls.map((c) => c.host)).not.toContain('127.0.0.1'); expect(out.calls.some((c) => c.host.startsWith('localhost'))).toBe(false)
    expect((await new Person(at).post('/email/links', { links: [`${S}/`] })).status).toBe(401)
  })
  it('never reaches the inside of the network, whatever a name leads to', async () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '2002:7f00:1::', '2001:db8::1', 'not an address']) expect(isPublic(ip), ip).toBe(false)
    for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) expect(isPublic(ip), ip).toBe(true)
    const find = (list: string[]) => ((_h: string, _o: unknown, done: (e: null, l: Any[]) => void) => done(null, list.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })))) as Any
    for (const list of [['127.0.0.1'], ['169.254.169.254'], ['1.1.1.1', '10.0.0.5'], ['::1']]) expect((await linkChecker({ find: find(list), ms: 1500 })(['http://harmless.example/']))[0]).toMatchObject({ ok: false, why: expect.stringMatching(/not on the open internet/) })
    const [a, b] = await linkChecker({ find: find([]), ms: 1500 })(['http://[::1]/', 'http://2130706433/'])
    expect([a.ok, b.ok]).toEqual([false, false])
  })
})

describe('approval of an email', () => {
  const state = async (p: Person, id: string) => (await p.get(`/projects/${id}/review`)).body
  const act = (p: Person, id: string, body: object) => p.post(`/projects/${id}/review`, body)
  async function three() {
    const bob = await Person.join(at, 'Bob'), cas = await Person.join(at, 'Cas'), team = await ann.team()
    await ann.bring(team, bob, 'commenter'); await ann.bring(team, cas, 'viewer')
    return { bob, cas, id: await emailOf(ann, { teamId: team }) }
  }
  it('goes from asked to approved, and back when the email changes', async () => {
    const { bob, cas, id } = await three()
    expect(await state(ann, id)).toMatchObject({ state: 'none', canAsk: true, people: [{ id: bob.me.id }] }) // someone who may only look cannot decide
    expect((await act(ann, id, { action: 'ask' })).status).toBe(400)
    expect((await act(ann, id, { action: 'ask', reviewers: [bob.me.id], text: 'The price?' })).body).toMatchObject({ state: 'waiting', canDecide: false, note: 'The price?' })
    const told = await until(async () => (await bob.get('/notifications')).body.items?.find((n: Any) => n.type === 'review'), 'a notice'); expect(told.data.text).toBe('The price?')
    expect((await act(bob, id, { action: 'ask', reviewers: [] })).status).toBe(403)
    expect((await act(cas, id, { action: 'approve', rev: 1 })).status).toBe(403)
    const { rev } = (await bob.get(`/projects/${id}`)).body
    expect((await act(ann, id, { action: 'approve', rev })).status).toBe(403) // not your own
    expect((await act(bob, id, { action: 'approve', rev: rev - 1 })).body.code).toBe('changed')
    expect((await act(bob, id, { action: 'approve', rev, text: 'Good' })).body).toMatchObject({ state: 'approved', decidedBy: { id: bob.me.id }, answer: 'Good' })
    expect((await act(bob, id, { action: 'changes', rev })).body.code).toBe('decided')
    expect((await ann.get(`/projects/${id}`)).body.review).toBe('approved')
    const same = await ann.put(`/projects/${id}/content`, { ...face, rev, content: doc('first') }); expect(same.status).toBe(200)
    expect((await state(ann, id)).state).toBe('approved') // saved again without a change
    expect((await ann.put(`/projects/${id}/content`, { ...face, rev: same.body.rev, content: doc('second') })).status).toBe(200)
    expect((await state(ann, id)).state).toBe('outdated')
  })
  it('can ask for changes, be taken back, and stays with the email', async () => {
    const { bob, cas, id } = await three(), eve = await Person.join(at, 'Eve')
    await act(ann, id, { action: 'ask', reviewers: [bob.me.id, cas.me.id, eve.me.id] })
    expect((await state(ann, id)).reviewers.map((p: Any) => p.id)).toEqual([bob.me.id])
    expect((await act(ann, id, { action: 'withdraw' })).body.state).toBe('none')
    await act(ann, id, { action: 'ask', reviewers: [bob.me.id] })
    expect((await act(bob, id, { action: 'changes', rev: (await bob.get(`/projects/${id}`)).body.rev, text: 'Say when' })).body.state).toBe('changes')
    expect((await eve.get(`/projects/${id}/review`)).status).toBe(404)
    expect((await ann.get(`/projects/${await ann.project({ kind: 'document', content: { pages: [], document: { type: 'doc' } } })}/review`)).status).toBe(409) // documents have none
  })
  it('works for designs too, where every live change counts', async () => {
    const bob = await Person.join(at, 'Bob'), team = await ann.team(); await ann.bring(team, bob, 'commenter')
    const id = await ann.project({ teamId: team }); await act(ann, id, { action: 'ask', reviewers: [bob.me.id] })
    const seen = await state(bob, id); expect(seen).toMatchObject({ state: 'waiting', canDecide: true })
    expect((await act(bob, id, { action: 'approve', rev: seen.rev - 1 })).body).toMatchObject({ code: 'changed', error: expect.stringContaining('This project was changed') })
    expect((await act(bob, id, { action: 'approve', rev: seen.rev })).body.state).toBe('approved')
    const tab = ann.live(id); await tab.ready(); await new Promise((ok) => setTimeout(ok, 1000)); expect((await state(ann, id)).state).toBe('approved') // only opened
    tab.doc.transact(() => { tab.doc.getMap('meta').set('title', 'Another name') })
    await until(async () => (await state(ann, id)).state === 'outdated', 'the approval lapses'); expect((await bob.get(`/projects/${id}`)).body.review).toBe('outdated')
    tab.leave()
  })
  it('lets someone who works alone approve their own', async () => {
    const id = await emailOf(ann), { rev } = (await ann.get(`/projects/${id}`)).body
    expect((await act(ann, id, { action: 'ask' })).body).toMatchObject({ state: 'waiting', canDecide: true })
    expect((await act(ann, id, { action: 'approve', rev })).body.state).toBe('approved')
  })
})

it('data from before Email Studio is brought up to date with everything still in it', async () => {
  const id = await ann.project()
  await at.stop(true)
  const db = new DatabaseSync(join(at.dir, 'canvio.db'))
  rewind(db, 6); db.close()
  at = await run({ dir: at.dir }); ann.at = at
  expect((await ann.get(`/projects/${id}`)).body.title).toBe('Poster'); expect((await ann.get('/email/services')).body).toEqual([])
})
