import { imageJson } from '@/editor/images/imageJson'
import { blankPage } from '@/stores/library'
import type { Asset, CollageSpec, PageDoc, SerializedObject } from '@/types'
import { uid } from '@/utils'

type Cell = [number, number, number, number]
export interface Layout { id: string; name: string; cells: Cell[] }

/** Photo grids, in tenths of the page. */
export const FRAME_GRIDS: Layout[] = [
  { id: 'two', name: 'Two columns', cells: [[0, 0, 5, 10], [5, 0, 5, 10]] },
  { id: 'two-rows', name: 'Two rows', cells: [[0, 0, 10, 5], [0, 5, 10, 5]] },
  { id: 'three', name: 'One and two', cells: [[0, 0, 6, 10], [6, 0, 4, 5], [6, 5, 4, 5]] },
  { id: 'four', name: 'Four up', cells: [[0, 0, 5, 5], [5, 0, 5, 5], [0, 5, 5, 5], [5, 5, 5, 5]] },
  { id: 'strip', name: 'Three columns', cells: [[0, 0, 3.34, 10], [3.34, 0, 3.33, 10], [6.67, 0, 3.33, 10]] },
  { id: 'five', name: 'Feature and four', cells: [[0, 0, 10, 5], [0, 5, 2.5, 5], [2.5, 5, 2.5, 5], [5, 5, 2.5, 5], [7.5, 5, 2.5, 5]] },
  { id: 'three-rows', name: 'Three rows', cells: [[0, 0, 10, 3.34], [0, 3.34, 10, 3.33], [0, 6.67, 10, 3.33]] },
  { id: 'top-two', name: 'One above two', cells: [[0, 0, 10, 6], [0, 6, 5, 4], [5, 6, 5, 4]] },
  { id: 'side-three', name: 'One and three', cells: [[0, 0, 6.5, 10], [6.5, 0, 3.5, 3.34], [6.5, 3.34, 3.5, 3.33], [6.5, 6.67, 3.5, 3.33]] },
  { id: 'six', name: 'Six up', cells: [[0, 0, 3.34, 5], [3.34, 0, 3.33, 5], [6.67, 0, 3.33, 5], [0, 5, 3.34, 5], [3.34, 5, 3.33, 5], [6.67, 5, 3.33, 5]] },
  { id: 'mosaic', name: 'Mosaic', cells: [[0, 0, 4, 6], [4, 0, 6, 3], [4, 3, 3, 3], [7, 3, 3, 7], [0, 6, 7, 4]] },
  { id: 'nine', name: 'Nine up', cells: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c): Cell => [c * 3.333, r * 3.333, 3.333, 3.333])) },
]

/** Layouts only the collage studio offers, for more photos. */
export const COLLAGE_LAYOUTS: Layout[] = [
  { id: 'one', name: 'Single photo', cells: [[0, 0, 10, 10]] },
  ...FRAME_GRIDS,
  { id: 'seven', name: 'Seven', cells: [[0, 0, 5, 6], [5, 0, 2.5, 3], [7.5, 0, 2.5, 3], [5, 3, 5, 3], [0, 6, 3.34, 4], [3.34, 6, 3.33, 4], [6.67, 6, 3.33, 4]] },
  { id: 'eight', name: 'Eight', cells: [[0, 0, 5, 4], [5, 0, 5, 4], [0, 4, 3.34, 3], [3.34, 4, 3.33, 3], [6.67, 4, 3.33, 3], [0, 7, 3.34, 3], [3.34, 7, 3.33, 3], [6.67, 7, 3.33, 3]] },
  { id: 'twelve', name: 'Twelve', cells: [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c): Cell => [c * 2.5, r * 3.333, 2.5, 3.333])) },
]

export const COLLAGE_DEFAULTS: CollageSpec = { layout: 'four', gap: 16, margin: 32, radius: 0, border: 0, borderColor: '#ffffff' }
export const TINTS = ['#e3d6f5', '#efe6fa', '#fbdcf0', '#dcdcfb']

export const collageLayout = (id: string): Layout | undefined => COLLAGE_LAYOUTS.find((l) => l.id === id)

/** The layout with a place for every photo and the fewest empty ones. */
export function layoutFor(count: number, w: number, h: number): Layout {
  const enough = COLLAGE_LAYOUTS.filter((l) => l.cells.length >= count)
  if (!enough.length) return COLLAGE_LAYOUTS[COLLAGE_LAYOUTS.length - 1]
  const least = Math.min(...enough.map((l) => l.cells.length))
  const fits = enough.filter((l) => l.cells.length === least)
  // Cells close to the shape of a photo crop the least.
  const loss = (l: Layout) => l.cells.reduce((s, [, , cw, ch]) => s + Math.abs(Math.log((cw * w) / (ch * h))), 0)
  return fits.reduce((a, b) => (loss(b) < loss(a) ? b : a))
}

/** A cell in page pixels. The gap is shared by neighbours and the margin is kept clear around the edge. */
export function cellRect([x, y, w, h]: Cell, s: CollageSpec, width: number, height: number): { x: number; y: number; w: number; h: number } {
  const g = s.gap, iw = width - s.margin * 2 + g, ih = height - s.margin * 2 + g
  // Tenths are rounded in the presets, so edges that should meet are snapped together.
  const at = (v: number) => Math.min(1, Math.round(v * 30) / 300)
  const l = at(x), t = at(y), r = at(x + w), b = at(y + h)
  return { x: s.margin + l * iw, y: s.margin + t * ih, w: Math.max(4, (r - l) * iw - g), h: Math.max(4, (b - t) * ih - g) }
}

/** A page with photos laid out in a grid, for starting a collage from files. */
export function collagePage(photos: Asset[], width: number, height: number): PageDoc {
  const k = Math.min(width, height) / 1200
  const layout = layoutFor(photos.length, width, height)
  const spec: CollageSpec = { ...COLLAGE_DEFAULTS, layout: layout.id, gap: Math.round(16 * k), margin: Math.round(32 * k) }
  const objects = layout.cells.map((cell, i): SerializedObject => {
    const r = cellRect(cell, spec, width, height), a = photos[i]
    return a ? imageJson(a, r, 'cover', { cell, frameShape: 'square', maskShape: undefined }) : { type: 'Slot', shape: 'square', id: uid(), left: r.x, top: r.y, width: r.w, height: r.h, tint: TINTS[i % TINTS.length], cell }
  })
  return { ...blankPage(), name: 'Collage', collage: spec, objects }
}
