import { shapePath } from '@/editor/elements/shapes'
import { drawTransition, exitPose, loopPose, poseAt, type Pose } from '@/features/animation/engine'
import type { VideoDoc, VideoFrame, VideoOverlay } from '@/types'
import { clamp } from '@/utils'
import { clipsAt, fadeAt, overlaySource, sourceTime, type PlacedClip } from './timeline'
import { stack } from './rows'
import { blurred, graded, isGraded } from './grade'

/* Everything here also runs in the export worker, so nothing may touch the page. */

export interface Picture { source: CanvasImageSource; width: number; height: number }
/** Gives the picture of a video item at a source time, or null when it is not ready. */
export type FrameSource = (id: string, time: number) => Picture | null
/** Photos and artwork, by `stillKey`. */
export type Stills = Map<string, Picture>
export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Surface = HTMLCanvasElement | OffscreenCanvas

export const stillKey = (x: { assetId?: string; art?: string; color?: string }): string => (x.art ? `art:${x.art}:${x.color ?? ''}` : x.assetId ?? '')

export function surface(w: number, h: number): Surface {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export const context = (c: Surface, o?: CanvasRenderingContext2DSettings): Context => {
  const ctx = c.getContext('2d', o) as Context | null
  if (!ctx) throw new Error('This browser could not open a canvas of this size')
  return ctx
}

/** Text sizes are in thousandths of the shorter frame edge, so they keep their look at any resolution. */
const unitOf = (w: number, h: number) => Math.min(w, h) / 1000
const LINE = 1.25
/** The second line of a lower third is the role under a name, and is set smaller. */
const SMALL = 0.62

const font = (o: VideoOverlay, size: number) => `${o.italic ? 'italic ' : ''}${o.fontWeight ?? 700} ${size}px "${o.fontFamily ?? 'Poppins'}", sans-serif`

interface TextLine { text: string; width: number; size: number; font: string; y: number }

function layText(ctx: Context, o: VideoOverlay, max: number, unit: number): { lines: TextLine[]; height: number } {
  const lines: TextLine[] = []
  let y = 0
  ctx.save()
  ;(o.text ?? '').split('\n').forEach((para, i) => {
    const size = (o.fontSize ?? 60) * unit * (o.role === 'lower-third' && i ? SMALL : 1)
    ctx.font = font(o, size)
    const put = (text: string) => { lines.push({ text, width: ctx.measureText(text).width, size, font: ctx.font, y: y + (size * LINE) / 2 }); y += size * LINE }
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && ctx.measureText(next).width > max) { put(line); line = word } else line = next
    }
    put(line)
  })
  ctx.restore()
  return { lines, height: y }
}

export interface Box { x: number; y: number; w: number; h: number }

const cropped = (p: { width: number; height: number }, c: VideoOverlay['crop']) => {
  const { left = 0, top = 0, right = 0, bottom = 0 } = c ?? {}
  return { x: p.width * left, y: p.height * top, w: Math.max(1, p.width * (1 - left - right)), h: Math.max(1, p.height * (1 - top - bottom)) }
}

/** Where an overlay sits before rotation and movement. */
export function overlayBox(ctx: Context, o: VideoOverlay, w: number, h: number, picture: Picture | null | undefined): Box {
  const bw = o.width * w
  let bh: number
  if (o.kind === 'text') bh = layText(ctx, o, bw, unitOf(w, h)).height
  else if (o.kind === 'shape') bh = bw * (o.ratio ?? 1)
  else { const c = cropped(picture ?? { width: 1000, height: 1000 * (o.ratio ?? 0.6) }, o.crop); bh = (bw * c.h) / c.w }
  return { x: o.x * w - bw / 2, y: o.y * h - bh / 2, w: bw, h: bh }
}

/** Entrances and exits are short, and never overlap on a brief item. */
const moveTime = (o: VideoOverlay) => Math.min(0.6, (o.end - o.start) / 2)
const typeTime = (o: VideoOverlay) => Math.min((o.text ?? '').length * 0.06, (o.end - o.start) * 0.7)

function poseOf(o: VideoOverlay, t: number): Pose {
  const local = t - o.start, len = o.end - o.start, d = moveTime(o)
  const parts = [
    ...(o.effect === 'typewriter' ? [] : [poseAt(o.effect, 0, d, local)]),
    ...(o.exit ? [exitPose({ effect: o.exit, delay: len - d, duration: d }, local)] : []),
    ...(o.loop ? [loopPose({ effect: o.loop, delay: 0, period: 2 }, local)] : []),
  ]
  return parts.reduce((a, p) => ({ dx: a.dx + p.dx, dy: a.dy + p.dy, scale: a.scale * p.scale, angle: a.angle + p.angle, opacity: a.opacity * p.opacity }), { dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1 })
}

