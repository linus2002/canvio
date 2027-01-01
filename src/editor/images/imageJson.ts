import type { Asset, SerializedObject } from '@/types'
import { uid } from '@/utils'

type Picture = Pick<Asset, 'id' | 'name' | 'width' | 'height'>
interface Rect { x: number; y: number; w: number; h: number }

/** A photo as a stored object, without opening the canvas. `cover` fills the box and crops, `contain` fits inside it. */
export function imageJson(a: Picture, r: Rect, fit: 'cover' | 'contain' = 'cover', extra: Record<string, unknown> = {}): SerializedObject {
  const iw = a.width ?? 1000, ih = a.height ?? 1000
  const s = fit === 'cover' ? Math.max(r.w / iw, r.h / ih) : Math.min(r.w / iw, r.h / ih)
  const w = fit === 'cover' ? r.w / s : iw, h = fit === 'cover' ? r.h / s : ih
  return {
    type: 'Image', kind: 'image', id: uid(), assetId: a.id, src: `asset:${a.id}`, name: a.name.replace(/\.[^.]+$/, ''), originX: 'left', originY: 'top', strokeWidth: 0,
    cropX: (iw - w) / 2, cropY: (ih - h) / 2, width: w, height: h, scaleX: s, scaleY: s, left: r.x + (r.w - w * s) / 2, top: r.y + (r.h - h * s) / 2, ...extra,
  }
}
