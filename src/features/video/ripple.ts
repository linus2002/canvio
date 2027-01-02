import type { VideoAudio, VideoClip, VideoDoc, VideoOverlay } from '@/types'
import { uid } from '@/utils'
import { isAudio, isLocked, itemEnd, settle, trackOf, tracksOf } from './rows'
import { rebase } from './moves'
import { audioSource, overlaySource, placeClips, sourceTime, type PlacedClip } from './timeline'

/* Changes that move everything after them, on every row, so picture, voice and titles stay together. */

const EPS = 0.001, SLIVER = 0.05
type Item = VideoOverlay | VideoAudio
const noJoin = (): VideoClip['transition'] => ({ kind: 'none', duration: 0.6 })

/** What is left of a clip between two moments of the timeline. */
function pieceOfClip(p: PlacedClip, from: number, to: number, fresh: boolean): VideoClip | null {
  const a = Math.max(from, p.start), b = Math.min(to, p.end)
  if (b - a < SLIVER) return null
  const atStart = a <= p.start + EPS, atEnd = b >= p.end - EPS, still = p.clip.kind !== 'video'
  const first = atStart ? p.clip.in : sourceTime(p, a), last = atEnd ? p.clip.out : sourceTime(p, b)
  return { ...p.clip, ...(fresh ? { id: uid() } : {}), ...(still ? { in: 0, out: b - a, stops: rebase(p.clip.stops, a - p.start) } : { in: first, out: last }), ...(atStart ? {} : { fadeIn: undefined, transition: noJoin() }), ...(atEnd ? {} : { fadeOut: undefined }) }
}
function pieceOfItem<T extends Item>(x: T, from: number, to: number, fresh: boolean): T | null {
  const a = Math.max(from, x.start), b = Math.min(to, itemEnd(x))
  if (b - a < SLIVER) return null
  const atStart = a <= x.start + EPS, atEnd = b >= itemEnd(x) - EPS
  const ends = { ...(atStart ? {} : { fadeIn: undefined }), ...(atEnd ? {} : { fadeOut: undefined }) }, id = fresh ? uid() : x.id
  if (isAudio(x)) return { ...x, id, start: a, in: audioSource(x, a), out: audioSource(x, b), ...ends }
  return { ...x, id, start: a, end: b, ...(x.kind === 'video' ? { in: overlaySource(x, a) } : { stops: rebase(x.stops, a - x.start) }), ...ends, ...(atStart ? {} : { effect: 'none' as const }), ...(atEnd ? {} : { exit: undefined }) }
}
const moved = <T extends Item>(x: T, by: number): T => (isAudio(x) ? { ...x, start: x.start + by } : { ...x, start: x.start + by, end: x.end + by })
const films = (x: Item) => isAudio(x) || x.kind === 'video'

/** The main track without a part. `join` is where the two sides meet, `by` is how far everything behind it moved. */
function cutClips(clips: VideoClip[], from: number, to: number): { left: VideoClip[]; right: VideoClip[]; join: number; by: number } {
  const placed = placeClips(clips), total = placed.at(-1)?.end ?? 0
  // During a transition two clips are on screen. The one that leaves covers it before the cut, and the one that comes after it.
  const before = placed.filter((p) => p.start < from - EPS && !placed.some((q) => q.index === p.index - 1 && q.end > from + EPS))
  const after = placed.filter((p) => p.end > to + EPS && !placed.some((q) => q.index === p.index + 1 && q.start <= to + EPS))
  const left = before.map((p) => pieceOfClip(p, 0, from, false)).filter((c) => c !== null)
  const used = new Set(left.map((c) => c.id))
  const right = after.map((p) => pieceOfClip(p, to, Infinity, used.has(p.clip.id))).filter((c) => c !== null)
  if (right[0]) right[0] = { ...right[0], transition: noJoin() }
  const join = placeClips(left).at(-1)?.end ?? 0
  // Without clips behind the cut, or without a main track, the gap is closed as it was asked.
  const at = right.length ? join : total > from ? join + Math.max(0, from - total) : from
  return { left, right, join: at, by: at - to }
}

/** Takes the time between two moments out of every row and closes the gap. Locked rows stay as they are, for music that plays on. */
export function cutOut(doc: VideoDoc, from: number, to: number): VideoDoc {
  if (to - from < SLIVER) return doc
  const main = cutClips(doc.clips, from, to)
  const cut = <T extends Item>(x: T): T[] => {
    const end = itemEnd(x)
    if (isLocked(doc, x) || end <= from + EPS) return [x]
    if (x.start >= to - EPS) return [moved(x, main.by)]
    // Words and pictures that go on across the cut are only shown for a shorter time.
    if (!films(x) && x.start < from - EPS && end > to + EPS) return [{ ...x, end: end + main.by } as T]
    const a = pieceOfItem(x, 0, from, false), b = pieceOfItem(x, to, Infinity, !!a)
    return [...(a ? [a] : []), ...(b ? [moved(b, main.by)] : [])]
  }
  return { ...doc, clips: [...main.left, ...main.right], overlays: doc.overlays.flatMap(cut), audio: doc.audio.flatMap(cut) }
}

