import { isHeavy } from '@/features/video/light'
import { expect, test } from 'vitest'
import { findAssets, START, tagsOf } from '@/features/assets/search'
import { measure, repeatedAssets, unusedAssets } from '@/features/assets/storageUse'
import { applyFonts, brandMap, styleFromKit } from '@/features/brand-kit/apply'
import { readColor } from '@/features/brand-kit/kit'
import type { Asset, AssetFolder, BrandKit, DesignMeta, PageDoc } from '@/types'
import { contrast } from '@/utils/color'

const DAY = 86_400_000, NOW = 1_800_000_000_000, MB = 1024 * 1024
const asset = (id: string, o: Partial<Asset> = {}): Asset => ({ id, name: `${id}.png`, type: 'image', mime: 'image/png', size: 10, createdAt: NOW - DAY / 2, fileRef: `f-${id}`, ...o })
const folders = [{ id: 'work', name: 'Client work', parentId: null }, { id: 'cafe', name: 'Café', parentId: 'work' }] as AssetFolder[]
const ids = (l: Asset[]) => l.map((a) => a.id)

test('search reads names, tags, descriptions and folder names, without minding accents or case', () => {
  const list = [asset('sun', { tags: ['Summer'] }), asset('menu', { folderId: 'cafe', description: 'Autumn menu' }), asset('gone', { trashedAt: NOW }), asset('page', { hidden: true })]
  const find = (q: object) => ids(findAssets(list, { ...START, ...q }, { folders, shared: new Set(), now: NOW }))
  expect(find({ text: 'SUMMER' })).toEqual(['sun'])
  expect(find({ text: 'cafe autumn' })).toEqual(['menu'])
  expect(find({ text: 'client' })).toEqual(['menu'])
  expect(find({ text: 'gone' })).toEqual([])
  expect(find({ section: 'trash' })).toEqual(['gone'])
  // Inside a folder, a search reaches the folders below it.
  expect(find({ folderId: 'work' })).toEqual([])
  expect(find({ folderId: 'work', text: 'menu' })).toEqual(['menu'])
  expect(tagsOf(list)).toEqual(['Summer'])
})

test('files filter by date, size, type, star and use, and sort both ways', () => {
  const list = [asset('a', { size: 2 * MB, starred: true }), asset('b', { type: 'video', size: 20 * MB, createdAt: NOW - 10 * DAY, accessedAt: NOW }), asset('c2'), asset('c10')]
  const find = (q: object) => ids(findAssets(list, { ...START, sort: 'name', down: false, ...q }, { folders: [], shared: new Set(['b']), now: NOW }))
  expect(find({ date: 'week' })).toEqual(['a', 'c2', 'c10'])
  expect(find({ size: 'medium' })).toEqual(['a'])
  expect(find({ size: 'large' })).toEqual(['b'])
  expect(find({ section: 'favourites' })).toEqual(['a'])
  expect(find({ section: 'recent' })).toEqual(['b'])
  expect(find({ section: 'shared' })).toEqual(['b'])
  expect(find({ sort: 'size', down: true }).slice(0, 2)).toEqual(['b', 'a'])
})

test('storage counts real bytes once, and names what is loose or away', () => {
  const list = [asset('a', { fileRef: 'one', thumbRef: 't' }), asset('copy', { fileRef: 'one', thumbRef: 't' }), asset('v', { type: 'video', fileRef: 'cloud-only', size: 999 })]
  const r = measure(list, new Map([['one', 100], ['t', 5], ['loose', 7]]), 50)
  expect(r.piles.images).toEqual({ bytes: 100, count: 2 })
  expect(r.piles.videos).toEqual({ bytes: 0, count: 1 })
  expect(r.piles.other.bytes).toBe(5)
  expect(r.stray).toEqual({ refs: ['loose'], bytes: 7 })
  expect(r.away).toEqual(['v'])
  expect(r.total).toBe(162)
})

