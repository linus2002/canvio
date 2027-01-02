import type { MarketCategory } from '@shared/market.mjs'
import { mimesOf } from '@shared/market.mjs'
import { sizeOf } from '@/editor/pages/layout'
import { sourcesIn } from '@/features/discover/place'
import type { SourceInfo } from '@/features/discover/types'
import { getAsset, loadImageElement } from '@/services/assets'
import { fontFamily } from '@/services/fonts'
import { api } from '@/services/workspace/api'
import { sendBytes, sha256 } from '@/services/workspace/send'
import { mediaIn, readProject, useLibrary } from '@/stores/library'
import type { Asset, DesignMeta } from '@/types'
import { canvasToBlob } from '@/utils'
import type { Draft, MarketFile, Pic } from './types'
import type { Step } from './take'

/* Getting something ready for the marketplace. The project or file in the library is only read, never changed. */

const EDGE = 1600, PAGES = 4

export const categoryFor = (d: Pick<DesignMeta, 'kind' | 'categoryId'>): string => {
  if (d.kind === 'email') return 'emails'
  if (d.kind === 'document' || d.kind === 'sheet') return 'documents'
  const c = d.categoryId
  return c === 'presentation' ? 'presentations' : c === 'interactive' ? 'interactive' : c === 'infographic' ? 'infographics' : c === 'poster' || c === 'flyer' ? 'posters' : ['business-card', 'logo', 'letterhead', 'brochure'].includes(c) ? 'business'
    : /^(social|instagram|facebook|youtube|tiktok|reel|linkedin|pinterest)/.test(c) ? 'social' : 'templates'
}
export const fileCategoryFor = (a: Asset): string => ({ video: 'videos', audio: 'audio', font: 'fonts', pdf: 'education', svg: a.role === 'icon' ? 'icons' : 'graphics' } as Record<string, string>)[a.type] ?? (a.role === 'photo' ? 'photos' : 'graphics')
export const fits = (c: Pick<MarketCategory, 'files'> | undefined, a: Pick<Asset, 'mime'>): boolean => mimesOf(c).includes(a.mime)

const factsOf = (a: Asset): object => ({ name: a.name, mime: a.mime, type: a.type, width: a.width, height: a.height, duration: a.duration, alpha: a.alpha, pages: a.pages, role: a.role, family: a.type === 'font' ? fontFamily(a) : undefined, font: a.font })
/** Sends what is not there yet, and returns the number each file has in the marketplace. */
export async function sendFiles(item: string, assets: Asset[], step: Step, signal?: AbortSignal): Promise<string[]> {
  const out: string[] = []
  for (const [k, a] of assets.entries()) {
    signal?.throwIfAborted()
    const name = `File ${k + 1} of ${assets.length}`, at = (x: number) => step((k + x) / Math.max(1, assets.length), name)
    at(0)
    const full = await getAsset(a.id)
    if (!full) throw new Error(`${a.name} is missing from your library. Replace it in the project first.`)
    const hash = await sha256(full.blob), have = hash ? (await api<{ have: Record<string, string> }>('POST', `/market/items/${item}/files`, { files: [{ ref: a.id, hash }] })).have[a.id] : undefined
    out.push(have ?? (await sendBytes<MarketFile>(`/market/items/${item}/files/${encodeURIComponent(a.id)}`, full.blob, { 'x-asset': encodeURIComponent(JSON.stringify(factsOf(a))) }, { signal, onProgress: at })).id)
  }
  return out
}

async function picture(source: CanvasImageSource, w: number, h: number): Promise<{ blob: Blob; w: number; h: number }> {
  const k = Math.min(1, EDGE / Math.max(w, h)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, c.width, c.height)
  const blob = await canvasToBlob(c, 'image/webp', 0.86)
  if (blob.type !== 'image/webp') throw new Error('This browser cannot make the pictures. Use Chrome, Edge or Firefox.')
  return { blob, w: c.width, h: c.height }
}
const sendPicture = async (item: string, p: { blob: Blob; w: number; h: number }): Promise<Pic> => api<Pic>('PUT', `/market/items/${item}/pics?w=${p.w}&h=${p.h}`, undefined, { blob: p.blob })
export async function pictureFrom(item: string, file: Blob): Promise<Pic> {
  const url = URL.createObjectURL(file)
  try { const el = await loadImageElement(url); return await sendPicture(item, await picture(el, el.naturalWidth || 800, el.naturalHeight || 800)) } catch { throw new Error('This file is not a picture that can be used here. Choose a PNG, JPG or WebP.') } finally { URL.revokeObjectURL(url) }
}

export interface ReadProject { design: DesignMeta; sources: SourceInfo[]; fonts: Asset[]; assets: Asset[]; notes: boolean; hidden: number }
/** What is in a project besides its own words and shapes: files, fonts and work by others. */
export async function inspect(d: DesignMeta): Promise<ReadProject> {
  const content = await readProject(d.id)
  if (!content) throw new Error('This project could not be read')
  const all = useLibrary.getState().assets, used = new Set(mediaIn(content)), assets = all.filter((a) => used.has(a.id))
  return { design: d, sources: sourcesIn([content.pages, content.video, content.document, content.email], all), fonts: assets.filter((a) => a.type === 'font'), assets, notes: (content.pages ?? []).some((p) => !!p.notes?.trim()), hidden: (content.pages ?? []).filter((p) => p.hidden).length }
}

