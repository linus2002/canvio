import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { bounds, GAP, layOut, pageName, pageTitle, placeFor, seenPage, slotNear } from '@/editor/pages/layout'
import { Feed } from '@/features/discover/feed'
import { withSearch, type PastSearch } from '@/features/discover/memory'
import { MOST } from '@/features/discover/saved'
import { creditLine, editable, sourcesIn } from '@/features/discover/place'
import { answer } from '@/features/discover/providers/answer'
import { licenceFrom } from '@/features/discover/providers/commons'
import { correct, distance, rank } from '@/features/discover/rank'
import { SOUNDS, soundFile } from '@/features/discover/sounds'
import { ideas, intent, suggest } from '@/features/discover/suggest'
import type { Ask, Found, Page, Provider } from '@/features/discover/types'
import type { Asset, PageDoc } from '@/types'
import { VOCABULARY } from '../../shared/words.mjs'
import { safeSvg } from '../../server/library/iconify.mjs'
import { Person, run, type Any, type Running } from './workspace.kit'

/* Finding things, and laying out pages below each other. */

const thing = (id: string, name: string, tags = '', more: Partial<Found> = {}): Found => ({ id, name, tags, type: 'graphic', group: '', provider: 'canvio', licence: { name: 'x', credit: false }, format: 'svg', ...more })
const names = (l: { name: string }[]) => l.map((x) => x.name)

describe('ranking', () => {
  const list = [thing('1', 'Trainer shoe'), thing('2', 'Steam engine', 'train railway'), thing('3', 'Train'), thing('4', 'Trains at night'), thing('5', 'Apple')]
  it('puts the best match first and leaves out what does not belong', () => {
    const r = names(rank('train', list).items)
    expect(r[0]).toBe('Train')
    expect(r).toContain('Trains at night')
    expect(r).toContain('Steam engine')
    expect(r).not.toContain('Trainer shoe')
    expect(r).not.toContain('Apple')
  })
  it('matches part of a word that is still being typed', () => expect(names(rank('appl', list).items)).toEqual(['Apple']))
  it('finds related things', () => expect(names(rank('railway', [thing('1', 'Train'), thing('2', 'Apple')]).items)).toEqual(['Train']))
  it('needs every word', () => expect(names(rank('red apple', [thing('1', 'Apple', 'green'), thing('2', 'Apple', 'red')]).items)).toHaveLength(1))
  it('forgives a slip only when nothing fits', () => {
    expect(rank('aplpe', list)).toMatchObject({ guessed: true, items: [{ name: 'Apple' }] })
    expect(rank('apple', list).guessed).toBe(false)
    expect(rank('qzxwvk', list).items).toEqual([])
  })
  it('measures and corrects typing mistakes', () => {
    expect([distance('train', 'train'), distance('train', 'trian'), distance('cat', 'elephant')]).toEqual([0, 1, 3])
    expect(correct('mountian', VOCABULARY)).toBe('mountain')
    expect(correct('mountain', VOCABULARY)).toBeNull()
  })
  it('filters by shape, colour, source and format', () => {
    const l = [thing('a', 'Tree', '', { width: 200, height: 100, colors: ['green'] }), thing('b', 'Tree', '', { width: 100, height: 200, colors: ['red'], licence: { name: 'y', credit: true } })]
    const ids = (filters: Ask['filters']) => answer(l, { q: 'tree', type: 'graphic', filters }, 1).items.map((f) => f.id)
    expect([ids({}), ids({ orientation: 'portrait' }), ids({ color: 'green' }), ids({ credit: 'credit' }), ids({ format: 'video' }), ids({ provider: 'lucide' })]).toEqual([['a', 'b'], ['b'], ['a'], ['b'], [], []])
  })
})

describe('suggestions', () => {
  const none = { history: [] as PastSearch[], names: [] as string[], served: [] as string[] }
  const texts = (q: string, k = none) => suggest(q, k).map((s) => s.text)
  it('follow what is typed', () => {
    const t = texts('train')
    for (const w of ['training', 'railway', 'train icon', 'train illustration', 'train station']) expect(t).toContain(w)
    expect(t).not.toContain('train rail')
    expect(texts('coffee').some((w) => w.includes('train'))).toBe(false)
    expect(texts('')).toEqual([])
  })
  it('use history first, and names of real things', () => {
    const t = texts('train', { history: [{ q: 'Train museum', at: 1, times: 1 }], names: ['christmas train'], served: [] })
    expect(t[0]).toBe('Train museum')
    expect(t).toContain('christmas train')
  })
  it('never repeat themselves', () => { const t = texts('tr', { ...none, served: ['train', 'tree'] }); expect(new Set(t).size).toBe(t.length) })
  it('turn "train icon" into a search among icons', () => { const s = suggest('train', none).find((x) => x.text === 'train icon')!; expect(intent(s)).toEqual({ q: 'train', type: 'icon' }) })
  it('change their ideas from day to day', () => expect(ideas(1)).not.toEqual(ideas(2)))
})