test('a light copy counts with its film, and is left over without it', () => {
  const r = measure([asset('v', { type: 'video', fileRef: 'film' })], new Map([['film', 100], ['light-film', 10], ['light-gone', 3]]), 0)
  expect([r.light, r.stray, r.piles.videos.bytes, r.piles.other.bytes, r.total]).toEqual([{ refs: ['light-film'], bytes: 10 }, { refs: ['light-gone'], bytes: 3 }, 100, 10, 113])
  const film = { type: 'video' as const, size: 1e6, duration: 10 }
  expect([isHeavy({ ...film, width: 1920, height: 1080 }), isHeavy({ ...film, width: 2560, height: 1440 }), isHeavy({ ...film, width: 1280, height: 720, size: 1e8 }), isHeavy({ ...film, type: 'image', width: 9000, height: 9000 })]).toEqual([false, true, true, false])
})

test('cleanup never offers files that are used, starred, kept or new', () => {
  const old = { createdAt: NOW - DAY }
  const list = [asset('used', old), asset('star', { ...old, starred: true }), asset('kit', old), asset('new', { createdAt: NOW - 1000 }), asset('free', old)]
  expect(ids(unusedAssets(list, [{ media: ['used'] } as DesignMeta], new Set(['kit']), NOW))).toEqual(['free'])
  const twins = [asset('second', { hash: 'h' }), asset('first', { ...old, hash: 'h' }), asset('copy', { hash: 'k', fileRef: 's' }), asset('copy2', { hash: 'k', fileRef: 's' })]
  // A copy inside the library shares its bytes, so it wastes nothing.
  expect(repeatedAssets(twins).map(ids)).toEqual([['first', 'second']])
})

test('colours are read as HEX, RGB and HSL', () => {
  for (const t of ['#7100D6', '7100d6', 'rgb(113, 0, 214)', '113, 0, 214']) expect(readColor(t)).toBe('#7100d6')
  expect(readColor('hsl(0, 100%, 50%)')).toBe('#ff0000')
  expect(readColor('120, 100%, 25%')).toBe('#008000')
  for (const t of ['rgb(300, 0, 0)', 'hsl(10, 120%, 50%)', 'purple-ish', '']) expect(readColor(t)).toBeNull()
})

test('brand colours keep light things light and dark things dark', () => {
  const map = brandMap(['#ffffff', '#222222', '#ffe0e0', '#7100d6'], { colors: ['#4b00a8', '#f2e6ff', '#7100d6'] })
  expect(map.get('#222222')).toBe('#4b00a8')
  expect(map.get('#ffe0e0')).toBe('#f2e6ff')
  // Already a brand colour.
  expect(map.has('#7100d6')).toBe(false)
  expect(brandMap(['#123456'], { colors: [] }).size).toBe(0)
})

test('brand fonts follow the size of each text, and a style made from a kit can be read', () => {
  const text = (id: string, fontSize: number) => ({ id, type: 'Textbox', kind: 'text', fontSize, scaleY: 1, fontFamily: 'Arial' })
  const page = { id: 'p', objects: [text('h', 120), { id: 'g', type: 'Group', objects: [text('b', 22)] }], background: { type: 'color', color: '#fff' } } as unknown as PageDoc
  const fonts = { heading: 'Lora', subheading: 'Poppins', body: 'Inter' } as BrandKit['fonts'], weights = { heading: 700, subheading: 500, body: 400 } as BrandKit['weights']
  const next = applyFonts(page, fonts, weights, 1080) as unknown as { objects: { fontFamily: string; fontWeight: number; objects: { fontFamily: string }[] }[] }
  expect([next.objects[0].fontFamily, next.objects[0].fontWeight, next.objects[1].objects[0].fontFamily]).toEqual(['Lora', 700, 'Inter'])
  expect((page.objects[0] as unknown as { fontFamily: string }).fontFamily).toBe('Arial')
  const kit = { fonts, weights, roles: { primary: ['#fff0a0'], secondary: [], accent: [], background: ['#ffffff'], text: ['#eeeeee'] } } as unknown as BrandKit
  const s = styleFromKit(kit, 'Plain')
  expect(contrast(s.colors.body, s.colors.background)).toBeGreaterThan(4.5)
  expect(contrast(s.colors.heading, s.colors.background)).toBeGreaterThan(4.5)
})
