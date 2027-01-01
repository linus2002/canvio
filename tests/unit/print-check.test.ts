import { describe, expect, it } from 'vitest'
import { jpegDensity, pngDensity } from '@/features/print/density'
import { repair, swapPicture } from '@/features/print/fixes'
import { judge, misplaced, reportText, sorted, verdict, type Fact, type Facts, type PageFacts } from '@/features/print/preflight'
import type { PageDoc, SerializedObject } from '@/types'
import { PRINT_DEFAULTS, cleanPrint } from '../../shared/print.mjs'

// 100 design pixels to the inch, on a page of 5 by 4 inches.
const print = (over = {}) => cleanPrint({ ...PRINT_DEFAULTS, ppi: 100, dpi: 300, bleed: 3, safe: 5, ...over })!, base = { width: 500, height: 400 }
const page = (over: Partial<PageDoc> = {}): PageDoc => ({ id: 'p', name: 'Page 1', background: { type: 'color', color: '#ffffff' }, objects: [], notes: '', transition: 'none', duration: 5, ...over })
const rect = (id: string, left: number, top: number, width: number, height: number, over = {}): SerializedObject => ({ type: 'Rect', id, left, top, width, height, scaleX: 1, scaleY: 1, originX: 'left', originY: 'top', ...over }) as SerializedObject
const fact = (id: string, l: number, t: number, r: number, b: number, over: Partial<Fact> = {}): Fact => ({ id, own: id, name: id, nested: false, kind: 'other', box: { l, t, r, b }, ...over })
const words = (id: string, l: number, t: number, r: number, b: number, points = 12, color = '#000000') => fact(id, l, t, r, b, { kind: 'text', text: { points, color, family: 'Poppins', words: 'Hello' } })
const facts = (pages: Partial<PageFacts>[], over: Partial<Facts> = {}): Facts => ({ pages: pages.map((p, i) => ({ page: page(), number: i, w: 500, h: 400, items: [], ...p })), hidden: [], pictures: [], refused: [], colors: [], limit: 330, ...over })
const rules = (f: Facts, p = print()) => judge(f, p, base).map((x) => x.rule)
const photo = (dpi: number, over = {}) => ({ assetId: 'a', missing: false, file: [1000, 1000] as [number, number], used: [1000, 1000] as [number, number], size: [50, 50] as [number, number], dpi, drawing: false, bytes: 400_000, mime: 'image/jpeg', ...over })

