import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PLAY_DEFAULTS } from '../../shared/play.mjs'
import { blocksOf, cleanAnswer, cleanShow, nameSides, withoutAnswers } from '../../shared/show.mjs'
import { isPage } from '../../server/workspace/app.mjs'
import type { QuestionBlock } from '@/types'
import { Person, run, type Any, type Running } from './workspace.kit'

/* Published pages, through the front door only: what visitors can reach, what is marked and kept, and who can read it. */

let at: Running
beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
afterAll(() => at.stop())

const look = { w: 400, h: 300, color: '#7100d6', fill: '#ffffff', ink: '#111111', radius: 8, size: 20 }
const ask = (id: string, type: string, more: object = {}): Any => ({ id, name: id, x: 0, y: 0, w: 400, h: 300, cx: 200, cy: 150, alt: '', block: { kind: 'question', ...look, title: `Question ${id}`, type, required: true, graded: true, points: 1, tell: false, shuffle: false, ...more } })
const pageOf = (id: string, layers: Any[] = [], more: object = {}) => ({ id, name: id, w: 800, h: 600, color: '#ffffff', alt: '', transition: 'fade', seconds: 0.4, stay: 5, layers, ...more })
const options = [{ id: 'o-wrong1', text: 'Mars' }, { id: 'o-right1', text: 'Jupiter', right: true }]
const pairs = [{ id: 'p-fr', left: 'France', right: 'Paris' }, { id: 'p-jp', left: 'Japan', right: 'Tokyo' }, { id: 'p-ke', left: 'Kenya', right: 'Nairobi' }]
const finish = { id: 'finish', name: 'End', x: 0, y: 0, w: 400, h: 300, cx: 0, cy: 0, alt: '', block: { kind: 'finish', ...look, title: 'Done?', button: 'Send', thanks: 'Thank you', review: true, again: true } }
const show = (layers: Any[], more: object = {}): Any => ({ v: 1, title: 'Planets', play: { ...PLAY_DEFAULTS, kind: 'quiz', pass: 50 }, pages: [pageOf('one', layers), pageOf('two', [finish])], ...more })
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(400).fill(7)])
/** A picture of its own: files with the same bytes are kept once, whoever brings them. */
let made = 0
const picture = () => { const b = PNG.slice(); b[100] = ++made; return b }
const html = async (slug: string, o: RequestInit = {}) => { const r = await fetch(`${at.url}/p/${slug}`, { redirect: 'manual', ...o }); return { status: r.status, headers: r.headers, text: await r.text() } }
const bootOf = (text: string): Any => JSON.parse(/id="boot">(.*?)<\/script>/s.exec(text)![1])
async function published(layers: Any[], settings: object = {}, more: object = {}): Promise<{ maker: Person; id: string; slug: string; base: string }> {
  const maker = await Person.join(at, 'Maker'), id = await maker.project(), r = await maker.put(`/projects/${id}/play`, { show: show(layers, more), files: {}, settings })
  expect(r.status, JSON.stringify(r.body)).toBe(200)
  return { maker, id, slug: r.body.play.slug, base: `/play/${r.body.play.slug}` }
}

