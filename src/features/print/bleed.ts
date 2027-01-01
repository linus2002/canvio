import type { SerializedObject } from '@/types'

/* Artwork that ends exactly at the cut leaves a white line when the cut is a little off. This finds it and runs it past the edge. */

const n = (v: unknown, d = 0) => (typeof v === 'number' ? v : d)
export interface Reach { left: boolean; top: boolean; right: boolean; bottom: boolean }

export function boundsOf(o: SerializedObject): { l: number; t: number; w: number; h: number } {
  const width = o.type === 'Circle' ? n(o.radius) * 2 : n(o.width), height = o.type === 'Circle' ? n(o.radius) * 2 : n(o.height)
  // Fabric counts the border as part of the size, and keeps it as wide as it was when told to.
  const edge = n(o.strokeWidth), line = (k: number) => (o.strokeUniform ? edge : edge * k)
  const w = width * n(o.scaleX, 1) + line(n(o.scaleX, 1)), h = height * n(o.scaleY, 1) + line(n(o.scaleY, 1))
  return { l: n(o.left) - (o.originX === 'center' ? w / 2 : o.originX === 'right' ? w : 0), t: n(o.top) - (o.originY === 'center' ? h / 2 : o.originY === 'bottom' ? h : 0), w, h }
}

/** The sides where an element reaches the cut without going on to the end of the bleed. */
export function shortSides(o: SerializedObject, w: number, h: number, b: number): Reach | null {
  if (b <= 0 || o.visible === false || n(o.angle) % 360 || o.type === 'Textbox' || o.kind === 'line' || o.kind === 'drawing') return null
  const r = boundsOf(o), near = Math.max(1, b * 0.15), end = (past: number) => past > -near && past < b - near
  // Something that only touches the corner of the page is not a background.
  if (r.w <= 0 || r.h <= 0 || r.l >= w || r.t >= h || r.l + r.w <= 0 || r.t + r.h <= 0) return null
  const s = { left: end(-r.l), top: end(-r.t), right: end(r.l + r.w - w), bottom: end(r.t + r.h - h) }
  return s.left || s.top || s.right || s.bottom ? s : null
}

/** Runs one element out to the bleed. Plain areas are stretched, pictures grow evenly so they are not distorted. */
export function extend(o: SerializedObject, w: number, h: number, b: number): SerializedObject {
  const s = shortSides(o, w, h, b)
  if (!s) return o
  const r = boundsOf(o), to = { l: s.left ? -b : r.l, t: s.top ? -b : r.t, r: s.right ? w + b : r.l + r.w, b: s.bottom ? h + b : r.t + r.h }
  const plain = o.type === 'Rect' || (o.type === 'Path' && !o.strokeWidth)
  let kx = (to.r - to.l) / r.w, ky = (to.b - to.t) / r.h, left = to.l, top = to.t
  if (!plain) {
    const k = Math.max(kx, ky), W = r.w * k, H = r.h * k
    // The side that is not at the edge stays where it is; otherwise the element grows from its middle.
    left = s.left && !s.right ? r.l + r.w - W : s.right && !s.left ? r.l : r.l - (W - r.w) / 2
    top = s.top && !s.bottom ? r.t + r.h - H : s.bottom && !s.top ? r.t : r.t - (H - r.h) / 2
    kx = ky = k
  }
  const at = (from: number, size: number, origin: unknown) => from + (origin === 'center' ? size / 2 : origin === 'right' || origin === 'bottom' ? size : 0)
  return { ...o, scaleX: n(o.scaleX, 1) * kx, scaleY: n(o.scaleY, 1) * ky, left: at(left, r.w * kx, o.originX), top: at(top, r.h * ky, o.originY) }
}
export const extendAll = (list: SerializedObject[], w: number, h: number, b: number): SerializedObject[] => list.map((o) => extend(o, w, h, b))