/** Sends a copy of the project: its content, the files it uses and, when there are none yet, pictures of it. */
export async function sendProject(item: string, d: DesignMeta, o: { notes: boolean; pics: string[]; step: Step; signal?: AbortSignal }): Promise<Draft> {
  const content = await readProject(d.id)
  if (!content) throw new Error('This project could not be read')
  const { assets, sources } = await inspect(d), files = await sendFiles(item, assets, (x, l) => o.step(x * 0.6, l), o.signal), pics = [...o.pics]
  if (!pics.length && content.pages.length) {
    const { boardPage, renderPage } = await import('@/editor/canvas/render'), pages = content.pages.filter((p) => !p.hidden).slice(0, PAGES)
    for (const [k, p] of pages.entries()) {
      o.signal?.throwIfAborted(); o.step(0.6 + (k / pages.length) * 0.3, `Picture ${k + 1} of ${pages.length}`)
      const board = d.kind === 'whiteboard' ? await boardPage(p) : null, s = board ?? sizeOf(p, d), c = await renderPage(board?.page ?? p, s.width, s.height, Math.min(2, EDGE / Math.max(s.width, s.height)))
      pics.push((await sendPicture(item, await picture(c, c.width, c.height))).id)
    }
  } else if (!pics.length && d.thumbnail) pics.push((await pictureFrom(item, d.thumbnail)).id)
  o.step(0.95, 'Sending the project')
  const { id: _, ...rest } = content
  return api<Draft>('PATCH', `/market/items/${item}/draft`, { files, pics, project: { id: d.id, kind: d.kind, categoryId: d.categoryId, width: d.width, height: d.height, pageCount: d.pageCount, notes: o.notes, sources, content: rest } })
}

/** A picture of something that has no look of its own. */
async function cover(a: Asset, blob: Blob): Promise<{ blob: Blob; w: number; h: number } | undefined> {
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = 1200; c.height = 800
  const back = g.createLinearGradient(0, 0, 1200, 800)
  for (const [at, color] of [[0, '#4B00A8'], [0.3, '#7100D6'], [0.5, '#A000E8'], [0.7, '#D000D9'], [1, '#FF4FCB']] as const) back.addColorStop(at, color)
  if (a.type === 'audio') {
    const ctx = new OfflineAudioContext(1, 1, 44_100), sound = await ctx.decodeAudioData(await blob.arrayBuffer()).catch(() => undefined), data = sound?.getChannelData(0)
    g.fillStyle = back; g.fillRect(0, 0, 1200, 800); g.fillStyle = '#ffffff'
    for (let i = 0; i < 90; i++) { let peak = 0.02; if (data) { const size = Math.floor(data.length / 90), jump = Math.max(1, Math.floor(size / 400)); for (let k = i * size; k < (i + 1) * size; k += jump) peak = Math.max(peak, Math.abs(data[k])) } const h = Math.min(1, peak) * 520; g.fillRect(64 + i * 12, 400 - h / 2, 6, h) }
  } else if (a.type === 'font') {
    const family = `offer-${a.id}`, face = new FontFace(family, await blob.arrayBuffer())
    await face.load(); document.fonts.add(face)
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1200, 800); g.fillStyle = '#1b1226'; g.textAlign = 'center'
    g.font = `260px "${family}"`; g.fillText('Aa', 600, 380); g.font = `54px "${family}"`; g.fillText('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 600, 540, 1100); g.fillText('abcdefghijklmnopqrstuvwxyz 0123456789', 600, 630, 1100)
    document.fonts.delete(face)
  } else return undefined
  return picture(c, 1200, 800)
}
/** Sends files from the library, with a picture of each of the first ones. */
export async function sendAssets(item: string, list: Asset[], o: { had: string[]; pics: string[]; step: Step; signal?: AbortSignal }): Promise<Draft> {
  const ids = await sendFiles(item, list, (x, l) => o.step(x * 0.7, l), o.signal), pics = [...o.pics]
  for (const [k, a] of list.entries()) {
    if (pics.length >= PAGES) break
    o.step(0.7 + (k / list.length) * 0.2, 'Making a picture')
    const full = await getAsset(a.id)
    if (!full) continue
    const shown = a.type === 'image' || a.type === 'svg' || a.type === 'gif' ? full.blob : full.poster
    if (shown) pics.push((await pictureFrom(item, shown)).id)
    else { const made = await cover(a, full.blob); if (made) pics.push((await sendPicture(item, made)).id) }
  }
  return api<Draft>('PATCH', `/market/items/${item}/draft`, { files: [...new Set([...o.had, ...ids])], pics })
}
