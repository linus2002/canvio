import type { VideoClip, VideoOverlay, VideoStop } from '@/types'
import { clamp } from '@/utils'

/* Movement from place to place. A film keeps its places by moments of its file, so they stay right when it is cut, trimmed or played
   at another speed. Anything else counts from its own start. */

type Mover = Pick<VideoClip, 'stops' | 'offsetX' | 'offsetY' | 'angle'> | Pick<VideoOverlay, 'stops' | 'x' | 'y' | 'angle'>
export type Place = Omit<VideoStop, 'at' | 'ease'>
/** Two places closer together than this are the same one. */
export const NEAR = 0.04

const smooth = (p: number) => p * p * (3 - 2 * p)
/** Where something is without any movement. */
export const restOf = (x: Mover): Place => 'x' in x ? { x: x.x, y: x.y, size: 1, angle: x.angle ?? 0, opacity: 1 } : { x: (x as VideoClip).offsetX ?? 0, y: (x as VideoClip).offsetY ?? 0, size: 1, angle: x.angle ?? 0, opacity: 1 }

export function placeAt(x: Mover, at: number): Place {
  const s = x.stops
  if (!s?.length) return restOf(x)
  const i = s.findIndex((p) => p.at > at)
  if (i === 0) return s[0]
  if (i < 0) return s.at(-1)!
  const a = s[i - 1], b = s[i], p = (at - a.at) / (b.at - a.at), k = b.ease === 'jump' ? 0 : b.ease === 'even' ? p : smooth(p), mix = (u: number, v: number) => u + (v - u) * k
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), size: mix(a.size, b.size), angle: mix(a.angle, b.angle), opacity: mix(a.opacity, b.opacity) }
}

/** The item as it is at one moment, for drawing it and for its handles. */
export function overlayNow(o: VideoOverlay, at: number): VideoOverlay {
  if (!o.stops?.length) return o
  const p = placeAt(o, at)
  return { ...o, x: p.x, y: p.y, angle: p.angle, opacity: o.opacity * p.opacity, width: o.width * p.size, ...(o.kind === 'text' ? { fontSize: (o.fontSize ?? 60) * p.size } : {}) }
}
export function clipNow(c: VideoClip, at: number): VideoClip & { opacity?: number } {
  if (!c.stops?.length) return c
  const p = placeAt(c, at)
  return { ...c, offsetX: p.x, offsetY: p.y, angle: p.angle, zoom: (c.zoom ?? 1) * p.size, opacity: p.opacity }
}

/** Puts a place on the way, or changes the one that is already at that moment. */
export function putStop(x: Mover, at: number, p: Partial<Place & Pick<VideoStop, 'ease'>>): VideoStop[] {
  const list = x.stops ?? [], had = list.find((s) => Math.abs(s.at - at) < NEAR), next: VideoStop = { ...placeAt(x, at), ...had, ...p, at: had?.at ?? at }
  return [...list.filter((s) => s !== had), { ...next, size: clamp(next.size, 0.05, 20), opacity: clamp(next.opacity, 0, 1) }].sort((a, b) => a.at - b.at)
}
/** The same movement, when what its moments count from has changed. */
export const rebase = <T extends { at: number }>(stops: T[] | undefined, from: number, pace = 1): T[] | undefined => stops?.map((s) => ({ ...s, at: (s.at - from) * pace }))

/** Ready-made camera moves over the whole of an item. */
export const MOVES: { id: string; label: string; from: Partial<Place>; to: Partial<Place> }[] = [
  { id: 'in', label: 'Slowly closer', from: { size: 1 }, to: { size: 1.2 } },
  { id: 'out', label: 'Slowly away', from: { size: 1.2 }, to: { size: 1 } },
  { id: 'left', label: 'Glide left', from: { x: 0.06, size: 1.15 }, to: { x: -0.06, size: 1.15 } },
  { id: 'right', label: 'Glide right', from: { x: -0.06, size: 1.15 }, to: { x: 0.06, size: 1.15 } },
  { id: 'up', label: 'Glide up', from: { y: 0.06, size: 1.15 }, to: { y: -0.06, size: 1.15 } },
  { id: 'spin', label: 'Turn once', from: { angle: 0 }, to: { angle: 360 } },
]
/** `from` and `to` are the moments between which it moves. Where the item already is counts as its middle. */
export function moveFor(x: Mover, id: string, from: number, to: number): VideoStop[] {
  const m = MOVES.find((v) => v.id === id)!, rest = restOf(x), at = (p: Partial<Place>): Place => ({ ...rest, x: rest.x + (p.x ?? 0), y: rest.y + (p.y ?? 0), angle: rest.angle + (p.angle ?? 0), size: p.size ?? 1 })
  return [{ ...at(m.from), at: from }, { ...at(m.to), at: to, ease: 'even' }]
}
