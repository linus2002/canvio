import { LICENCES, type LicenceId } from '@shared/market.mjs'
import { cleanPlay } from '@shared/play.mjs'
import { cleanPrint } from '@shared/print.mjs'
import type { NavigateFunction } from 'react-router'
import { renamePages } from '@/features/interactive/links'
import { designPath } from '@/features/projects/actions'
import { extensionOf, prepareFile, saveAsset } from '@/services/assets'
import { registerFontAsset } from '@/services/fonts'
import { api, apiFile } from '@/services/workspace/api'
import { addAssets, createDesign, useLibrary } from '@/stores/library'
import type { Asset, DesignMeta, SheetDoc } from '@/types'
import { downloadBlob, safeFileName, uid } from '@/utils'
import type { ItemCard, MarketFile, Pic, Taken } from './types'

/* Taking something out of the marketplace. What arrives is a copy that belongs to this library and knows nothing of the original. */

export type Step = (share: number, label: string) => void
type Wanted = Pick<ItemCard, 'id' | 'licence'> & { pic?: Pic | null }

/** Accepts the terms that were on screen. The server says no when they have changed since. */
export const agree = (i: Wanted): Promise<Taken> => api<Taken>('POST', `/market/items/${i.id}/get`, { licence: i.licence })

const named = (f: MarketFile): string => { const ext = extensionOf(f); return !ext || f.name.toLowerCase().endsWith(`.${ext}`) ? f.name : `${f.name}.${ext}` }
const fetchFile = async (f: MarketFile): Promise<File> => new File([await apiFile(`/market/files/${f.id}`)], named(f), { type: f.mime })

/** One file as a library item of one's own. A file that came from here before is used again. */
async function adopt(f: MarketFile, extra: Partial<Asset>): Promise<{ asset: Asset; fresh: boolean }> {
  const known = useLibrary.getState().assets.find((a) => a.market === f.id && !a.trashedAt && !a.online)
  if (known) return { asset: known, fresh: false }
  const made = await prepareFile(await fetchFile(f)), now = Date.now()
  return { fresh: true, asset: await saveAsset({ ...made, name: f.name, id: uid(), source: 'shared', market: f.id, createdAt: now, updatedAt: now, ...(f.family ? { family: f.family } : {}), ...extra }) }
}
async function adoptAll(files: MarketFile[], extra: Partial<Asset>, step: Step): Promise<Asset[]> {
  const out: Asset[] = [], fresh: Asset[] = []
  try {
    for (const [k, f] of files.entries()) { step(0.1 + (k / files.length) * 0.8, `File ${k + 1} of ${files.length}`); const a = await adopt(f, extra); out.push(a.asset); if (a.fresh) fresh.push(a.asset) }
  } finally { addAssets(fresh) }
  await Promise.all(fresh.filter((a) => a.type === 'font').map((a) => registerFontAsset(a).catch(() => undefined)))
  return out
}

/** The same content with the files of this library in place of those of the maker. */
export function withFiles<T>(content: T, ids: Map<string, string>): T {
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') { const to = ids.get(v); return to ?? (v.startsWith('asset:') && ids.has(v.slice(6)) ? `asset:${ids.get(v.slice(6))}` : v) }
    if (Array.isArray(v)) return v.map(swap)
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v
  }
  return swap(content) as T
}

export async function copyOf(t: Taken, step: Step, pic?: Pic | null): Promise<DesignMeta | undefined> {
  const assets = await adoptAll(t.files, {}, step), ids = new Map(t.files.map((f, k) => [f.ref, assets[k].id])), c = withFiles(t.content!, ids), kind = t.facts.kind ?? 'design'
  step(0.95, 'Making your copy')
  const sheet = kind === 'sheet' ? { sheets: (await import('@shared/sheets.mjs')).cleanSheets(c.sheet?.sheets) as SheetDoc[] } : undefined
  const email = kind === 'email' ? (await import('@/features/email/model')).cleanEmail(c.email) : undefined
  const thumbnail = pic ? await apiFile(pic.url).catch(() => undefined) : undefined
  return createDesign({
    title: t.title, kind, categoryId: t.facts.categoryId ?? 'custom', width: t.facts.width ?? 1080, height: t.facts.height ?? 1080, pages: renamePages(c.pages ?? [], uid), video: c.video, document: c.document, sheet, email,
    print: cleanPrint(c.print) ?? undefined, play: cleanPlay(c.play) ?? undefined, extra: { thumbnail, pageCount: t.facts.pages ?? 1 },
  })
}
/** Opens a new project that starts from the resource. Changing it never reaches the original. */
export async function openAsProject(go: NavigateFunction, i: Wanted, step: Step): Promise<Taken> {
  step(0.05, 'Getting the template')
  const t = await agree(i), d = await copyOf(t, step, i.pic)
  if (d) void go(designPath(d))
  return t
}

const origin = (i: Wanted, t: Taken): Partial<Asset> => ({ tags: ['marketplace'], origin: { provider: 'market', id: `market:${i.id}`, name: t.title, author: t.creator.name, page: `${location.origin}/market/item/${i.id}`, licence: LICENCES[t.licence].name, credit: !!LICENCES[t.licence].credit } })
export async function addToLibrary(i: Wanted, step: Step): Promise<Taken & { assets: Asset[] }> {
  step(0.05, 'Getting the files')
  const t = await agree(i)
  return { ...t, assets: await adoptAll(t.files, origin(i, t), step) }
}

/** The terms as a page of plain text, so they stay with the files. */
export function licenceText(o: { title: string; creator: string; licence: LicenceId; terms?: string; credit?: string; page: string }): string {
  const l = LICENCES[o.licence], list = (head: string, rows: string[]) => (rows.length ? ['', head, ...rows.map((r) => `- ${r}`)] : [])
  return [o.title, `By ${o.creator}`, o.page, '', `Licence: ${l.name}`, ...list('You may', l.can), ...list('You may not', l.not), ...(l.terms && o.terms ? ['', o.terms] : []), ...(l.credit && o.credit ? ['', `Name the maker like this: ${o.credit}`] : []), ''].join('\r\n')
}
export async function download(i: Wanted & { terms?: string }, step: Step): Promise<Taken> {
  step(0.05, 'Getting the files')
  const t = await agree(i), files: File[] = []
  for (const [k, f] of t.files.entries()) { step(0.1 + (k / t.files.length) * 0.8, `File ${k + 1} of ${t.files.length}`); files.push(await fetchFile(f)) }
  const note = licenceText({ title: t.title, creator: t.creator.name, licence: t.licence, terms: i.terms, credit: t.credit, page: `${location.origin}/market/item/${i.id}` })
  const { zipSync, strToU8 } = await import('fflate'), out: Record<string, Uint8Array> = { 'Licence.txt': strToU8(note) }
  for (const f of files) {
    const [, stem, ext] = /^(.*?)(\.[A-Za-z0-9]{1,5})?$/s.exec(f.name)!, base = safeFileName(stem)
    let name = base + (ext ?? '')
    for (let n = 2; out[name]; n++) name = `${base} ${n}${ext ?? ''}`
    out[name] = new Uint8Array(await f.arrayBuffer())
  }
  downloadBlob(new Blob([zipSync(out, { level: 0 }) as BlobPart], { type: 'application/zip' }), `${safeFileName(t.title)}.zip`)
  return t
}
