import type { Progress } from '@/editor/export/movie'
import { sizeOf } from '@/editor/pages/layout'
import { extensionOf, getAsset, isPicture, loadImageElement } from '@/services/assets'
import { BASE, api } from '@/services/workspace/api'
import { sendBytes } from '@/services/workspace/send'
import { emptyVideo, readProject, useLibrary, savesDone } from '@/stores/library'
import type { Asset, DesignContent, DesignMeta, PageDoc } from '@/types'
import { canvasToBlob, uid } from '@/utils'
import { withTeam } from './store'
import type { DesignRef, MediaItem } from './types'

/*
 * Pictures and films on their way to a post. Platforms want JPG and MP4, so everything is turned into those here,
 * in the browser, and a copy goes to the server: that is what lets a post leave while this computer is off.
 */

const MB = 1024 * 1024
/** Long enough for every platform, and small enough that all of them take the file. */
const EDGE = 2160, MOST = 4.8 * MB

export const mediaUrl = (id: string, part?: 'thumb'): string => `${BASE}/social/media/${id}${part ? '?part=thumb' : ''}`
export const isFilm = (m: { mime: string }): boolean => m.mime.startsWith('video/')

type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap
const measure = (s: Drawable) => (s instanceof HTMLImageElement ? { w: s.naturalWidth, h: s.naturalHeight } : { w: s.width, h: s.height })
function draw(source: Drawable, edge: number, white = true): HTMLCanvasElement {
  const { w, h } = measure(source), k = Math.min(1, edge / Math.max(w, h)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d')!
  // JPG has no see-through parts, and black would take their place.
  if (white) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height) }
  g.imageSmoothingQuality = 'high'
  g.drawImage(source, 0, 0, c.width, c.height)
  return c
}

/** A JPG that every platform accepts. */
export async function toJpeg(source: Drawable): Promise<{ blob: Blob; width: number; height: number; thumb: Blob }> {
  let edge = EDGE, c = draw(source, edge), quality = 0.92, blob = await canvasToBlob(c, 'image/jpeg', quality)
  while (blob.size > MOST && edge > 800) {
    if (quality > 0.75) quality -= 0.08
    else { edge = Math.round(edge * 0.8); quality = 0.88; c = draw(source, edge) }
    blob = await canvasToBlob(c, 'image/jpeg', quality)
  }
  return { blob, width: c.width, height: c.height, thumb: await canvasToBlob(draw(c, 480), 'image/webp', 0.82) }
}

async function posterOf(film: Blob): Promise<{ width: number; height: number; duration: number; thumb?: Blob }> {
  const el = document.createElement('video'), url = URL.createObjectURL(film)
  el.muted = true; el.preload = 'auto'; el.playsInline = true
  const wait = (event: string) => new Promise<void>((ok, no) => {
    const stuck = setTimeout(() => no(new Error('The video could not be read')), 45_000)
    el.addEventListener(event, () => { clearTimeout(stuck); ok() }, { once: true })
    el.addEventListener('error', () => { clearTimeout(stuck); no(new Error('This browser cannot play the video')) }, { once: true })
  })
  try {
    const loaded = wait('loadeddata')
    el.src = url
    await loaded
    const sought = wait('seeked')
    el.currentTime = Math.min(0.5, el.duration / 3)
    await sought
    const k = Math.min(1, 480 / Math.max(el.videoWidth, el.videoHeight)), c = document.createElement('canvas')
    c.width = Math.round(el.videoWidth * k); c.height = Math.round(el.videoHeight * k)
    c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height)
    return { width: el.videoWidth, height: el.videoHeight, duration: el.duration, thumb: await canvasToBlob(c, 'image/webp', 0.82).catch(() => undefined) }
  } finally { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url) }
}

export interface Where { teamId: string | null; campaign?: string | null }
interface Ready { blob: Blob; name: string; width?: number; height?: number; duration?: number; thumb?: Blob }
async function send(r: Ready, where: Where): Promise<MediaItem> {
  const id = uid(), about = { name: r.name.slice(0, 200), mime: r.blob.type, width: r.width, height: r.height, duration: r.duration }
  const card = await sendBytes<MediaItem>(withTeam(`/social/media/${id}`, where.teamId, { campaign: where.campaign }), r.blob, { 'x-asset': encodeURIComponent(JSON.stringify(about)) })
  // Without its small picture the file still works, so this may fail.
  if (r.thumb) card.thumb = await api('PUT', `/social/media/${id}/thumbnail`, undefined, { blob: r.thumb }).then(() => true, () => false)
  return card
}

export type Steps = { onProgress: Progress; signal: AbortSignal }

