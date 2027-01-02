import { shapePath } from '@/editor/elements/shapes'
import { drawTransition, exitPose, loopPose, poseAt, type Pose } from '@/features/animation/engine'
import type { VideoDoc, VideoFrame, VideoMask, VideoOverlay, VideoSlot } from '@/types'
import { clamp } from '@/utils'
import { cutMask } from './mask'
import { clipNow, overlayNow } from './moves'
import { clipClock, clipsAt, fadeAt, overlayClock, overlaySource, sourceTime, type PlacedClip } from './timeline'
import { pictureNow } from './moving'
import { stack } from './rows'
import { blurred, graded, isGraded } from './grade'

/* Everything here also runs in the export worker, so nothing may touch the page. */

export interface Picture { source: CanvasImageSource; width: number; height: number; /** Only in files that move: every picture, and when it makes way for the next. */ frames?: { source: ImageBitmap; until: number }[] }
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
export const LINE = 1.25
/** The second line of a lower third is the role under a name, and is set smaller. */
const SMALL = 0.62

const font = (o: VideoOverlay, size: number) => `${o.italic ? 'italic ' : ''}${o.fontWeight ?? 700} ${size}px "${o.fontFamily ?? 'Poppins'}", sans-serif`

interface TextLine { text: string; width: number; size: number; font: string; y: number; gap: number }

/** Older browsers cannot space letters by themselves. */
const SPACES = typeof CanvasRenderingContext2D !== 'undefined' ? 'letterSpacing' in CanvasRenderingContext2D.prototype : typeof OffscreenCanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in OffscreenCanvasRenderingContext2D.prototype
const spaced = (ctx: Context, gap: number) => { if (SPACES) ctx.letterSpacing = `${gap}px` }
/** How wide text is, without the empty room after its last letter. */
const wide = (ctx: Context, text: string, gap: number) => Math.max(0, ctx.measureText(text).width + (SPACES ? 0 : gap * [...text].length) - (text ? gap : 0))
function write(ctx: Context, how: 'fillText' | 'strokeText', text: string, x: number, y: number, gap: number): void {
  if (SPACES || !gap) { ctx[how](text, x, y); return }
  for (const c of text) { ctx[how](c, x, y); x += ctx.measureText(c).width + gap }
}

