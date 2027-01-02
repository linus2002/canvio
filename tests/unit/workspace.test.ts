import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Person, page, run, until, type Any, type Running } from './workspace.kit'

let at: Running
beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
afterAll(() => at.stop())
const someone = async (name: string) => { try { return await Person.join(at, name) } catch (e) { throw new Error(`${name}: ${(e as Error).message}`) } }

describe('accounts', () => {
  it('keeps people signed in with a cookie scripts cannot read, and stores no password', async () => {
    const a = await someone('Ana')
    expect((await a.get('/session')).body.user.email).toBe(a.me.email)
    const again = new Person(at), r = await again.post('/auth/login', { email: a.me.username, password: 'correct horse battery' })
    expect(r.headers.getSetCookie()[0]).toMatch(/HttpOnly; SameSite=Lax/)
    const row = at.work.db.get('SELECT * FROM users WHERE id = ?', a.me.id)
    expect(row.password).toMatch(/^scrypt\$/); expect(JSON.stringify(row)).not.toContain('correct horse')
    expect(at.work.db.all('SELECT id FROM sessions').some((s: Any) => a.cookie.includes(s.id))).toBe(false)
    expect(JSON.stringify(r.body)).not.toContain('scrypt')
    await again.post('/auth/logout')
    const old = new Person(at); old.cookie = a.cookie
    expect((await old.get('/teams')).status).toBe(200)
  })
  it('refuses weak passwords, taken names and wrong passwords, without saying which part was wrong', async () => {
    const a = await someone('Ben'), p = new Person(at)
    expect((await p.post('/auth/register', { name: 'X', email: 'x@example.com', password: 'short' })).status).toBe(400)
    expect((await p.post('/auth/register', { name: 'X', email: a.me.email.toUpperCase(), password: 'correct horse battery' })).status).toBe(409)
    expect((await p.post('/auth/register', { name: 'X', email: 'x2@example.com', username: a.me.username, password: 'correct horse battery' })).status).toBe(409)
    const wrong = await p.post('/auth/login', { email: a.me.email, password: 'nope nope nope' }), nobody = await p.post('/auth/login', { email: 'nobody@example.com', password: 'nope nope nope' })
    expect(wrong.status).toBe(401); expect(wrong.body).toEqual(nobody.body)
  })
  it('slows down guessing', async () => {
    const a = await someone('Cat'), p = new Person(at), got = []
    for (let i = 0; i < 9; i++) got.push((await p.post('/auth/login', { email: a.me.email, password: `wrong guess ${i}` })).status)
    expect(got.at(-1)).toBe(429)
    const w = await run(), tries = []
    for (let i = 0; i < 11; i++) tries.push((await new Person(w).post('/auth/register', { name: 'X', email: 'bad', password: 'x' })).status)
    expect(tries.at(-1)).toBe(429); await w.stop()
  })
  it('signs out other devices when the password changes', async () => {
    const a = await someone('Dee'), b = new Person(at)
    await b.post('/auth/login', { email: a.me.email, password: 'correct horse battery' })
    const live = b.live(); await live.hears('ready')
    expect((await a.post('/me/password', { current: 'wrong', password: 'another long secret' })).status).toBe(403)
    expect((await a.post('/me/password', { current: 'correct horse battery', password: 'another long secret' })).status).toBe(200)
    expect((await b.get('/teams')).status).toBe(401)
    await until(() => live.closed === 4401, 'the other device is disconnected')
    expect((await a.get('/teams')).status).toBe(200)
  })
  it('needs a session for everything that is not meant for guests', async () => {
    const guest = new Person(at), open = at.work.routes.list.filter((r) => r.options.guest).map((r) => `${r.method} ${r.path}`)
    expect(open.sort()).toEqual(['GET /assets/:asset', 'GET /auth/:provider/callback', 'GET /auth/:provider/start', 'GET /health', 'GET /invitations/:key', 'GET /library', 'GET /library/file', 'GET /library/fonts', 'GET /library/fonts/:id', 'GET /library/items/:item/file', 'GET /library/items/:item/thumb', 'GET /library/popular', 'GET /library/search/:from', 'GET /library/some/:from', 'GET /library/top', 'GET /library/words', 'GET /links/:token', 'GET /market/collections/:id', 'GET /market/covers/:hash', 'GET /market/creators/:name', 'GET /market/files/:id/play', 'GET /market/home', 'GET /market/items/:id', 'GET /market/items/:id/reviews', 'GET /market/pics/:id', 'GET /market/search', 'GET /market/suggest', 'GET /pictures/:hash', 'GET /projects/:id', 'GET /projects/:id/assets', 'GET /projects/:id/comments', 'GET /projects/:id/content', 'GET /projects/:id/thumbnail', 'GET /session', 'GET /social/hooks/meta', 'GET /social/out/:token', 'HEAD /social/out/:token', 'POST /auth/confirm', 'POST /auth/forgot', 'POST /auth/login', 'POST /auth/register', 'POST /auth/reset', 'POST /library/count', 'POST /library/searched', 'POST /library/used', 'POST /market/items/:id/view', 'POST /market/pay/:provider', 'POST /market/reports', 'POST /play/:slug/answers', 'POST /play/:slug/open', 'POST /play/:slug/visit', 'POST /problems', 'POST /social/hooks/:login', 'PUT /play/:slug/files/:question'])
    for (const r of at.work.routes.list.filter((x) => !x.options.guest)) expect([r.path, (await guest.ask(r.method, r.path.replace(/:\w+/g, 'aaaaaaaaaaaaaaaa'), r.method === 'GET' ? undefined : {})).status]).toEqual([r.path, 401])
  })
  it('refuses requests other sites could make a browser send', async () => {
    const a = await someone('Eve')
    expect((await a.ask('POST', '/teams', { name: 'T' }, { 'x-canvio': '' })).status).toBe(403)
    expect((await a.ask('POST', '/teams', { name: 'T' }, { origin: 'https://evil.example' })).status).toBe(403)
    const l = a.live(undefined, { origin: 'https://evil.example' })
    await until(() => l.closed !== null, 'refused socket')
  })
  it('deletes an account with its projects, but not while it owns a team with others', async () => {
    const a = await someone('Fay'), b = await someone('Gus'), team = await a.team(), id = await a.project()
    await a.bring(team, b, 'editor')
    expect((await a.post('/me/delete', { password: 'correct horse battery' })).status).toBe(409)
    await a.post(`/teams/${team}/transfer`, { userId: b.me.id })
    const theirs = await a.project({ teamId: team })
    expect((await a.post('/me/delete', { password: 'correct horse battery' })).status).toBe(200)
    expect(at.work.db.get('SELECT 1 FROM projects WHERE id = ?', id)).toBeUndefined()
    expect((await b.get(`/projects/${theirs}`)).body.owner.id).toBe(b.me.id)
  })
})

