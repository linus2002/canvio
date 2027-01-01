import { describe, expect, it } from 'vitest'
import { PLAY_DEFAULTS, cleanPlay } from '@shared/play.mjs'
import { safeUrl, videoFrame } from '@shared/player.mjs'
import { aimedAt, movesOf } from '@/features/interactive/compile'
import { deedsFor, newAct, triggersFor, wants, withDeed } from '@/features/interactive/deeds'
import { inert, pageHtml } from '@/features/interactive/exportHtml'
import { relinkObjects, renamePages } from '@/features/interactive/links'
import { PIECES } from '@/features/interactive/pieces'
import type { Interaction, PageDoc, SerializedObject } from '@/types'

const page = (id: string, objects: SerializedObject[] = [], more: Partial<PageDoc> = {}): PageDoc => ({ id, name: id, background: { type: 'color', color: '#fff' }, objects, transition: 'none', duration: 4, notes: '', ...more }) as PageDoc
const thing = (id: string, act: Interaction[] = []): SerializedObject => ({ type: 'Rect', id, act })

describe('addresses in a project', () => {
  it('opens only the web, email and phone numbers', () => {
    expect(safeUrl('example.com/shop')).toBe('https://example.com/shop')
    expect(safeUrl('mailto:hello@example.com')).toBe('mailto:hello@example.com')
    expect(safeUrl('tel:+123456')).toBe('tel:+123456')
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', 'file:///c:/secret.txt', 'blob:https://a/b', '', null, 7, {}]) expect(safeUrl(bad), String(bad)).toBeNull()
  })
  it('frames only YouTube and Vimeo, without cookies', () => {
    for (const s of ['https://youtu.be/dQw4w9WgXcQ?t=3', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x', 'youtube.com/shorts/dQw4w9WgXcQ']) expect(videoFrame(s)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(videoFrame('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789')
    for (const bad of ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://evil.test/?u=youtu.be/dQw4w9WgXcQ', 'https://youtu.be/"><script>', 'javascript:1', 'https://vimeo.com/about']) expect(videoFrame(bad), bad).toBeNull()
  })
})

describe('settings', () => {
  it('keeps what is known and replaces the rest', () => {
    expect(cleanPlay({ kind: 'infographic', nav: 'buttons', progress: 'none', menu: false, auto: true })).toEqual({ ...PLAY_DEFAULTS, kind: 'infographic', nav: 'buttons', progress: 'none', menu: false, auto: true })
    expect(cleanPlay({ kind: '<img>', nav: 3, auto: 'yes', extra: 'x' })).toEqual(PLAY_DEFAULTS)
    for (const none of [null, undefined, 'x', [], 4]) expect(cleanPlay(none)).toBeNull()
  })
})

describe('copies', () => {
  const list = [thing('a', [newAct({ do: 'show', ids: ['b', 'gone'] }), newAct({ do: 'page', page: 'p2' })]), { type: 'Group', id: 'g', objects: [thing('b')] } as SerializedObject]
  it('point at the copies, also inside groups', () => {
    const [a] = relinkObjects(list, new Map([['b', 'b2']]))
    expect((a.act as Interaction[])[0].ids).toEqual(['b2', 'gone'])
    expect((list[0].act as Interaction[])[0].ids).toEqual(['b', 'gone'])
  })
  it('of a whole project lead to their own pages', () => {
    let n = 0
    const out = renamePages([page('p1', list), page('p2')], () => `new${++n}`)
    expect(out.map((p) => p.id)).toEqual(['new1', 'new2'])
    expect((out[0].objects[0].act as Interaction[])[1].page).toBe('new2')
  })
})

describe('what elements can do', () => {
  const plain = { block: null, animation: null, keys: [] } as unknown as Parameters<typeof triggersFor>[0]
  it('fits the element', () => {
    expect(triggersFor(plain).map((t) => t.value)).toEqual(['click', 'hover', 'enter', 'load'])
    expect(triggersFor({ ...plain, animation: { effect: 'fade', delay: 0, duration: 1 } } as never).map((t) => t.value)).toContain('done')
    const control = triggersFor({ ...plain, block: { kind: 'video' } } as never).map((t) => t.value)
    expect(control).not.toContain('click')
    expect(control).toContain('done')
  })
  it('offers closing only in popups, sections only when there are some', () => {
    const p = page('p'), pop = page('q', [], { popup: { place: 'center', move: 'pop', shade: 0.5, cross: true, outside: true, radius: 0 } })
    expect(deedsFor(plain as never, p, [p]).map((d) => d.value)).not.toContain('close')
    expect(deedsFor(plain as never, pop, [p, pop]).map((d) => d.value)).toContain('close')
    expect(deedsFor(plain as never, p, [{ ...p, section: 'One' }]).map((d) => d.value)).toContain('section')
  })
  it('says what is still missing', () => {
    const p = page('p', [thing('a')])
    expect(wants(newAct({ do: 'page' }), p, [p])).toMatch(/page/)
    expect(wants(newAct({ do: 'page', page: 'p' }), p, [p])).toBeNull()
    expect(wants(newAct({ do: 'popup', page: 'p' }), p, [p])).toMatch(/popup/)
    expect(wants(newAct({ do: 'show' }), p, [p])).toBeNull()
    expect(wants(newAct({ do: 'show', ids: ['gone'] }), p, [p])).toMatch(/not on this page/)
  })
  it('drops what another action cannot use', () => {
    expect(withDeed({ id: 'x', on: 'hover', do: 'url', url: 'https://a.test', ask: 'Sure?' }, 'next')).toEqual({ id: 'x', on: 'hover', do: 'next', ask: 'Sure?' })
  })
  it('ready-made pieces refer only to their own elements', () => {
    const pages = [page('p1'), page('p2')]
    for (const piece of PIECES) {
      const made = piece.build(10, pages), ids = new Set(made.map((o) => o.id))
      expect(made.length, piece.id).toBeGreaterThan(0)
      for (const a of made.flatMap((o) => (o.act as Interaction[] | undefined) ?? [])) for (const i of a.ids ?? []) expect(ids.has(i), piece.id).toBe(true)
    }
  })
})

describe('the page that comes out', () => {
  it('measures movement in page pixels and ends where it belongs', () => {
    const m = movesOf({ animation: { effect: 'fade', delay: 0.5, duration: 0.5 } } as never, 1000)
    expect(m.in!.ms).toBe(1000)
    expect(m.in!.f[0][4]).toBe(0)
    expect(m.in!.f.at(-1)).toEqual([0, 0, 1, 0, 1])
    expect(movesOf({} as never, 1000)).toEqual({})
  })
  it('knows which elements others are about', () => { expect([...aimedAt([thing('a', [newAct({ do: 'hide', ids: ['b', 'c'] })])])]).toEqual(['b', 'c']) })
  it('writes words from the project only as data', () => {
    const nasty = '</script><script>alert(1)</script><!--\u2028'
    expect(inert({ nasty })).not.toMatch(/<|\u2028/)
    expect(JSON.parse(inert({ nasty }))).toEqual({ nasty })
    const html = pageHtml({ show: { v: 1, title: nasty, play: PLAY_DEFAULTS, pages: [] } }, {}, '')
    expect(html.match(/<script/g)).toHaveLength(3)
    expect(html).not.toContain('alert(1)</script>')
    expect(html).toMatch(/default-src 'none'; script-src 'nonce-[0-9a-f]{32}'/)
    expect(html).not.toMatch(/^export /m)
  })
})
