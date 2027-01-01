import { clamp } from '@/utils'

/**
 * Which part of a picture fills a page. `zoom` starts at 1, where the picture just covers it, and
 * `x` and `y` choose the visible part, from 0 (left, top) to 1 (right, bottom).
 */
export function coverCrop(iw: number, ih: number, w: number, h: number, zoom = 1, x = 0.5, y = 0.5): { cropX: number; cropY: number; width: number; height: number; scale: number } {
  const scale = Math.max(w / iw, h / ih) * Math.max(1, zoom)
  const width = w / scale, height = h / scale
  return { cropX: (iw - width) * clamp(x, 0, 1), cropY: (ih - height) * clamp(y, 0, 1), width, height, scale }
}

/** Moves the visible part when the picture is dragged by a distance on the page. */
export function dragCrop(iw: number, ih: number, w: number, h: number, from: { zoom?: number; x?: number; y?: number }, dx: number, dy: number): { x: number; y: number } {
  const c = coverCrop(iw, ih, w, h, from.zoom)
  const roomX = iw * c.scale - w, roomY = ih * c.scale - h
  const x = from.x ?? 0.5, y = from.y ?? 0.5
  return { x: roomX > 0.5 ? clamp(x - dx / roomX, 0, 1) : x, y: roomY > 0.5 ? clamp(y - dy / roomY, 0, 1) : y }
}
