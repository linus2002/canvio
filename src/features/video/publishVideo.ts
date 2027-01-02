import { PLAY_DEFAULTS } from '@shared/play.mjs'
import type { Show } from '@shared/player.mjs'
import type { Film } from '@shared/show.mjs'
import { markOf, sendShow, type PlayCard, type Wishes } from '@/features/interactive/page'
import type { VideoDoc } from '@/types'
import { canvasToBlob } from '@/utils'
import { slideParts } from './ripple'
import { cuesOf } from './subtitles'
import { duration } from './timeline'

/* A video on a page of its own. Viewers switch subtitles on and off themselves, so those travel next to the picture. */

/** A published project may hold 400 MB. This leaves room for the picture that stands before it, and for a guess that was low. */
const ROOM = 340 * 1024 * 1024, SOUND = 160_000, LEAST = 350_000
export interface VideoWork { id: string; title: string; doc: VideoDoc; width: number; height: number }
export interface VideoWishes { about: string; download: boolean; still: number; /** The shorter side. */ size: number }

/** What is in the picture itself. */
export const withoutWords = (doc: VideoDoc): VideoDoc => ({ ...doc, overlays: doc.overlays.filter((o) => o.role !== 'subtitle') })
export const partsOf = (doc: VideoDoc): Film['parts'] => { const all = slideParts(doc); return all.length > 1 ? all.map((p) => ({ at: p.from, name: p.name })) : [] }
/** Two marks in one: the first half changes when the video has to be made again, the second when only words around it did. */
export function videoStamp(v: VideoWork, size: number): string {
  return markOf([withoutWords(v.doc), v.width, v.height, size]).slice(0, 8) + markOf([v.title, cuesOf(v.doc), partsOf(v.doc)]).slice(0, 8)
}
/** Bits per second for the picture: good to look at, and less when a long video would not fit. Null when it is too long for this size. */
export function rateFor(w: number, h: number, seconds: number): number | null {
  const good = 5_500_000 * ((w * h) / (1920 * 1080)) ** 0.85, fits = (ROOM * 8) / Math.max(1, seconds) - SOUND, least = LEAST * Math.max(0.3, (w * h) / (1280 * 720))
  return fits < least ? null : Math.floor(Math.min(good, fits))
}
export const sizeOf = (v: { width: number; height: number }, size: number): [number, number] => { const k = size / Math.min(v.width, v.height); return [Math.round((v.width * k) / 2) * 2, Math.round((v.height * k) / 2) * 2] }

/** Makes the video if it changed, and puts it on its page. With `keep` the video that is there stays, whatever was changed since. */
export async function publishVideo(v: VideoWork, x: VideoWishes, p: PlayCard | null, settings: Wishes, keep: boolean, say: (text: string, share?: number) => void, signal: AbortSignal): Promise<PlayCard> {
  const stamp = videoStamp(v, x.size), had = p?.film, old = had?.hash && (keep || p?.stamp?.slice(0, 8) === stamp.slice(0, 8)) ? had : null, files = new Map<string, Blob>(), hashes: Record<string, string> = {}, [w, h] = sizeOf(v, x.size)
  const film: Film = old
    ? { video: 'video', w: old.w, h: old.h, seconds: old.seconds, still: x.still, about: x.about, download: x.download, words: keep ? old.words : cuesOf(v.doc), parts: keep ? old.parts : partsOf(v.doc) }
    : { video: 'video', w, h, seconds: duration(v.doc), still: x.still, about: x.about, download: x.download, words: cuesOf(v.doc), parts: partsOf(v.doc) }
  const { exportVideo, pictureAt } = await import('./exportVideo')
  if (old) hashes.video = old.hash!
  else {
    const bitrate = rateFor(w, h, film.seconds)
    if (!bitrate) throw new Error('This video is too long for a page at this size. Choose a smaller size or cut it into parts.')
    files.set('video', await exportVideo({ doc: withoutWords(v.doc), width: w, height: h, fps: 30, format: 'mp4', quality: 'good', bitrate, signal, onProgress: (f, label) => say(`Making the video. ${label}`, f) }))
  }
  if (old && old.posterHash && Math.abs(old.still - x.still) < 0.01) { film.poster = 'poster'; hashes.poster = old.posterHash } else {
    say('Making the picture')
    const k = Math.min(1, 1280 / Math.max(w, h)), c = await pictureAt(withoutWords(v.doc), w * k, h * k, x.still).catch(() => null), blob = c && (await canvasToBlob(c, 'image/jpeg', 0.86).catch(() => null))
    if (blob) { film.poster = 'poster'; files.set('poster', blob) }
  }
  const show: Show = { v: 1, title: v.title, play: PLAY_DEFAULTS, pages: [], film }
  return sendShow(v.id, { show, files, had: hashes, settings: { ...settings, collect: false }, stamp: keep && p?.stamp ? p.stamp : stamp, say, signal })
}
