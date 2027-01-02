import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanShow, filesOf } from '../../shared/show.mjs'
import { Person, run, type Any, type Running } from './workspace.kit'

/* Recordings and other videos on a page of their own, through the front door only. */

let at: Running
beforeAll(async () => { at = await run({ options: { perMinute: 1e6, signUpsPerHour: 1e6 } }) })
afterAll(() => at.stop())

let made = 0
const mp4 = () => Uint8Array.from([0, 0, 0, 24, ...new TextEncoder().encode('ftypisom'), ++made, ...Array(3000).fill(0).map((_, i) => i % 251)])
const png = () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ++made, ...Array(400).fill(7)])
const film = (more: object = {}): Any => ({ v: 1, title: 'How we pack', film: { video: 'video', poster: 'poster', w: 1920, h: 1080, seconds: 60, still: 1, about: 'For new people', download: false, words: [{ start: 1, end: 2, text: 'Hello' }], parts: [{ at: 0, name: 'Start' }, { at: 30, name: 'Labels' }], ...more } })
const send = async (who: Person, id: string, name: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<string> => {
  const r = await fetch(`${at.url}/api/workspace/projects/${id}/play/files/${name}`, { method: 'PUT', headers: { 'x-canvio': '1', cookie: who.cookie, 'content-type': type }, body: bytes })
  expect(r.status).toBe(200)
  return ((await r.json()) as { hash: string }).hash
}
async function published(more: object = {}, settings: object = {}) {
  const maker = await Person.join(at, 'Maker'), id = await maker.project(), bytes = mp4(), files = { video: await send(maker, id, 'video', bytes, 'video/mp4'), poster: await send(maker, id, 'poster', png(), 'image/png') }
  const r = await maker.put(`/projects/${id}/play`, { show: film(more), files, settings })
  expect(r.status, JSON.stringify(r.body)).toBe(200)
  return { maker, id, bytes, files, play: r.body.play, slug: r.body.play.slug as string }
}
const look = async (path: string, headers: Record<string, string> = {}) => { const r = await fetch(`${at.url}/p/${path}`, { headers }); return { status: r.status, headers: r.headers, body: new Uint8Array(await r.arrayBuffer()) } }
const words = (b: Uint8Array) => new TextDecoder().decode(b), bootOf = (b: Uint8Array): Any => JSON.parse(/id="boot">(.*?)<\/script>/s.exec(words(b))![1])

describe('a video on a page of its own', () => {
  it('is built again from what is known', () => {
    const s = cleanShow({ ...film({ evil: 1, parts: [{ at: 999, name: 'Late' }, { at: 1, name: ' ' }], words: [{ start: 5, end: 2, text: 'x' }, { start: 1, end: 2, text: 'ok', code: 'x' }] }), onload: 'x' })!
    expect(JSON.stringify(s)).not.toMatch(/evil|onload|code/)
    expect((s as Any).film).toMatchObject({ parts: [{ at: 60, name: 'Late' }], words: [{ start: 1, end: 2, text: 'ok' }], download: false }); expect([...filesOf(s)]).toEqual(['video', 'poster'])
    for (const bad of [{ video: 'not ok!' }, { seconds: 0 }, { video: undefined }]) expect(cleanShow(film(bad))).toBeNull()
  })
  it('shows the video, its picture and its words, and lets a player jump', async () => {
    const { slug, bytes, files } = await published({ about: '</script><script>alert(1)</script>' }), page = await look(slug), text = words(page.body), b = bootOf(page.body)
    expect(page.status).toBe(200); expect(text).toMatch(/src="\/p\/-\/film-[0-9a-f]{16}\.js"/); expect(text).not.toContain('<script>alert'); expect(page.headers.get('x-robots-tag')).toBe('noindex')
    expect(b.show.film).toMatchObject({ seconds: 60, about: '</script><script>alert(1)</script>', words: [{ text: 'Hello' }] }); expect(b.files.video).toBe(`/p/${slug}/f/${files.video}`)
    const some = await look(`${slug}/f/${files.video}`, { range: 'bytes=10-19' })
    expect([some.status, some.headers.get('content-range'), some.headers.get('content-type')]).toEqual([206, `bytes 10-19/${bytes.length}`, 'video/mp4']); expect([...some.body]).toEqual([...bytes.slice(10, 20)])
    expect((await look(/src="\/p\/(-\/film-[^"]+)"/.exec(text)![1])).headers.get('content-type')).toContain('javascript')
  })
  it('offers the file only when its maker allows it', async () => {
    const no = await published(), yes = await published({ download: true })
    expect((await look(`${no.slug}/f/${no.files.video}?save`)).headers.get('content-disposition')).toBeNull()
    expect((await look(`${yes.slug}/f/${yes.files.video}?save`)).headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''How%20we%20pack.mp4")
    expect((await look(`${yes.slug}/f/${yes.files.video}`)).headers.get('content-disposition')).toBeNull(); expect((await look(`${yes.slug}/f/${yes.files.poster}?save`)).headers.get('content-disposition')).toBeNull()
  })
  it('stays closed without its password, without access, and when it is offline', async () => {
    const p = await published({}, { mode: 'password', password: 'open sesame' }), shut = await look(p.slug)
    expect(words(shut.body)).not.toMatch(/How we pack|For new people/); expect((await look(`${p.slug}/f/${p.files.video}`)).status).toBe(404)
    const open = await new Person(at).post(`/play/${p.slug}/open`, { password: 'open sesame' })
    expect(open.status).toBe(200); expect((await fetch(at.url + open.body.files.video)).status).toBe(200)
    const own = await published({}, { mode: 'people' })
    expect((await look(own.slug)).status).toBe(403); expect((await look(`${own.slug}/f/${own.files.video}`)).status).toBe(404); expect((await look(own.slug, { cookie: own.maker.cookie })).status).toBe(200)
    const link = await published(); await link.maker.patch(`/projects/${link.id}/play`, { live: false })
    expect((await look(link.slug)).status).toBe(404); expect((await look(`${link.slug}/f/${link.files.video}`)).status).toBe(404)
  })
  it('can change its words without sending the video again, and needs a real one', async () => {
    const { maker, id, files, play } = await published()
    expect(play.film).toMatchObject({ hash: files.video, posterHash: files.poster, about: 'For new people', download: false })
    const r = await maker.put(`/projects/${id}/play`, { show: film({ about: 'For everybody', poster: undefined, download: true }), files: { video: files.video } })
    expect(r.body.play).toMatchObject({ version: 2, film: { about: 'For everybody', download: true, posterHash: null } })
    expect((await maker.put(`/projects/${id}/play`, { show: film(), files: {} })).status).toBe(400)
    const other = await maker.project(), pic = await send(maker, other, 'video', png(), 'image/png')
    expect((await maker.put(`/projects/${other}/play`, { show: film(), files: { video: pic } })).status).toBe(400)
    expect((await maker.put(`/projects/${other}/play`, { show: film(), files: { video: files.video } })).status).toBe(409)
  })
  it('can replace a video that fills the page, but not hold more than fits', async () => {
    const { maker, id, files } = await published(), size = (hash: string) => at.work.db.run('UPDATE play_files SET size = ? WHERE hash = ?', 399 * 1024 * 1024, hash)
    size(files.video)
    const next = await send(maker, id, 'video', mp4(), 'video/mp4'); size(next)
    expect((await maker.ask('PUT', `/projects/${id}/play/files/video`, mp4(), { 'content-type': 'video/mp4' })).status).toBe(200)
    const both = { ...film(), film: { ...film().film, poster: 'old' } }
    expect((await maker.put(`/projects/${id}/play`, { show: both, files: { video: next, old: files.video } })).status).toBe(413)
    expect((await maker.put(`/projects/${id}/play`, { show: film(), files: { video: next } })).body.play.film.hash).toBe(next)
  })
  it('counts how far people watched', async () => {
    const { maker, id, slug } = await published(), guest = new Person(at), first = await guest.post(`/play/${slug}/visit`, { screen: 'phone', views: { start: 1, quarter: 1, made_up: 4 }, clicks: {} })
    await guest.post(`/play/${slug}/visit`, { screen: 'phone', visit: first.body.visit, views: { half: 1, most: 1, end: 1 }, clicks: {}, ended: true }); await guest.post(`/play/${slug}/visit`, { screen: 'computer', views: { start: 1 }, clicks: {} })
    const n = (await maker.get(`/projects/${id}/play/numbers`)).body
    expect(n.pages.map((p: Any) => [p.id, p.n])).toEqual([['start', 2], ['quarter', 1], ['half', 1], ['most', 1], ['end', 1]]); expect([n.visits, n.ended]).toEqual([2, 1])
  })
})
