import { create } from 'zustand'
import { addAssets, useLibrary } from '@/stores/library'
import { assetUrl, createImageAsset, getAsset, loadImageElement } from '@/services/assets'
import type { Asset, EmailDoc, EmailPic, SocialKind } from '@/types'
import { canvasToBlob } from '@/utils'
import { readableOn } from '@/utils/color'
import { picKey, picturesIn, type PicUse } from './html'
import { ART } from './templates'

/* Pictures in an email always point to a file in the library. Here they become something a browser or a mailbox can show. */

/** Simple signs drawn for CANVIO on a 24 by 24 square. They only say where a link leads. */
const SIGNS: Record<SocialKind, string> = {
  facebook: '<path fill="C" d="M13.7 20v-7h2.4l.4-2.8h-2.8V8.5c0-.9.4-1.5 1.5-1.5h1.4V4.6a14 14 0 0 0-2.1-.2c-2.2 0-3.6 1.3-3.6 3.7v2.1H8.4V13h2.5v7z"/>',
  instagram: '<g fill="none" stroke="C" stroke-width="1.8"><rect x="5" y="5" width="14" height="14" rx="4.2"/><circle cx="12" cy="12" r="3.3"/></g><circle cx="16" cy="8" r="1.1" fill="C"/>',
  x: '<path fill="none" stroke="C" stroke-width="2.3" d="M6.5 6.2l11 11.6M17.3 6.2L6.7 17.8"/>',
  linkedin: '<path fill="C" d="M6 9.7h2.7V18H6zM7.35 5.8a1.55 1.55 0 1 1 0 3.1 1.55 1.55 0 0 1 0-3.1zM10.6 9.7h2.6v1.2c.5-.8 1.4-1.4 2.6-1.4 2.4 0 3.1 1.5 3.1 3.8V18h-2.7v-4.2c0-1.2-.3-2-1.3-2-1.1 0-1.6.8-1.6 2V18h-2.7z"/>',
  youtube: '<path fill="C" fill-rule="evenodd" d="M7.2 6.5h9.6A3.2 3.2 0 0 1 20 9.7v4.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 14.3V9.700a3.2 3.2 0 0 1 3.2-3.2zm3.2 3v5l4.3-2.500z"/>',
  tiktok: '<path fill="none" stroke="C" stroke-width="2.3" stroke-linecap="round" d="M13.3 5.200v9.400a3 3 0 1 1-3-3M13.3 5.200c.3 2.4 1.9 4 4.2 4.2"/>',
  pinterest: '<path fill="none" stroke="C" stroke-width="2" stroke-linecap="round" d="M10 18.800l2.3-9M8 13.600a4.7 4.7 0 1 1 4.6 1.900c-1 0-1.7-.5-2-1.2"/>',
  whatsapp: '<path fill="none" stroke="C" stroke-width="1.8" stroke-linejoin="round" d="M5.2 18.900l1-3.500a7.2 7.2 0 1 1 2.6 2.500z"/><path fill="C" d="M9.6 8.600c.4-.4.9-.3 1.1.1l.6 1.200c.1.3 0 .5-.5 1.1.5.9 1.2 1.6 2.2 2.1.6-.6.8-.6 1.1-.5l1.2.6c.4.2.4.7.1 1.1-.8 1-2.2.9-3.7 0-1.4-.9-2.3-2-2.7-3.2-.2-1 0-1.9.6-2.500z"/>',
  website: '<g fill="none" stroke="C" stroke-width="1.6"><circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="3" ry="7"/><path d="M5 12h14"/></g>',
  email: '<g fill="none" stroke="C" stroke-width="1.8" stroke-linejoin="round"><rect x="4.8" y="7" width="14.4" height="10.4" rx="1.6"/><path d="M5.3 8l6.7 5 6.7-5"/></g>',
}
type Icon = Extract<PicUse, { kind: 'icon' }>
export function iconSvg({ icon, color, shape }: Pick<Icon, 'icon' | 'color' | 'shape'>, size = 96): string {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : '#5b4b75', on = shape === 'plain' ? c : readableOn(c) === '#ffffff' ? '#ffffff' : '#16211d'
  const back = shape === 'circle' ? `<circle cx="12" cy="12" r="12" fill="${c}"/>` : shape === 'square' ? `<rect width="24" height="24" rx="5" fill="${c}"/>` : ''
  // On a disc the sign needs a little more room around it.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${back}<g${shape === 'circle' ? ' transform="translate(2.4 2.4) scale(.8)"' : ''}>${SIGNS[icon].replace(/"C"/g, `"${on}"`)}</g></svg>`
}
const dataSvg = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`

export const isArt = (id: string): boolean => id.startsWith(ART)
export const artUrl = (id: string): string => `/brand/email/${id.slice(ART.length).replace(/[^\w-]/g, '')}.webp`

/* What the editor and the previews show. Every picture is looked up once. */

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const GONE = dataSvg('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="240" viewBox="0 0 600 240"><rect width="600" height="240" fill="#fdecef"/><text x="300" y="126" font-family="Arial" font-size="20" fill="#a3173a" text-anchor="middle">This picture is no longer in your library</text></svg>')
/** Null means the file is gone. */
export const useShown = create<{ urls: Record<string, string | null> }>(() => ({ urls: {} }))
const asked = new Set<string>()

function drawPlay(ctx: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  const r = Math.min(w, h) * 0.13, x = w / 2, y = h / 2
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = r * 0.5
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  ctx.shadowColor = 'transparent'; ctx.fillStyle = readableOn(color)
  ctx.beginPath(); ctx.moveTo(x - r * 0.3, y - r * 0.46); ctx.lineTo(x - r * 0.3, y + r * 0.46); ctx.lineTo(x + r * 0.5, y); ctx.closePath(); ctx.fill()
}
async function look(u: PicUse & { kind: 'file' }): Promise<string | null> {
  const src = isArt(u.assetId) ? artUrl(u.assetId) : await assetUrl(u.assetId)
  if (!src || !u.play) return src
  const img = await loadImageElement(src), k = Math.min(1, 1200 / img.naturalWidth), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, c.width, c.height); drawPlay(ctx, c.width, c.height, u.play)
  return URL.createObjectURL(await canvasToBlob(c, 'image/webp', 0.9))
}
function ask(u: PicUse & { kind: 'file' }, key: string): void {
  if (asked.has(key)) return
  asked.add(key)
  void look(u).catch(() => null).then((url) => { if (!url) asked.delete(key); useShown.setState((s) => ({ urls: { ...s.urls, [key]: url } })) })
}
/** Where a picture can be seen right now. Asks for it when it is not there yet; `useShown` tells when it is. */
export function shown(urls: Record<string, string | null>): (u: PicUse) => string {
  return (u) => {
    if (u.kind === 'icon') return dataSvg(iconSvg(u))
    const key = picKey(u), url = urls[key]
    if (url === undefined || (url === null && !asked.has(key) && useLibrary.getState().assets.some((a) => a.id === u.assetId))) queueMicrotask(() => ask(u, key))
    return url ?? (url === null ? GONE : BLANK)
  }
}
/** All pictures of an email, ready to show. For previews outside the editor. */
export async function showAll(doc: EmailDoc): Promise<(u: PicUse) => string> {
  const urls: Record<string, string | null> = { ...useShown.getState().urls }
  await Promise.all([...picturesIn(doc)].map(async ([key, u]) => { if (u.kind === 'file' && !urls[key]) urls[key] = await look(u).catch(() => null) }))
  return (u) => (u.kind === 'icon' ? dataSvg(iconSvg(u)) : urls[picKey(u)] ?? GONE)
}

export const picOf = (a: Asset): EmailPic => ({ assetId: a.id, alt: a.role === 'icon' ? '' : sayName(a.name), w: a.width || 600, h: a.height || 400 })
/** File names that say something become a first description. Names from a camera do not. */
const sayName = (name: string): string => { const t = name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim(); return !/[a-z]{3}/i.test(t) || /^(img|dsc|image|screenshot|photo|pxl|whatsapp)\b|[0-9a-f]{10}/i.test(t) ? '' : t.slice(0, 120) }

/** Gives a project its own copy of the template's pictures. The same picture is stored once for all projects. */
export async function settleArt(doc: EmailDoc): Promise<EmailDoc> {
  const names = new Set<string>()
  JSON.stringify(doc.blocks, (k, v) => { if (k === 'assetId' && typeof v === 'string' && isArt(v)) names.add(v); return v as unknown })
  if (!names.size) return doc
  const ids = new Map<string, string>()
  await Promise.all([...names].map(async (id) => {
    const name = `email ${id.slice(ART.length)}.webp`, here = useLibrary.getState().assets.find((a) => a.hidden && !a.online && !a.trashedAt && a.name === name && a.source === 'made')
    if (here) { ids.set(id, here.id); return }
    const r = await fetch(artUrl(id))
    if (!r.ok) throw new Error('A picture of this template could not be loaded. Check your connection and try again.')
    const blob = new Blob([await r.arrayBuffer()], { type: 'image/webp' }), square = id.endsWith('-square')
    const a = await createImageAsset(blob, name, square ? 600 : 1200, 600, { hidden: true })
    addAssets([a]); ids.set(id, a.id)
  }))
  return JSON.parse(JSON.stringify(doc), (k, v) => (k === 'assetId' && typeof v === 'string' ? ids.get(v) ?? v : v) as unknown) as EmailDoc
}

/* Pictures for the finished email: twice as sharp as they are shown, in a format every mailbox knows, and small. */

export interface Ready { name: string; blob: Blob; mime: string; width: number; height: number; /** Size of the file it came from. */ from: number }
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' }

async function makeReady(u: PicUse): Promise<Omit<Ready, 'name'> | null> {
  if (u.kind === 'icon') {
    const size = Math.round(u.size * 2), img = await loadImageElement(dataSvg(iconSvg(u, size))), c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d')!.drawImage(img, 0, 0, size, size)
    const blob = await canvasToBlob(c)
    return { blob, mime: 'image/png', width: size, height: size, from: blob.size }
  }
  const a = isArt(u.assetId) ? null : await getAsset(u.assetId), file = a?.blob ?? (isArt(u.assetId) ? await (await fetch(artUrl(u.assetId))).blob() : null)
  if (!file) return null
  const mime = a?.mime ?? 'image/webp'
  // Drawing a GIF would stop it.
  if (mime === 'image/gif' && !u.play) return { blob: file, mime, width: u.w, height: u.h, from: file.size }
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(url), natural = img.naturalWidth || u.w, width = Math.max(1, Math.round(mime === 'image/svg+xml' ? u.width * 2 : Math.min(natural, u.width * 2))), height = Math.max(1, Math.round((width * (img.naturalHeight || u.h)) / natural))
    const fits = EXT[mime] && !u.play && natural <= width * 1.1
    const see = a ? a.alpha ?? mime !== 'image/jpeg' : false
    const draw = (white: boolean) => { const c = document.createElement('canvas'); c.width = width; c.height = height; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; if (white) { x.fillStyle = '#fff'; x.fillRect(0, 0, width, height) } x.drawImage(img, 0, 0, width, height); if (u.play) drawPlay(x, width, height, u.play); return c }
    let out = { blob: see ? await canvasToBlob(draw(false)) : await canvasToBlob(draw(true), 'image/jpeg', 0.86), mime: see ? 'image/png' : 'image/jpeg' }
    // Drawings with few colours are often smaller, and sharper, as PNG.
    if (!see && mime !== 'image/jpeg') { const png = await canvasToBlob(draw(true)); if (png.size < out.blob.size * 1.15) out = { blob: png, mime: 'image/png' } }
    if (fits && file.size <= out.blob.size * 1.1) return { blob: file, mime, width: natural, height: img.naturalHeight, from: file.size }
    return { ...out, width, height, from: file.size }
  } finally { URL.revokeObjectURL(url) }
}
const slug = (v: string): string => v.normalize('NFKD').replace(/[^\w -]/g, '').trim().replace(/[\s_]+/g, '-').toLowerCase().slice(0, 40)

/** Every picture of the email as a file, by the key the HTML asks for it. Missing ones are left out. */
export async function exportPictures(doc: EmailDoc, onProgress?: (share: number) => void): Promise<Map<string, Ready>> {
  const uses = [...picturesIn(doc)], out = new Map<string, Ready>(), taken = new Set<string>(), assets = useLibrary.getState().assets
  let done = 0
  for (const [key, u] of uses) {
    const r = await makeReady(u)
    onProgress?.(++done / uses.length)
    if (!r) continue
    const base = (u.kind === 'icon' ? u.icon : slug((isArt(u.assetId) ? u.assetId.slice(ART.length) : assets.find((a) => a.id === u.assetId)?.name ?? 'picture').replace(/\.[a-z0-9]+$/i, '')) || 'picture') + (u.kind === 'file' && u.play ? '-video' : '')
    let name = `${base}.${EXT[r.mime]}`
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}.${EXT[r.mime]}`
    taken.add(name)
    out.set(key, { ...r, name })
  }
  return out
}
