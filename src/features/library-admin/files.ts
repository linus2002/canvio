import { prepareFile } from '@/services/assets'
import { api } from '@/services/workspace/api'
import { sendBytes } from '@/services/workspace/send'
import type { FoundType, Licence, Look, Tier } from '@/features/discover/types'

/* The shared collection, for the people who look after it and for those who offer something. */

export interface Facts { name: string; type: FoundType; group: string; look: Look | ''; tags: string; author: string; authorUrl: string; page: string; licence: string; licenceUrl: string; credit: boolean; tier: Tier; featured: boolean }
export interface Item extends Omit<Facts, 'licence' | 'licenceUrl' | 'credit'> { id: string; licence: Licence; status: 'live' | 'waiting' | 'hidden'; offeredBy: string | null; uses: number; thumb: string; file: string; mime: string; size: number; width?: number; height?: number; duration?: number; added: number; updated: number }
export interface SourceState { id: string; name: string; about: string; link: string; kinds: FoundType[]; keys: string[]; connected: boolean; off: boolean; browser: boolean; ok?: number; failed?: number; why?: string }
export const EMPTY: Facts = { name: '', type: 'graphic', group: '', look: '', tags: '', author: '', authorUrl: '', page: '', licence: '', licenceUrl: '', credit: false, tier: 'free', featured: false }
/** Kinds that are files. Shapes, frames and charts are built by CANVIO itself. */
export const KINDS: FoundType[] = ['graphic', 'illustration', 'photo', 'icon', 'sticker', 'background', 'video', 'audio']
export const LICENCES: { name: string; url: string; credit: boolean }[] = [
  { name: 'CC0, public domain', url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: false }, { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', credit: true },
  { name: 'MIT', url: 'https://opensource.org/license/mit', credit: false }, { name: 'Our own work', url: '', credit: false },
]
export const factsOf = (i: Item): Facts => ({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).filter((k) => k in i).map((k) => [k, i[k as keyof Item]])), licence: i.licence.name, licenceUrl: i.licence.url ?? '', credit: i.licence.credit })

/** First the facts, then the file. The server drops an entry whose file it does not accept. */
export async function addItem(file: File, facts: Facts): Promise<void> {
  const p = await prepareFile(file), { id } = await api<{ id: string }>('POST', '/library/items', facts)
  try {
    if (p.poster) await api('PUT', `/library/items/${id}/thumb`, undefined, { blob: p.poster })
    await sendBytes<Item>(`/library/items/${id}/file`, p.blob, { 'x-asset': encodeURIComponent(JSON.stringify({ mime: p.mime, width: p.width, height: p.height, duration: p.duration })) })
  } catch (e) { throw new Error(`${file.name}: ${e instanceof Error ? e.message : 'it could not be sent'}`) }
}
export const nameFrom = (file: string): string => file.replace(/\.\w{2,5}$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 120)
