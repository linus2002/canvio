import type { VideoAudio, VideoClip, VideoDoc, VideoFade, VideoOverlay } from '@/types'
import { clamp, uid } from '@/utils'
import { lineAt, presence, type Levels } from './loudness'
import { rebase } from './moves'
import { playedFor, sourceAfter } from './ramp'

/* Pure timeline arithmetic. Times are in seconds. */

export const MIN_LENGTH = 0.2
export const STILL_MAX = 600
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

export interface PlacedClip { clip: VideoClip; index: number; start: number; end: number; overlap: number }

/** Time on the timeline, which is shorter than the source when a clip is sped up. */
export const clipLength = (c: Pick<VideoClip, 'in' | 'out' | 'speed' | 'ramp'>): number => playedFor(c, c.in, c.out)
export const audioLength = (a: Pick<VideoAudio, 'in' | 'out' | 'speed' | 'ramp'>): number => playedFor(a, a.in, a.out)
export const audioEnd = (a: Pick<VideoAudio, 'start' | 'in' | 'out' | 'speed' | 'ramp'>): number => a.start + audioLength(a)
export const audioSource = (a: VideoAudio, t: number): number => sourceAfter(a, a.in, clamp(t - a.start, 0, audioLength(a)))

/** A transition plays while both clips are on screen, so the later clip starts early by its length. */
export function placeClips(clips: VideoClip[]): PlacedClip[] {
  let at = 0
  return clips.map((clip, index) => {
    const prev = clips[index - 1]
    const overlap = prev && clip.transition.kind !== 'none' ? Math.max(0, Math.min(clip.transition.duration, clipLength(prev) / 2, clipLength(clip) / 2)) : 0
    const start = at - overlap
    const end = start + clipLength(clip)
    at = end
    return { clip, index, start, end, overlap }
  })
}

export function duration(doc: VideoDoc): number {
  return Math.max(0, placeClips(doc.clips).at(-1)?.end ?? 0, ...doc.overlays.map((o) => o.end), ...doc.audio.map(audioEnd))
}

/** The one or two clips on screen at `t`, earliest first. */
export const clipsAt = (placed: PlacedClip[], t: number): PlacedClip[] => placed.filter((p) => t >= p.start && t < p.end)

export const sourceTime = (p: PlacedClip, t: number): number => sourceAfter(p.clip, p.clip.in, clamp(t - p.start, 0, clipLength(p.clip)))
export const overlaySource = (o: VideoOverlay, t: number): number => sourceAfter(o, o.in ?? 0, clamp(t - o.start, 0, o.end - o.start))
/** What the movement of an item goes by. */
export const clipClock = (p: PlacedClip, t: number): number => (p.clip.kind === 'video' ? sourceTime(p, t) : t - p.start)
export const overlayClock = (o: VideoOverlay, t: number): number => (o.kind === 'video' ? overlaySource(o, t) : t - o.start)

/** 0 to 1 over the fades at both ends of something that lasts `length` seconds. */
export function fadeAt(f: VideoFade, t: number, length: number): number {
  const up = f.fadeIn ? clamp(t / f.fadeIn, 0, 1) : 1
  const down = f.fadeOut ? clamp((length - t) / f.fadeOut, 0, 1) : 1
  return up * down
}

/** Clip volume with its fades, and faded across the joins so sound does not jump. */
export function clipGain(placed: PlacedClip[], p: PlacedClip, t: number): number {
  if (p.clip.muted) return 0
  const next = placed[p.index + 1]
  let g = p.clip.volume * lineAt(p.clip.line, sourceTime(p, t)) * fadeAt(p.clip, t - p.start, p.end - p.start)
  if (p.overlap && t < p.start + p.overlap) g *= clamp((t - p.start) / p.overlap, 0, 1)
  if (next?.overlap && t > next.start) g *= clamp((p.end - t) / next.overlap, 0, 1)
  return g
}

/** One stretch of sound. The preview and the export both play this list, so they agree. */
export interface Sound { id: string; assetId: string; name: string; start: number; end: number; in: number; speed: number; /** The moment of the file at a moment of the video, when the speed changes on the way. */ at?: (t: number) => number; gain: (t: number) => number }

