import type { Asset, VideoAudio, VideoClip, VideoDoc, VideoOverlay, VideoTrack } from '@/types'
import { uid } from '@/utils'
import type { Cue } from './subtitles'
import { audioEnd, duration } from './timeline'
import { addTrack, normalize, patchTrack, settle } from './rows'

/* Turns library files into timeline items. */

export const STILL_SECONDS = 4
export const isPicture = (a: Pick<Asset, 'type'>): boolean => a.type === 'image' || a.type === 'svg' || a.type === 'gif'
const noJoin = (): VideoClip['transition'] => ({ kind: 'none', duration: 0.6 })

export const colorClip = (color: string): VideoClip => ({ id: uid(), kind: 'color', color, name: 'Colour card', in: 0, out: 3, sourceDuration: 3, volume: 0, fit: 'cover', transition: noJoin() })

export function clipFrom(a: Asset): VideoClip | null {
  const len = a.type === 'video' ? a.duration ?? 1 : STILL_SECONDS
  if (a.type !== 'video' && !isPicture(a)) return null
  return { id: uid(), kind: a.type === 'video' ? 'video' : 'image', assetId: a.id, name: a.name, in: 0, out: len, sourceDuration: len, volume: a.type === 'video' ? 1 : 0, fit: 'cover', transition: noJoin() }
}
export function audioFrom(a: Asset, start: number): VideoAudio {
  const len = a.duration ?? 1
  return { id: uid(), assetId: a.id, name: a.name, start, in: 0, out: len, sourceDuration: len, volume: 0.8 }
}
export function overlayFrom(a: Asset, start: number): VideoOverlay {
  const film = a.type === 'video', len = film ? a.duration ?? 1 : STILL_SECONDS
  return {
    id: uid(), kind: film ? 'video' : 'image', assetId: a.id, name: a.name, start, end: start + len, x: 0.5, y: 0.5, width: 0.4, opacity: 1, effect: 'fade',
    ...(a.width && a.height ? { ratio: a.height / a.width } : {}), ...(film ? { in: 0, sourceDuration: len, volume: 1 } : {}),
  }
}

/** Adds files to the end: clips and pictures on the main track, sound underneath from where it was silent. */
export function appendAssets(doc: VideoDoc, assets: Asset[]): VideoDoc {
  let next = normalize({ ...doc, clips: [...doc.clips, ...assets.map(clipFrom).filter((c) => c !== null)] })
  let at = Math.max(0, ...doc.audio.map(audioEnd))
  for (const a of assets) if (a.type === 'audio') {
    const item = audioFrom(a, at)
    at += item.out
    next = settle({ ...next, audio: [...next.audio, item] }, item.id)
  }
  return next
}

/** A new row for subtitles. */
export function subtitleRow(doc: VideoDoc, name?: string): { doc: VideoDoc; track: VideoTrack } {
  const taken = new Set(doc.tracks?.map((t) => t.name))
  let free = name ?? 'Subtitles'
  for (let n = 2; taken.has(free); n++) free = `${name ?? 'Subtitles'} ${n}`
  const made = addTrack(doc, 'text', free)
  return { doc: patchTrack(made.doc, made.track.id, { subtitles: true }), track: { ...made.track, subtitles: true } }
}
export const SUBTITLE: Partial<VideoOverlay> = { role: 'subtitle', fontFamily: 'Poppins', fontWeight: 600, fontSize: 44, color: '#ffffff', background: '#1b1226', y: 0.86, width: 0.86, effect: 'none' }

/** Puts them on a row of their own, or on `into` when that is still empty. */
export function addSubtitles(doc: VideoDoc, cues: Cue[], into?: string): VideoDoc {
  // Kept to the length of the video when there is one, so a long file does not stretch it.
  const end = duration({ ...doc, overlays: doc.overlays.filter((o) => o.role !== 'subtitle') }) || Infinity
  const empty = doc.tracks?.find((t) => t.id === into && !t.locked && !doc.overlays.some((o) => o.track === t.id)), { doc: next, track } = empty ? { doc, track: empty } : subtitleRow(doc)
  let last = 0
  const items = cues.filter((c) => c.start < end - 0.1).map((c): VideoOverlay => {
    const start = Math.max(c.start, last)
    last = Math.max(start + 0.1, Math.min(c.end, end))
    return { id: uid(), kind: 'text', track: track.id, start, end: last, x: 0.5, y: 0.86, width: 0.86, opacity: 1, effect: 'none', ...SUBTITLE, text: c.text }
  })
  return { ...next, overlays: [...next.overlays, ...items] }
}
