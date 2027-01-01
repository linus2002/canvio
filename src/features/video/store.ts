import { create } from 'zustand'
import { History } from '@/editor/canvas/history'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { emptyVideo, loadContent, logActivity, saveContent, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { SaveStatus } from '@/stores/editor'
import type { Asset, BrandKit, TrackKind, VideoAudio, VideoClip, VideoDoc, VideoOverlay, VideoTrack } from '@/types'
import { canvasToBlob, clamp, debounce, uid } from '@/utils'
import { SUBTITLE, addSubtitles, audioFrom, clipFrom, colorClip, isPicture, overlayFrom } from './make'
import { usePlayback, type Player } from './player'
import { endCard } from './ends'
import { parseSubtitles, type Cue } from './subtitles'
import { audioEnd, clipLength, duration, moveClip, placeClips, splitAt, type Selected } from './timeline'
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

export function setSize(width: number, height: number): void { set({ width, height }); commit() }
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
  const { doc } = get(), next = { ...doc, overlays: doc.overlays.map((x) => (x.id === id ? { ...x, ...p } : x)) }
  tweak('start' in p || 'end' in p || 'track' in p ? settle(next, id) : next)
}
export function patchAudio(id: string, p: Partial<VideoAudio>): void {
  const { doc } = get(), next = { ...doc, audio: doc.audio.map((x) => (x.id === id ? { ...x, ...p } : x)) }
  tweak('start' in p || 'in' in p || 'out' in p || 'track' in p ? settle(next, id) : next)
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
export function addHeard(cues: Cue[]): number {
  const { doc } = get(), next = addSubtitles(doc, cues), added = next.overlays.length - doc.overlays.length
  if (added) change(next, { type: 'overlay', id: next.overlays[doc.overlays.length].id })
  return added
}

export async function importSubtitles(file: File): Promise<void> {
  const cues = parseSubtitles(await file.text())
  if (!cues.length) { toast(`${file.name} has no subtitles in it. Pick an .srt or .vtt file.`, 'error'); return }
  const { doc } = get(), next = addSubtitles(doc, cues)
  const added = next.overlays.length - doc.overlays.length
  if (!added) { toast('All of these subtitles start after the video ends', 'error'); return }
  const first = next.overlays[doc.overlays.length]
  change(next, { type: 'overlay', id: first.id })
  getPlayer()?.seek(first.start + 0.05)
  toast(added < cues.length ? `${added} of ${cues.length} subtitles added. The rest start after the video ends.` : `${added} ${added === 1 ? 'subtitle' : 'subtitles'} added`, 'success')
}
export const addSubtitle = (): void => addOverlay({ kind: 'text', ...SUBTITLE, text: 'Type what is said' })
/** Gives every subtitle the look and place of this one. */
export function styleSubtitles(from: VideoOverlay): void {
  const { doc } = get()
  const { fontFamily, fontWeight, fontSize, italic, align, color, background, x, y, width, opacity, effect, exit } = from
  change({ ...doc, overlays: doc.overlays.map((o) => (o.role === 'subtitle' ? { ...o, fontFamily, fontWeight, fontSize, italic, align, color, background, x, y, width, opacity, effect, exit } : o)) })
}
