import { FabricImage, Group, Path, Point, Rect, Shadow, type Canvas } from 'fabric'
import { coverCrop } from '@/editor/background/place'
import { prepareObject, type CObject } from '@/editor/canvas/fabric'
import type { CollageSpec } from '@/types'
import { clamp, uid } from '@/utils'
import { TINTS, cellRect, collageLayout } from './layouts'

export type Cell = [number, number, number, number]
type Rectangle = ReturnType<typeof cellRect>
type Photo = FabricImage & CObject

/** How the visible part of a photo sits in its box. */
export function photoView(o: FabricImage): { zoom: number; x: number; y: number } {
  const { width: iw, height: ih } = o.getOriginalSize()
  const least = Math.min(iw / o.width, ih / o.height)
  return { zoom: Math.max(1, least), x: iw - o.width > 0.5 ? clamp(o.cropX / (iw - o.width), 0, 1) : 0.5, y: ih - o.height > 0.5 ? clamp(o.cropY / (ih - o.height), 0, 1) : 0.5 }
}

/** Puts a photo in a box, keeping the zoom and the part that is shown. */
export function fitPhoto(o: FabricImage, w: number, h: number, view = photoView(o)): void {
  const { width: iw, height: ih } = o.getOriginalSize()
  const at = o.getCenterPoint(), c = coverCrop(iw, ih, w, h, view.zoom, view.x, view.y)
  o.set({ cropX: c.cropX, cropY: c.cropY, width: c.width, height: c.height, scaleX: c.scale, scaleY: c.scale })
  o.setPositionByOrigin(at, 'center', 'center')
}

const rounded = (w: number, h: number, r: number) => new Rect({ originX: 'center', originY: 'center', left: 0, top: 0, width: w, height: h, rx: r, ry: r, strokeWidth: 0 })

/** An empty place for a photo. Drop one on it. */
function emptyCell(r: Rectangle, spec: CollageSpec, tint: string): CObject {
  const base = Object.assign(rounded(r.w, r.h, spec.radius), { fill: tint })
  const hint = new Path('M4 80L36 38L58 66L70 52L96 80ZM74 24A10 10 0 0 1 74 44A10 10 0 0 1 74 24Z', { fill: 'rgba(22,33,29,0.32)', originX: 'center', originY: 'center', left: 0, top: 0 })
  hint.scale((Math.min(r.w, r.h) * 0.26) / 100)
  return new Group([base, hint], { kind: 'frame', frameShape: 'square', id: uid() } as object) as CObject
}

/** Puts one element of a collage in its place. Empty places are drawn again at the new size. */
export function placeCell(canvas: Canvas, o: CObject, spec: CollageSpec, width: number, height: number, tint = TINTS[0]): CObject {
  const r = cellRect(o.cell!, spec, width, height)
  let out = o
  if (o instanceof FabricImage) {
    const b = spec.border, img = o as Photo
    img.set({ angle: 0, stroke: b ? spec.borderColor : null, strokeWidth: b, strokeUniform: true, maskShape: undefined, frameShape: 'square' } as Partial<Photo>)
    fitPhoto(img, Math.max(2, r.w - b), Math.max(2, r.h - b))
    img.clipPath = spec.radius ? rounded(img.width, img.height, Math.min(spec.radius, r.w / 2, r.h / 2) / img.scaleX) : undefined
  } else {
    out = Object.assign(emptyCell(r, { ...spec, radius: Math.min(spec.radius, r.w / 2, r.h / 2) }, o instanceof Group && typeof o.item(0)?.fill === 'string' ? String(o.item(0).fill) : tint), { id: o.id, cell: o.cell, name: o.name, animation: o.animation })
    const at = canvas.getObjects().indexOf(o)
    if (at >= 0) { canvas.remove(o); canvas.insertAt(at, out) }
  }
  out.setPositionByOrigin(new Point(r.x + r.w / 2, r.y + r.h / 2), 'center', 'center')
  out.set('dirty', true)
  prepareObject(out)
  out.setCoords()
  return out
}

export const cellsOf = (canvas: Canvas): CObject[] => (canvas.getObjects() as CObject[]).filter((o) => o.cell && !o.parent)
export const photosOn = (canvas: Canvas): Photo[] => (canvas.getObjects() as CObject[]).filter((o) => !o.locked && o instanceof FabricImage) as Photo[]

/** Lays the page out again. Photos fill the places in order, and places without one stay empty. */
export function arrangeCells(canvas: Canvas, spec: CollageSpec, width: number, height: number, reassign: boolean): void {
  const layout = collageLayout(spec.layout)
  if (!layout) return
  if (reassign) {
    const photos = photosOn(canvas), frames = (canvas.getObjects() as CObject[]).filter((o) => o.kind === 'frame' && !o.locked)
    canvas.remove(...frames)
    const taken = photos.slice(0, layout.cells.length)
    taken.forEach((o, i) => { o.cell = layout.cells[i]; o.set({ shadow: null }) })
    const bottom = taken.length ? canvas.getObjects().indexOf(taken[0]) : 0
    layout.cells.slice(taken.length).forEach((cell, i) => {
      const o = Object.assign(emptyCell({ x: 0, y: 0, w: 10, h: 10 }, spec, TINTS[(taken.length + i) % TINTS.length]), { cell })
      canvas.insertAt(bottom, o)
    })
  }
  for (const o of cellsOf(canvas)) placeCell(canvas, o, spec, width, height)
}

/** Lets go of the grid, so every photo can be moved, turned and resized. */
export function freeCells(canvas: Canvas): void {
  for (const o of cellsOf(canvas)) { o.cell = undefined; prepareObject(o) }
}

/** Spreads the photos over the page like prints on a table. */
export function scatter(canvas: Canvas, width: number, height: number): void {
  freeCells(canvas)
  canvas.remove(...canvas.getObjects().filter((o) => (o as CObject).kind === 'frame' && !(o as CObject).locked))
  const list = photosOn(canvas), across = Math.ceil(Math.sqrt((list.length * width) / height)), down = Math.ceil(list.length / across)
  const turns = [-7, 4, -3, 8, -5, 3, 6, -4], u = Math.min(width, height)
  list.forEach((o, i) => {
    const cw = width / across, ch = height / down, col = i % across, row = Math.floor(i / across)
    const { width: iw, height: ih } = o.getOriginalSize(), k = Math.min((cw * 0.94) / iw, (ch * 0.94) / ih)
    o.set({ angle: 0, clipPath: undefined, maskShape: undefined, stroke: '#ffffff', strokeWidth: u * 0.022, strokeUniform: true, shadow: new Shadow({ color: 'rgba(22,33,29,0.3)', blur: u * 0.018, offsetX: 0, offsetY: u * 0.008 }) } as Partial<Photo>)
    fitPhoto(o, iw * k, ih * k, { zoom: 1, x: 0.5, y: 0.5 })
    o.set({ angle: turns[i % turns.length] })
    o.setPositionByOrigin(new Point((col + 0.5) * cw + (row % 2 ? 1 : -1) * cw * 0.03, (row + 0.5) * ch + (col % 2 ? 1 : -1) * ch * 0.04), 'center', 'center')
    prepareObject(o)
    o.setCoords()
  })
}