/** `levels` says where there is sound, for the ones that make room for a voice. Without it they stay at their own volume. */
export function sounds(doc: VideoDoc, placed = placeClips(doc.clips), levels?: Levels): Sound[] {
  const muted = new Set(doc.tracks?.filter((t) => t.muted).map((t) => t.id))
  const quiet = (x: { track?: string; muted?: boolean; volume?: number }) => x.muted || !x.volume || muted.has(x.track ?? '')
  const list = [
    ...placed.filter((p) => p.clip.kind === 'video' && p.clip.assetId && !quiet(p.clip)).map((p): Sound => ({ id: p.clip.id, assetId: p.clip.assetId!, name: p.clip.name, start: p.start, end: p.end, in: p.clip.in, speed: p.clip.speed ?? 1, ...(p.clip.ramp?.length ? { at: (t: number) => sourceTime(p, t) } : {}), gain: (t) => clipGain(placed, p, t) })),
    ...doc.overlays.filter((o) => o.kind === 'video' && o.assetId && !quiet(o)).map((o): Sound => ({ id: o.id, assetId: o.assetId!, name: o.name ?? 'Video', start: o.start, end: o.end, in: o.in ?? 0, speed: o.speed ?? 1, ...(o.ramp?.length ? { at: (t: number) => overlaySource(o, t) } : {}), gain: (t) => o.volume! * lineAt(o.line, overlaySource(o, t)) * fadeAt(o, t - o.start, o.end - o.start) })),
  ]
  const music: Sound[] = []
  let heard: ((t: number) => number) | null = null
  const voice = (t: number) => (heard ??= presence(list, levels ?? new Map(), duration(doc)))(t)
  for (const a of doc.audio) {
    if (quiet(a)) continue
    const own = (t: number) => a.volume * lineAt(a.line, audioSource(a, t)) * fadeAt(a, t - a.start, audioLength(a)), { duck } = a
    ;(duck ? music : list).push({ id: a.id, assetId: a.assetId, name: a.name, start: a.start, end: audioEnd(a), in: a.in, speed: a.speed ?? 1, ...(a.ramp?.length ? { at: (t: number) => audioSource(a, t) } : {}), gain: duck && levels ? (t) => own(t) * (1 - duck * voice(t)) : own })
  }
  return [...list, ...music]
}
/** The files that have to be measured before something can make room for them. */
export const needLevels = (doc: VideoDoc): { id: string; name: string }[] =>
  doc.audio.some((a) => a.duck && !a.muted) ? [...new Map([...doc.clips.filter((c) => c.kind === 'video'), ...doc.overlays.filter((o) => o.kind === 'video'), ...doc.audio.filter((a) => !a.duck)].filter((x) => x.assetId && !x.muted).map((x) => [x.assetId!, { id: x.assetId!, name: x.name ?? 'A video' }])).values()] : []

export type ItemType = 'clip' | 'overlay' | 'audio'
export interface Selected { type: ItemType; id: string }

export function splitAt(doc: VideoDoc, t: number, selected: Selected | null): VideoDoc | null {
  if (selected?.type === 'overlay') {
    const o = doc.overlays.find((x) => x.id === selected.id)
    if (!o || t <= o.start + MIN_LENGTH || t >= o.end - MIN_LENGTH) return null
    const right: VideoOverlay = { ...o, id: uid(), start: t, effect: 'none', fadeIn: undefined, ...(o.kind === 'video' ? { in: overlaySource(o, t) } : { stops: rebase(o.stops, t - o.start) }) }
    return { ...doc, overlays: doc.overlays.flatMap((x) => (x === o ? [{ ...o, end: t, exit: undefined, fadeOut: undefined }, right] : [x])) }
  }
  if (selected?.type === 'audio') {
    const a = doc.audio.find((x) => x.id === selected.id)
    if (!a || t <= a.start + MIN_LENGTH || t >= audioEnd(a) - MIN_LENGTH) return null
    const cut = audioSource(a, t)
    return { ...doc, audio: doc.audio.flatMap((x) => (x === a ? [{ ...a, out: cut, fadeOut: undefined }, { ...a, id: uid(), in: cut, start: t, fadeIn: undefined }] : [x])) }
  }
  const placed = placeClips(doc.clips)
  const p = clipsAt(placed, t).find((x) => !selected || x.clip.id === selected.id) ?? clipsAt(placed, t).at(-1)
  if (!p || t - p.start < MIN_LENGTH || p.end - t < MIN_LENGTH) return null
  const cut = sourceTime(p, t)
  const still = p.clip.kind !== 'video'
  const right: VideoClip = { ...p.clip, id: uid(), in: still ? 0 : cut, out: still ? p.clip.out - cut : p.clip.out, ...(still ? { stops: rebase(p.clip.stops, cut) } : {}), fadeIn: undefined, transition: { kind: 'none', duration: 0.6 } }
  return { ...doc, clips: doc.clips.flatMap((c) => (c === p.clip ? [{ ...c, out: cut, fadeOut: undefined }, right] : [c])) }
}

