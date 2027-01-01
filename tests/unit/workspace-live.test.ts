import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Person, box, page, run, sleep, until, type Any, type Running } from './workspace.kit'

let at: Running
beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
afterAll(() => at.stop())
const someone = async (name: string) => { try { return await Person.join(at, name) } catch (e) { throw new Error(`${name}: ${(e as Error).message}`) } }

describe('sharing', () => {
  it('opens a link at its level, asks guests to sign in for more, and ends it on time', async () => {
    const [a, b] = await Promise.all(['Vic', 'Wes'].map(someone)), guest = new Person(at), id = await a.project()
    expect((await b.get(`/projects/${id}`)).status).toBe(404)
    const link = (await a.post(`/projects/${id}/links`, { level: 'edit', expiresAt: Date.now() + 700 })).body
    expect((await guest.get(`/links/${link.token}`)).body.project).toMatchObject({ id, level: 'view' })
    expect((await guest.get(`/projects/${id}/content`, { 'x-canvio-link': link.token })).body.content.pages[0].objects).toHaveLength(2)
    expect((await guest.get(`/projects/${id}/sharing`, { 'x-canvio-link': link.token })).status).toBe(401)
    expect((await b.get(`/links/${link.token}`)).body.project.level).toBe('edit')
    expect((await b.get('/projects')).body.map((p: Any) => p.id)).toContain(id)
    // Seen by an editor, the keys to the project stay hidden.
    expect((await b.get(`/projects/${id}/sharing`)).body).toMatchObject({ links: [], invitations: [] })
    const live = b.live(id); await live.ready(); live.move('rect0001', { left: 5 }); await live.hears('kept')
    await until(() => live.closed === 4403, 'the time of the link is up')
    expect((await b.get(`/projects/${id}`)).status).toBe(404); expect((await guest.get(`/links/${link.token}`)).status).toBe(404)
    expect((await a.post(`/projects/${id}/links`, { level: 'view', expiresAt: 5 })).status).toBe(400)
  })
  it('cuts everyone off when a link is turned off or changed', async () => {
    const [a, b] = await Promise.all(['Xan', 'Yas'].map(someone)), guest = new Person(at), id = await a.project()
    const link = (await a.post(`/projects/${id}/links`, { level: 'edit' })).body
    await b.get(`/links/${link.token}`)
    const lb = b.live(id), lg = guest.live(id, { link: link.token }); await lb.ready(); await lg.ready()
    await a.patch(`/projects/${id}/links/${link.id}`, { level: 'comment' })
    await lb.hears('level', (m) => m.level === 'comment')
    lb.move('rect0001', { left: 99 }); await lb.hears('refused')
    lg.move('rect0001', { left: 98 }); await lg.hears('refused')
    const la = a.live(id); await la.ready(); expect(la.object('rect0001').left).toBe(0)
    await a.del(`/projects/${id}/links/${link.id}`)
    await until(() => lb.closed === 4403 && lg.closed === 4403, 'both are out')
    expect(JSON.stringify(at.work.db.all('SELECT * FROM share_links'))).not.toContain(link.token.split('.')[1])
    // The token of one project opens no other.
    const other = await a.project(), l2 = (await a.post(`/projects/${other}/links`, { level: 'view' })).body
    expect((await guest.get(`/projects/${id}`, { 'x-canvio-link': l2.token })).status).toBe(404)
    const no = guest.live(id, { link: l2.token }); await until(() => no.closed === 4404, 'refused')
  })
  it('adds people, changes them and takes them off, also after they used a link', async () => {
    const [a, b, c] = await Promise.all(['Zed', 'Abe', 'Bea'].map(someone)), id = await a.project()
    expect((await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'comment' })).body.added.id).toBe(b.me.id)
    expect((await b.get('/notifications')).body.items[0]).toMatchObject({ type: 'project-shared', project: { id }, data: { level: 'comment' } })
    expect((await b.post(`/projects/${id}/people`, { to: c.me.username, level: 'edit' })).status).toBe(403)
    expect((await a.post(`/projects/${id}/people`, { to: 'nobody_here', level: 'view' })).status).toBe(404)
    const link = (await a.post(`/projects/${id}/links`, { level: 'view' })).body; await b.get(`/links/${link.token}`)
    await a.del(`/projects/${id}/people/${b.me.id}`)
    expect((await b.get(`/projects/${id}`)).status).toBe(404)
    const inv = (await a.post(`/projects/${id}/people`, { to: 'fresh@example.com', level: 'edit' })).body.invitation
    expect((await c.post(`/invitations/${inv.token}/accept`)).body.project.id).toBe(id)
    expect((await c.get(`/projects/${id}`)).body.level).toBe('edit')
    await c.post(`/projects/${id}/leave`); expect((await c.get(`/projects/${id}`)).status).toBe(404)
    await a.patch(`/projects/${id}`, { trashed: true }); expect((await new Person(at).get(`/links/${link.token}`)).status).toBe(404)
  })
})