describe('print checks', () => {
  it('finds nothing in a sound page', () => {
    const list = judge(facts([{ items: [words('a', 100, 100, 300, 140)] }]), print(), base)
    expect(list).toEqual([])
    expect(verdict(list)).toEqual({ level: 'good', text: "No problems found by CANVIO's checks" })
  })
  it('tells text that is cut off from text that is only close to the edge', () => {
    const list = judge(facts([{ page: page({ objects: [rect('cut', -20, 50, 100, 20), rect('near', 5, 90, 100, 20)] }), items: [words('cut', -20, 50, 80, 70), words('near', 5, 90, 105, 110), words('fine', 100, 200, 300, 240)] }]), print({ bleed: 0 }), base)
    expect(list.find((p) => p.rule === 'text-cut')!.items.map((x) => x.id)).toEqual(['cut'])
    expect(list.find((p) => p.rule === 'text-safe')!.items.map((x) => x.id)).toEqual(['near'])
  })
  it('moves text inside by just enough', async () => {
    const pages = [page({ objects: [rect('near', 490, 90, 100, 20)] })], [p] = judge(facts([{ page: pages[0], items: [words('near', 440, 90, 495, 110)] }]), print(), base)
    const done = await repair(p, pages, base, print())
    expect(Number(done.pages[0].objects[0].left)).toBeCloseTo(490 - (495 - (500 - 5 / 0.254)), 3)
    expect(done.pages[0].objects[0].top).toBe(90)
  })
  it('asks for more pixels where a picture is too small, and never for drawings', () => {
    const f = facts([{ items: [fact('blocky', 100, 100, 200, 200, { photo: photo(100) }), fact('soft', 100, 100, 200, 200, { photo: photo(200) }), fact('good', 100, 100, 200, 200, { photo: photo(290) }), fact('svg', 100, 100, 200, 200, { photo: photo(20, { drawing: true }) }), fact('gone', 100, 100, 200, 200, { photo: photo(20, { missing: true }) })] }])
    const by = (r: string) => judge(f, print(), base).find((p) => p.rule === r)?.items.map((x) => x.id)
    expect([by('dpi-low'), by('dpi-soft'), by('missing')]).toEqual([['blocky'], ['soft'], ['gone']])
    expect(rules(facts([{ items: [fact('x', 100, 100, 200, 200, { photo: photo(300, { bytes: 30_000 }) })] }]))).toEqual(['compressed'])
  })
  it('wants artwork at the edge to run into the bleed, and bleed where there is colour at the edge', async () => {
    const pages = [page({ objects: [rect('bg', 0, 0, 500, 100)] })], item = fact('bg', 0, 0, 500, 100), [p] = judge(facts([{ page: pages[0], items: [item] }]), print(), base)
    expect([p.rule, p.fix!.kind]).toEqual(['bleed', 'extend'])
    expect(rules(facts([{ page: page({ background: { type: 'color', color: '#ff0000' } }), items: [words('a', 100, 100, 200, 140)] }]), print({ bleed: 0 }))).toEqual(['no-bleed'])
  })
  it('warns about text on a fold, on the right side of the sheet', () => {
    const p = print({ folds: [{ axis: 'x', at: 25.4 }] })
    expect(rules(facts([{ items: [words('a', 60, 100, 160, 140)] }]), p)).toEqual(['fold'])
    // On the back the fold is at the other end.
    expect(rules(facts([{ number: 1, items: [words('a', 60, 100, 160, 140)] }]), p)).toEqual([])
    expect(rules(facts([{ number: 1, items: [words('a', 360, 100, 450, 140)] }]), p)).toEqual(['fold'])
  })
  it('notices small letters, thin lines, dull colours and dark text in four inks', () => {
    const colors = [{ hex: '#00ff00', ink: [0.6, 0, 1, 0] as [number, number, number, number], shift: 30, printed: '#55aa44', outside: true }, { hex: '#16211d', ink: [0.7, 0.6, 0.6, 0.8] as [number, number, number, number], shift: 1, printed: '#1a2420', outside: false }]
    expect(rules(facts([{ items: [words('tiny', 100, 100, 200, 110, 3), words('dark', 100, 150, 200, 170, 10, '#16211d'), words('title', 100, 200, 300, 250, 40, '#16211d'), fact('hair', 100, 300, 200, 301, { line: 0.1 })] }], { colors }))).toEqual(['small', 'thin', 'gamut', 'black'])
  })
  it('knows pages that do not fit together', async () => {
    const own = page({ id: 'x', size: { width: 300, height: 300 } }), ok = { items: [words('a', 100, 100, 200, 140)] }
    expect(rules(facts([ok, { page: own, w: 300, h: 300, ...ok }]))).toContain('size')
    const list = judge(facts([ok, ok, ok, ok, ok]), print({ look: 'booklet' }), base), pages = Array.from({ length: 5 }, (_, i) => page({ id: `${i}` }))
    expect(list[0].title).toBe('A stapled booklet needs 8 pages, not 5')
    const done = await repair(list[0], pages, base, print())
    expect([done.pages.length, done.pages[7].id, done.pages[3].id]).toEqual([8, '4', '3'])
  })
  it('puts pages in the order of their names', () => {
    const n = (...names: string[]) => names.map((name) => ({ name }))
    expect([misplaced(n('Page 1', 'Page 2')), misplaced(n('Page 2', 'Page 1')), misplaced(n('Back', 'Front')), misplaced(n('Menu', 'About', 'Page 10', 'Page 11'))]).toEqual([false, true, true, false])
    expect(sorted(n('Page 10', 'Cover', 'Page 2')).map((p) => p.name)).toEqual(['Page 2', 'Cover', 'Page 10'])
  })
  it('writes the list for the package', () => {
    const text = reportText(judge(facts([{ items: [words('Title', -10, 100, 200, 140)] }]), print(), base), 'Flyer', ['Bleed: 3 mm'])
    expect(text).toContain('Text will be cut off (page 1)')
    expect(text).toContain('do not certify')
  })
})

describe('another picture in the same place', () => {
  it('keeps the size on the page and the mask', () => {
    const o = { type: 'Image', id: 'i', assetId: 'old', left: 10, top: 20, width: 100, height: 50, scaleX: 2, scaleY: 2, cropX: 5, cropY: 0, strokeWidth: 4, clipPath: { type: 'Rect', left: -50, top: -25, width: 100, height: 50, rx: 10, scaleX: 1, scaleY: 1 }, source: { id: 'x' } } as unknown as SerializedObject
    const r = swapPicture(o, { id: 'new', width: 4000, height: 4000 }), n = (k: string) => Number(r[k])
    expect([n('width') * n('scaleX'), n('height') * n('scaleY'), r.assetId, r.source]).toEqual([200, 100, 'new', undefined])
    expect([n('cropX') >= 0, n('cropX') + n('width') <= 4000, n('cropY') + n('height') <= 4000]).toEqual([true, true, true])
    const c = r.clipPath as unknown as { width: number; scaleX: number; left: number }
    expect([c.width * c.scaleX * n('scaleX'), c.left * n('scaleX')]).toEqual([200, -100])
    expect(n('strokeWidth') * n('scaleX')).toBeCloseTo(8)
  })
})

describe('the real size of pictures', () => {
  it('is written in PNG and JPEG files', () => {
    const png = Uint8Array.from([...Array(33).keys(), 1, 2, 3]), a = pngDensity(png, 300), v = new DataView(a.buffer)
    expect([a.length, v.getUint32(33), String.fromCharCode(...a.subarray(37, 41)), v.getUint32(41), a[49], a[54]]).toEqual([57, 9, 'pHYs', 11811, 1, 1])
    const plain = jpegDensity(Uint8Array.of(0xff, 0xd8, 0xff, 0xdb, 9, 9), 300), twice = jpegDensity(plain, 150)
    expect([plain[13], (plain[14] << 8) | plain[15], plain.length]).toEqual([1, 300, 24])
    expect([(twice[14] << 8) | twice[15], twice.length, twice[20]]).toEqual([150, 24, 0xff])
  })
})
