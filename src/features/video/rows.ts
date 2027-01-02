import type { TrackKind, VideoAudio, VideoClip, VideoDoc, VideoOverlay, VideoTrack } from '@/types'
import { sourceAfter } from './ramp'
import { uid } from '@/utils'
import { MIN_LENGTH, audioEnd, clipLength, lanes, type Room } from './timeline'

/* Rows of the timeline. An item only sits on a track that takes its kind, and never on top of another item there. */

type Item = VideoOverlay | VideoAudio
export const isAudio = (x: Item): x is VideoAudio => 'out' in x
export const itemEnd = (x: Item): number => (isAudio(x) ? audioEnd(x) : x.end)

export const TRACK_KINDS: { value: TrackKind; label: string; hint: string }[] = [
  { value: 'video', label: 'Video', hint: 'Clips and pictures over the main track' },
  { value: 'image', label: 'Image', hint: 'Photos and stickers' },
  { value: 'text', label: 'Text', hint: 'Titles and subtitles' },
  { value: 'overlay', label: 'Overlay', hint: 'Anything you can see' },
  { value: 'audio', label: 'Audio', hint: 'Music, voice and effects' },
]
export const trackLabel = (k: TrackKind): string => TRACK_KINDS.find((x) => x.value === k)!.label

const TAKES: Record<TrackKind, (x: Item) => boolean> = {
  video: (x) => !isAudio(x) && (x.kind === 'video' || x.kind === 'image'),
  image: (x) => !isAudio(x) && x.kind === 'image',
  text: (x) => !isAudio(x) && x.kind === 'text',
  overlay: (x) => !isAudio(x),
  audio: isAudio,
}
export const accepts = (t: VideoTrack, x: Item): boolean => TAKES[t.kind](x)
const kindFor = (x: Item): TrackKind => (isAudio(x) ? 'audio' : x.kind === 'shape' ? 'overlay' : x.kind)

export const tracksOf = (doc: VideoDoc): VideoTrack[] => doc.tracks ?? []
export const trackOf = (doc: VideoDoc, x: { track?: string }): VideoTrack | undefined => doc.tracks?.find((t) => t.id === x.track)
export const isLocked = (doc: VideoDoc, x: { track?: string } | undefined): boolean => !!x && !!trackOf(doc, x)?.locked

function nameFor(tracks: VideoTrack[], kind: TrackKind): string {
  for (let n = 1; ; n++) { const name = `${trackLabel(kind)} ${n}`; if (!tracks.some((t) => t.name === name)) return name }
}
export const newTrack = (tracks: VideoTrack[], kind: TrackKind, name = nameFor(tracks, kind)): VideoTrack => ({ id: uid(), kind, name })

/** New picture tracks go on top. Audio tracks are listed under the main track, in the order they were added. */
export function addTrack(doc: VideoDoc, kind: TrackKind, name?: string): { doc: VideoDoc; track: VideoTrack } {
  const track = newTrack(tracksOf(doc), kind, name)
  return { doc: { ...doc, tracks: [...tracksOf(doc), track] }, track }
}
export const patchTrack = (doc: VideoDoc, id: string, p: Partial<VideoTrack>): VideoDoc => ({ ...doc, tracks: tracksOf(doc).map((t) => (t.id === id ? { ...t, ...p } : t)) })
export const removeTrack = (doc: VideoDoc, id: string): VideoDoc =>
  ({ ...doc, tracks: tracksOf(doc).filter((t) => t.id !== id), overlays: doc.overlays.filter((o) => o.track !== id), audio: doc.audio.filter((a) => a.track !== id) })