const extensionLess = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '')
/** A file from the media library, in the form platforms take. */
export async function fromAsset(a: Asset, where: Where, o: Steps): Promise<MediaItem> {
  if (!isPicture(a) && a.type !== 'video') throw new Error(`${a.name}: only pictures and videos can be posted`)
  const file = await getAsset(a.id)
  if (!file) throw new Error(`${a.name} is missing from your library`)
  o.onProgress(0.05, a.name)
  if (a.type === 'gif') return send({ blob: file.blob, name: a.name, width: a.width, height: a.height, thumb: file.poster?.type.startsWith('image/') ? file.poster : undefined }, where)
  if (a.type === 'video') {
    let blob = file.blob
    if (a.mime !== 'video/mp4') {
      const [{ appendAssets }, { exportVideo }] = await Promise.all([import('@/features/video/make'), import('@/features/video/exportVideo')])
      const width = a.width ?? 1280, height = a.height ?? 720
      blob = await exportVideo({ doc: appendAssets(emptyVideo(), [a]), width, height, fps: 30, format: 'mp4', quality: 'good', signal: o.signal, onProgress: (f, l) => o.onProgress(f * 0.8, l) })
    }
    const facts = await posterOf(blob)
    o.onProgress(0.85, `Sending ${a.name}`)
    return send({ blob, name: `${extensionLess(a.name)}.mp4`, ...facts }, where)
  }
  const url = URL.createObjectURL(file.blob)
  try {
    const made = await toJpeg(await loadImageElement(url))
    o.onProgress(0.6, `Sending ${a.name}`)
    return await send({ ...made, name: `${extensionLess(a.name) || extensionOf(a)}.jpg` }, where)
  } finally { URL.revokeObjectURL(url) }
}

/** Designs with movement make better films than stills. */
export const moves = (pages: PageDoc[]): boolean => pages.some((p) => p.objects.some((x) => { const o = x as { animation?: { effect: string }; exit?: { effect: string }; loop?: unknown; keys?: unknown[] }; return (o.animation && o.animation.effect !== 'none') || (o.exit && o.exit.effect !== 'none') || !!o.loop || !!o.keys?.length }))
export const canPost = (d: DesignMeta): boolean => d.kind !== 'document' && d.kind !== 'sheet' && d.kind !== 'email' && !d.trashedAt

export async function readDesign(id: string): Promise<{ design: DesignMeta; content: DesignContent }> {
  // The editor may have been left a moment ago, with its last change still on the way to storage.
  await savesDone()
  const design = useLibrary.getState().designs.find((d) => d.id === id), content = design && (await readProject(id))
  if (!design || !content) throw new Error('This design could not be opened. It may have been deleted, or it is on another computer.')
  return { design, content }
}

/** Turns chosen pages of a design into pictures, or the whole of it into a film, and attaches them. */
export async function fromDesign(id: string, choice: { pages: string[]; film: boolean }, where: Where, o: Steps): Promise<{ media: MediaItem[]; ref: DesignRef }> {
  const { design, content } = await readDesign(id), media: MediaItem[] = [], title = design.title || 'Design'
  const { loadDesignFonts } = await import('@/services/fonts')
  await loadDesignFonts()
  const pages = choice.pages.length ? choice.pages.map((p) => content.pages.find((x) => x.id === p)).filter((p): p is PageDoc => !!p) : content.pages.filter((p) => !p.hidden)
  if (design.kind === 'video' || choice.film) {
    let blob: Blob
    const progress: Progress = (f, l) => o.onProgress(f * 0.85, l), short = Math.min(design.width, design.height), scale = Math.min(1, 1080 / short)
    if (design.kind === 'video') {
      const { exportVideo } = await import('@/features/video/exportVideo')
      blob = await exportVideo({ doc: content.video ?? emptyVideo(), width: Math.round(design.width * scale), height: Math.round(design.height * scale), fps: 30, format: 'mp4', quality: 'good', signal: o.signal, onProgress: progress })
    } else {
      const { exportDesign } = await import('@/editor/export/exporters')
      blob = (await exportDesign({ title, categoryId: design.categoryId, width: design.width, height: design.height, pages, format: 'mp4', scale, quality: 0.92, transparent: false, fps: 30, signal: o.signal, onProgress: progress })).blob
    }
    const facts = await posterOf(blob)
    o.onProgress(0.88, 'Sending the video')
    media.push(await send({ blob: blob.type === 'video/mp4' ? blob : new Blob([blob], { type: 'video/mp4' }), name: `${title}.mp4`, ...facts }, where))
  } else {
    if (!pages.length) throw new Error('Choose at least one page')
    const { boardPage, renderPage } = await import('@/editor/canvas/render')
    for (const [i, p] of pages.entries()) {
      o.signal.throwIfAborted()
      o.onProgress(i / pages.length, `Page ${i + 1} of ${pages.length}`)
      const board = design.kind === 'whiteboard' ? await boardPage(p) : null, size = board ?? sizeOf(p, design)
      // Drawn at the size it is sent in, so small designs stay sharp and large ones do not waste memory.
      const c = await renderPage(board?.page ?? p, size.width, size.height, Math.min(3, Math.max(EDGE / 2, Math.min(EDGE, Math.max(size.width, size.height))) / Math.max(size.width, size.height)))
      media.push(await send({ ...(await toJpeg(c)), name: `${title}${pages.length > 1 ? `, page ${i + 1}` : ''}.jpg` }, where))
    }
  }
  return { media, ref: { id: design.id, title, kind: design.kind, online: !!design.online, pages: design.kind === 'video' ? [] : pages.map((p) => p.id).slice(0, 60), media: media.map((m) => m.id), film: choice.film || design.kind === 'video', at: Date.now() } }
}
