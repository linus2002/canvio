import { api, BASE } from '@/services/workspace/api'
import { svgColors } from '../color'
import type { Ask, Found, FoundType, Licence, Look, Page, Provider, ProviderId, Sort, Tier } from '../types'
import { SIZE, fits } from './answer'

/* Libraries that CANVIO's server asks on behalf of the browser. */

export interface Collection { id: string; name: string }
interface Source { id: string; name: string; about: string; link?: string; kinds: FoundType[]; sorts: Sort[]; blank: boolean }
interface Sources { icons: boolean; fonts: boolean; commons: boolean; sources: Source[]; collections: Collection[]; own: { items: number; premium: number; featured: string[]; newest: string[] } }
const NONE: Sources = { icons: false, fonts: false, commons: true, sources: [], collections: [], own: { items: 0, premium: 0, featured: [], newest: [] } }
let known: Sources = { ...NONE, icons: true, fonts: true }
let asked: Promise<Sources> | undefined
/** Which libraries this server is connected to. Asked once; without a server there are only those the browser asks itself. */
export const sources = (): Promise<Sources> => (asked ??= api<Sources>('GET', '/library').then((s) => (known = { ...NONE, ...s })).catch(() => { asked = undefined; return (known = NONE) }))
/** After an administrator changed something. */
export const askAgain = (): void => { asked = undefined }
export const collections = (): Collection[] => known.collections
export const sells = (): boolean => known.own.premium > 0
export const ownCount = (): number => known.own.items
/** What the people who run this server put forward, and what they added last. */
export const chosen = (): { featured: string[]; newest: string[] } => ({ featured: known.own.featured.map((i) => `own:${i}`), newest: known.own.newest.map((i) => `own:${i}`) })
export const commonsOn = (): boolean => known.commons

const params = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString()

/* Icons and drawings */

interface Icon { id: string; name: string; set: string; colorful: boolean; line: 'outline' | 'filled'; author: string; authorUrl: string; licence: Licence; page: string; width: number; height: number; svg: string }
const LOOKS: [RegExp, Look][] = [[/^withicons-(soft3d|clay|skeuo)/, '3d'], [/^(fluent-color|fmicon-color|withicons-(glass|liquid|luxe))/, 'gradient'], [/^(withicons-(anime|kawaii|coquette)|streamline-(emojis|stickies)|xero-emoji)/, 'cartoon'], [/^(withicons-(bauhaus|pastel)|streamline-(flex|plump|color)|marketeq)/, 'minimal'], [/freehand|doodle|pencil/, 'hand'], [/^withicons-(retro|brutal|gothic)|pixel/, 'retro']]
/** Which collections suit what is being looked for. A chosen style goes first. */
const setFor = (ask: Ask): string | null => {
  const look = ask.filters.look
  if (ask.type === 'icon') return ask.set ?? (ask.group === 'social' ? 'brand' : 'icon')
  if (look === 'photo') return null
  if (ask.set) return ask.set
  if (look && look !== 'sticker') return look
  return ask.type === 'sticker' ? (ask.group === 'emoji' ? 'emoji' : 'sticker') : ask.type
}
const iconOf = (i: Icon, type: FoundType, group = ''): Found => {
  const prefix = i.id.split(':')[0], look = type === 'icon' ? (i.line === 'outline' ? 'outline' : 'flat') : LOOKS.find(([re]) => re.test(prefix))?.[1] ?? (i.colorful ? (type === 'sticker' ? 'sticker' : 'flat') : i.line === 'outline' ? 'outline' : 'flat')
  return { id: `iconify:${i.id}`, name: i.name, type, group, tags: i.set, provider: 'iconify', svg: i.svg, author: i.author, authorUrl: i.authorUrl, page: i.page, licence: i.licence, width: i.width, height: i.height, format: 'svg', set: i.set, line: i.line, look, colors: i.colorful ? svgColors(i.svg) : ['black'] }
}
export const iconify: Provider = {
  id: 'iconify', name: 'Iconify', about: 'Icons and drawings from open collections', link: 'https://iconify.design', sorts: () => ['name'],
  types: () => (known.icons ? ['icon', 'graphic', 'illustration', 'sticker'] : []),
  async search(ask, page, signal) {
    const set = setFor(ask), x = ask.filters
    // Sorting by name needs every name, and only the ones that were found are known here.
    if (!ask.q || !set || x.moving === 'moving' || x.tier === 'paid' || (x.format && x.format !== 'svg')) return { items: [], more: false, total: 0 }
    const icon = ask.type === 'icon', r = await api<{ total: number; more: boolean; atLeast?: boolean; items: Icon[] }>('GET', `/library/search/icons?${params({ q: ask.q, set, sort: ask.sort === 'name' ? 'name' : undefined, only: icon ? x.collection : undefined, line: icon ? x.line : undefined, page, size: SIZE })}`, undefined, { signal })
    return { items: r.items.map((i) => iconOf(i, ask.type, ask.group)).filter((f) => fits(f, x, ['look'])), more: r.more, total: r.total, atLeast: r.atLeast }
  },
}