/** Swaps a track with its neighbour of the same sort. `by` 1 is towards the front for pictures. */
export function shiftTrack(doc: VideoDoc, id: string, by: 1 | -1): VideoDoc {
  const list = [...tracksOf(doc)]
  const i = list.findIndex((t) => t.id === id)
  if (i < 0) return doc
  let j = i + by
  while (list[j] && (list[j].kind === 'audio') !== (list[i].kind === 'audio')) j += by
  if (!list[j]) return doc
  ;[list[i], list[j]] = [list[j], list[i]]
  return { ...doc, tracks: list }
}

const onTrack = (doc: VideoDoc, track: string | undefined, except: string): Item[] => [...doc.overlays, ...doc.audio].filter((x) => x.track === track && x.id !== except)
const clash = (a: Item, b: Item) => a.start < itemEnd(b) - 0.001 && b.start < itemEnd(a) - 0.001
const isFree = (doc: VideoDoc, t: VideoTrack, x: Item) => !onTrack(doc, t.id, x.id).some((y) => clash(x, y))

export function roomAround(doc: VideoDoc, x: Item): Room {
  const others = onTrack(doc, x.track, x.id)
  return [Math.max(0, ...others.filter((y) => itemEnd(y) <= x.start + 0.001).map(itemEnd)), Math.min(Infinity, ...others.filter((y) => y.start >= itemEnd(x) - 0.001).map((y) => y.start))]
}

/** Finds a place for an item that has no track or landed on another one: its own track, the nearest that fits, or a new one. */
export function settle(doc: VideoDoc, id: string): VideoDoc {
  const x = [...doc.overlays, ...doc.audio].find((y) => y.id === id)
  if (!x) return doc
  const tracks = tracksOf(doc), own = trackOf(doc, x)
  if (own && accepts(own, x) && isFree(doc, own, x)) return doc
  const at = own ? tracks.indexOf(own) : 0
  // A picture stays in front: a moved one looks upwards from where it was dropped, a new one starts from the top.
  const near = own || isAudio(x) ? [...tracks.slice(at), ...tracks.slice(0, at)] : [...tracks].reverse()
  // Something new goes in front of what is already there at that moment, or it might not be seen.
  const behind = own || isAudio(x) ? -1 : Math.max(-1, ...doc.overlays.filter((y) => y.id !== id && clash(x, y)).map((y) => tracks.findIndex((t) => t.id === y.track)))
  const usable = (t: VideoTrack) => !t.locked && accepts(t, x) && isFree(doc, t, x) && tracks.indexOf(t) > behind
  let to = near.find((t) => usable(t) && t.kind === kindFor(x)) ?? near.find(usable)
  let next = doc
  if (!to) { const made = addTrack(doc, kindFor(x)); next = made.doc; to = made.track }
  const track = to.id
  return isAudio(x) ? { ...next, audio: next.audio.map((a) => (a.id === id ? { ...a, track } : a)) } : { ...next, overlays: next.overlays.map((o) => (o.id === id ? { ...o, track } : o)) }
}

/**
 * Gives videos made before tracks a set of rows. Each item goes above every earlier item it overlaps,
 * which is the order they were always drawn in, so the picture stays the same.
 */
export function normalize(doc: VideoDoc): VideoDoc {
  const known = new Set(doc.tracks?.map((t) => t.id))
  if (doc.tracks && [...doc.overlays, ...doc.audio].every((x) => known.has(x.track ?? ''))) return doc
  if (doc.tracks) return [...doc.overlays, ...doc.audio].filter((x) => !known.has(x.track ?? '')).reduce((d, x) => settle(d, x.id), doc)
  const level = new Map<string, number>()
  doc.overlays.forEach((o, i) => level.set(o.id, Math.max(-1, ...doc.overlays.slice(0, i).filter((p) => clash(o, p)).map((p) => level.get(p.id)!)) + 1))
  const tracks: VideoTrack[] = []
  const add = (kind: TrackKind) => { const t = newTrack(tracks, kind); tracks.push(t); return t.id }
  const rows = Array.from({ length: Math.max(0, ...[...level.values()].map((l) => l + 1)) }, (_, l) => {
    const kinds = new Set(doc.overlays.filter((o) => level.get(o.id) === l).map(kindFor))
    return add(kinds.size === 1 ? [...kinds][0] : 'overlay')
  })
  if (!tracks.some((t) => t.kind === 'text' || t.kind === 'overlay')) add('text')
  const sound = new Map(lanes(doc.audio, (a) => [a.start, audioEnd(a)]).flatMap((row) => { const id = add('audio'); return row.map((a) => [a.id, id] as const) }))
  if (!sound.size) add('audio')
  return { ...doc, tracks, overlays: doc.overlays.map((o) => ({ ...o, track: rows[level.get(o.id)!] })), audio: doc.audio.map((a) => ({ ...a, track: sound.get(a.id) })) }
}