describe('search history', () => {
  it('keeps the newest first, each once, with its time', () => {
    let l = withSearch([], 'train', 1)
    l = withSearch(l, 'medical', 2)
    l = withSearch(l, '  TRAIN ', 3)
    expect(l).toEqual([{ q: 'TRAIN', at: 3, times: 2 }, { q: 'medical', at: 2, times: 1 }])
    expect(withSearch(l, '   ', 4)).toBe(l)
  })
  it('does not grow without end', () => { let l: PastSearch[] = []; for (let i = 0; i < 50; i++) l = withSearch(l, `word ${i}`, i); expect(l).toHaveLength(MOST.searches); expect(l[0].q).toBe('word 49') })
})

describe('a list from several libraries', () => {
  const lib = (id: string, search: (page: number) => Page | Promise<Page>): Provider => ({ id: id as never, name: id, about: '', types: () => ['graphic'], search: async (_a, p) => search(p) })
  const ask: Ask = { q: 'x', type: 'graphic', filters: {} }, page = (from: string, p: number): Page => ({ items: [0, 1].map((i) => thing(`${from}-${p}-${i}`, `${from} ${p} ${i}`, '', { file: `https://x/${from}${p}${i}` })), more: p < 3, total: 6 })
  const feed = (l: Provider[]) => new Feed(ask, () => {}, l, async () => {})
  it('goes on page by page to the end', async () => {
    const f = feed([lib('a', (p) => page('a', p)), lib('b', (p) => page('b', p))])
    await f.more(); expect(f.state.items).toHaveLength(4)
    await f.more(); await f.more()
    expect(f.state).toMatchObject({ done: true, total: 12 }); expect(f.state.items).toHaveLength(12)
  })
  it('shows the same picture once', async () => { const f = feed([lib('a', () => ({ ...page('s', 1), more: false })), lib('b', () => ({ ...page('s', 1), more: false }))]); await f.more(); expect(f.state.items).toHaveLength(2) })
  it('keeps going when one library fails, and asks that one again', async () => {
    let down = true
    const f = feed([lib('a', (p) => page('a', p)), lib('b', (p) => { if (down) throw new Error('b is closed'); return page('b', p) })])
    await f.more()
    expect(f.state.items).toHaveLength(2); expect(f.state.problems[0].message).toBe('b is closed'); expect(f.state.done).toBe(false)
    down = false; await f.more()
    expect(f.state.problems).toEqual([]); expect(f.state.items.some((x) => x.id === 'b-1-0')).toBe(true)
  })
  it('says nothing more once it is closed', async () => { const seen = vi.fn(), f = new Feed(ask, seen, [lib('a', async (p) => { await new Promise((ok) => setTimeout(ok, 20)); return page('a', p) })], async () => {}); const p = f.more(); await new Promise((ok) => setTimeout(ok, 5)); f.close(); seen.mockClear(); await p; expect(seen).not.toHaveBeenCalled() })
})

