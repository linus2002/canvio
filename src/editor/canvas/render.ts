import { withoutCamera } from '@/editor/export/details'
import { FabricImage, FabricObject, Group, Path, Rect, StaticCanvas, loadSVGFromString, util } from 'fabric'
import { makeWire, routeAll } from '@/editor/board/route'
import { patternUrl } from '@/editor/background/patterns'
import { coverCrop } from '@/editor/background/place'
import { artSvg } from '@/editor/elements/art'
import { applyAnimations, captureBase, settleTime, type AnimatedBase } from '@/features/animation/engine'
import { assetUrl } from '@/services/assets'
import { blobToDataUrl } from '@/utils'
import { collectFonts, embeddedFontCss, ensureFonts } from '@/services/fonts'
import type { Background, BlockSpec, ChartSpec, PageDoc, SerializedObject } from '@/types'
import { prepareSvg } from './clipDown'
import { CUSTOM_PROPS, makeGradient } from './fabric'

const MISSING = (w: number, h: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#dfe6e2"/><text x="50%" y="50%" font-family="sans-serif" font-size="${Math.min(w, h) / 12}" fill="#55635d" text-anchor="middle">Missing file</text></svg>`)}`

const mapObjects = (list: SerializedObject[], fn: (o: SerializedObject) => SerializedObject): SerializedObject[] =>
  list.map((o) => {
    const next = fn(o)
    return next.objects ? { ...next, objects: mapObjects(next.objects, fn) } : next
  })

/** Object URLs die with the tab, so saved documents point at asset ids instead. */
export const toStored = (list: SerializedObject[]): SerializedObject[] =>
  mapObjects(list, (o) => {
    const { interactive: _i, subTargetCheck: _s, version: _v, ...rest } = o
    return (rest.assetId ? { ...rest, src: `asset:${rest.assetId}` } : rest) as SerializedObject
  })

async function resolveSources(list: SerializedObject[]): Promise<SerializedObject[]> {
  const ids = new Set<string>()
  mapObjects(list, (o) => { if (o.type === 'Image' && o.assetId) ids.add(String(o.assetId)); return o })
  if (!ids.size) return list
  const map = new Map(await Promise.all([...ids].map(async (id) => [id, await assetUrl(id)] as const)))
  return mapObjects(list, (o) =>
    o.type === 'Image' && o.assetId
      ? { ...o, src: map.get(String(o.assetId)) ?? MISSING(Number(o.width) + Number(o.cropX ?? 0), Number(o.height) + Number(o.cropY ?? 0)) }
      : o)
}

/** Parses SVG markup into one editable object, scaled to a width. */
export async function svgToObject(svg: string, width: number, props: Record<string, unknown> = {}): Promise<FabricObject> {
  const { objects, options } = await loadSVGFromString(svg)
  const parts = objects.filter((o): o is FabricObject => !!o)
  if (!parts.length) throw new Error('This graphic has nothing to draw')
  const o = parts.length === 1 ? parts[0] : util.groupSVGElements(parts, options)
  o.set({ originX: 'left', originY: 'top' })
  o.scale(width / o.width)
  o.set({ left: 0, top: 0, ...props })
  o.setCoords()
  return o
}

/** Node types that exist only in templates. Each becomes an ordinary editable object before use. */
const TEMPLATE_TYPES = new Set(['Art', 'Shape', 'Slot', 'Graph', 'Link', 'Block'])
export const needsMaterialize = (list: SerializedObject[]): boolean => list.some((o) => TEMPLATE_TYPES.has(o.type))

async function materializeOne(o: SerializedObject): Promise<SerializedObject> {
  if (!TEMPLATE_TYPES.has(o.type)) return o
  let out: FabricObject
  if (o.type === 'Link') {
    const { from, to, look } = o as unknown as { from: string; to: string; look: Parameters<typeof makeWire>[2] }
    return Object.assign(makeWire({ id: from, x: 0, y: 0 }, { id: to, x: 0, y: 0 }, look), { id: o.id }).toObject(CUSTOM_PROPS) as unknown as SerializedObject
  }
  if (o.type === 'Shape') {
    const { type: _t, shape: _s, d, width, height, ...rest } = o
    out = new Path(String(d), rest)
    out.set({ scaleX: Number(width) / out.width, scaleY: Number(height) / out.height })
  } else if (o.type === 'Slot') {
    const { frameObject } = await import('@/editor/elements/insert')
    out = frameObject(String(o.shape), Number(o.width), Number(o.height), String(o.tint), Number(o.radius ?? 0))
  } else if (o.type === 'Block') {
    const { drawBlock, prepareBlock } = await import('@/features/interactive/block')
    await prepareBlock(o.spec as BlockSpec)
    out = drawBlock(o.spec as BlockSpec)
  } else if (o.type === 'Graph') {
    const { chartObject } = await import('@/editor/elements/charts')
    out = await chartObject(o.spec as ChartSpec)
  } else {
    out = await svgToObject(artSvg(String(o.art), o.colors as string[] | undefined), Number(o.width), { kind: 'graphic' })
  }
  out.set({ id: o.id, left: Number(o.left), top: Number(o.top), opacity: Number(o.opacity ?? 1), flipX: !!o.flipX, animation: o.animation, exit: o.exit, loop: o.loop, keys: o.keys, cell: o.cell, act: o.act, startHidden: o.startHidden, ...(o.type === 'Slot' ? { adjust: o.adjust, filterPreset: o.filterPreset, filterAmount: o.filterAmount } : {}), ...(o.name ? { name: o.name } : {}) } as object)
  if (o.angle) out.rotate(Number(o.angle))
  return out.toObject(CUSTOM_PROPS) as SerializedObject
}

export const materialize = (list: SerializedObject[]): Promise<SerializedObject[]> => Promise.all(list.map(materializeOne))

export async function reviveObjects(list: SerializedObject[]): Promise<FabricObject[]> {
  const ready = await materialize(list)
  const [sources] = await Promise.all([resolveSources(ready), ensureFonts(collectFonts(ready))])
  const objects = await util.enlivenObjects<FabricObject>(structuredClone(sources))
  routeAll(objects)
  return objects
}

/** With `bleed` it reaches that far past every edge of the page. */
export async function backgroundObject(bg: Background, pageW: number, pageH: number, bleed = 0): Promise<FabricObject> {
  const w = pageW + bleed * 2, h = pageH + bleed * 2
  // Not cached: Fabric shrinks the cache of large objects, which would leave soft, see-through edges.
  const base = { left: -bleed, top: -bleed, width: w, height: h, strokeWidth: 0, originX: 'left', originY: 'top', objectCaching: false } as const
  const o = await paintBackground(bg, w, h, bleed, base)
  const opacity = bg.opacity ?? 1
  if (opacity >= 1) return o
  o.set({ opacity })
  return new Group([new Rect({ ...base, fill: '#ffffff' }), o])
}

/** The last few background pictures, decoded, so moving or fading one does not load it again each time. */
const pictures = new Map<string, Promise<HTMLImageElement>>()
function picture(url: string): Promise<HTMLImageElement> {
  const hit = pictures.get(url)
  if (hit) return hit
  const load = util.loadImage(url)
  load.catch(() => pictures.delete(url))
  pictures.set(url, load)
  if (pictures.size > 6) pictures.delete(pictures.keys().next().value!)
  return load
}

async function paintBackground(bg: Background, w: number, h: number, bleed: number, base: object): Promise<FabricObject> {
  switch (bg.type) {
    case 'color': return new Rect({ ...base, fill: bg.color })
    case 'gradient': return new Rect({ ...base, fill: makeGradient(bg.angle, bg.stops) })
    case 'pattern': {
      const img = new FabricImage(await picture(patternUrl(bg.pattern, bg.colors, bg.size, w, h)))
      img.set({ ...base, scaleX: 1, scaleY: 1 })
      return img
    }
    case 'image': {
      const src = await assetUrl(bg.assetId)
      if (!src) return new Rect({ ...base, fill: '#dfe6e2' })
      const img = new FabricImage(await picture(src))
      const c = coverCrop(img.width, img.height, w, h, bg.zoom, bg.x, bg.y)
      img.set({ cropX: c.cropX, cropY: c.cropY, width: c.width, height: c.height, scaleX: c.scale, scaleY: c.scale, left: -bleed, top: -bleed, strokeWidth: 0 })
      return img
    }
  }
}

/** A whiteboard has no edges, so a picture of it is cut to what is on it. The result is an ordinary page. */
export async function boardPage(page: PageDoc): Promise<{ page: PageDoc; width: number; height: number; x: number; y: number }> {
  const ready = await materialize(page.objects), objects = await reviveObjects(ready)
  if (!objects.some((o) => o.visible)) return { page, width: 1600, height: 1000, x: 0, y: 0 }
  const { x, y, w, h } = boundsOf(objects), pad = 60
  const data = objects.map((o) => toStored([o.toObject(CUSTOM_PROPS) as SerializedObject])[0])
  const shift = { x: pad - x, y: pad - y }
  return {
    ...shift, width: Math.ceil(w + pad * 2), height: Math.ceil(h + pad * 2),
    page: { ...page, objects: data.map((o) => ({ ...o, left: Number(o.left) + shift.x, top: Number(o.top) + shift.y })) },
  }
}

/** The box around everything that can be seen. */
export function boundsOf(list: FabricObject[]): { x: number; y: number; w: number; h: number } {
  const rects = list.filter((o) => o.visible && !o.excludeFromExport).map((o) => { o.setCoords(); return o.getBoundingRect() })
  const x = Math.min(...rects.map((r) => r.left)), y = Math.min(...rects.map((r) => r.top))
  return { x, y, w: Math.max(...rects.map((r) => r.left + r.width)) - x, h: Math.max(...rects.map((r) => r.top + r.height)) - y }
}

/** For printed pieces: how far the artwork runs past the page, and whether that part is wanted in the picture. */
export interface Edge { bleed: number; keep?: boolean }

/** How much larger than the design, or across and down apart when the paper is a hair off the shape of the page. */
export type Scale = number | [number, number]

/** An off-screen page that can be drawn once, or at any moment of its animation. */
export class PageScene {
  private bases: AnimatedBase[]
  private constructor(readonly canvas: StaticCanvas, objects: FabricObject[], private h: number) {
    this.bases = captureBase(objects)
  }

  static async create(page: Pick<PageDoc, 'objects' | 'background'>, w: number, h: number, scale: Scale = 1, transparent = false, edge: Edge = { bleed: 0 }): Promise<PageScene> {
    const out = edge.keep ? edge.bleed : 0, [kx, ky] = typeof scale === 'number' ? [scale, scale] : scale
    const [objects, bg] = await Promise.all([reviveObjects(page.objects), transparent ? null : backgroundObject(page.background, w, h, edge.bleed)])
    const canvas = new StaticCanvas(document.createElement('canvas'), {
      width: Math.max(1, Math.round((w + out * 2) * kx)), height: Math.max(1, Math.round((h + out * 2) * ky)), renderOnAddRemove: false, enableRetinaScaling: false,
    })
    canvas.setViewportTransform([kx, 0, 0, ky, out * kx, out * ky])
    if (bg) canvas.add(bg)
    if (objects.length) canvas.add(...objects)
    return new PageScene(canvas, objects, h)
  }

  get animated(): boolean { return this.bases.length > 0 }
  /** Seconds until every element has settled. */
  get settle(): number { return this.bases.reduce((m, b) => Math.max(m, settleTime(b)), 0) }

  /** Draws the page at `t` seconds; without a time, the page as designed. Without `exits`, elements stay once they are in. */
  draw(t = Infinity, exits = true): HTMLCanvasElement {
    if (this.animated) applyAnimations(this.bases, t, this.h, exits)
    this.canvas.renderAll()
    return this.canvas.lowerCanvasEl
  }

  dispose(): void { void this.canvas.dispose() }
}

/** Where each element of a drawn page is, by id. */
export function boxesOf(canvas: StaticCanvas): Map<string, { left: number; top: number; width: number; height: number }> {
  const out = new Map<string, { left: number; top: number; width: number; height: number }>()
  const look = (list: FabricObject[]) => { for (const o of list) { const { id } = o as FabricObject & { id?: string }; if (id) out.set(id, o.getBoundingRect()); if (o instanceof Group) look(o.getObjects()) } }
  look(canvas.getObjects())
  return out
}

export async function renderPage(page: Pick<PageDoc, 'objects' | 'background'>, w: number, h: number, scale: Scale = 1, transparent = false, edge?: Edge): Promise<HTMLCanvasElement> {
  const scene = await PageScene.create(page, w, h, scale, transparent, edge)
  scene.draw()
  // Copied, because disposing a scene also resets its canvas element.
  const out = document.createElement('canvas')
  out.width = scene.canvas.lowerCanvasEl.width
  out.height = scene.canvas.lowerCanvasEl.height
  out.getContext('2d')!.drawImage(scene.canvas.lowerCanvasEl, 0, 0)
  scene.dispose()
  return out
}

export async function renderPageSvg(page: PageDoc, w: number, h: number, transparent = false, edge: Edge = { bleed: 0 }, mm?: [number, number]): Promise<string> {
  const scene = await PageScene.create(page, w, h, 1, transparent, edge), b = edge.keep ? edge.bleed : 0, fw = w + b * 2, fh = h + b * 2
  // The place of the bleed is said by the view box, so the scene itself is not moved.
  scene.canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
  const css = await embeddedFontCss(collectFonts(page.objects))
  prepareSvg(scene.canvas.getObjects())
  let svg = scene.canvas.toSVG({ width: mm ? `${+(fw * mm[0]).toFixed(4)}mm` : String(fw), height: mm ? `${+(fh * mm[1]).toFixed(4)}mm` : String(fh), viewBox: { x: -b, y: -b, width: fw, height: fh } })
  if (mm) svg = svg.replace('<svg ', '<svg preserveAspectRatio="none" ')
  scene.dispose()
  for (const url of new Set(svg.match(/blob:[^"')\s]+/g) ?? [])) {
    svg = svg.replaceAll(url, await blobToDataUrl(await withoutCamera(await (await fetch(url)).blob())))
  }
  return css ? svg.replace(/<defs>/, `<defs><style>${css}</style>`) : svg
}