function layText(ctx: Context, o: VideoOverlay, max: number, unit: number): { lines: TextLine[]; height: number } {
  const lines: TextLine[] = []
  let y = 0
  ctx.save()
  ;(o.text ?? '').split('\n').forEach((para, i) => {
    const size = (o.fontSize ?? 60) * unit * (o.role === 'lower-third' && i ? SMALL : 1), gap = (o.spacing ?? 0) * size, tall = size * (o.leading ?? LINE)
    ctx.font = font(o, size)
    spaced(ctx, gap)
    const put = (text: string) => { lines.push({ text, width: wide(ctx, text, gap), size, font: ctx.font, y: y + tall / 2, gap }); y += tall }
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && wide(ctx, next, gap) > max) { put(line); line = word } else line = next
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

/** Where an overlay sits before rotation and movement. Rolling text is somewhere else at every moment `t`. */
export function overlayBox(ctx: Context, o: VideoOverlay, w: number, h: number, picture: Picture | null | undefined, t = o.start): Box {
  const bw = o.width * w
  let bh: number
  if (o.kind === 'text') bh = layText(ctx, o, bw, unitOf(w, h)).height
  else if (o.kind === 'shape') bh = bw * (o.ratio ?? 1)
  else { const c = cropped(picture ?? { width: 1000, height: 1000 * (o.ratio ?? 0.6) }, o.crop); bh = (bw * c.h) / c.w }
  return { x: o.x * w - bw / 2, y: o.kind === 'text' && o.roll ? h - ((h + bh) * (t - o.start)) / (o.end - o.start) : o.y * h - bh / 2, w: bw, h: bh }
}

/** Entrances and exits are short, and never overlap on a brief item. */
const moveTime = (o: VideoOverlay) => Math.min(0.6, (o.end - o.start) / 2)
const typeTime = (o: VideoOverlay) => Math.min((o.text ?? '').length * 0.06, (o.end - o.start) * 0.7)
/** Words come up one after the other, each in a third of a second. */
const WORD = 0.35
const wordGap = (o: VideoOverlay, count: number) => Math.min(0.16, Math.max(0, (o.end - o.start) * 0.7 - WORD) / Math.max(1, count - 1))

function poseOf(o: VideoOverlay, t: number): Pose {
  const local = t - o.start, len = o.end - o.start, d = moveTime(o)
  const parts = [
    ...(o.effect === 'typewriter' || o.effect === 'words' ? [] : [poseAt(o.effect, 0, d, local)]),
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
    ctx.save()
    if (o.shade) cast(ctx, o.shade, unit)
    ctx.fillStyle = o.background
    ctx.beginPath()
    ctx.roundRect(x0, -height / 2 - size * 0.15, x1 - x0, height + size * 0.3, size * 0.22)
    if (o.tail) {
      const base = height / 2 + size * 0.14, at = o.tail === 'left' ? x0 + size * 0.75 : o.tail === 'right' ? x1 - size * 0.75 : (x0 + x1) / 2, lean = o.tail === 'left' ? -0.3 : o.tail === 'right' ? 0.3 : 0
      // Drawn the same way round as the box, so the two become one shape.
      ctx.moveTo(at - size * 0.32, base); ctx.lineTo(at + size * 0.32, base); ctx.lineTo(at + lean * size, base + size * 0.62); ctx.closePath()
    }
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = o.color ?? '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  // Typing reveals letters where they will end up, so lines do not move about.
  let show = Infinity
  if (o.effect === 'typewriter') { const d = typeTime(o); show = d > 0 ? Math.floor((lines.reduce((n, l) => n + l.text.length, 0) * local) / d + 1e-6) : Infinity }
  const put = (l: TextLine, text: string, x: number, y: number) => {
    ctx.save()
    if (o.shade && !o.background) cast(ctx, o.shade, unit)
    if (o.outline?.width) {
      // Half of the line lies under the letters, so it is drawn twice as wide.
      ctx.strokeStyle = o.outline.color
      ctx.lineWidth = o.outline.width * l.size * 2
      ctx.lineJoin = 'round'
      write(ctx, 'strokeText', text, x, y, l.gap)
      ctx.shadowColor = 'transparent'
    }
    write(ctx, 'fillText', text, x, y, l.gap)
    ctx.restore()
  }
  const words = o.effect === 'words' ? lines.reduce((n, l) => n + l.text.split(' ').length, 0) : 0, step = wordGap(o, words)
  let n = 0
  for (const l of lines) {
    if (show <= 0) break
    ctx.font = l.font
    spaced(ctx, l.gap)
    const x = left(l), y = -height / 2 + l.y
    if (!words) { put(l, l.text.slice(0, show), x, y); show -= l.text.length; continue }
    let before = ''
    for (const word of l.text.split(' ')) {
      const p = clamp((local - n++ * step) / WORD, 0, 1), ease = 1 - (1 - p) ** 3, alpha = ctx.globalAlpha
      if (p > 0 && word) { ctx.globalAlpha = alpha * ease; put(l, word, x + (before ? wide(ctx, before, l.gap) + l.gap : 0), y + (1 - ease) * l.size * 0.5); ctx.globalAlpha = alpha }
      before += `${word} `
    }
  }
  spaced(ctx, 0)
}

/** The same soft shadow for everything that can have one. */
const cast = (ctx: Context, strength: number, unit: number) => { ctx.shadowColor = `rgba(0, 0, 0, ${clamp(strength, 0, 1)})`; ctx.shadowBlur = 40 * unit; ctx.shadowOffsetY = 12 * unit }

/** Where a picture is cut out before it is put in its place. One is enough, because they are drawn one after the other. */
let bench: Surface | null = null, stencil: Surface | null = null
/** More than this is never seen, even when a clip is zoomed in a lot. */
const BENCH = 4096
function masked(pic: Picture, c: Box, w: number, h: number, m: VideoMask): { pic: Picture; c: Box } {
  const k = Math.min(1, BENCH / Math.max(w, h)), bw = Math.max(1, Math.round(w * k)), bh = Math.max(1, Math.round(h * k))
  bench ??= surface(bw, bh)
  // Setting the size also wipes it.
  bench.width = bw; bench.height = bh
  const ctx = context(bench)
  ctx.drawImage(pic.source, c.x, c.y, c.w, c.h, 0, 0, bw, bh)
  stencil ??= surface(1, 1)
  if (m.soft) { stencil.width = bw; stencil.height = bh }
  cutMask(ctx, context(stencil), m, bw, bh)
  return { pic: { source: bench, width: bw, height: bh }, c: { x: 0, y: 0, w: bw, h: bh } }
}

/** A picture around the middle, with its corners, border and shadow. `unit` keeps them the same at any resolution. */
function drawFramed(ctx: Context, pic: Picture, c: Box, w: number, h: number, f: VideoFrame & { mask?: VideoMask }, unit: number, cut = false): void {
  if (f.mask) { ({ pic, c } = masked(pic, c, w, h, f.mask)); cut = true }
  const x = -w / 2, y = -h / 2, r = clamp(f.round ?? 0, 0, 0.5) * Math.min(w, h)
  const outline = (grow = 0) => { ctx.beginPath(); ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, r ? r + grow : 0) }
  const edge = f.edge?.width ? f.edge.width * unit : 0
  // What is left of a green screen casts its own shadow. A frame around it would show through.
  if (cut) { ctx.save(); if (f.shade) cast(ctx, f.shade, unit); ctx.drawImage(pic.source, c.x, c.y, c.w, c.h, x, y, w, h); ctx.restore(); return }
  if (f.shade) {
    ctx.save()
    cast(ctx, f.shade, unit)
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

function drawOverlay(ctx: Context, item: VideoOverlay, t: number, w: number, h: number, pic: Picture | null | undefined, hints: boolean): void {
  const o = overlayNow(item, overlayClock(item, t)), b = overlayBox(ctx, o, w, h, pic, t), pose = poseOf(o, t)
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
    if (o.slot && hints) { ctx.scale(100 / b.w, 100 / b.h); invite(ctx, { x: 0, y: 0, w: b.w, h: b.h }, o.slot, o.color ?? '#7100d6', w, h, false) }
  } else if (pic) {
    const from = cropped(pic, o.crop), k = b.w / from.w, now = isGraded(o) ? graded(pic, o, Math.min(pic.width, pic.width * k), Math.min(pic.height, pic.height * k), t, { x: from.x / pic.width, y: from.y / pic.height, w: from.w / pic.width, h: from.h / pic.height }) : pic
    drawFramed(ctx, now, cropped(now, o.crop), b.w, b.h, o, unitOf(w, h), !!o.key)
  }
  ctx.restore()
}

/** Invites to fill an empty place. Only the editor and template cards show it, a finished video never does. */
function invite(ctx: Context, b: Box, slot: VideoSlot, color: string, w: number, h: number, whole: boolean): void {
  const unit = unitOf(w, h), r = Math.min(46 * unit, b.w * 0.16, b.h * 0.16), size = Math.min(40 * unit, b.w * 0.08), x = b.x + b.w / 2, y = b.y + b.h * (slot.y ?? 0.5) - (b.h > r * 5 ? size * 0.9 : 0)
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), ink = red * 0.3 + green * 0.59 + blue * 0.11 > 140 ? '#1b1226' : '#ffffff'
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = ink
  if (whole) { const m = 26 * unit; ctx.globalAlpha = 0.45; ctx.lineWidth = 3 * unit; ctx.setLineDash([14 * unit, 12 * unit]); ctx.beginPath(); ctx.roundRect(b.x + m, b.y + m, b.w - m * 2, b.h - m * 2, 24 * unit); ctx.stroke(); ctx.setLineDash([]) }
  ctx.globalAlpha = 0.14; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 0.9; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(x - r * 0.42, y); ctx.lineTo(x + r * 0.42, y); ctx.moveTo(x, y - r * 0.42); ctx.lineTo(x, y + r * 0.42); ctx.stroke()
  if (b.h > r * 5) { ctx.font = `600 ${size}px Poppins, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(slot.hint, x, y + r + size * 0.6, b.w * 0.86) }
  ctx.restore()
}

const still = (stills: Stills, x: { assetId?: string; art?: string; color?: string }, t: number) => { const p = stills.get(stillKey(x)); return p && pictureNow(p, t) }

/** Draws any moment of a video. The preview and the export both use it, so they always match. */
export class Compositor {
  private a = surface(1, 1)
  private b = surface(1, 1)
  constructor(/** Also show what belongs in empty places. */ private hints = false) {}

  private clip(target: Surface, w: number, h: number, p: PlacedClip, t: number, bg: string, frames: FrameSource, stills: Stills): Surface {
    if (target.width !== w || target.height !== h) { target.width = w; target.height = h }
    const ctx = context(target), c = clipNow(p.clip, clipClock(p, t))
    ctx.save()
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = fadeAt(c, t - p.start, p.end - p.start)
    if (c.kind === 'color') { ctx.fillStyle = c.color ?? bg; ctx.fillRect(0, 0, w, h); if (c.slot && this.hints) invite(ctx, { x: 0, y: 0, w, h }, c.slot, c.color ?? bg, w, h, true) }
    const pic = c.kind === 'video' ? frames(c.id, sourceTime(p, t)) : c.kind === 'image' ? still(stills, c, t - p.start) : null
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
      ctx.globalAlpha *= c.opacity ?? 1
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
    for (const o of stack(doc)) if (t >= o.start && t < o.end) drawOverlay(ctx, o, t, w, h, o.kind === 'video' ? frames(o.id, overlaySource(o, t)) : o.kind === 'image' ? still(stills, o, t - o.start) : null, this.hints)
  }
}