describe('teams', () => {
  it('lets each role do its part and nothing more', async () => {
    const [own, adm, edi, com, vie, out] = await Promise.all(['Own', 'Adm', 'Edi', 'Com', 'Vie', 'Out'].map(someone))
    const team = await own.team()
    await own.bring(team, adm, 'admin'); await own.bring(team, edi, 'editor'); await own.bring(team, com, 'commenter'); await own.bring(team, vie, 'viewer')
    const id = await own.project({ teamId: team }), all = [own, adm, edi, com, vie, out]
    const each = async (fn: (p: Person) => Promise<{ status: number }>) => { const s = []; for (const p of all) s.push((await fn(p)).status); return s }
    expect(await each((p) => p.get(`/projects/${id}`))).toEqual([200, 200, 200, 200, 200, 404])
    expect(await each((p) => p.post(`/projects/${id}/comments`, { text: 'Hi' }))).toEqual([200, 200, 200, 200, 403, 404])
    expect(await each((p) => p.patch(`/projects/${id}`, { title: 'New' }))).toEqual([200, 200, 200, 403, 403, 404])
    expect(await each((p) => p.post(`/projects/${id}/versions`, { name: 'v' }))).toEqual([200, 200, 200, 403, 403, 404])
    expect(await each((p) => p.post(`/projects/${id}/links`, { level: 'view' }))).toEqual([200, 200, 403, 403, 403, 404])
    expect(await each((p) => p.patch(`/teams/${team}`, { description: 'x' }))).toEqual([200, 200, 403, 403, 403, 404])
    expect(await each((p) => p.patch(`/teams/${team}`, { billing: { name: 'x' } }))).toEqual([200, 403, 403, 403, 403, 404])
    expect(await each((p) => p.post(`/teams/${team}/invitations`, { to: 'new@example.com', role: 'viewer' }))).toEqual([200, 200, 403, 403, 403, 404])
    expect(await each((p) => p.post(`/teams/${team}/invitations`, { to: 'new2@example.com', role: 'admin' }))).toEqual([200, 403, 403, 403, 403, 404])
    expect(await each((p) => p.get(`/teams/${team}/audit`))).toEqual([200, 200, 403, 403, 403, 404])
    expect(await each((p) => p.post(`/teams/${team}/delete`, { name: 'wrong' }))).toEqual([400, 403, 403, 403, 403, 404])
    const makes = async (p: Person) => p.post('/projects', { id: `${p.me.id.slice(0, 8)}00000000`, title: 'T', kind: 'design', categoryId: 'poster', width: 10, height: 10, teamId: team, content: { pages: [page('p0000001')] } })
    expect(await each(makes)).toEqual([200, 200, 200, 403, 403, 404])
    const kit = (p: Person) => p.put(`/teams/${team}/items/kit${p.me.id.slice(0, 10)}`, { type: 'kit', data: { name: 'Kit' } }), fold = (p: Person) => p.put(`/teams/${team}/items/fol${p.me.id.slice(0, 10)}`, { type: 'folder', data: { name: 'F' } })
    expect(await each(kit)).toEqual([200, 200, 403, 403, 403, 404]); expect(await each(fold)).toEqual([200, 200, 200, 403, 403, 404])
    // Nobody lifts themselves or touches their equals.
    expect((await adm.patch(`/teams/${team}/members/${adm.me.id}`, { role: 'admin' })).status).toBe(403)
    expect((await adm.patch(`/teams/${team}/members/${own.me.id}`, { role: 'viewer' })).status).toBe(403)
    expect((await adm.del(`/teams/${team}/members/${own.me.id}`)).status).toBe(409)
    expect((await edi.del(`/teams/${team}/members/${com.me.id}`)).status).toBe(403)
    expect((await com.get(`/teams/${team}/members`)).body.find((m: Any) => m.id === own.me.id).email).toBeUndefined()
    expect((await adm.get(`/teams/${team}/members`)).body.find((m: Any) => m.id === own.me.id).email).toBe(own.me.email)
    expect((await adm.get('/teams')).body[0].billing).toBeUndefined()
  })
  it('gives invitations that work once, only with their secret, and not after they are withdrawn', async () => {
    const [a, b, c] = await Promise.all(['Hal', 'Ivy', 'Jo'].map(someone)), team = await a.team()
    const { invitation, sent } = (await a.post(`/teams/${team}/invitations`, { to: 'pal@example.com', role: 'editor' })).body
    expect(sent).toBe(false)
    expect((await b.post(`/invitations/${invitation.id}/accept`)).status).toBe(404)
    expect((await b.post(`/invitations/${invitation.token.slice(0, -2)}xx/accept`)).status).toBe(404)
    expect(JSON.stringify(at.work.db.all('SELECT * FROM invitations'))).not.toContain(invitation.token.split('.')[1])
    expect((await b.get(`/invitations/${invitation.token}`)).body).toMatchObject({ role: 'editor', team: { name: 'Studio' } })
    expect((await b.post(`/invitations/${invitation.token}/accept`)).status).toBe(200)
    expect((await c.post(`/invitations/${invitation.token}/accept`)).status).toBe(410)
    const second = (await a.post(`/teams/${team}/invitations`, { to: 'other@example.com', role: 'viewer' })).body.invitation
    await a.del(`/invitations/${second.id}`)
    expect((await c.post(`/invitations/${second.token}/accept`)).status).toBe(410)
    // One sent to an account cannot be taken by another, even with its id.
    const own = (await a.post(`/teams/${team}/invitations`, { to: `@${c.me.username}`, role: 'viewer' })).body.invitation
    expect((await b.post(`/invitations/${own.id}/accept`)).status).toBe(404)
    expect((await c.get('/notifications')).body.items[0]).toMatchObject({ type: 'team-invite', data: { role: 'viewer', invitationId: own.id } })
    at.work.db.run('UPDATE invitations SET expires_at = 1 WHERE id = ?', own.id)
    expect((await c.post(`/invitations/${own.id}/accept`)).status).toBe(410)
  })
  it('never hands an invitation to someone who only claims an address', async () => {
    const a = await someone('Kim'), fake = await someone('Lee'), team = await a.team()
    const r = await a.post(`/teams/${team}/invitations`, { to: fake.me.email, role: 'editor' })
    expect(r.body.invitation.person).toBeNull(); expect(r.body.invitation.token).toBeTruthy()
    expect((await fake.get('/notifications')).body.items).toHaveLength(0)
    expect((await a.get(`/people?q=${encodeURIComponent(fake.me.email)}`)).body.person).toBeNull()
  })
  it('takes everything away when someone is removed, and keeps their work', async () => {
    const [a, b] = await Promise.all(['Max', 'Nia'].map(someone)), team = await a.team()
    await a.bring(team, b, 'editor')
    const id = await b.project({ teamId: team }), live = b.live(id); await live.ready()
    await a.del(`/teams/${team}/members/${b.me.id}`)
    await until(() => live.closed === 4403, 'disconnected')
    expect((await b.get(`/projects/${id}`)).status).toBe(404); expect((await b.get('/teams')).body).toEqual([]); expect((await b.get(`/teams/${team}/library`)).status).toBe(404)
    expect((await a.get(`/projects/${id}`)).body).toMatchObject({ level: 'manage', owner: { id: a.me.id } })
  })
  it('lets one project differ from the role, in both directions', async () => {
    const [a, b, c] = await Promise.all(['Oli', 'Pam', 'Quin'].map(someone)), team = await a.team()
    await a.bring(team, b, 'viewer'); await a.bring(team, c, 'editor')
    const id = await a.project({ teamId: team })
    await a.put(`/projects/${id}/people/${b.me.id}`, { level: 'edit' }); await a.put(`/projects/${id}/people/${c.me.id}`, { level: 'none' })
    expect((await b.get(`/projects/${id}`)).body.level).toBe('edit'); expect((await c.get(`/projects/${id}`)).status).toBe(404)
    expect((await c.get(`/teams/${team}/activity`)).body.some((x: Any) => x.projectId === id)).toBe(false)
    await a.del(`/projects/${id}/people/${c.me.id}`)
    expect((await c.get(`/projects/${id}`)).body.level).toBe('edit')
    await a.patch(`/projects/${id}`, { teamAccess: 'none' })
    expect((await c.get(`/projects/${id}`)).status).toBe(404); expect((await b.get(`/projects/${id}`)).body.level).toBe('edit')
  })
  it('shares team files with the team only, and never makes a personal project public', async () => {
    const [a, b, x] = await Promise.all(['Rae', 'Sam', 'Tia'].map(someone)), team = await a.team()
    await a.bring(team, b, 'editor')
    const info = { 'x-asset': encodeURIComponent(JSON.stringify({ name: 'Logo.png', mime: 'image/png', type: 'image', width: 2, height: 2 })), 'content-type': 'image/png' }, bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    const mine = await a.project()
    expect((await a.put(`/projects/${mine}/assets/personal00000001`, bytes, info)).status).toBe(200)
    expect((await b.get('/assets/personal00000001')).status).toBe(404)
    expect((await b.get(`/teams/${team}/library`)).body.assets).toHaveLength(0)
    expect((await a.put(`/teams/${team}/assets/teamfile00000001`, bytes, info)).status).toBe(200)
    expect([...(await b.get('/assets/teamfile00000001')).body]).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect((await x.get('/assets/teamfile00000001')).status).toBe(404)
    expect((await new Person(at).get('/assets/teamfile00000001')).status).toBe(404)
    expect((await b.patch('/assets/teamfile00000001', { name: 'Mark.png' })).status).toBe(200)
    expect((await b.patch('/assets/teamfile00000001', { editableBy: 'owner' })).status).toBe(403)
    await a.patch('/assets/teamfile00000001', { editableBy: 'owner' })
    expect((await b.patch('/assets/teamfile00000001', { name: 'X' })).status).toBe(403); expect((await b.del('/assets/teamfile00000001')).status).toBe(403)
    // Someone who guesses the id of a file cannot pull it into a project of their own.
    const theirs = await x.project()
    expect((await x.post(`/projects/${theirs}/assets`, { ids: ['teamfile00000001'] })).body.need).toEqual(['teamfile00000001'])
    expect((await x.put(`/projects/${theirs}/assets/teamfile00000001`, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9]), info)).status).toBe(409)
    expect((await x.get('/assets/teamfile00000001')).status).toBe(404)
    // A project that uses a team file keeps it after it leaves the library.
    const uses = await b.project({ teamId: team })
    expect((await b.post(`/projects/${uses}/assets`, { ids: ['teamfile00000001'] })).body.need).toEqual([])
    await a.del('/assets/teamfile00000001')
    expect((await a.get(`/teams/${team}/library`)).body.assets).toHaveLength(0); expect((await b.get('/assets/teamfile00000001')).status).toBe(200)
  })
  it('serves files so that a browser cannot be tricked into running them', async () => {
    const a = await someone('Uma'), id = await a.project()
    await a.put(`/projects/${id}/assets/badfile000000001`, new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), { 'x-asset': encodeURIComponent(JSON.stringify({ name: 'x.svg', mime: 'image/svg+xml', type: 'image' })) })
    const r = await a.get('/assets/badfile000000001')
    expect(r.status).toBe(200); expect(r.headers.get('content-security-policy')).toContain('sandbox'); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('content-disposition')).toBe('attachment')
  })
})