describe('licences and credits', () => {
  // Node has no DOM. The names used here carry no markup, so plain text is enough.
  beforeAll(() => { vi.stubGlobal('DOMParser', class { parseFromString(s: string) { return { body: { textContent: s } } } }) })
  afterAll(() => { vi.unstubAllGlobals() })
  const meta = (v: string) => licenceFrom({ LicenseShortName: { value: v } })
  it('only lets in what may be used in any design', () => {
    expect([meta('CC0')?.credit, meta('Public domain')?.credit, meta('CC BY 4.0')?.credit]).toEqual([false, false, true])
    for (const l of ['CC BY-SA 4.0', 'CC BY-NC 2.0', 'CC BY-ND 3.0', 'GFDL', 'Unknown', '']) expect(meta(l), l).toBeNull()
  })
  it('finds every borrowed part, also inside groups, documents and timelines', () => {
    const s = (id: string, credit: boolean) => ({ provider: 'commons' as const, id, name: id, licence: 'CC BY 4.0', author: 'Ben', credit })
    const work = { pages: [{ objects: [{ type: 'Group', objects: [{ source: s('a', false) }] }, { assetId: 'f1' }, { assetId: 'f1' }, { source: 'nonsense' }, { source: { id: 4 } }] }] }
    const all = sourcesIn(work, [{ id: 'f1', origin: s('b', true) } as unknown as Asset])
    expect(all.map((x) => x.id)).toEqual(['b', 'a'])
    expect(creditLine(all[0])).toBe('"b" by Ben, CC BY 4.0')
  })
  it('knows which drawings can be taken apart', () => { expect(editable('<svg><path d="M0 0"/></svg>')).toBe(true); expect(editable('<svg><mask id="a"/></svg>')).toBe(false) })
  it('refuses drawings that could run something', () => { for (const b of ['<script>x</script>', '<path onload="x"/>', '<a href="x"/>', '<image href="https://x"/>']) expect(safeSvg(b), b).toBe(false); expect(safeSvg('<path d="M0 0"/>')).toBe(true) })
})

describe('sound effects', () => {
  it.each(SOUNDS.map((s) => [s.id, s]))('%s is a real sound', async (_id, s) => {
    const b = soundFile(s.id), v = new DataView(await b.arrayBuffer()), text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)))
    expect([text(0), text(8)]).toEqual(['RIFF', 'WAVE'])
    let loud = 0
    for (let i = 44; i + 1 < v.byteLength; i += 2) loud = Math.max(loud, Math.abs(v.getInt16(i, true)))
    expect(loud).toBeGreaterThan(3000)
  })
})

describe('pages below each other', () => {
  const pages = [{ id: 'a', name: 'Page 1' }, { id: 'b', name: 'Our services', size: { width: 400, height: 1000 } }, { id: 'c', name: 'Page 7 copy' }] as PageDoc[], base = { width: 1000, height: 500 }, room = { w: 800, h: 600, inset: 0 }
  it('keep their own size, one middle line and an even gap at any zoom', () => {
    for (const z of [0.25, 1, 3]) {
      const s = layOut(pages, base, z)
      expect(s.map((x) => [x.width, x.height])).toEqual([[1000 * z, 500 * z], [400 * z, 1000 * z], [1000 * z, 500 * z]])
      for (const x of s) expect(x.left + x.width / 2).toBe(0)
      expect(s[1].top - s[0].top - s[0].height).toBeCloseTo(GAP); expect(s[2].top - s[1].top - s[1].height).toBeCloseTo(GAP)
    }
  })
  it('the page in view is the current one, without flipping back and forth', () => {
    const s = layOut(pages, base, 0.5), b = bounds(s, room)
    expect(seenPage(s, placeFor(s[2], s, room), room, 'a')).toBe('c')
    expect(seenPage(s, b.maxY, room, 'a')).toBe('a')
    expect(seenPage(s, b.maxY - 60, room, 'a')).toBe('a')
  })
  it('every page can be reached, and nothing scrolls past the ends', () => { const s = layOut(pages, base, 2), b = bounds(s, room); for (const x of s) { const y = placeFor(x, s, room); expect(y).toBeLessThanOrEqual(b.maxY); expect(y).toBeGreaterThanOrEqual(b.minY) } })
  it('a drop between two pages goes to the closest', () => { const s = layOut(pages, base, 1); expect(slotNear(s, 0, 505).id).toBe('a'); expect(slotNear(s, 0, 560).id).toBe('b') })
  it('unnamed pages go by their place', () => { expect(pages.map((p, i) => pageName(p, i))).toEqual(['Page 1', 'Our services', 'Page 3']); expect(pageTitle(pages[2])).toBe('') })
})

/* The server's side, with stand-ins for the services on the internet. */