/** Puts another video in at a moment. Everything from there on moves back, on rows that are not locked. */
export function insertPart(doc: VideoDoc, part: VideoDoc, at: number): VideoDoc {
  const main = cutClips(doc.clips, at, at), long = placeClips(part.clips).at(-1)?.end ?? 0, when = doc.clips.length ? main.join : at
  const shift = <T extends Item>(x: T): T[] => {
    if (isLocked(doc, x) || itemEnd(x) <= at + EPS) return [x]
    if (x.start >= at - EPS) return [moved(x, long)]
    if (!films(x)) return [{ ...x, end: (x as VideoOverlay).end + long } as T]
    const a = pieceOfItem(x, 0, at, false), b = pieceOfItem(x, at, Infinity, !!a)
    return [...(a ? [a] : []), ...(b ? [moved(b, long)] : [])]
  }
  return place({ ...doc, clips: [...main.left, ...part.clips, ...main.right], overlays: doc.overlays.flatMap(shift), audio: doc.audio.flatMap(shift) }, part, when)
}

/** Adds the items of a part. They go to the row of the same take, then to one with the same name, or to a free one. */
function place(doc: VideoDoc, part: VideoDoc, at: number): VideoDoc {
  let next = doc
  for (const x of [...part.overlays, ...part.audio]) {
    const from = trackOf(part, x), to = from && (tracksOf(next).find((t) => from.take && t.take === from.take) ?? tracksOf(next).find((t) => t.name === from.name && t.kind === from.kind))
    if (!to && from) next = { ...next, tracks: from.kind === 'audio' ? [...tracksOf(next), from] : [from, ...tracksOf(next)] }
    const item = { ...moved(x, at), track: to?.id ?? from?.id }
    next = settle(isAudio(item) ? { ...next, audio: [...next.audio, item] } : { ...next, overlays: [...next.overlays, item] }, item.id)
  }
  return next
}

/**
 * Puts a new take in the place of a part. The camera and the voice of the old one go with it. Music goes on underneath,
 * and titles behind it move along when the new take is longer or shorter.
 */
export function swapPart(doc: VideoDoc, from: number, to: number, part: VideoDoc): VideoDoc {
  const taken = (x: Item) => !!trackOf(doc, x)?.take, rest = <T extends Item>(l: T[]) => l.filter((x) => !taken(x))
  const own: VideoDoc = { ...doc, tracks: tracksOf(doc).map((t) => ({ ...t, locked: false })), overlays: doc.overlays.filter(taken), audio: doc.audio.filter(taken) }
  const cut = cutOut(own, from, to), join = cutClips(doc.clips, from, to).join, made = insertPart(cut, part, join)
  const grow = (placeClips(part.clips).at(-1)?.end ?? 0) - (to - from) + (join - from)
  const shift = <T extends Item>(x: T): T => {
    if (x.start >= to - EPS) return moved(x, Math.max(grow, -x.start))
    return !isAudio(x) && itemEnd(x) > to + EPS ? { ...x, end: Math.max(x.start + 0.2, x.end + grow) } as T : x
  }
  const locked = new Map(tracksOf(doc).map((t) => [t.id, t.locked]))
  const all: VideoDoc = { ...made, tracks: made.tracks?.map((t) => (locked.has(t.id) ? { ...t, locked: locked.get(t.id) } : t)), overlays: [...rest(doc.overlays).map(shift), ...made.overlays], audio: [...rest(doc.audio).map(shift), ...made.audio] }
  return [...rest(doc.overlays), ...rest(doc.audio)].reduce((d, x) => settle(d, x.id), all)
}

/** The clips of one slide that stand next to each other, as one stretch of time. */
export interface SlidePart { page: string; name: string; from: number; to: number; clips: string[] }
export function slideParts(doc: VideoDoc): SlidePart[] {
  const out: SlidePart[] = []
  for (const p of placeClips(doc.clips)) {
    const { slide } = p.clip, last = out.at(-1)
    if (!slide) continue
    if (last && last.page === slide.page && last.clips.at(-1) === doc.clips[p.index - 1]?.id) { last.to = p.end; last.clips.push(p.clip.id) } else out.push({ page: slide.page, name: p.clip.name, from: p.start, to: p.end, clips: [p.clip.id] })
  }
  return out
}