describe('other sign-ins and email', () => {
  it('signs in with a provider, and never joins an account whose address was not confirmed', async () => {
    let claims: Any = {}, kept: URLSearchParams | undefined
    const google = createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { kept = new URLSearchParams(b); s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y` })) }) })
    await new Promise<void>((ok) => google.listen(0, '127.0.0.1', ok))
    const w = await run({ env: { CANVIO_OIDC_CLIENT_ID: 'cid', CANVIO_OIDC_CLIENT_SECRET: 'shh', CANVIO_OIDC_ISSUER: 'https://id.example', CANVIO_OIDC_NAME: 'Work', CANVIO_OIDC_AUTHORIZE_URL: 'https://id.example/auth', CANVIO_OIDC_TOKEN_URL: `http://127.0.0.1:${(google.address() as AddressInfo).port}/token` } })
    const go = async (c: Any, o: { state?: string; next?: string; who?: Person } = {}) => {
      const p = o.who ?? new Person(w), s = await p.get(`/auth/oidc/start?next=${encodeURIComponent(o.next ?? '/projects')}`), to = new URL(s.headers.get('location')!), keep = s.headers.getSetCookie()[0].split(';')[0]
      claims = { iss: 'https://id.example', aud: 'cid', nonce: to.searchParams.get('nonce'), exp: Date.now() / 1000 + 60, sub: 's1', email: 'pat@example.com', email_verified: true, name: 'Pat', ...c }
      const r = await p.get(`/auth/oidc/callback?code=abc&state=${o.state ?? to.searchParams.get('state')}`, { cookie: [keep, p.cookie].filter(Boolean).join('; ') })
      return { p, to: r.headers.get('location')!, start: to }
    }
    const first = await go({})
    expect(first.start.searchParams.get('code_challenge_method')).toBe('S256'); expect(kept!.get('code_verifier')).toBeTruthy(); expect(first.start.href).not.toContain('shh')
    expect(first.to).toBe('/projects'); expect((await first.p.get('/session')).body.user).toMatchObject({ name: 'Pat', emailOk: true, hasPassword: false })
    expect((await (await go({})).p.get('/session')).body.user.id).toBe((await first.p.get('/session')).body.user.id)
    for (const bad of [{ nonce: 'x' }, { aud: 'other' }, { iss: 'https://evil.example' }, { exp: 1 }]) expect((await go(bad)).to).toMatch(/^\/signin\?problem=/)
    expect((await go({}, { state: 'forged' })).to).toMatch(/^\/signin\?problem=/)
    expect((await go({}, { next: '//evil.example' })).to).toBe('/'); expect((await go({}, { next: '/\\evil.example' })).to).toBe('/')
    const early = await Person.join(w, 'Early')
    expect(decodeURIComponent((await go({ sub: 's2', email: early.me.email })).to)).toContain('already an account')
    await go({ sub: 's2', email: early.me.email }, { who: early }); expect((await early.get('/session')).body.user).toMatchObject({ providers: ['oidc'], emailOk: true })
    await w.stop(); google.close()
  })
  it('sends confirmations and resets once a mail service is set, and says so when there is none', async () => {
    const out: Any[] = [], post = createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { out.push({ ...JSON.parse(b), auth: q.headers.authorization }); s.end('{}') }) })
    await new Promise<void>((ok) => post.listen(0, '127.0.0.1', ok))
    const w = await run({ env: { CANVIO_MAIL_URL: `http://127.0.0.1:${(post.address() as AddressInfo).port}/`, CANVIO_MAIL_TOKEN: 'key', CANVIO_PUBLIC_URL: 'https://canvio.example' } }), a = await Person.join(w, 'Una')
    const first = await until(() => out[0], 'a confirmation'); expect(first).toMatchObject({ to: a.me.email, auth: 'Bearer key' })
    const token = (s: string) => /#([\w-]+)/.exec(s)![1]
    expect((await a.post('/auth/confirm', { token: token(first.text) })).status).toBe(200); expect((await a.get('/session')).body.user.emailOk).toBe(true)
    expect((await a.post('/auth/confirm', { token: token(first.text) })).status).toBe(400)
    await a.post('/auth/forgot', { email: a.me.email }); await a.post('/auth/forgot', { email: 'nobody@example.com' })
    const reset = await until(() => out[1], 'a reset'); const p = new Person(w)
    expect((await p.post('/auth/reset', { token: token(reset.text), password: 'a brand new secret' })).status).toBe(200)
    expect((await a.get('/teams')).status).toBe(401); expect((await p.post('/auth/reset', { token: token(reset.text), password: 'a brand new secret' })).status).toBe(400); expect(out).toHaveLength(2)
    const b = await Person.join(w, 'Val'); await until(() => out[2], 'Val confirms'); const team = await p.team()
    expect((await p.post(`/teams/${team}/invitations`, { to: 'x@example.com', role: 'viewer' })).body.sent).toBe(true); expect(out.at(-1).text).toContain('https://canvio.example/invite/')
    expect(p.cookie && (await p.post('/auth/login', { email: 'x', password: 'y' })).status).toBe(401)
    void b
    await w.stop(); post.close()
    expect((await new Person(at).post('/auth/forgot', { email: 'x@example.com' })).body.code).toBe('no-mail')
  })
})

it('keeps a record of what matters for security', () => {
  const kinds = new Set(at.work.db.all('SELECT action FROM audit').map((r: Any) => r.action))
  for (const k of ['registered', 'sign-in failed', 'password changed', 'team invitation', 'member removed', 'refused']) expect(kinds).toContain(k)
  expect(JSON.stringify(at.work.db.all('SELECT * FROM audit'))).not.toContain('correct horse')
})