/** Moves one edge of a clip by `d` seconds of the timeline. Stills have no source to run out of. */
export function trimClip(c: VideoClip, edge: 'start' | 'end', d: number): VideoClip {
  if (c.kind !== 'video') { const out = clamp(c.out + (edge === 'end' ? d : -d), MIN_LENGTH, STILL_MAX); return { ...c, in: 0, out, ...(edge === 'start' ? { stops: rebase(c.stops, c.out - out) } : {}) } }
  return edge === 'start' ? { ...c, in: clamp(sourceAfter(c, c.in, d), 0, sourceAfter(c, c.out, -MIN_LENGTH)) } : { ...c, out: clamp(sourceAfter(c, c.out, d), sourceAfter(c, c.in, MIN_LENGTH), c.sourceDuration) }
}
/** `room` is the free time around the item on its track. */
export type Room = [number, number]
const OPEN: Room = [0, Infinity]
export function trimAudio(a: VideoAudio, edge: 'start' | 'end', d: number, room = OPEN): VideoAudio {
  if (edge === 'end') return { ...a, out: clamp(sourceAfter(a, a.out, d), sourceAfter(a, a.in, MIN_LENGTH), Math.min(a.sourceDuration, sourceAfter(a, a.in, room[1] - a.start))) }
  const k = clamp(d, Math.max(-playedFor(a, 0, a.in), room[0] - a.start), audioLength(a) - MIN_LENGTH)
  return { ...a, in: Math.max(0, sourceAfter(a, a.in, k)), start: a.start + k }
}
export function trimOverlay(o: VideoOverlay, edge: 'start' | 'end', d: number, room = OPEN): VideoOverlay {
  const film = o.kind === 'video'
  if (edge === 'end') return { ...o, end: clamp(o.end + d, o.start + MIN_LENGTH, Math.min(room[1], film && o.sourceDuration ? o.start + playedFor(o, o.in ?? 0, o.sourceDuration) : Infinity)) }
  const start = clamp(o.start + d, Math.max(room[0], film ? o.start - playedFor(o, 0, o.in ?? 0) : 0), o.end - MIN_LENGTH)
  return { ...o, start, ...(film ? { in: Math.max(0, sourceAfter(o, o.in ?? 0, start - o.start)) } : { stops: rebase(o.stops, start - o.start) }) }
}

export function moveClip(clips: VideoClip[], id: string, to: number): VideoClip[] {
  const from = clips.findIndex((c) => c.id === id)
  if (from < 0) return clips
  const next = clips.filter((c) => c.id !== id)
  next.splice(clamp(to, 0, next.length), 0, clips[from])
  return next
}

/** Puts items that overlap in time on separate rows. */
export function lanes<T>(items: T[], span: (t: T) => [number, number]): T[][] {
  const rows: { end: number; items: T[] }[] = []
  for (const it of [...items].sort((a, b) => span(a)[0] - span(b)[0])) {
    const [s, e] = span(it)
    const row = rows.find((r) => r.end <= s + 0.001)
    if (row) { row.items.push(it); row.end = e } else rows.push({ end: e, items: [it] })
  }
  return rows.map((r) => r.items)
}

/** Every moment worth lining up with, leaving out the item that is moving. */
export function snapPoints(doc: VideoDoc, except: string, playhead: number): number[] {
  return [0, playhead,
    ...placeClips(doc.clips).filter((p) => p.clip.id !== except).flatMap((p) => [p.start, p.end]),
    ...doc.overlays.filter((o) => o.id !== except).flatMap((o) => [o.start, o.end]),
    ...doc.audio.filter((a) => a.id !== except).flatMap((a) => [a.start, audioEnd(a)])]
}
/** The shift that puts the first of `edges` on a mark of the ruler, or null when none is close. */
export function gridShift(edges: number[], step: number, reach: number): { by: number; at: number } | null {
  const at = Math.max(0, Math.round(edges[0] / step) * step), by = at - edges[0]
  return Math.abs(by) <= reach ? { by, at } : null
}
/** The smallest shift that puts one of `edges` on a snap point, or null when none is close. */
export function snapShift(edges: number[], points: number[], reach: number): { by: number; at: number } | null {
  let best: { by: number; at: number } | null = null
  for (const e of edges) for (const at of points) if (Math.abs(at - e) <= reach && (!best || Math.abs(at - e) < Math.abs(best.by))) best = { by: at - e, at }
  return best
}