describe('the library on the server', () => {
  let at: Running, off: Running, p: Person
  const asked: { url: string; headers: Record<string, string> }[] = [], logs: string[] = []
  let broken = 0
  const json = (o: unknown, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } })
  const fake = async (url: string, init: Any = {}) => {
    asked.push({ url, headers: init.headers })
    const u = new URL(url)
    if (u.host === 'api.unsplash.com' && u.pathname === '/search/photos') return json({ total: 2, total_pages: 1, results: [{ id: 'u1', alt_description: 'red train', width: 300, height: 200, user: { name: 'Uma', links: { html: 'https://unsplash.com/@uma' } }, links: { html: 'https://unsplash.com/photos/u1', download_location: 'https://api.unsplash.com/photos/u1/download' }, urls: { small: 'https://images.unsplash.com/s', regular: 'https://images.unsplash.com/r' } }] })
    if (u.host === 'api.unsplash.com') return json({})
    if (u.host === 'api.pexels.com') return broken ? json({}, broken, { 'retry-after': '30' }) : json({ total_results: 1, photos: [{ id: 5, alt: 'Train', photographer: 'Pia', width: 10, height: 10, src: { medium: 'https://images.pexels.com/m', large: 'https://images.pexels.com/l' } }] })
    if (u.host === 'images.unsplash.com') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': u.pathname === '/r' ? 'image/jpeg' : 'text/html' } })
    return json({}, 404)
  }
  beforeAll(async () => {
    const log: Any = Object.fromEntries(['debug', 'info', 'warn', 'error'].map((k) => [k, (...a: unknown[]) => { logs.push(JSON.stringify(a)) }]))
    at = await run({ env: { CANVIO_UNSPLASH_KEY: 'secret-u', CANVIO_PEXELS_KEY: 'secret-p' }, options: { fetch: fake } as Any, log })
    off = await run()
    p = new Person(at)
  })
  afterAll(async () => { await at?.stop(); await off?.stop() })
  const search = (q: string, from = 'unsplash') => p.ask('GET', `/library/search/${from}?q=${q}&kind=photo`)

  it('only offers libraries that have a key', async () => {
    expect((await p.ask('GET', '/library')).body.stock).toEqual({ unsplash: ['photo', 'background'], pexels: ['photo', 'video', 'background'] })
    expect((await new Person(off).ask('GET', '/library')).body.stock).toEqual({})
    expect((await new Person(off).ask('GET', '/library/search/unsplash?q=x')).status).toBe(409)
  })
  it('answers in one shape and never sends a key to the browser', async () => {
    const r = await search('train')
    expect(r.body.items[0]).toMatchObject({ name: 'red train', author: 'Uma', width: 300, file: 'https://images.unsplash.com/r' })
    expect(JSON.stringify(r.body)).not.toContain('secret')
    expect(asked.find((a) => a.url.includes('/search/photos'))!.headers.Authorization).toBe('Client-ID secret-u')
  })
  it('asks for the same thing only once', async () => { const n = asked.length; await Promise.all([search('bird'), search('bird')]); await search('bird'); expect(asked.length).toBe(n + 1) })
  it('only fetches files it named itself, and only pictures', async () => {
    const f = (await search('train')).body.items[0], get = (url: string, seal: string) => p.ask('GET', `/library/file?${new URLSearchParams({ url, seal })}`)
    expect((await get(f.file, f.seal)).status).toBe(200)
    for (const url of ['https://images.unsplash.com/other', 'http://127.0.0.1/secret', 'file:///etc/passwd']) expect((await get(url, f.seal)).status, url).toBe(400)
    expect((await get(f.file, 'made.up')).status).toBe(400)
  })
  it('tells Unsplash when a photo is used, and nobody else', async () => {
    const f = (await search('train')).body.items[0], n = asked.length
    expect((await p.post('/library/used', { used: f.used, seal: f.usedSeal })).status).toBe(200)
    expect(asked[n].url).toBe('https://api.unsplash.com/photos/u1/download')
    expect((await p.post('/library/used', { used: 'https://example.org/x', seal: f.usedSeal })).status).toBe(400)
  })
  it('leaves a busy library alone, and keeps keys out of the log', async () => {
    broken = 429
    expect((await search('one', 'pexels')).status).toBe(503)
    const n = asked.length; broken = 0
    expect((await search('two', 'pexels')).status).toBe(503)
    expect(asked.length).toBe(n)
    expect(logs.some((l) => l.includes('library failed'))).toBe(true)
    expect(logs.join()).not.toContain('secret-')
  })
  it('counts ordinary words only', async () => {
    for (let i = 0; i < 3; i++) { await p.post('/library/searched', { q: 'Train' }); await p.post('/library/searched', { q: 'anna jansen' }) }
    expect((await p.ask('GET', '/library/popular')).body.words).toEqual(['train'])
  })
  it('refuses strange questions', async () => { expect((await p.ask('GET', '/library/search/unsplash?q=')).body.items).toEqual([]); expect((await p.ask('GET', '/library/search/unsplash?q=a&kind=poem')).status).toBe(400); expect((await p.ask('GET', '/library/search/icons?q=a&set=../x')).status).toBe(400) })
})