/* Everything else the server is connected to */

interface Shot { id: string; name: string; type?: FoundType; group?: string; author: string; authorUrl: string; page: string; licence: Licence; width?: number; height?: number; duration?: number; thumb: string; preview: string; file: string; mime: string; seal?: string; used?: string; usedSeal?: string; tags: string[] | string; look?: Look; set?: string; note?: string; added?: number; tier?: Tier }
const FORMAT: Record<string, Found['format']> = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }
const PHOTOS = ['unsplash', 'pexels', 'pixabay', 'openverse']
/** CANVIO's own server gives short addresses. */
const whole = (u: string) => (u.startsWith('/') ? BASE + u : u)
const shotOf = (id: ProviderId, p: Shot, type: FoundType): Found => ({
  // Photo libraries number photos and films separately.
  id: PHOTOS.includes(id) ? `${id}:${type}-${p.id}` : `${id}:${p.id}`, name: p.name, type, group: p.group ?? '', tags: Array.isArray(p.tags) ? p.tags.join(' ') : p.tags, provider: id, thumb: whole(p.thumb) || undefined, preview: whole(p.preview), file: whole(p.file), seal: p.seal,
  ...(p.used ? { used: { url: p.used, seal: p.usedSeal! } } : {}), author: p.author, authorUrl: p.authorUrl, page: p.page, licence: p.licence, width: p.width, height: p.height, duration: p.duration, format: FORMAT[p.mime] ?? 'jpg', look: p.look ?? (type === 'photo' ? 'photo' : undefined), ...(p.set ? { set: p.set } : {}), ...(p.note ? { note: p.note } : {}), ...(p.added ? { added: p.added } : {}), ...(p.tier ? { tier: p.tier } : {}),
})
/** These can be asked for a colour themselves. The others say nothing about colours. */
const COLORS_ASKED: ProviderId[] = ['unsplash', 'pexels', 'pixabay']
/** NASA answers "doctor" with astronauts, so it is only asked about its own subjects, or when it is chosen. */
const SPACE = /\b(space|spaces|planets?|moon|mars|jupiter|saturn|venus|stars?|galax(y|ies)|earth|astronauts?|rockets?|satellites?|nebulas?|sun|solar|telescopes?|launch|nasa|orbit|shuttle|universe|comets?|asteroids?|cosmos|astronomy|eclipse|aurora|milky)\b/
const from = (id: ProviderId, name: string, about: string, link?: string): Provider => {
  const me = () => known.sources.find((s) => s.id === id)
  return {
    id, name, about, link, types: () => me()?.kinds ?? [], sorts: () => me()?.sorts ?? [],
    async search(ask, page, signal): Promise<Page> {
      const x = ask.filters, asksColor = COLORS_ASKED.includes(id) && ask.type !== 'video'
      if ((!ask.q && !me()?.blank) || (id === 'nasa' && x.provider !== 'nasa' && !SPACE.test(ask.q.toLowerCase())) || (x.moving === 'moving') || (x.tier === 'paid' && id !== 'own')) return { items: [], more: false, total: 0 }
      // Drawn styles are a matter of whole collections here, so a library without that style is not asked.
      if (x.look && x.look !== 'photo' && !['fluent', 'dicebear', 'own'].includes(id)) return { items: [], more: false, total: 0 }
      const r = await api<{ total: number; more: boolean; items: Shot[] }>('GET', `/library/search/${id}?${params({
        q: x.backdrop && ask.type === 'photo' ? `${ask.q} white background` : ask.q, kind: ask.type, page, size: SIZE, orientation: x.orientation, color: asksColor ? x.color : undefined, sort: ask.sort === 'best' || ask.sort === 'used' ? undefined : ask.sort,
        group: id === 'own' ? ask.topic : ask.group, look: x.look, min: x.size, public: x.credit === 'public' ? 1 : undefined, tier: x.tier,
      })}`, undefined, { signal })
      const items = r.items.map((p) => shotOf(id, p, ask.type)), some = items.filter((f) => fits(f, x, asksColor ? ['color'] : []))
      return { items: some, more: r.more, total: some.length < items.length && !r.more ? some.length : r.total }
    },
  }
}
export const own = from('own', 'CANVIO collection', 'Chosen by the people who run this CANVIO')
export const fluent = from('fluent', 'Fluent 3D', '3D pictures from Microsoft', 'https://github.com/microsoft/fluentui-emoji')
export const ambientcg = from('ambientcg', 'ambientCG', 'Real materials: stone, paper, fabric, wood', 'https://ambientcg.com')
export const nasa = from('nasa', 'NASA', 'Space, Earth and science', 'https://images.nasa.gov')
export const dicebear = from('dicebear', 'DiceBear', 'Drawn characters', 'https://www.dicebear.com')
export const openverse = from('openverse', 'Openverse', 'Openly licensed photos and sounds', 'https://openverse.org')
export const unsplash = from('unsplash', 'Unsplash', 'Photos', 'https://unsplash.com')
export const pexels = from('pexels', 'Pexels', 'Photos and videos', 'https://www.pexels.com')
export const pixabay = from('pixabay', 'Pixabay', 'Photos, drawings and videos', 'https://pixabay.com')

