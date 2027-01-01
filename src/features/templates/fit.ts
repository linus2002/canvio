import { materialize } from '@/editor/canvas/render'
import type { PageDoc, SerializedObject } from '@/types'

interface Size { width: number; height: number }

const n = (v: unknown, d = 0) => (typeof v === 'number' ? v : d)

/** Text is resized through its font size, so everything measured in pixels has to follow. */
function scaleShadow(s: unknown, k: number): unknown {
  if (!s || typeof s !== 'object') return s
  const { blur, offsetX, offsetY } = s as Record<string, unknown>
  return { ...s, blur: n(blur) * k, offsetX: n(offsetX) * k, offsetY: n(offsetY) * k }
}
function scaleStyles(list: unknown, k: number): unknown {
  return Array.isArray(list) ? list.map((r: { style?: { fontSize?: number } }) => (r.style?.fontSize ? { ...r, style: { ...r.style, fontSize: r.style.fontSize * k } } : r)) : list
}

/**
 * Moves finished pages onto a new page size. Everything is scaled together and centred. Objects that
 * filled the old page edge to edge are stretched, so backgrounds still reach the edges. `k` keeps
 * elements at a size of their own, for when only the page changes.
 */
export async function fitPages(pages: PageDoc[], from: Size, to: Size, k = Math.min(to.width / from.width, to.height / from.height)): Promise<PageDoc[]> {
  if (from.width === to.width && from.height === to.height && k === 1) return pages
  const dx = (to.width - from.width * k) / 2, dy = (to.height - from.height * k) / 2
  const place = (o: SerializedObject): SerializedObject => {
    const w = n(o.width) * n(o.scaleX, 1), h = n(o.height) * n(o.scaleY, 1), l = n(o.left), t = n(o.top)
    const plain = o.type === 'Rect' && !n(o.angle)
    const fullX = plain && l <= 1 && l + w >= from.width - 1, fullY = plain && t <= 1 && t + h >= from.height - 1
    const scaled = o.type === 'Textbox'
      ? { ...o, left: l * k + dx, top: t * k + dy, width: n(o.width) * k, fontSize: n(o.fontSize) * k, strokeWidth: n(o.strokeWidth) * k, shadow: scaleShadow(o.shadow, k), styles: scaleStyles(o.styles, k) }
      : { ...o, left: l * k + dx, top: t * k + dy, scaleX: n(o.scaleX, 1) * k, scaleY: n(o.scaleY, 1) * k }
    if (fullX) Object.assign(scaled, { left: 0, scaleX: to.width / n(o.width, 1) })
    if (fullY) Object.assign(scaled, { top: 0, scaleY: to.height / n(o.height, 1) })
    return scaled
  }
  return Promise.all(pages.map(async (p) => ({ ...p, objects: (await materialize(p.objects)).map(place) })))
}

/**
 * For films, slides and other places where every page has to have one size: pages with a size of
 * their own are fitted onto the size of the design.
 */
export async function onOneSize(pages: PageDoc[], base: Size): Promise<PageDoc[]> {
  if (!pages.some((p) => p.size)) return pages
  return Promise.all(pages.map(async (p) => (p.size ? { ...(await fitPages([p], p.size, base))[0], size: undefined } : p)))
}