/** What to draw, back to front. */
const cache = new WeakMap<VideoDoc, VideoOverlay[]>()
export function stack(doc: VideoDoc): VideoOverlay[] {
  let list = cache.get(doc)
  if (!list) {
    const order = new Map(doc.tracks?.map((t, i) => [t.id, i]))
    const hidden = new Set(doc.tracks?.filter((t) => t.hidden).map((t) => t.id))
    list = doc.overlays.filter((o) => !hidden.has(o.track ?? '')).sort((a, b) => (order.get(a.track ?? '') ?? 0) - (order.get(b.track ?? '') ?? 0))
    cache.set(doc, list)
  }
  return list
}

/* The main track holds whole-frame clips; anything on another track is placed freely. These turn one into the other. */

/** What moves along with an item because it is about the picture itself. */
const lookOf = (x: VideoClip | VideoOverlay) => Object.fromEntries((['adjust', 'look', 'lookAmount', 'key', 'round', 'edge', 'shade', 'mask'] as const).filter((k) => x[k] !== undefined).map((k) => [k, x[k]])) as Pick<VideoClip, 'adjust' | 'look' | 'lookAmount' | 'key' | 'round' | 'edge' | 'shade'>

export function clipToOverlay(c: VideoClip, start: number, frame: number): VideoOverlay {
  const base = { id: c.id, start, end: start + clipLength(c), x: 0.5, y: 0.5, opacity: 1, effect: 'none' as const, fadeIn: c.fadeIn, fadeOut: c.fadeOut, name: c.name }
  if (c.kind === 'color') return { ...base, kind: 'shape', shape: 'square', color: c.color, slot: c.slot, width: 1, ratio: frame }
  return {
    ...base, kind: c.kind, assetId: c.assetId, width: 0.6, crop: c.crop, angle: c.angle, flipX: c.flipX, ...lookOf(c),
    ...(c.kind === 'video' ? { in: c.in, sourceDuration: c.sourceDuration, speed: c.speed, ramp: c.ramp, volume: c.volume, line: c.line, muted: c.muted, reversed: c.reversed } : {}),
  }
}
export const canBeClip = (o: VideoOverlay): boolean => (o.kind === 'video' || o.kind === 'image') && !o.art
export function overlayToClip(o: VideoOverlay): VideoClip | null {
  if (!canBeClip(o)) return null
  const len = Math.max(MIN_LENGTH, o.end - o.start), film = o.kind === 'video', from = film ? o.in ?? 0 : 0
  const out = film ? sourceAfter(o, from, len) : from + len
  return {
    id: o.id, kind: film ? 'video' : 'image', assetId: o.assetId, name: o.name ?? (film ? 'Video' : 'Image'), in: from, out, sourceDuration: film ? o.sourceDuration ?? out : len,
    volume: film ? o.volume ?? 1 : 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, crop: o.crop, angle: o.angle, flipX: o.flipX, fadeIn: o.fadeIn, fadeOut: o.fadeOut, ...lookOf(o),
    ...(film ? { speed: o.speed, ramp: o.ramp, line: o.line, muted: o.muted, reversed: o.reversed } : {}),
  }
}
