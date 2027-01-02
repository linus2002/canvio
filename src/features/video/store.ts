import { create } from 'zustand'
import { History } from '@/editor/canvas/history'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { emptyVideo, loadContent, logActivity, saveContent, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { SaveStatus } from '@/stores/editor'
import type { Asset, BrandKit, TrackKind, VideoAudio, VideoClip, VideoDoc, VideoOverlay, VideoPoint, VideoStop, VideoTrack } from '@/types'
import { canvasToBlob, clamp, debounce, uid } from '@/utils'
import { sourcesIn } from '@/features/discover/place'
import { SUBTITLE, addSubtitles, audioFrom, clipFrom, colorClip, isPicture, overlayFrom, subtitleRow } from './make'
import { usePlayback, type Player } from './player'
import { endCard } from './ends'
import { parseSubtitles, subtitleTracks, type Cue } from './subtitles'
import { MIN_LENGTH, audioEnd, clipClock, clipLength, duration, moveClip, overlayClock, overlaySource, placeClips, splitAt, type Selected } from './timeline'
import { clipNow, overlayNow, putStop, rebase, type Place } from './moves'
import { playedFor } from './ramp'
import { adaptTo, type Size } from './adapt'
import { addTrack, clipToOverlay, isLocked, normalize, overlayToClip, patchTrack, removeTrack, settle, shiftTrack, trackOf, tracksOf } from './rows'
import { cutOut, insertPart } from './ripple'

interface VideoState {
  id: string
  title: string
  width: number
  height: number
  doc: VideoDoc
  selected: Selected | null
  status: SaveStatus
  canUndo: boolean
  canRedo: boolean
}
interface Snap { doc: VideoDoc; width: number; height: number }

const START: VideoState = { id: '', title: '', width: 1080, height: 1920, doc: emptyVideo(), selected: null, status: 'saved', canUndo: false, canRedo: false }
export const useVideo = create<VideoState>(() => START)
const { getState: get, setState: set } = useVideo

let history = new History<Snap>({ doc: START.doc, width: 1080, height: 1920 })
let player: Player | null = null
export const setPlayer = (p: Player | null): void => { player = p }
export const getPlayer = (): Player | null => player

export async function openVideo(id: string): Promise<boolean> {
  const meta = useLibrary.getState().designs.find((d) => d.id === id)
  const content = await loadContent(id)
  if (!meta || !content) return false
  const draft = readDraft<Snap & { title: string }>(id)
  const doc = normalize(draft?.doc ?? content.video ?? emptyVideo())
  const { title, width, height } = draft ?? meta
  history = new History<Snap>({ doc, width, height })
  set({ ...START, id, title, width, height, doc })
  if (draft) mark()
  return true
}

/** Counts changes, so a save that finishes late does not throw away the draft of a newer one. */
let edits = 0

async function save(): Promise<void> {
  const { id, doc, title, width, height } = get(), at = edits
  if (!id) return
  set({ status: 'saving' })
  try {
    // The preview shows whatever frame is on screen, which is also a fair cover for the project card.
    let thumbnail: Blob | undefined
    if (player && player.canvas.width) {
      const k = 480 / Math.max(width, height)
      const c = document.createElement('canvas')
      c.width = Math.round(width * k)
      c.height = Math.round(height * k)
      c.getContext('2d')!.drawImage(player.canvas, 0, 0, c.width, c.height)
      thumbnail = await canvasToBlob(c, 'image/webp', 0.86)
    }
    const facts = { title, width, height, ...(thumbnail ? { thumbnail } : {}) }
    await saveContent(id, { pages: [], video: doc }, facts)
    const online = !!useLibrary.getState().designs.find((d) => d.id === id)?.online
    const sent = online ? await (await import('@/features/online/whole')).pushWhole(id, { video: doc }, { ...facts, pageCount: 1 }) : 'saved'
    if (at === edits || get().id !== id) clearDraft(id)
    saveWorked(id)
    if (get().id === id && get().status === 'saving' && at === edits) set({ status: sent })
    void logActivity({ id, title }, 'Edited')
  } catch (e) {
    if (at === edits) writeDraft(id, { doc, title, width, height })
    if (get().id !== id) return
    set({ status: 'error' })
    saveFailed(id, e, () => { if (get().id === id) void save() })
  }
}
const saveSoon = debounce(() => void save(), 700)
export const flushVideo = (): void => { commitSoon.flush(); saveSoon.flush(); stopTrying(get().id) }
/** Saves right away and waits for it, before something reads the stored copy. */
export async function saveVideoNow(): Promise<void> { commitSoon.flush(); saveSoon.cancel(); if (get().status !== 'saved') await save() }
export function leaveVideo(): void {
  commitSoon.flush()
  const { id, status, doc, title, width, height } = get()
  if (id && status !== 'saved') writeDraft(id, { doc, title, width, height })
  saveSoon.flush()
}

function mark(): void {
  edits++
  set({ status: 'dirty', canUndo: history.canUndo, canRedo: history.canRedo })
  saveSoon()
}

/** Shows a change right away. Drags call it many times and then `commit` once, for a single undo step. */
export const preview = (doc: VideoDoc): void => set({ doc })
export function commit(): void {
  const { doc, width, height } = get()
  const c = history.current
  if (c.doc === doc && c.width === width && c.height === height) return
  history.push({ doc, width, height })
  mark()
}
export function change(doc: VideoDoc, selected = get().selected): void { set({ doc, selected }); commit() }
const commitSoon = debounce(commit, 350)
/** For sliders and typing: live now, one undo step when it settles. */
export function tweak(doc: VideoDoc): void { set({ doc }); commitSoon() }

/** The video as it was before its frame was changed, to try several shapes without losing size each time. */
let before: { from: VideoDoc; size: Size; made: VideoDoc } | null = null
/** Another frame shape. What is on top is moved and sized to fit it. */
export function setSize(width: number, height: number): void {
  commitSoon.flush()
  const { doc, ...s } = get()
  if (s.width === width && s.height === height) return
  const first = before?.made === doc ? before : { from: doc, size: { width: s.width, height: s.height } }, made = adaptTo(first.from, first.size, { width, height })
  before = { from: first.from, size: first.size, made }
  set({ width, height, doc: made })
  commit()
}
export function rename(title: string): void { set({ title }); mark() }

function restore(s: Snap | null): void {
  if (!s) return
  set({ ...s, selected: null })
  mark()
}
export const undo = (): void => { commitSoon.flush(); restore(history.undo()) }
export const redo = (): void => { commitSoon.flush(); restore(history.redo()) }

/* Edits */

const now = () => usePlayback.getState().time

export const itemOf = (doc: VideoDoc, s: Selected | null): VideoClip | VideoOverlay | VideoAudio | undefined =>
  s ? (s.type === 'clip' ? doc.clips : s.type === 'overlay' ? doc.overlays : doc.audio).find((x) => x.id === s.id) : undefined

/** True, with a message, when the selected item may not change. */
export function blocked(): boolean {
  const { doc, selected } = get()
  const item = itemOf(doc, selected)
  if (!item || !('track' in item) || !isLocked(doc, item)) return false
  toast(`${trackOf(doc, item)!.name} is locked. Unlock it to make changes.`)
  return true
}

function addClips(list: VideoClip[]): void {
  const { doc } = get()
  const at = placeClips([...doc.clips, ...list]).find((p) => p.clip === list[0])!
  change({ ...doc, clips: [...doc.clips, ...list] }, { type: 'clip', id: list[0].id })
  getPlayer()?.seek(at.start + at.overlap)
}

export function addMedia(assets: Asset[]): void {
  const clips: VideoClip[] = []
  let { doc } = get()
  let sound = ''
  for (const a of assets) {
    const clip = clipFrom(a)
    if (clip) clips.push(clip)
    else if (a.type === 'audio') {
      const item = audioFrom(a, now() >= duration(doc) - 0.05 ? 0 : now())
      sound = item.id
      doc = settle({ ...doc, audio: [...doc.audio, item] }, item.id)
    } else toast(`${a.name} cannot be used in a video`)
  }
  if (sound) change(doc, { type: 'audio', id: sound })
  if (clips.length) addClips(clips)
}
/** Sound at the playhead: a sound file, or what can be heard in a film. */
export function addSound(a: Asset): void {
  const { doc } = get(), item = audioFrom(a, now() >= duration(doc) - 0.05 ? 0 : now())
  change(settle({ ...doc, audio: [...doc.audio, item] }, item.id), { type: 'audio', id: item.id })
}
export const addColorClip = (color: string): void => addClips([colorClip(color)])

/** The playhead moves on a little to show what was added. Whatever is added next still starts at the same moment. */
let shown: { from: number; to: number } | null = null

/** Puts something on a track at the playhead. */
export function addOverlay(o: Partial<VideoOverlay> & Pick<VideoOverlay, 'kind'>): void {
  const { doc } = get()
  const len = duration(doc)
  const start = Math.min(shown && Math.abs(now() - shown.to) < 0.001 ? shown.from : now(), Math.max(0, len - 1))
  const item: VideoOverlay = { id: uid(), x: 0.5, y: 0.5, width: 0.8, opacity: 1, effect: 'fade', ...o, start, end: o.kind === 'video' ? start + (o.end ?? 1) - (o.start ?? 0) : Math.max(start + 1, Math.min(start + 4, len || 4)) }
  change(settle({ ...doc, overlays: [...doc.overlays, item] }, item.id), { type: 'overlay', id: item.id })
  shown = { from: start, to: Math.min(item.end - 0.05, start + 0.7) }
  getPlayer()?.seek(shown.to)
}
export function addAssetOverlay(a: Asset): void {
  if (a.type === 'video' || isPicture(a)) addOverlay(overlayFrom(a, now()))
  else addMedia([a])
}

/** Changes one item live. Changes of time also make sure it still fits on its track. */
export function patchClip(id: string, p: Partial<VideoClip>): void { const { doc } = get(); tweak({ ...doc, clips: doc.clips.map((x) => (x.id === id ? { ...x, ...p } : x)) }) }
export function patchOverlay(id: string, p: Partial<VideoOverlay>): void {
  // A new start without a new end takes time off the front. What moves keeps moving at the same moments.
  const cut = (x: VideoOverlay) => (p.start !== undefined && p.end === undefined && x.kind !== 'video' ? { stops: rebase(x.stops, p.start - x.start) } : {})
  const { doc } = get(), next = { ...doc, overlays: doc.overlays.map((x) => (x.id === id ? { ...x, ...cut(x), ...p } : x)) }
  tweak('start' in p || 'end' in p || 'track' in p ? settle(next, id) : next)
}
export function patchAudio(id: string, p: Partial<VideoAudio>): void {
  const { doc } = get(), next = { ...doc, audio: doc.audio.map((x) => (x.id === id ? { ...x, ...p } : x)) }
  tweak('start' in p || 'in' in p || 'out' in p || 'speed' in p || 'track' in p ? settle(next, id) : next)
}
/** The same video with another volume line on one item. Without points the line is gone. */
export function withLine(doc: VideoDoc, id: string, points: VideoPoint[]): VideoDoc {
  const line = points.length ? points : undefined, put = <T extends { id: string }>(l: T[]) => l.map((x) => (x.id === id ? { ...x, line } : x))
  return { ...doc, clips: put(doc.clips), overlays: put(doc.overlays), audio: put(doc.audio) }
}
const withItem = (doc: VideoDoc, id: string, f: <T extends VideoClip | VideoOverlay>(x: T) => T): VideoDoc => ({ ...doc, clips: doc.clips.map((x) => (x.id === id ? f(x) : x)), overlays: doc.overlays.map((x) => (x.id === id ? f(x) : x)) })
/** What the movement of an item goes by, at the playhead. Before and after the item it is its first or last moment. */
export function clockOf(doc: VideoDoc, x: VideoClip | VideoOverlay): number {
  if (!('fit' in x)) return overlayClock(x, clamp(now(), x.start, x.end))
  const p = placeClips(doc.clips).find((q) => q.clip.id === x.id)!
  return clipClock(p, clamp(now(), p.start, p.end))
}
/** Puts an item somewhere. Something that moves only gets there at the moment of the playhead. */
export const withPlace = (doc: VideoDoc, id: string, p: Partial<Place>): VideoDoc => withItem(doc, id, (x) => {
  if (x.stops?.length) return { ...x, stops: putStop(x, clockOf(doc, x), p) }
  const turned = p.angle === undefined ? {} : { angle: p.angle }
  return 'fit' in x ? { ...x, ...turned, offsetX: p.x ?? x.offsetX, offsetY: p.y ?? x.offsetY } : { ...x, ...turned, x: p.x ?? x.x, y: p.y ?? x.y }
})
/** Without places it stands still again, where it is seen now. */
export const withStops = (doc: VideoDoc, id: string, stops: VideoStop[]): VideoDoc => withItem(doc, id, (x) => {
  if (stops.length) return { ...x, stops }
  const still = 'fit' in x ? clipNow(x, clockOf(doc, x)) : overlayNow(x, clockOf(doc, x))
  return { ...x, ...still, opacity: 'fit' in x ? undefined : x.opacity, stops: undefined }
})
/** Another speed, or a speed that changes. The same part of the file is used, so it lasts longer or shorter. */
export function withPace(doc: VideoDoc, id: string, p: Pick<VideoClip, 'speed' | 'ramp'>): VideoDoc {
  const next = { ...doc, clips: doc.clips.map((x) => (x.id === id ? { ...x, ...p } : x)), audio: doc.audio.map((x) => (x.id === id ? { ...x, ...p } : x)), overlays: doc.overlays.map((x) => (x.id === id ? { ...x, ...p, end: x.start + playedFor(p, x.in ?? 0, overlaySource(x, x.end)) } : x)) }
  return settle(next, id)
}
/** Ends a drag: whatever landed on another item moves to a free row, then the whole drag is one undo step. */
export function drop(id: string): void { set({ doc: settle(get().doc, id) }); commit() }

export function removeSelected(): void {
  const { doc, selected } = get()
  if (!selected || blocked()) return
  const without = <T extends { id: string }>(l: T[]) => l.filter((x) => x.id !== selected.id)
  change({ ...doc, clips: without(doc.clips), overlays: without(doc.overlays), audio: without(doc.audio) }, null)
}
export function duplicateSelected(): void {
  const { doc, selected } = get()
  if (!selected || blocked()) return
  const id = uid()
  if (selected.type === 'clip') change({ ...doc, clips: doc.clips.flatMap((c) => (c.id === selected.id ? [c, { ...c, id }] : [c])) }, { type: 'clip', id })
  else if (selected.type === 'overlay') change(settle({ ...doc, overlays: doc.overlays.flatMap((o) => (o.id === selected.id ? [o, { ...o, id, y: clamp(o.y + 0.08, 0, 1) }] : [o])) }, id), { type: 'overlay', id })
  else change(settle({ ...doc, audio: doc.audio.flatMap((a) => (a.id === selected.id ? [a, { ...a, id, start: audioEnd(a) }] : [a])) }, id), { type: 'audio', id })
}
export function splitSelected(): void {
  const { doc, selected } = get()
  if (blocked()) return
  const next = splitAt(doc, now(), selected) ?? (selected ? splitAt(doc, now(), null) : null)
  if (next) change(next)
  else toast('Move the playhead inside a clip to split it')
}
/** Takes some time out of every row that is not locked. */
export function cutPart(from: number, to: number): void {
  const { doc } = get(), next = cutOut(doc, from, to)
  if (next === doc) return
  change(next, null)
  getPlayer()?.seek(Math.min(from, duration(next)))
  toast(`${(to - from).toFixed(1)} seconds cut out`, undefined, { label: 'Undo', run: undo })
}
export function shiftClip(id: string, by: number): void {
  const { doc } = get()
  change({ ...doc, clips: moveClip(doc.clips, id, doc.clips.findIndex((c) => c.id === id) + by) })
}
export function muteSelected(): void {
  const { doc, selected } = get(), item = itemOf(doc, selected)
  if (!item || !selected || blocked()) return
  const p = { muted: !item.muted }
  if (selected.type === 'clip') patchClip(item.id, p)
  else if (selected.type === 'audio') patchAudio(item.id, p)
  else if ('kind' in item && item.kind === 'video') patchOverlay(item.id, p)
}

/** Takes a clip off the main track. It keeps its moment, and the clips after it close the gap. */
export function liftClip(id: string, track?: string, start?: number): void {
  const { doc, width, height } = get()
  const p = placeClips(doc.clips).find((x) => x.clip.id === id)
  if (!p) return
  const item = { ...clipToOverlay(p.clip, start ?? p.start, height / width), track }
  change(settle({ ...doc, clips: doc.clips.filter((c) => c.id !== id), overlays: [...doc.overlays, item] }, id), { type: 'overlay', id })
}
/** Puts a video or picture from a track into the main track, at the join nearest to where it was. */
export function lowerOverlay(id: string, index?: number): void {
  const { doc } = get(), o = doc.overlays.find((x) => x.id === id), clip = o && overlayToClip(o)
  if (!o || !clip) return
  const mid = o.start + clipLength(clip) / 2
  const at = index ?? placeClips(doc.clips).filter((p) => (p.start + p.end) / 2 < mid).length
  change({ ...doc, overlays: doc.overlays.filter((x) => x.id !== id), clips: [...doc.clips.slice(0, at), clip, ...doc.clips.slice(at)] }, { type: 'clip', id })
}

/** A small picture in the corner for as long as the video lasts. */
export function watermark(id: string): void {
  const { doc, width, height } = get(), o = doc.overlays.find((x) => x.id === id), long = duration({ ...doc, overlays: doc.overlays.filter((x) => x.id !== id) })
  if (!o || blocked()) return
  const w = Math.min(0.14, o.width), gap = Math.min(width, height) * 0.04, tall = w * (o.ratio ?? 1) * (width / height)
  change(settle({ ...doc, overlays: doc.overlays.map((x) => (x.id === id ? { ...x, start: 0, end: Math.max(long, 1), width: w, x: 1 - w / 2 - gap / width, y: tall / 2 + gap / height, opacity: 0.75, effect: 'none', exit: undefined, loop: undefined } : x)) }, id))
  toast('It is in the top right corner for the whole video', undefined, { label: 'Undo', run: undo })
}

/* Tracks */

export const newRow = (kind: TrackKind): void => { change(addTrack(get().doc, kind).doc) }
export const setRow = (id: string, p: Partial<VideoTrack>): void => { change(patchTrack(get().doc, id, p)) }
export const moveRow = (id: string, by: 1 | -1): void => { change(shiftTrack(get().doc, id, by)) }
export function deleteRow(id: string): void {
  const { doc } = get(), t = tracksOf(doc).find((x) => x.id === id)
  if (!t) return
  const held = [...doc.overlays, ...doc.audio].filter((x) => x.track === id).length
  change(removeTrack(doc, id), null)
  if (held) toast(`${t.name} and ${held} ${held === 1 ? 'item' : 'items'} removed`, undefined, { label: 'Undo', run: undo })
}
export function muteMain(muted: boolean): void { const { doc } = get(); change({ ...doc, clips: doc.clips.map((c) => (c.kind === 'video' ? { ...c, muted } : c)) }) }

/** A card in front of everything or behind it, which moves the rest along. */
export function addEnd(kind: 'intro' | 'outro', kit?: BrandKit): void {
  const { doc, title, width, height } = get(), long = duration(doc), logo = useLibrary.getState().assets.find((a) => a.id === kit?.files.logo[0] && !a.trashedAt)
  const next = insertPart(doc, endCard(kind, title, kit, logo, { width, height }), kind === 'intro' ? 0 : long), card = next.clips[kind === 'intro' ? 0 : next.clips.length - 1]
  change(next, { type: 'clip', id: card.id })
  getPlayer()?.seek((kind === 'intro' ? 0 : long) + 1)
  toast(kind === 'intro' ? 'An intro was put in front' : 'An outro was added at the end', undefined, { label: 'Undo', run: undo })
}

/* Subtitles */

/** Puts subtitles in that were made from speech. */
export function addHeard(cues: Cue[], into?: string): number {
  const { doc } = get(), next = addSubtitles(doc, cues, into), added = next.overlays.length - doc.overlays.length
  if (added) change(next, { type: 'overlay', id: next.overlays[doc.overlays.length].id })
  return added
}

/** Gives back the row they went to. */
export async function importSubtitles(file: File): Promise<string | undefined> {
  const cues = parseSubtitles(await file.text())
  if (!cues.length) { toast(`${file.name} has no subtitles in it. Pick an .srt or .vtt file.`, 'error'); return }
  const { doc } = get(), next = addSubtitles(doc, cues)
  const added = next.overlays.length - doc.overlays.length
  if (!added) { toast('All of these subtitles start after the video ends', 'error'); return }
  const first = next.overlays[doc.overlays.length]
  change(next, { type: 'overlay', id: first.id })
  getPlayer()?.seek(first.start + 0.05)
  toast(added < cues.length ? `${added} of ${cues.length} subtitles added. The rest start after the video ends.` : `${added} ${added === 1 ? 'subtitle' : 'subtitles'} added`, 'success')
  return first.track
}
export function newSubtitles(name: string): string { const { doc, track } = subtitleRow(get().doc, name); change(doc); return track.id }
/** A subtitle at the playhead. When another one is there already, it comes right after that one. */
export function addSubtitle(track?: string): void {
  let { doc } = get(), row = subtitleTracks(doc).find((t) => t.id === track) ?? subtitleTracks(doc)[0]
  if (!row) { const made = subtitleRow(doc); doc = made.doc; row = made.track }
  const on = doc.overlays.filter((o) => o.track === row.id).sort((a, b) => a.start - b.start)
  let start = now()
  for (const o of on) if (start < o.end - 0.001 && start + MIN_LENGTH > o.start) start = o.end
  const like = on.findLast((o) => o.role === 'subtitle'), next = on.find((o) => o.start >= start)?.start ?? Infinity
  const item: VideoOverlay = { id: uid(), kind: 'text', x: 0.5, y: 0.86, width: 0.86, opacity: 1, effect: 'none', ...SUBTITLE, ...(like ? lookOfText(like) : {}), role: 'subtitle', text: 'Type what is said', track: row.id, start, end: Math.min(start + 2, next) }
  change({ ...doc, overlays: [...doc.overlays, item] }, { type: 'overlay', id: item.id })
  getPlayer()?.seek(start + 0.01)
}
/** Moves one whole set in time. What would start before the video starts there. */
export function moveSubtitles(track: string, by: number): void {
  const { doc } = get()
  change({ ...doc, overlays: doc.overlays.flatMap((o) => { if (o.track !== track) return [o]; const end = o.end + by, start = Math.max(0, o.start + by); return end - start < MIN_LENGTH ? [] : [{ ...o, start, end }] }) })
}
const lookOfText = ({ fontFamily, fontWeight, fontSize, italic, align, color, background, spacing, leading, outline, shade, x, y, width, opacity, effect, exit }: VideoOverlay) => ({ fontFamily, fontWeight, fontSize, italic, align, color, background, spacing, leading, outline, shade, x, y, width, opacity, effect, exit })
/** Gives every subtitle of the same set the look and place of this one. */
export function styleSubtitles(from: VideoOverlay): void {
  const { doc } = get(), look = lookOfText(from)
  change({ ...doc, overlays: doc.overlays.map((o) => (o.role === 'subtitle' && o.track === from.track ? { ...o, ...look } : o)) })
}

/** A dark card at the end with names that go up through the picture. Whoever has to be named for things from the library is in it. */
export function addCredits(): void {
  const { doc, title } = get(), long = duration(doc), row = uid(), named = sourcesIn(doc, useLibrary.getState().assets), lines = named.map((s) => `${s.name}\n${s.author || 'Unknown'}${s.credit ? `, ${s.licence}` : ''}`)
  const text = [title || 'The title', 'Made by\nYour name', ...(lines.length ? [`With\n${lines.join('\n\n')}`] : ['With thanks to\nEveryone who helped']), 'Thank you for watching'].join('\n\n'), seconds = Math.min(40, Math.max(8, text.split('\n').length * 0.9))
  const roll: VideoOverlay = { id: uid(), kind: 'text', role: 'credits', roll: true, track: row, start: 0, end: seconds, x: 0.5, y: 0.5, width: 0.8, opacity: 1, effect: 'none', text, fontFamily: 'Poppins', fontWeight: 500, fontSize: 48, leading: 1.5, align: 'center', color: '#ffffff' }
  const next = insertPart(doc, { background: '#000000', clips: [{ ...colorClip('#000000'), name: 'End credits', out: seconds, sourceDuration: seconds }], overlays: [roll], audio: [], tracks: [{ id: row, kind: 'text', name: 'Credits' }] }, long), item = next.overlays.find((o) => o.role === 'credits' && o.start >= long - 0.01)
  change(next, item ? { type: 'overlay', id: item.id } : null)
  getPlayer()?.seek(long + seconds * 0.35)
  toast('Credits were added at the end. Make them longer to let them go slower.', undefined, { label: 'Undo', run: undo })
}