describe('what is published', () => {
  it('keeps how a layer mixes, but only by a name a browser knows', () => {
    const s = cleanShow(show([{ ...ask('q1', 'one', { options }), blend: 'multiply' }, { ...ask('q2', 'one', { options }), blend: 'url(https://evil.example)' }]))!
    expect(s.pages[0].layers.map((l) => l.blend)).toEqual(['multiply', undefined])
  })
  it('is built again from what is known, so nothing else gets out', () => {
    const raw = show([{ ...ask('q1', 'one', { options }), act: [{ id: 'a1', on: 'click', do: 'url', url: 'javascript:alert(1)' }, { id: 'a2', on: 'click', do: 'next', evil: '<script>' }, { id: 'a3', on: 'click', do: 'run' }] }], { secret: 'x' })
    raw.pages[0].onload = 'alert(1)'; raw.pages[0].color = 'url(https://evil.example)'; raw.pages[0].layers.push({ id: 'bad id!' }, { ...ask('q1', 'one') }, { ...ask('x1', 'one'), block: { kind: 'script', code: 'x' } })
    const s = cleanShow(raw)!
    expect(JSON.stringify(s)).not.toMatch(/evil|alert|secret|onload|javascript|code/)
    expect(s.pages[0].layers.map((l) => l.id)).toEqual(['q1', 'x1'])
    expect(s.pages[0].layers[0].act).toEqual([{ id: 'a2', on: 'click', do: 'next' }])
    expect(s.pages[0].layers[1].block).toBeUndefined()
    for (const bad of [null, {}, { pages: [] }, { pages: 'x' }, show([], { pages: [pageOf('a'), pageOf('a')] })]) expect(cleanShow(bad)).toBeNull()
  })
  it('keeps the right answers back where they are only told at the end', () => {
    const s = nameSides(cleanShow(show([ask('q1', 'one', { options, why: 'It is huge' }), ask('q2', 'short', { answers: ['secret'] }), ask('q3', 'blanks', { text: 'The sky is [blue|azure].' }), ask('q4', 'match', { pairs }), ask('q5', 'order', { options: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `n-${n}`, text: `Step ${n}` })) }), ask('open', 'one', { options, tell: true })]))!, (p) => `side-${p.length}-${Math.random().toString(36).slice(2)}`)
    const out = withoutAnswers(s, () => 0), b = blocksOf(out), text = JSON.stringify(out.pages[0].layers.slice(0, 5))
    expect(text).not.toMatch(/huge|secret|azure|"right":true|"pair"/)
    const m = b.get('q4') as QuestionBlock
    expect(m.pairs!.every((p) => p.right === '')).toBe(true); expect(m.sides!.map((x) => x.right).sort()).toEqual(['Nairobi', 'Paris', 'Tokyo'])
    expect(m.sides!.some((x) => pairs.some((p) => p.id === x.id))).toBe(false)
    expect((b.get('q5') as QuestionBlock).options!.map((o) => o.id)).not.toEqual(['n-1', 'n-2', 'n-3', 'n-4', 'n-5', 'n-6'])
    expect((b.get('open') as QuestionBlock).options).toEqual(options)
  })
  it('takes only answers that fit their question', () => {
    const q = (type: string, more = {}) => ask('q', type, more).block as QuestionBlock
    expect(cleanAnswer(q('one', { options }), 'nope')).toBeUndefined(); expect(cleanAnswer(q('many', { options }), ['o-right1', 'nope'])).toEqual(['o-right1'])
    expect(cleanAnswer(q('order', { options }), ['o-right1'])).toBeUndefined(); expect(cleanAnswer(q('match', { pairs }), { 'p-fr': 'p-jp', __proto__: 'p-jp', x: 'p-fr' })).toEqual({ 'p-fr': 'p-jp' })
    expect(cleanAnswer(q('long'), { a: 1 })).toBeUndefined(); expect((cleanAnswer(q('long'), 'a'.repeat(9000)) as string).length).toBe(5000)
  })
})