describe('live editing', () => {
  it('sends every change to the others, keeps both of two at once, and saves them', async () => {
    const [a, b] = await Promise.all(['Cal', 'Dot'].map(someone)), id = await a.project()
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    const x = a.live(id), y = b.live(id); await x.ready(); await y.ready()
    x.move('rect0001', { left: 40 }); y.move('rect0001', { fill: '#00f' }); y.edit((p) => [{ ...p[0], objects: [...p[0].objects, box('fromb001')] }]); x.edit((p) => [{ ...p[0], objects: [...p[0].objects, box('froma001')] }])
    await until(() => [x, y].every((l) => l.object('fromb001') && l.object('froma001') && l.object('rect0001').left === 40 && l.object('rect0001').fill === '#00f'), 'both see both')
    expect(x.pages()).toEqual(y.pages())
    x.leave(); y.leave(); await until(() => x.closed && y.closed, 'left'); await sleep(50)
    expect((await a.get(`/projects/${id}/content`)).body.content.pages).toEqual(x.pages())
    expect((await a.get(`/projects/${id}/activity`)).body.map((e: Any) => e.type)).toContain('edited')
  })
  it('brings in edits made while offline, on both sides', async () => {
    const [a, b] = await Promise.all(['Eli', 'Flo'].map(someone)), id = await a.project()
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    const x = a.live(id), y = b.live(id); await x.ready(); await y.ready()
    x.leave(); await until(() => x.closed, 'offline')
    x.move('rect0001', { left: 77 }); x.edit((p) => [...p, page('offline1')]); y.move('rect0002', { top: 55 }); await y.hears('kept')
    const back = a.live(id, { doc: x.doc }); await back.ready()
    await until(() => y.object('rect0001').left === 77 && y.pages().length === 2 && back.object('rect0002').top === 55, 'caught up')
    expect(back.pages()).toEqual(y.pages())
  })
  it('survives a restart of the server', async () => {
    const one = await run(), a = await Person.join(one, 'Gil'), id = await a.project(), x = a.live(id); await x.ready()
    for (let i = 1; i <= 230; i++) x.move('rect0001', { left: i })
    await until(() => x.heard.filter((m) => m.type === 'kept').length >= 230, 'kept')
    const link = (await a.post(`/projects/${id}/links`, { level: 'view' })).body
    await one.stop(true)
    const two = await run({ dir: one.dir }); a.at = two
    expect((await a.get(`/projects/${id}/content`)).body.content.pages[0].objects[0].left).toBe(230)
    expect((await new Person(two).get(`/links/${link.token}`)).status).toBe(200)
    await two.stop()
  })
  it('ignores edits from people who may only look, and copes with nonsense', async () => {
    const [a, b] = await Promise.all(['Hue', 'Ira'].map(someone)), id = await a.project()
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'comment' })
    const x = a.live(id), y = b.live(id); await x.ready(); await y.ready()
    y.move('rect0001', { left: 500 }); await y.hears('refused'); await sleep(60); expect(x.object('rect0001').left).toBe(0)
    const z = a.live(id); await z.ready(); z.raw(1, new Uint8Array([255, 255, 255, 1, 2])); await until(() => z.closed === 1007, 'closed')
    x.ws.send('not json'); x.say({ type: 'at', pageId: 'page0001', x: 'oops', selected: 'all' }); await y.hears('at', (m) => m.at.x === 0 && m.at.selected.length === 0)
    x.move('rect0002', { left: 3 }); await until(() => y.object('rect0002').left === 3, 'still works')
  })
  it('shows who is here, under the name and colour the server gives them', async () => {
    const [a, b] = await Promise.all(['Jax', 'Kai'].map(someone)), id = await a.project()
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    const x = a.live(id); await x.hears('welcome'); const y = b.live(id), w = await y.hears('welcome')
    expect(w.people[0].name).toBe('Jax'); expect(w.people[0].color).not.toBe(w.you.color)
    y.say({ type: 'at', name: 'Jax', color: '#000', pageId: 'page0001', x: 10, y: 20, pointer: true, selected: ['rect0001'], editing: 'rect0001' })
    expect(await x.hears('at')).toEqual({ type: 'at', id: w.you.id, at: { pageId: 'page0001', x: 10, y: 20, pointer: true, selected: ['rect0001'], editing: 'rect0001' } })
    expect((await a.get('/projects')).body[0].here.map((h: Any) => h.name).sort()).toEqual(['Jax', 'Kai'])
    y.leave(); await x.hears('leave', (m) => m.id === w.you.id)
  })
  it('has one person at a time edit a document, and never saves over a newer one', async () => {
    const [a, b] = await Promise.all(['Lou', 'Mia'].map(someone)), doc = (t: string) => ({ document: { content: `<p>${t}</p>`, settings: {} } })
    const id = await a.project({ kind: 'document', content: doc('one') }), save = (p: Person, rev: number, t: string) => p.put(`/projects/${id}/content`, { rev, title: 'Doc', width: 10, height: 10, pageCount: 1, content: doc(t) })
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    const x = a.live(id); await x.hears('welcome'); x.say({ type: 'want-turn' }); await x.hears('turn', (m) => m.yours)
    const y = b.live(id); await y.hears('welcome'); y.say({ type: 'want-turn' }); await y.hears('turn', (m) => !m.yours && m.holder.name === 'Lou')
    const rev = (await a.get(`/projects/${id}/content`)).body.rev
    expect((await save(b, rev, 'two')).status).toBe(423); expect((await save(a, rev, 'two')).body.rev).toBe(rev + 1); await y.hears('content', (m) => m.rev === rev + 1)
    x.leave(); await y.hears('turn', (m) => m.yours)
    expect((await save(b, rev, 'old')).status).toBe(409); expect((await save(b, rev + 1, 'three')).status).toBe(200)
    expect((await a.get(`/projects/${id}/content`)).body.content.document.content).toBe('<p>three</p>')
  })
})