function drawText(ctx: Context, o: VideoOverlay, b: Box, unit: number, local: number): void {
  const { lines, height } = layText(ctx, o, b.w, unit)
  const size = (o.fontSize ?? 60) * unit, align = o.align ?? 'center'
  const left = (l: TextLine) => (align === 'left' ? -b.w / 2 : align === 'right' ? b.w / 2 - l.width : -l.width / 2)
  if (o.background) {
    const x0 = Math.min(...lines.map(left)) - size * 0.4, x1 = Math.max(...lines.map((l) => left(l) + l.width)) + size * 0.4
    ctx.fillStyle = o.background
    ctx.beginPath()
    ctx.roundRect(x0, -height / 2 - size * 0.15, x1 - x0, height + size * 0.3, size * 0.22)
    ctx.fill()
  }
  ctx.fillStyle = o.color ?? '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  // Typing reveals letters where they will end up, so lines do not move about.
  let show = Infinity
  if (o.effect === 'typewriter') { const d = typeTime(o); show = d > 0 ? Math.floor((lines.reduce((n, l) => n + l.text.length, 0) * local) / d + 1e-6) : Infinity }
  for (const l of lines) {
    if (show <= 0) break
    ctx.font = l.font
    ctx.fillText(l.text.slice(0, show), left(l), -height / 2 + l.y)
    show -= l.text.length
  }
}

/** A picture around the middle, with its corners, border and shadow. `unit` keeps them the same at any resolution. */
function drawFramed(ctx: Context, pic: Picture, c: Box, w: number, h: number, f: VideoFrame, unit: number, cut = false): void {
  const x = -w / 2, y = -h / 2, r = clamp(f.round ?? 0, 0, 0.5) * Math.min(w, h)
  const outline = (grow = 0) => { ctx.beginPath(); ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, r ? r + grow : 0) }
  const edge = f.edge?.width ? f.edge.width * unit : 0
  const cast = () => { ctx.shadowColor = `rgba(0, 0, 0, ${clamp(f.shade ?? 0, 0, 1)})`; ctx.shadowBlur = 40 * unit; ctx.shadowOffsetY = 12 * unit }
  // What is left of a green screen casts its own shadow. A frame around it would show through.
  if (cut) { ctx.save(); if (f.shade) cast(); ctx.drawImage(pic.source, c.x, c.y, c.w, c.h, x, y, w, h); ctx.restore(); return }
  if (f.shade) {
    ctx.save()
    cast()
    ctx.fillStyle = f.edge?.width ? f.edge.color : '#000000'
    outline(edge)
    ctx.fill()
    ctx.restore()
  }
  if (edge) { ctx.fillStyle = f.edge!.color; outline(edge); ctx.fill() }
  if (!r) { ctx.drawImage(pic.source, c.x, c.y, c.w, c.h, x, y, w, h); return }
  ctx.save()
  outline()
  ctx.clip()
  ctx.drawImage(pic.source, c.x, c.y, c.w, c.h, x, y, w, h)
  ctx.restore()
}

function drawOverlay(ctx: Context, o: VideoOverlay, t: number, w: number, h: number, pic: Picture | null | undefined): void {
  const b = overlayBox(ctx, o, w, h, pic), pose = poseOf(o, t)
  ctx.save()
  ctx.globalAlpha = clamp(o.opacity * pose.opacity * fadeAt(o, t - o.start, o.end - o.start), 0, 1)
  ctx.translate(b.x + b.w / 2 + pose.dx * h, b.y + b.h / 2 + pose.dy * h)
  ctx.rotate(((pose.angle + (o.angle ?? 0)) * Math.PI) / 180)
  ctx.scale(pose.scale * (o.flipX ? -1 : 1), pose.scale)
  if (o.kind === 'text') drawText(ctx, o, b, unitOf(w, h), t - o.start)
  else if (o.kind === 'shape') {
    ctx.translate(-b.w / 2, -b.h / 2)
    ctx.scale(b.w / 100, b.h / 100)
    ctx.fillStyle = o.color ?? '#7100d6'
    ctx.fill(new Path2D(shapePath(o.shape ?? 'square')))
  } else if (pic) {
    const from = cropped(pic, o.crop), k = b.w / from.w, now = isGraded(o) ? graded(pic, o, Math.min(pic.width, pic.width * k), Math.min(pic.height, pic.height * k), t, { x: from.x / pic.width, y: from.y / pic.height, w: from.w / pic.width, h: from.h / pic.height }) : pic
    drawFramed(ctx, now, cropped(now, o.crop), b.w, b.h, o, unitOf(w, h), !!o.key)
  }
  ctx.restore()
}