describe('the page', () => {
  it('has an address nobody can guess, and may run only its own script', async () => {
    const { slug } = await published([ask('q1', 'one', { options, title: '</script><script>alert(1)</script>' })])
    expect(slug).toMatch(/^[\w-]{16}$/); expect([isPage(`/p/${slug}`), isPage('/projects'), isPage('/p/')]).toEqual([true, false, false])
    const r = await html(slug), rules = r.headers.get('content-security-policy')!
    expect(r.status).toBe(200); expect(r.text).not.toContain('<script>alert'); expect(bootOf(r.text).show.pages[0].layers[0].block.title).toContain('alert(1)')
    expect(r.text).not.toContain('"right":true')
    expect(rules).toMatch(/default-src 'none'; script-src 'nonce-[^']+';/); expect(rules).not.toMatch(/script-src[^;]*(unsafe|self|\*)/); expect(rules).toContain("frame-ancestors 'self'")
    expect(r.headers.get('x-robots-tag')).toBe('noindex'); expect(r.headers.get('set-cookie')).toBeNull(); expect(r.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    const js = /src="(\/p\/-\/play-[0-9a-f]+\.js)"/.exec(r.text)![1], code = await fetch(at.url + js)
    expect(code.headers.get('content-type')).toContain('javascript'); expect(await code.text()).toContain('function play(host, show')
    expect((await fetch(`${at.url}/p/-/poppins-latin-400.woff2`)).status).toBe(200); expect((await fetch(`${at.url}/p/-/..%2f..%2fpackage.json`)).status).toBe(404)
  })
  it('is gone when it is taken offline, when the project is thrown away, and at its old address', async () => {
    const { maker, id, slug } = await published([])
    await maker.patch(`/projects/${id}/play`, { live: false }); expect((await html(slug)).status).toBe(404)
    await maker.patch(`/projects/${id}/play`, { live: true }); expect((await html(slug)).status).toBe(200)
    const next = (await maker.post(`/projects/${id}/play/address`)).body.play.slug
    expect(next).not.toBe(slug); expect((await html(slug)).status).toBe(404); expect((await html(next)).status).toBe(200)
    await maker.patch(`/projects/${id}`, { trashed: true }); expect((await html(next)).status).toBe(404)
    expect((await html('nothing-here')).text).toContain('This page is not here')
  })
  it('opens with the right password only, and shuts again when the password changes', async () => {
    const key = PNG, maker = await Person.join(at, 'Lock'), id = await maker.project(), up = await maker.put(`/projects/${id}/play/files/back`, key, { 'content-type': 'image/png' })
    expect(up.status, JSON.stringify(up.body)).toBe(200)
    const s = show([]); s.pages[0].back = 'back'
    expect((await maker.put(`/projects/${id}/play`, { show: s, files: { back: up.body.hash }, settings: { mode: 'password' } })).status).toBe(400)
    const { slug } = (await maker.put(`/projects/${id}/play`, { show: s, files: { back: up.body.hash }, settings: { mode: 'password', password: 'moonlight' } })).body.play, v = new Person(at)
    const shut = await html(slug); expect(shut.text).toContain('This page has a password'); expect(shut.text).not.toContain('Planets'); expect(bootOf(shut.text)).toEqual({ slug, locked: true })
    expect((await fetch(`${at.url}/p/${slug}/f/${up.body.hash}`)).status).toBe(404)
    expect((await v.post(`/play/${slug}/open`, { password: 'sunlight' })).status).toBe(403); expect((await v.post(`/play/${slug}/answers`, { answers: {} })).status).toBe(401)
    const b = (await v.post(`/play/${slug}/open`, { password: 'moonlight' })).body
    expect(b.show.title).toBe('Planets'); expect((await fetch(at.url + b.files.back)).status).toBe(200); expect((await v.ask('POST', `/play/${slug}/answers`, { answers: {} }, { 'x-pass': b.pass })).status).toBe(200)
    expect(JSON.stringify(at.work.db.get('SELECT * FROM plays WHERE slug = ?', slug))).not.toContain('moonlight')
    await maker.patch(`/projects/${id}/play`, { password: 'starlight' }); expect((await fetch(at.url + b.files.back)).status).toBe(404)
    const tries = []; for (let i = 0; i < 25; i++) tries.push((await v.post(`/play/${slug}/open`, { password: `guess ${i}` })).status); expect(tries.at(-1)).toBe(429)
  })
  it('can be for people with access to the project only', async () => {
    const { maker, id, slug } = await published([], { mode: 'people' }), friend = await Person.join(at, 'Friend'), other = await Person.join(at, 'Other')
    expect((await html(slug)).status).toBe(403); expect((await html(slug)).text).toContain(`/signin?next=${encodeURIComponent(`/p/${slug}`)}`)
    expect((await html(slug, { headers: { cookie: other.cookie } })).status).toBe(403)
    await maker.post(`/projects/${id}/people`, { to: friend.me.username, level: 'view' })
    expect((await html(slug, { headers: { cookie: friend.cookie } })).text).toContain('id="play"')
    expect((await other.post(`/play/${slug}/answers`, { answers: {} })).status).toBe(404)
  })
  it('is only put into other sites, and into search engines, when its maker wants that', async () => {
    const { maker, id, slug } = await published([], { mode: 'public', embed: true }), r = await html(slug)
    expect(r.headers.get('content-security-policy')).toContain('frame-ancestors *'); expect(r.headers.get('x-frame-options')).toBeNull(); expect(r.headers.get('x-robots-tag')).toBeNull(); expect(r.text).toContain('og:title')
    await maker.patch(`/projects/${id}/play`, { mode: 'people' }); expect((await html(slug)).headers.get('content-security-policy')).toContain("frame-ancestors 'self'")
  })
  it('sends parts of a film, and only files of this page', async () => {
    const PNG = picture(), { maker, id, slug } = await published([]), up = (await maker.put(`/projects/${id}/play/files/x`, PNG, { 'content-type': 'image/png' })).body, s = show([]); s.pages[0].back = 'x'
    await maker.put(`/projects/${id}/play`, { show: s, files: { x: up.hash } })
    const r = await fetch(`${at.url}/p/${slug}/f/${up.hash}`, { headers: { range: 'bytes=0-3' } })
    expect([r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength]).toEqual([206, `bytes 0-3/${PNG.length}`, 4]); expect(r.headers.get('content-security-policy')).toContain('sandbox')
    expect((await fetch(`${at.url}/p/${slug}/f/${up.hash}`, { headers: { range: 'bytes=9999-' } })).status).toBe(416)
    const b = await published([]); expect((await fetch(`${at.url}/p/${b.slug}/f/${up.hash}`)).status).toBe(404)
    expect((await b.maker.put(`/projects/${b.id}/play`, { show: s, files: { x: up.hash } })).status).toBe(409)
    for (const [mime, bytes, code] of [['image/svg+xml', PNG, 415], ['text/html', PNG, 415], ['image/jpeg', PNG, 415]] as const) expect((await maker.put(`/projects/${id}/play/files/y`, bytes, { 'content-type': mime })).status).toBe(code)
    // What the next version does not use is let go.
    await maker.put(`/projects/${id}/play`, { show: show([]), files: {} }); expect(at.work.usedFiles().has(up.hash)).toBe(false)
  })
  it('is published and changed by whoever manages the project, and by nobody else', async () => {
    const { maker, id } = await published([]), ed = await Person.join(at, 'Editor'), no = await Person.join(at, 'No')
    await maker.post(`/projects/${id}/people`, { to: ed.me.username, level: 'edit' })
    for (const [p, code] of [[ed, 403], [no, 404]] as const) {
      expect((await p.put(`/projects/${id}/play`, { show: show([]), files: {} })).status).toBe(code); expect((await p.patch(`/projects/${id}/play`, { live: false })).status).toBe(code); expect((await p.ask('DELETE', `/projects/${id}/play/answers`, { all: true })).status).toBe(code); expect((await p.put(`/projects/${id}/play/files/x`, PNG, { 'content-type': 'image/png' })).status).toBe(code)
    }
    expect((await ed.get(`/projects/${id}/play/answers`)).status).toBe(200)
    for (const path of ['answers', 'numbers', 'summary']) expect((await no.get(`/projects/${id}/play/${path}`)).status).toBe(404)
  })
})

describe('answers', () => {
  const quiz = () => [ask('q1', 'one', { options, why: 'It is huge' }), ask('q2', 'match', { pairs, points: 3 }), ask('q3', 'long', { graded: false, required: false })]
  it('are marked by the server, whatever the browser says, and read by the maker only', async () => {
    const { maker, id, slug, base } = await published(quiz()), v = new Person(at), m = bootOf((await html(slug)).text).show.pages[0].layers[1].block
    const side = (r: string) => m.sides.find((s: Any) => s.right === r).id
    const r = await v.post(`${base}/answers`, { answers: { q1: 'o-wrong1', q2: { 'p-fr': side('Paris'), 'p-jp': side('Tokyo'), 'p-ke': side('Paris') }, q3: 'My private words', evil: 'x' }, points: 99, pass: true, seen: ['one', 'two'] })
    expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect(r.body).toMatchObject({ points: 2, of: 4, pass: true, kept: true }); expect(r.body.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    expect(r.body.rows[0]).toMatchObject({ id: 'q1', right: false, yours: 'Mars', good: 'Jupiter', why: 'It is huge' })
    const got = (await maker.get(`/projects/${id}/play/answers`)).body
    expect(got.rows[0]).toMatchObject({ code: r.body.code, points: 2, of: 4, passed: true, answers: { q1: 'o-wrong1', q2: { 'p-fr': 'p-fr', 'p-jp': 'p-jp', 'p-ke': 'p-fr' }, q3: 'My private words' } }); expect(got.rows[0].answers.evil).toBeUndefined()
    // Locked away: a copy of the database alone does not give the words.
    const row = at.work.db.get('SELECT * FROM play_answers WHERE code = ?', r.body.code); expect(Buffer.from(row.data).includes('My private words')).toBe(false); expect(JSON.stringify(row)).not.toMatch(/127\.0\.0\.1/)
    const sum = (await maker.get(`/projects/${id}/play/summary`)).body; expect(sum.questions[0]).toMatchObject({ n: 1, right: 0, options: [{ text: 'Mars', n: 1 }, { text: 'Jupiter', n: 0, right: true }] }); expect(sum.questions[1].share).toBeCloseTo(2 / 3)
    expect(JSON.stringify(sum)).not.toContain('My private words')
  })
  it('are refused when something is missing, unless the time ran out', async () => {
    const { base } = await published([ask('q1', 'one', { options }), ask('q2', 'email', { graded: false })]), v = new Person(at)
    expect((await v.post(`${base}/answers`, { answers: { q2: 'a@b.co' } })).body).toMatchObject({ code: 'incomplete' }); expect((await v.post(`${base}/answers`, { answers: { q1: 'o-right1', q2: 'not an address' } })).status).toBe(422)
    expect((await v.post(`${base}/answers`, { answers: {}, timed: true })).body).toMatchObject({ points: 0, of: 1, pass: false, kept: true })
  })
  it('wait for a yes where the maker asks for one, and are not kept after the last day', async () => {
    const { maker, id, slug, base } = await published([ask('q1', 'one', { options })], { agree: true, notice: 'For our school fair.', keepDays: 30 }), v = new Person(at), answers = { q1: 'o-right1' }
    expect(bootOf((await html(slug)).text)).toMatchObject({ agree: true, notice: 'For our school fair.', keepDays: 30, collect: true })
    expect((await v.post(`${base}/answers`, { answers })).body.code).toBe('agree'); expect((await v.post(`${base}/answers`, { answers, agree: true })).body.kept).toBe(true)
    await maker.patch(`/projects/${id}/play`, { closesAt: Date.now() - 1000 })
    expect((await v.post(`${base}/answers`, { answers })).body).toMatchObject({ kept: false, points: 1, code: null }); expect(bootOf((await html(slug)).text)).toMatchObject({ collect: false, closed: true })
    expect((await maker.get(`/projects/${id}/play/answers`)).body.all).toBe(1)
  })
  it('bring a file along, which is checked and only for whoever may read answers', async () => {
    const PNG = picture(), { maker, id, slug, base } = await published([ask('q1', 'file', { graded: false })]), v = new Person(at), send = (bytes: Uint8Array, mime: string, name = 'my%20photo.png', q = 'q1') => v.put(`${base}/files/${q}`, bytes, { 'content-type': mime, 'x-name': name })
    expect((await send(PNG, 'text/html')).status).toBe(415); expect((await send(PNG, 'application/pdf')).status).toBe(415); expect((await send(PNG, 'image/png', 'a.png', 'other')).status).toBe(404)
    const f = (await send(PNG, 'image/png')).body; expect(f.name).toBe('my photo.png')
    expect((await v.post(`${base}/answers`, { answers: { q1: [{ id: `${f.id}x`, name: 'x' }] } })).status).toBe(422)
    expect((await v.post(`${base}/answers`, { answers: { q1: [f] } })).body.kept).toBe(true)
    expect((await v.post(`${base}/answers`, { answers: { q1: [f] } })).status).toBe(422)
    const mine = (await maker.get(`/projects/${id}/play/answers`)).body.rows[0].answers.q1[0]; expect(mine).toMatchObject({ name: 'my photo.png', size: PNG.length })
    const path = `/projects/${id}/play/uploads/${mine.id}`; expect((await maker.get(path)).status).toBe(200); expect((await v.get(path)).status).toBe(401); expect((await (await Person.join(at, 'Nosy')).get(path)).status).toBe(404)
    const hash = at.work.db.get('SELECT hash FROM play_uploads WHERE id = ?', mine.id).hash; expect((await fetch(`${at.url}/p/${slug}/f/${hash}`)).status).toBe(404)
    expect((await maker.ask('DELETE', `/projects/${id}/play/answers`, { all: true })).body.deleted).toBe(1); expect(at.work.usedFiles().has(hash)).toBe(false)
  })
  it('are deleted after the time that was promised, one by one on request, and with the project', async () => {
    const { maker, id, base } = await published([ask('q1', 'one', { options })], { keepDays: 30 }), v = new Person(at), codes: string[] = []
    for (let i = 0; i < 3; i++) codes.push((await v.post(`${base}/answers`, { answers: { q1: 'o-right1' } })).body.code)
    const one = (await maker.get(`/projects/${id}/play/answers?code=${codes[1].toLowerCase()}`)).body.rows; expect(one.map((r: Any) => r.code)).toEqual([codes[1]])
    await maker.ask('DELETE', `/projects/${id}/play/answers`, { ids: [one[0].id] }); expect((await maker.get(`/projects/${id}/play/answers`)).body.all).toBe(2)
    at.work.db.run('UPDATE play_answers SET at = ? WHERE code = ?', Date.now() - 31 * 86400000, codes[0]); await at.work.tidy(); expect((await maker.get(`/projects/${id}/play/answers`)).body.rows.map((r: Any) => r.code)).toEqual([codes[2]])
    await maker.patch(`/projects/${id}`, { trashed: true }); await maker.del(`/projects/${id}`); expect(at.work.db.get('SELECT 1 FROM play_answers WHERE code = ?', codes[2])).toBeUndefined()
  })
  it('tell the maker once, and count up until they look', async () => {
    const { maker, base } = await published([ask('q1', 'one', { options })]), v = new Person(at)
    for (let i = 0; i < 3; i++) await v.post(`${base}/answers`, { answers: { q1: 'o-right1' } })
    const news = (await maker.get('/notifications')).body, list = (news.items ?? news.notifications ?? news).filter((n: Any) => n.type === 'answers'); expect(list.length).toBe(1); expect(list[0].data.n).toBe(3)
  })
})

describe('visits', () => {
  it('are counted without saying who came', async () => {
    const { maker, id, base } = await published([{ ...ask('q1', 'one', { options }), act: [{ id: 'a1', on: 'click', do: 'next' }] }]), v = new Person(at)
    const first = (await v.post(`${base}/visit`, { screen: 'phone', views: { one: 1, nowhere: 5 }, clicks: { q1: 2, finish: 1 } })).body; expect(first.visit).toBeTruthy()
    await v.post(`${base}/visit`, { visit: first.visit, screen: 'phone', views: { two: 1 }, ended: true }); await v.post(`${base}/answers`, { visit: first.visit, answers: { q1: 'o-right1' } })
    await v.ask('POST', `${base}/visit`, { screen: 'computer', views: { one: 1 } }, { 'sec-gpc': '1' })
    const n = (await maker.get(`/projects/${id}/play/numbers?days=7`)).body
    expect(n).toMatchObject({ visits: 2, visitors: 1, unknown: 1, ended: 1, answered: 1, answers: 1, clicks: [{ id: 'q1', n: 2 }], views: 3, score: 1, passed: 1, graded: 1 }); expect(n.pages.map((p: Any) => [p.id, p.n])).toEqual([['one', 2], ['two', 1]]); expect(n.scores).toEqual([{ part: 9, n: 1 }])
    const rows = JSON.stringify(at.work.db.all('SELECT * FROM play_visits')); expect(rows).not.toMatch(/127\.0\.0\.1|node|undici/i)
    await maker.patch(`/projects/${id}/play`, { counts: false }); expect((await v.post(`${base}/visit`, { screen: 'phone', views: { one: 1 } })).body).toEqual({}); expect((await maker.get(`/projects/${id}/play/numbers?days=7`)).body.visits).toBe(2)
  })
})
