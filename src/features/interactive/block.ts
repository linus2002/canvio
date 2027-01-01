import { Circle, FabricImage, Group, Path, Rect, Textbox, util, type FabricObject } from 'fabric'
import type { CObject } from '@/editor/canvas/fabric'
import { assetUrl, getAsset } from '@/services/assets'
import { ensureFonts } from '@/services/fonts'
import type { BlockSpec } from '@/types'
import { uid } from '@/utils'
import { drawSheet } from './sheet'

/* Working controls, drawn. The canvas and every picture or PDF show this drawing; the player puts the real thing in its place. */

const LOOK = { color: '#7100d6', fill: '#ffffff', ink: '#2a1140', radius: 16 }
export const newBlock = (kind: 'video' | 'audio', page: { width: number; height: number }): BlockSpec => {
  const short = Math.min(page.width, page.height), w = Math.round(Math.min(page.width * 0.6, short * 1.1))
  if (kind === 'video') return { kind, ...LOOK, fill: '#16091f', ink: '#ffffff', w, h: Math.round((w * 9) / 16), title: 'Video', controls: true, auto: false, loop: false, muted: false }
  return { kind, ...LOOK, w, h: Math.round(short * 0.13), title: 'Sound', auto: false, loop: false }
}

/** Stills of videos and pictures that have been seen, so redrawing a block does not have to wait for them. */
const stills = new Map<string, HTMLImageElement>()
export async function prepareBlock(b: BlockSpec): Promise<void> {
  await ensureFonts(['400', '500', '600'].map((weight) => ({ family: 'Poppins', weight, style: 'normal', text: 'Aa0' })))
  const wanted = b.kind === 'video' ? [b.assetId] : b.kind === 'question' ? (b.options ?? []).map((o) => o.assetId) : []
  await Promise.all(wanted.map(async (id) => {
    if (!id || stills.has(id)) return
    const a = await getAsset(id).catch(() => undefined), url = a?.poster ? URL.createObjectURL(a.poster) : a?.type === 'image' ? await assetUrl(a.id) : undefined
    if (url) await util.loadImage(url).then((img) => { stills.set(id, img) }, () => undefined)
  }))
}

const words = (text: string, left: number, top: number, width: number, fontSize: number, fill: string, extra: object = {}) =>
  new Textbox(text, { left, top, width, fontSize, fill, fontFamily: 'Poppins', fontWeight: 500, lineHeight: 1.2, ...extra })
const arrow = (cx: number, cy: number, r: number, fill: string) => new Path(`M ${cx - r * 0.32} ${cy - r * 0.45} L ${cx + r * 0.5} ${cy} L ${cx - r * 0.32} ${cy + r * 0.45} Z`, { fill })

/** The height may come out larger than asked: words need the room they need. */
export function drawBlock(b: BlockSpec): CObject {
  if (b.kind !== 'video' && b.kind !== 'audio') {
    const { list, h } = drawSheet(b, stills), back = new Rect({ left: 0, top: 0, width: b.w, height: h, rx: b.radius, ry: b.radius, fill: b.fill, strokeWidth: 0 })
    const g = new Group([back, ...list], { subTargetCheck: false, interactive: false, clipPath: new Rect({ width: b.w, height: h, rx: b.radius, ry: b.radius, originX: 'center', originY: 'center', left: 0, top: 0 }), width: b.w, height: h })
    return Object.assign(g, { kind: 'block' as const, block: { ...b, h }, id: uid(), name: b.title })
  }
  const { w, h } = b, list: FabricObject[] = [new Rect({ left: 0, top: 0, width: w, height: h, rx: b.radius, ry: b.radius, fill: b.fill, strokeWidth: 0 })]
  if (b.kind === 'video') {
    const still = b.assetId ? stills.get(b.assetId) : undefined
    if (still) {
      const k = Math.max(w / still.naturalWidth, h / still.naturalHeight), cw = w / k, ch = h / k
      list.push(new FabricImage(still, { left: 0, top: 0, cropX: (still.naturalWidth - cw) / 2, cropY: (still.naturalHeight - ch) / 2, width: cw, height: ch, scaleX: k, scaleY: k, clipPath: new Rect({ originX: 'center', originY: 'center', left: 0, top: 0, width: cw, height: ch, rx: b.radius / k, ry: b.radius / k }) }))
    }
    const r = Math.min(w, h) * 0.13
    list.push(new Circle({ left: w / 2 - r, top: h / 2 - r, radius: r, fill: b.color, strokeWidth: 0 }), arrow(w / 2, h / 2, r, '#ffffff'))
    if (!still) list.push(words(b.title, w * 0.06, h * 0.86 - h * 0.05, w * 0.88, h * 0.065, b.ink, { textAlign: 'center' }))
  } else {
    const r = h * 0.32
    list.push(new Circle({ left: h / 2 - r, top: h / 2 - r, radius: r, fill: b.color, strokeWidth: 0 }), arrow(h / 2, h / 2, r, '#ffffff'),
      words(b.title, h, h * 0.2, Math.max(10, w - h * 1.3), h * 0.24, b.ink), new Rect({ left: h, top: h * 0.66, width: Math.max(10, w - h * 1.3), height: h * 0.07, rx: h * 0.035, ry: h * 0.035, fill: b.color, opacity: 0.25, strokeWidth: 0 }))
  }
  return Object.assign(new Group(list, { subTargetCheck: false, interactive: false }), { kind: 'block' as const, block: b, id: uid(), name: b.title })
}