/** Draws any moment of a video. The preview and the export both use it, so they always match. */
export class Compositor {
  private a = surface(1, 1)
  private b = surface(1, 1)

  private clip(target: Surface, w: number, h: number, p: PlacedClip, t: number, bg: string, frames: FrameSource, stills: Stills): Surface {
    if (target.width !== w || target.height !== h) { target.width = w; target.height = h }
    const ctx = context(target), c = p.clip
    ctx.save()
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = fadeAt(c, t - p.start, p.end - p.start)
    if (c.kind === 'color') { ctx.fillStyle = c.color ?? bg; ctx.fillRect(0, 0, w, h) }
    const pic = c.kind === 'video' ? frames(c.id, sourceTime(p, t)) : c.kind === 'image' ? stills.get(stillKey(c)) : null
    if (pic?.width) {
      const from = cropped(pic, c.crop)
      const k = (c.fit === 'cover' ? Math.max : Math.min)(w / from.w, h / from.h) * (c.zoom ?? 1)
      if (c.behind?.kind === 'color') { ctx.fillStyle = c.behind.color; ctx.fillRect(0, 0, w, h) }
      if (c.behind?.kind === 'blur') {
        // A little larger than the frame, so the blur has no pale edge.
        const s = Math.max(w / from.w, h / from.h) * 1.08, soft = blurred(pic, 0.05, Math.min(480, pic.width), (Math.min(480, pic.width) * pic.height) / pic.width), part = cropped(soft, c.crop)
        ctx.drawImage(soft.source, part.x, part.y, part.w, part.h, (w - from.w * s) / 2, (h - from.h * s) / 2, from.w * s, from.h * s)
      }
      const sw = Math.min(from.w, w / k), sh = Math.min(from.h, h / k)
      const now = isGraded(c) ? graded(pic, c, Math.min(pic.width, pic.width * k), Math.min(pic.height, pic.height * k), t, { x: (from.x + (from.w - sw) / 2) / pic.width, y: (from.y + (from.h - sh) / 2) / pic.height, w: sw / pic.width, h: sh / pic.height }) : pic
      ctx.translate(w / 2 + (c.offsetX ?? 0) * w, h / 2 + (c.offsetY ?? 0) * h)
      ctx.rotate(((c.angle ?? 0) * Math.PI) / 180)
      if (c.flipX) ctx.scale(-1, 1)
      drawFramed(ctx, now, cropped(now, c.crop), from.w * k, from.h * k, c, unitOf(w, h), !!c.key)
    }
    ctx.restore()
    return target
  }

  draw(ctx: Context, w: number, h: number, doc: VideoDoc, placed: PlacedClip[], t: number, frames: FrameSource, stills: Stills): void {
    const on = clipsAt(placed, t)
    ctx.fillStyle = doc.background
    ctx.fillRect(0, 0, w, h)
    if (on.length > 1) {
      const next = on[on.length - 1], p = clamp((t - next.start) / next.overlap, 0, 1), { kind, from } = next.clip.transition
      const a = this.clip(this.a, w, h, on[on.length - 2], t, doc.background, frames, stills), b = this.clip(this.b, w, h, next, t, doc.background, frames, stills)
      if (kind === 'blur') {
        // Out of focus, over to the next clip, and back into focus.
        const soft = (s: Surface) => blurred({ source: s, width: w, height: h }, 0.05 * Math.sin(p * Math.PI), w, h).source, mix = clamp((p - 0.3) / 0.4, 0, 1)
        ctx.drawImage(soft(mix < 1 ? a : b), 0, 0, w, h)
        if (mix > 0 && mix < 1) { ctx.globalAlpha = mix; ctx.drawImage(soft(b), 0, 0, w, h); ctx.globalAlpha = 1 }
      } else drawTransition(ctx, w, h, a, b, kind, p, from)
    } else if (on.length) ctx.drawImage(this.clip(this.a, w, h, on[0], t, doc.background, frames, stills), 0, 0)
    for (const o of stack(doc)) if (t >= o.start && t < o.end) drawOverlay(ctx, o, t, w, h, o.kind === 'video' ? frames(o.id, overlaySource(o, t)) : o.kind === 'image' ? stills.get(stillKey(o)) : null)
  }
}