/** Particular pieces by their ids, from one library. */
export async function someFrom(id: 'iconify' | ProviderId, ids: string[], type?: FoundType): Promise<Found[]> {
  if (!ids.length) return []
  if (id === 'iconify') return (await api<{ items: Icon[] }>('GET', `/library/some/icons?${params({ ids: ids.join(',') })}`)).items.map((i) => iconOf(i, type ?? (i.colorful ? 'graphic' : 'icon')))
  return (await api<{ items: Shot[] }>('GET', `/library/some/${id}?${params({ ids: ids.join(',') })}`)).items.map((p) => shotOf(id, p, type ?? p.type ?? 'photo'))
}

/* Words and counts */

export const serverWords = (q: string, signal: AbortSignal): Promise<string[]> => (known.icons ? api<{ words: string[] }>('GET', `/library/words?${params({ q })}`, undefined, { signal }).then((r) => r.words).catch(() => []) : Promise.resolve([]))
let popular: Promise<string[]> | undefined
export const popularWords = (): Promise<string[]> => (popular ??= api<{ words: string[] }>('GET', '/library/popular').then((r) => r.words).catch(() => []))
export const countSearch = (q: string): void => { void api('POST', '/library/searched', { q }).catch(() => undefined) }
/** Only that it was used, never by whom. Things of the person's own are not counted. */
export const countUse = (f: Found): void => { if (!f.asset && ['canvio', 'lucide', 'iconify', 'fluent', 'ambientcg', 'own'].includes(f.provider)) void api('POST', '/library/count', { id: f.id }).catch(() => undefined) }
export const topIds = (): Promise<{ popular: string[]; trending: string[] }> => api<{ popular: string[]; trending: string[] }>('GET', '/library/top').catch(() => ({ popular: [], trending: [] }))
