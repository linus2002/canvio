import { shapePath } from '@/editor/elements/shapes'
import type { VideoMask } from '@/types'
import type { Context } from './compositor'

/* Shows only part of a picture, in the form of a shape. Also runs in the export worker. */

export const MASKS = [{ value: 'circle', label: 'Circle' }, { value: 'square', label: 'Rectangle' }, { value: 'heart', label: 'Heart' }, { value: 'star', label: 'Star' }, { value: 'triangle', label: 'Triangle' }, { value: 'hexagon', label: 'Hexagon' }]
export const MASK_START: VideoMask = { shape: 'circle', x: 0.5, y: 0.5, size: 0.9, tall: 1 }

/** Takes away what lies outside the shape, or inside it. The picture fills the canvas from corner to corner. `spare` is a second canvas of the same size, empty. */
export function cutMask(target: Context, spare: Context, m: VideoMask, w: number, h: number): void {
  const short = Math.min(w, h), mw = m.size * short, mh = mw * m.tall, soft = (m.soft ?? 0) * short * 0.5, far = soft ? w + h + mw + mh : 0
  // A browser draws a shape and its shadow one after the other, so a soft shape is finished elsewhere first. Cutting with each in turn would leave nothing.
  const ctx = soft ? spare : target, how = m.inside ? 'destination-out' : 'destination-in'
  ctx.save()
  if (!soft) ctx.globalCompositeOperation = how
  if (soft) {
    // Only the shadow of the shape is used. It is the one blur every browser can draw.
    ctx.shadowColor = '#000000'
    ctx.shadowBlur = soft
    ctx.shadowOffsetX = far
  }
  ctx.translate(m.x * w - far, m.y * h)
  ctx.rotate(((m.angle ?? 0) * Math.PI) / 180)
  ctx.scale(mw / 100, mh / 100)
  ctx.translate(-50, -50)
  ctx.fillStyle = '#000000'
  ctx.fill(new Path2D(shapePath(m.shape)))
  ctx.restore()
  if (!soft) return
  target.save()
  target.globalCompositeOperation = how
  target.drawImage(spare.canvas, 0, 0)
  target.restore()
}
