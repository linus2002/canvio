import { artUrl, getArt } from '@/editor/elements/art'
import { assetUrl, getAsset, loadImageElement } from '@/services/assets'
import { collectFonts, embeddedFontCss, ensureFonts } from '@/services/fonts'
import type { VideoDoc } from '@/types'
import { canvasToBlob } from '@/utils'
import { Compositor, stillKey, type FrameSource, type Picture, type Stills } from './compositor'
import { movingPicture } from './moving'
import { placeClips } from './timeline'

/* Loads what a video draws besides its footage. This half needs the page; drawing does not. */

const fontUses = (doc: VideoDoc) => collectFonts(doc.overlays.filter((o) => o.kind === 'text').map((o) => ({ type: 'Textbox', fontFamily: o.fontFamily ?? 'Poppins', fontWeight: o.fontWeight ?? 700, fontStyle: o.italic ? 'italic' : 'normal', text: o.text })))
const pictures = (doc: VideoDoc) => [...doc.clips.filter((c) => c.kind === 'image'), ...doc.overlays.filter((o) => o.kind === 'image')]

/** Artwork is drawn large once, so it stays sharp when it is scaled up. */
const ART_EDGE = 1600

async function loadStill(x: { assetId?: string; art?: string; color?: string }): Promise<Picture | null> {
  const file = !x.art && x.assetId ? await getAsset(x.assetId) : undefined, moving = file && (await movingPicture(file.blob))
  if (moving) return moving
  const url = x.art ? artUrl(x.art, x.color ? [x.color] : undefined) : x.assetId ? await assetUrl(x.assetId) : null
  const img = url && (await loadImageElement(url).catch(() => null))
  if (!img) return null
  if (!x.art) return { source: img, width: img.naturalWidth, height: img.naturalHeight }
  const { w, h } = getArt(x.art), k = ART_EDGE / Math.max(w, h)
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return { source: c, width: c.width, height: c.height }
}

export async function loadStills(doc: VideoDoc, into: Stills): Promise<void> {
  const wanted = new Map(pictures(doc).map((x) => [stillKey(x), x]))
  await Promise.all([
    ensureFonts(fontUses(doc)),
    ...[...wanted].filter(([k]) => !into.has(k)).map(async ([k, x]) => { const p = await loadStill(x); if (p) into.set(k, p) }),
  ])
}

export interface FaceData { family: string; src: string; weight: string; style: string; unicodeRange: string }

/** The fonts a video uses, as data, because a worker cannot see the fonts of the page. */
export async function fontFaces(doc: VideoDoc): Promise<FaceData[]> {
  const css = await embeddedFontCss(fontUses(doc))
  return [...css.matchAll(/@font-face\{([^}]*)\}/g)].map(([, rule]) => {
    const get = (name: string, or: string) => new RegExp(`(?:^|;)${name}:([^;]+)`).exec(rule)?.[1] ?? or
    return { family: get('font-family', '').replace(/"/g, ''), src: /src:(url\([^)]*\))/.exec(rule)?.[1] ?? '', weight: get('font-weight', '400'), style: get('font-style', 'normal'), unicodeRange: get('unicode-range', 'U+0-10FFFF') }
  })
}

interface Ready extends Picture { source: ImageBitmap }
/** Copies of the pictures that can be handed to a worker, no larger than the export can show. */
export async function bitmaps(stills: Stills, edge: number): Promise<Map<string, Ready>> {
  const out = new Map<string, Ready>()
  for (const [key, p] of stills) {
    if (p.frames) { const frames = await Promise.all(p.frames.map(async (f) => ({ ...f, source: await createImageBitmap(f.source) }))); out.set(key, { source: frames[0].source, width: p.width, height: p.height, frames }); continue }
    const k = Math.min(1, edge / Math.max(p.width, p.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(p.width * k))
    c.height = Math.max(1, Math.round(p.height * k))
    c.getContext('2d')!.drawImage(p.source, 0, 0, c.width, c.height)
    out.set(key, { source: await createImageBitmap(c), width: c.width, height: c.height })
  }
  return out
}

/** One frame, for covers and outline previews. Footage is left out unless `frames` has pictures of it. */
export async function drawStill(canvas: HTMLCanvasElement, doc: VideoDoc, t: number, frames: FrameSource = () => null, hints = false): Promise<void> {
  const stills: Stills = new Map()
  await loadStills(doc, stills)
  new Compositor(hints).draw(canvas.getContext('2d')!, canvas.width, canvas.height, doc, placeClips(doc.clips), t, frames, stills)
}
export async function coverOf(doc: VideoDoc, width: number, height: number, t: number, frames?: FrameSource, hints = false): Promise<Blob | undefined> {
  const k = 480 / Math.max(width, height), c = document.createElement('canvas')
  c.width = Math.round(width * k)
  c.height = Math.round(height * k)
  return drawStill(c, doc, t, frames, hints).then(() => canvasToBlob(c, 'image/webp', 0.86)).catch(() => undefined)
}