describe('comments, notifications and versions', () => {
  it('tells the right people about comments, replies and mentions, once', async () => {
    const [a, b, c, x] = await Promise.all(['Ned', 'Ola', 'Pip', 'Qua'].map(someone)), id = await a.project()
    for (const p of [b, c]) await a.post(`/projects/${id}/people`, { to: p.me.username, level: 'comment' })
    const seen = async (p: Person) => (await p.get('/notifications')).body.items.map((n: Any) => n.type)
    const ear = a.live(); await ear.hears('ready')
    const t = (await b.post(`/projects/${id}/comments`, { text: `Look @${c.me.username} and @${x.me.username}`, pageId: 'page0001', objectId: 'rect0001', x: 5, y: 6 })).body
    expect(t).toMatchObject({ objectId: 'rect0001', x: 5, author: { id: b.me.id }, resolved: false })
    expect((await ear.hears('notification')).notification).toMatchObject({ type: 'comment', actor: { name: 'Ola' } })
    expect(await seen(a)).toEqual(['comment']); expect((await seen(c))[0]).toBe('mention'); expect(await seen(x)).toEqual([])
    await a.post(`/projects/${id}/comments`, { parentId: t.id, text: 'Done' }); expect((await seen(b))[0]).toBe('reply')
    expect((await a.patch(`/projects/${id}/comments/${t.id}`, { text: 'Changed' })).status).toBe(403)
    expect((await b.patch(`/projects/${id}/comments/${t.id}`, { text: 'Fixed typo' })).body.editedAt).toBeTruthy()
    expect((await c.patch(`/projects/${id}/comments/${t.id}`, { resolved: true })).body).toMatchObject({ resolved: true, resolvedBy: { id: c.me.id } })
    expect((await c.patch(`/projects/${id}/comments/${t.id}`, { resolved: false })).body.resolved).toBe(false)
    expect((await c.del(`/projects/${id}/comments/${t.id}`)).status).toBe(403)
    await b.del(`/projects/${id}/comments/${t.id}`)
    expect((await a.get(`/projects/${id}/comments`)).body[0]).toMatchObject({ deleted: true, text: '', replies: [{ text: 'Done' }] })
    await a.post('/notifications/read', { all: true }); expect((await a.get('/notifications')).body.unread).toBe(0)
    const n = (await a.get('/notifications')).body.items[0].id
    await b.post('/notifications/read', { ids: [n], unread: true }); expect((await a.get('/notifications')).body.unread).toBe(0)
    await a.post('/notifications/read', { ids: [n], unread: true }); expect((await a.get('/notifications')).body.unread).toBe(1)
  })
  it('goes back to an older version for everyone, and can come forward again', async () => {
    const [a, b] = await Promise.all(['Rob', 'Sue'].map(someone)), id = await a.project()
    await a.post(`/projects/${id}/people`, { to: b.me.username, level: 'edit' })
    const v1 = (await a.post(`/projects/${id}/versions`, { name: 'First', description: 'Before the change' })).body
    const x = a.live(id), y = b.live(id); await x.ready(); await y.ready()
    y.edit((p) => [{ ...p[0], objects: p[0].objects.filter((o) => o.id !== 'rect0001').map((o) => ({ ...o, fill: '#0f0' })) }, page('page0002')])
    await until(() => x.pages().length === 2, 'edited')
    expect((await a.post(`/projects/${id}/versions/${v1.id}/restore`)).status).toBe(200)
    await until(() => y.pages().length === 1 && y.object('rect0001') && y.object('rect0002').fill === '#f00', 'back')
    const list = (await b.get(`/projects/${id}/versions`)).body, kept = list.find((v: Any) => v.kind === 'restore')
    expect(list.find((v: Any) => v.id === v1.id)).toMatchObject({ name: 'First', description: 'Before the change', author: { id: a.me.id } })
    expect((await a.get(`/projects/${id}/versions/${kept.id}`)).body.content.pages).toHaveLength(2)
    await b.post(`/projects/${id}/versions/${kept.id}/restore`); await until(() => x.pages().length === 2 && x.object('rect0002').fill === '#0f0', 'forward')
  })
  it('makes versions by itself when people leave, with who worked on them', async () => {
    const a = await someone('Tom'), id = await a.project(), x = a.live(id); await x.ready()
    x.move('rect0001', { left: 9 }); await x.hears('kept'); x.leave()
    const v = await until(async () => { const l = (await a.get(`/projects/${id}/versions`)).body; return l.length === 2 && l }, 'a version')
    expect(v[0]).toMatchObject({ kind: 'auto', authors: [{ name: 'Tom' }] })
    const y = a.live(id); await y.ready(); y.leave(); await sleep(100)
    expect((await a.get(`/projects/${id}/versions`)).body).toHaveLength(2)
  })
})

it('keeps a record of who was let in and who was not', () => {
  const kinds = new Set(at.work.db.all('SELECT action FROM audit').map((r: Any) => r.action))
  for (const k of ['link created', 'link turned off', 'link changed', 'access changed', 'access removed', 'refused']) expect(kinds).toContain(k)
})
