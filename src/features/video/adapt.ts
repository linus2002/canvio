import type { VideoDoc, VideoOverlay } from '@/types'
import { clamp } from '@/utils'

/* Moves a video to another frame shape. Everything keeps its place, nothing grows over its neighbours, and words still fit. */

export interface Size { width: number; height: number }
const unitOf = (s: Size) => Math.min(s.width, s.height) / 1000
/** How wide a letter is on average, as a share of its size. A little generous, so words are not cut. */
const LETTER = 0.58

/** About how high a text becomes in a box of this many pixels. */
function textHeight(o: VideoOverlay, font: number, box: number): number {
  const wide = LETTER * (1 + (o.spacing ?? 0)) * font
  let lines = 0
  for (const line of (o.text ?? '').split('\n')) {
    let used = 0
    lines++
    for (const word of line.split(' ')) {
      const w = word.length * wide
      if (used && used + wide + w > box) { lines++; used = w } else used += (used ? wide : 0) + w
    }
  }
  return lines * font * (o.leading ?? 1.2)
}
const longest = (o: VideoOverlay) => Math.max(1, ...(o.text ?? '').split(/\s+/).map((w) => w.length))

/** Height as a share of the frame. */
const tallness = (o: VideoOverlay, s: Size): number => {
  const box = o.width * s.width
  if (o.kind === 'text') return textHeight(o, (o.fontSize ?? 60) * unitOf(s), box) / s.height
  const c = { left: 0, right: 0, top: 0, bottom: 0, ...o.crop }, cut = o.kind === 'shape' ? 1 : (1 - c.top - c.bottom) / Math.max(0.01, 1 - c.left - c.right)
  return (box * (o.ratio ?? (o.kind === 'shape' ? 1 : 0.6)) * cut) / s.height
}

export function adaptTo(doc: VideoDoc, from: Size, to: Size): VideoDoc {
  const shape = (s: Size) => s.width / s.height, turn = shape(from) / shape(to)
  if (Math.abs(turn - 1) < 0.005) return doc
  const size = new Map(doc.overlays.map((o) => [o.id, tallness(o, from)]))
  /** Nothing else is beside it while it is on screen. */
  const alone = (o: VideoOverlay) => !doc.overlays.some((x) => x.id !== o.id && x.start < o.end && o.start < x.end && Math.abs(x.y - o.y) < (size.get(x.id)! + size.get(o.id)!) / 2 && !(x.width >= 0.95))
  /** The smallest shape that this stands on, like the paper under a photo. They stay together. */
  const under = (o: VideoOverlay) => doc.overlays.filter((c) => c.id !== o.id && c.kind === 'shape' && c.width < 0.95 && c.start < o.end && o.start < c.end && Math.abs(c.x - o.x) < c.width / 2 && Math.abs(c.y - o.y) < size.get(c.id)! / 2
    && o.width <= c.width && size.get(o.id)! < size.get(c.id)! * 1.02 && c.width * size.get(c.id)! > o.width * size.get(o.id)! * 1.001).sort((a, b) => a.width * size.get(a.id)! - b.width * size.get(b.id)!)[0]
  const done = new Map<string, VideoOverlay>()
  const fitted = (o: VideoOverlay): VideoOverlay => { const known = done.get(o.id); if (known) return known; const made = place(o); done.set(o.id, made); return made }
  const place = (o: VideoOverlay): VideoOverlay => {
    const was = size.get(o.id)!, below = under(o)
    if (below) {
      const now = fitted(below), wide = now.width / below.width, k = (wide * to.width * unitOf(from)) / (from.width * unitOf(to))
      return { ...o, width: o.width * wide, x: now.x + (o.x - below.x) * wide, y: now.y + ((o.y - below.y) * tallness(now, to)) / size.get(below.id)!, ...(o.kind === 'text' ? { fontSize: Math.max(10, Math.round((o.fontSize ?? 60) * Math.min(1, k))) } : {}) }
    }
    // Bars and covers go on reaching from edge to edge.
    if (o.kind === 'shape' && !o.slot && (o.width >= 0.95 || was >= 0.95)) return { ...o, ratio: (o.ratio ?? 1) * turn }
    if (o.kind !== 'text' && o.width >= 0.98 && was >= 0.98) return { ...o, width: o.width * Math.max(1, turn / was) }
    // A narrower frame leaves room at the sides of something that stands alone, so it may stay as large as it was.
    let width = o.width
    if (turn > 1 && o.width < 0.9 && alone(o)) width = clamp((o.width * from.width * unitOf(to)) / (unitOf(from) * to.width), o.width, 0.9)
    const next: VideoOverlay = { ...o, width }
    if (o.kind === 'text') {
      const font = o.fontSize ?? 60, box = width * to.width, unit = unitOf(to)
      let k = Math.min(1, box / (longest(o) * LETTER * font * unit))
      // Text may take up a little more of the height than before, but not run into the line under it.
      if (!o.roll) while (k > 0.45 && textHeight(o, font * k * unit, box) / to.height > was * 1.08) k -= 0.04
      if (k < 1) next.fontSize = Math.max(10, Math.round(font * k))
    } else {
      const now = tallness(next, to)
      if (now > was) next.width = width * (was / now)
    }
    // What was inside the frame stays inside it.
    const inside = (at: number, half: number) => at - half > -0.01 && at + half < 1.01, half = next.width / 2, high = tallness(next, to) / 2, edge = o.kind === 'text' && o.width < 0.9 ? 0.05 : 0.02
    if (inside(o.x, o.width / 2)) next.x = half >= 0.48 ? 0.5 : half + edge >= 0.5 ? 0.5 : clamp(o.x, half + edge, 1 - edge - half)
    if (!o.roll && inside(o.y, was / 2)) next.y = high >= 0.49 ? 0.5 : clamp(o.y, high + 0.01, 0.99 - high)
    return next
  }
  return { ...doc, overlays: doc.overlays.map(fitted) }
}
