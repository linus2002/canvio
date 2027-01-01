import { plain } from '@shared/words.mjs'
import { rank } from '../rank'
import type { Ask, Filters, Format, Found, Page } from '../types'

export const SIZE = 30
const FORMATS: Record<NonNullable<Filters['format']>, Format[]> = { svg: ['svg'], photo: ['jpg', 'png', 'webp'], gif: ['gif'], video: ['mp4', 'webm'], audio: ['mp3', 'wav'] }
export const shapeOf = (f: Pick<Found, 'width' | 'height'>): Filters['orientation'] => { const r = (f.width ?? 1) / (f.height || 1); return r > 1.12 ? 'landscape' : r < 0.89 ? 'portrait' : 'square' }
const WIDE = { hd: 1280, large: 2400 }
const PEOPLE = /\b(people|person|persons|man|men|woman|women|boy|boys|girl|girls|child|children|kid|kids|baby|portrait|crowd|audience|student|students|doctor|worker|workers|team|couple|family|athlete|player|players|farmer|soldier|actor|actress|singer|model|tourist|tourists)\b/
/** Judged by what the library says about it, since nothing here looks at the picture itself. */
export const showsPeople = (f: Pick<Found, 'name' | 'tags'>): boolean => PEOPLE.test(plain(`${f.name} ${f.tags}`))
export const isPublic = (f: Found): boolean => /public domain|CC0/i.test(f.licence.name)

/** What can be told from the entry itself. `skip` leaves out what the library has filtered already. */
export function fits(f: Found, x: Filters, skip: (keyof Filters)[] = []): boolean {
  const on = <K extends keyof Filters>(k: K) => !skip.includes(k) && x[k] !== undefined, long = f.duration ?? 0
  return (!on('orientation') || (f.type !== 'audio' && shapeOf(f) === x.orientation)) && (!on('look') || f.look === x.look)
    && (!on('credit') || (x.credit === 'public' ? isPublic(f) : f.licence.credit === (x.credit === 'credit')))
    && (!on('format') || FORMATS[x.format!].includes(f.format)) && (!on('color') || !!f.colors?.includes(x.color!)) && (!on('provider') || f.provider === x.provider)
    && (!on('size') || Math.max(f.width ?? 0, f.height ?? 0) >= WIDE[x.size!]) && (!on('length') || (long > 0 && (x.length === 'short' ? long <= 15 : x.length === 'long' ? long > 60 : long > 15 && long <= 60)))
    && (!on('line') || f.line === x.line) && (!on('collection') || f.id.startsWith(`iconify:${x.collection}:`)) && (!on('people') || showsPeople(f) === (x.people === 'with'))
    && (!on('tier') || ((f.tier ?? 'free') === 'free') === (x.tier === 'free')) && (!on('moving') || !!f.moving === (x.moving === 'moving'))
}

/** Searches a list that is all here. */
export function answer(list: Found[], ask: Ask, page: number): Page {
  let { items } = rank(ask.q, list.filter((f) => f.type === ask.type && (!ask.group || f.group === ask.group) && fits(f, ask.filters)))
  if (ask.sort === 'name') items = [...items].sort((a, b) => a.name.localeCompare(b.name))
  if (ask.sort === 'new') items = [...items].sort((a, b) => (b.added ?? 0) - (a.added ?? 0))
  return { items: items.slice((page - 1) * SIZE, page * SIZE), more: items.length > page * SIZE, total: items.length }
}
