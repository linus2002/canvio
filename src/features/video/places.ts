import type { Asset, VideoClip, VideoDoc, VideoOverlay } from '@/types'
import { uid } from '@/utils'
import { clipFrom, isPicture } from './make'
import { MIN_LENGTH, clipLength, placeClips } from './timeline'

/* Places in a template that wait for your own video or picture. */

export interface Waiting { id: string; type: 'clip' | 'overlay'; hint: string; start: number; end: number }
/** Empty places in the order they are seen. */
export function placesIn(doc: VideoDoc): Waiting[] {
  return [
    ...placeClips(doc.clips).flatMap((p): Waiting[] => (p.clip.slot ? [{ id: p.clip.id, type: 'clip', hint: p.clip.slot.hint, start: p.start + p.overlap, end: p.end }] : [])),
    ...doc.overlays.flatMap((o): (Waiting & { x: number })[] => (o.slot ? [{ id: o.id, type: 'overlay', hint: o.slot.hint, start: o.start, end: o.end, x: o.x }] : [])).sort((a, b) => a.start - b.start || a.x - b.x),
  ].sort((a, b) => a.start - b.start)
}
export const canFill = (a: Asset): boolean => a.type === 'video' || isPicture(a)

/** A film that is shorter than its place plays again until the place is over. */
function turns(had: number, film: boolean, long: number): number[] {
  if (!film || long >= had - 0.05) return [had]
  const one = Math.max(MIN_LENGTH, long), out: number[] = []
  for (let left = had; left > 0.01; left -= one) {
    const part = Math.min(one, left)
    if (part < MIN_LENGTH && out.length) break
    out.push(part)
  }
  return out
}

/** The corners a shape had, as the corners of a picture. */
const CORNERS: Record<string, number> = { rounded: 0.1, circle: 0.5, pill: 0.5 }

/** Puts a file in a place. The place keeps its time, size, join and movement. */
export function fillPlace(doc: VideoDoc, id: string, a: Asset): { doc: VideoDoc; again: boolean } {
  const fresh = clipFrom(a), film = a.type === 'video', clip = doc.clips.find((c) => c.id === id && c.slot), o = doc.overlays.find((x) => x.id === id && x.slot)
  if (!fresh || (!clip && !o)) return { doc, again: false }
  const parts = turns(clip ? clipLength(clip) : o!.end - o!.start, film, a.duration ?? 1), again = parts.length > 1
  if (clip) {
    const { slot: _slot, color: _color, ...rest } = clip
    const made = parts.map((out, i): VideoClip => ({
      ...rest, kind: fresh.kind, assetId: a.id, name: a.name, in: 0, out, sourceDuration: film ? fresh.sourceDuration : out, volume: fresh.volume,
      ...(i ? { id: uid(), transition: { kind: 'none' as const, duration: 0.6 }, fadeIn: undefined } : {}), ...(i < parts.length - 1 ? { fadeOut: undefined } : {}),
    }))
    return { doc: { ...doc, clips: doc.clips.flatMap((c) => (c.id === id ? made : [c])) }, again }
  }
  const { slot: _slot, color: _color, shape, ratio = 1, ...rest } = o!, tall = a.width && a.height ? a.height / a.width : ratio, round = CORNERS[shape ?? '']
  // Cut to the shape of the place, so nothing around it is covered.
  const side = tall > ratio ? 0 : (1 - tall / ratio) / 2, top = tall > ratio ? (1 - ratio / tall) / 2 : 0
  let at = rest.start
  const made = parts.map((len, i): VideoOverlay => {
    const start = at
    at += len
    return {
      ...rest, kind: film ? 'video' : 'image', assetId: a.id, name: a.name, start, end: at, ratio: tall, ...(side || top ? { crop: { left: side, right: side, top, bottom: top } } : {}), ...(round ? { round } : {}),
      ...(film ? { in: 0, sourceDuration: a.duration ?? 1, volume: 1 } : {}), ...(i ? { id: uid(), effect: 'none' as const, fadeIn: undefined } : {}), ...(i < parts.length - 1 ? { exit: undefined, fadeOut: undefined } : {}),
    }
  })
  return { doc: { ...doc, overlays: doc.overlays.flatMap((x) => (x.id === id ? made : [x])) }, again }
}

/** Fills the empty places one after another. What is left over is counted. */
export function fillAll(doc: VideoDoc, files: Asset[], first?: string): { doc: VideoDoc; filled: number; again: number; left: number } {
  const open = placesIn(doc), from = Math.max(0, open.findIndex((p) => p.id === first)), order = [...open.slice(from), ...open.slice(0, from)], good = files.filter(canFill), n = Math.min(order.length, good.length)
  let again = 0
  for (let i = 0; i < n; i++) { const r = fillPlace(doc, order[i].id, good[i]); doc = r.doc; again += Number(r.again) }
  return { doc, filled: n, again, left: good.length - n }
}
