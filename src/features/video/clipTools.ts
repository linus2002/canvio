import { create } from 'zustand'
import { ExportCancelled } from '@/editor/export/movie'
import { assetUrl, createImageAsset, getAsset, loadImageElement, probeMedia, saveAsset } from '@/services/assets'
import { report } from '@/services/problems'
import { addAssets, emptyVideo, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { Asset, VideoAudio, VideoClip, VideoOverlay } from '@/types'
import { canvasToBlob, downloadBlob, errorMessage, safeFileName, uid } from '@/utils'
import { Compositor, overlayBox, type Picture } from './compositor'
import { levelsOf } from './levels'
import { offsetBetween } from './lineUp'
import { LEVEL_RATE } from './loudness'
import { pageReader, pictureAt } from './exportVideo'
import { colorAround, edgeColor } from './keying'
import { clipFrom } from './make'
import { runJob } from './mediaJobs'
import { clipNow, overlayNow, rebase } from './moves'
import { playedFor, sourceAfter } from './ramp'
import { canFill, fillAll, placesIn } from './places'
import { pickAssets } from '@/features/assets/workspace'
import { usePlayback } from './player'
import { insertPart } from './ripple'
import { clipToOverlay, settle } from './rows'
import { addSound, blocked, change, getPlayer, itemOf, undo, useVideo } from './store'
import { MIN_LENGTH, audioEnd, audioLength, clipLength, duration, overlaySource, placeClips, sourceTime } from './timeline'

/* Tools that need the file behind a clip, not just its place on the timeline. */

type Film = VideoClip | VideoOverlay
const { getState: get } = useVideo
const now = () => usePlayback.getState().time
const isClip = (x: Film): x is VideoClip => 'fit' in x
const find = (id: string): Film | undefined => get().doc.clips.find((c) => c.id === id) ?? get().doc.overlays.find((o) => o.id === id)
/** The stretch of its file that an item plays. */
export const spanOf = (x: Film): { from: number; to: number } => isClip(x) ? { from: x.in, to: x.out } : { from: x.in ?? 0, to: overlaySource(x, x.end) }
/** The moment of the timeline where an item is on screen: the playhead when it is there, or else its middle. */
export function momentOf(x: Film): number {
  const p = isClip(x) ? placeClips(get().doc.clips).find((q) => q.clip.id === x.id)! : x, t = now()
  return t >= p.start && t < p.end ? t : (p.start + p.end) / 2
}
function put(id: string, p: Partial<VideoClip> & Partial<VideoOverlay>): void {
  const { doc } = get()
  change({ ...doc, clips: doc.clips.map((c) => (c.id === id ? { ...c, ...p } as VideoClip : c)), overlays: doc.overlays.map((o) => (o.id === id ? { ...o, ...p } as VideoOverlay : o)) })
}

/* Work that takes a while. One thing at a time, shown with a way to stop it. */

export const useJob = create<{ label: string; share: number; stop: () => void } | { label: '' }>(() => ({ label: '' }))
async function slow(label: string, work: (tell: (share: number) => void, signal: AbortSignal) => Promise<void>): Promise<void> {
  if (useJob.getState().label) { toast('Something else is still being made. Wait for it, or stop it first.'); return }
  const off = new AbortController()
  useJob.setState({ label, share: 0, stop: () => off.abort() }, true)
  try { await work((share) => useJob.setState({ share }), off.signal) } catch (e) {
    if (!(e instanceof ExportCancelled)) { report('export', e); toast(errorMessage(e), 'error') }
  } finally { useJob.setState({ label: '' }, true) }
}

/* Backwards */

/** Copies made since the page was opened, so turning a clip back and forth does not make them again. */
const made = new Map<string, string>()

/** The same stretch in the other direction. In a copy, time runs from the end of the original to its start. */
export const turned = (at: { from: number; to: number }, r: { in: number; out: number }): { in: number; out: number } => ({ in: Math.max(0, r.out - at.to), out: r.out - at.from })

/** How something gets to a place belongs to the way there, so it changes hands when the way is turned around. */
const turnPoints = <T extends { at: number; ease?: string }>(l: T[] | undefined, by: number): T[] | undefined => l?.map((p, i) => ({ ...p, at: by - p.at, ...(l.some((q) => q.ease) ? { ease: l[i + 1]?.ease } : {}) })).reverse()
export const backwards = (x: Film, by: number) => ({ line: turnPoints(x.line, by), ramp: turnPoints(x.ramp, by), stops: turnPoints(x.stops, by) })

export async function reverseItem(id: string): Promise<void> {
  const x = find(id)
  if (!x?.assetId || x.kind !== 'video' || blocked()) return
  // In the copy everything that goes by its moments runs the other way too.
  const at = spanOf(x), set = (assetId: string, from: number, to: number, sourceDuration: number, reversed: VideoClip['reversed']) => put(id, { assetId, in: from, sourceDuration, reversed, ...backwards(x, (reversed ?? x.reversed)!.out), ...(isClip(x) ? { out: to } : {}) })
  if (x.reversed) { const r = x.reversed, back = turned(at, r); set(r.assetId, back.in, back.out, r.sourceDuration, undefined); return }
  const was = { assetId: x.assetId, in: at.from, out: at.to, sourceDuration: x.sourceDuration ?? at.to }, key = `${was.assetId} ${at.from.toFixed(3)} ${at.to.toFixed(3)}`, project = get().id
  const known = useLibrary.getState().assets.find((a) => a.id === made.get(key) && !a.trashedAt)
  if (known) { set(known.id, 0, Math.min(at.to - at.from, known.duration ?? Infinity), known.duration ?? at.to - at.from, was); return }
  const a = await getAsset(was.assetId), name = x.name ?? a?.name ?? 'Video'
  if (!a) { toast('The file of this clip is missing', 'error'); return }
  await slow(`Turning ${name} around`, async (tell, signal) => {
    const blob = await runJob<Blob>({ kind: 'reverse', file: a.blob, name, from: at.from, to: at.to, film: true }, tell, signal), facts = await probeMedia(blob, 'video'), stamp = Date.now()
    const copy = await saveAsset({ id: uid(), name: `${name} (reversed)`.slice(0, 120), type: 'video', mime: blob.type, size: blob.size, source: 'made', createdAt: stamp, updatedAt: stamp, blob, ...facts })
    addAssets([copy])
    made.set(key, copy.id)
    // The clip may have been trimmed or removed, or another project opened, while this was made.
    const y = get().id === project ? find(id) : undefined
    if (!y || y.assetId !== was.assetId || y.reversed) { toast('The reversed copy is in your library'); return }
    const keep = spanOf(y), there = turned({ from: Math.max(at.from, keep.from), to: Math.min(at.to, keep.to) }, { in: at.from, out: at.to }), long = facts.duration
    if (there.out - there.in < MIN_LENGTH) { toast('The reversed copy is in your library'); return }
    set(copy.id, there.in, Math.min(there.out, long), long, was)
  })
}

/* Sound on its own */

async function hasSound(blob: Blob): Promise<boolean> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) })
  try { return !!(await input.getPrimaryAudioTrack()) } catch { return false } finally { input.dispose() }
}
/** Puts the sound of a clip on a row of its own, under the same picture, and silences the clip. */
export async function detachSound(id: string): Promise<void> {
  const x = find(id)
  if (!x?.assetId || x.kind !== 'video' || blocked()) return
  const a = await getAsset(x.assetId)
  if (!a) { toast('The file of this clip is missing', 'error'); return }
  if (!(await hasSound(a.blob))) { toast('This video has no sound'); return }
  const { doc } = get(), y = find(id)
  if (!y || y.assetId !== x.assetId) return
  const at = spanOf(y), item: VideoAudio = { id: uid(), assetId: a.id, name: `Sound of ${y.name ?? a.name}`, start: isClip(y) ? placeClips(doc.clips).find((p) => p.clip.id === id)!.start : y.start, in: at.from, out: at.to, sourceDuration: y.sourceDuration ?? at.to, volume: y.volume || 1, line: y.line, speed: y.speed, ramp: y.ramp, fadeIn: y.fadeIn, fadeOut: y.fadeOut }
  const silent = <T extends { id: string }>(l: T[]) => l.map((o) => (o.id === id ? { ...o, muted: true } : o))
  change(settle({ ...doc, clips: silent(doc.clips), overlays: silent(doc.overlays), audio: [...doc.audio, item] }, item.id), { type: 'audio', id: item.id })
  toast('The sound has its own row now. The clip itself is muted.', undefined, { label: 'Undo', run: undo })
}
/** Only what can be heard in a film. */
export async function addSoundOf(a: Asset): Promise<void> {
  const file = a.type === 'video' ? await getAsset(a.id) : undefined
  if (file && !(await hasSound(file.blob))) toast(`${a.name} has no sound`)
  else addSound(a)
}

/** Moves a second recording of the same moment, such as another camera or a separate microphone, to where both sound the same. */
export async function lineUp(id: string): Promise<void> {
  const { doc } = get(), x = doc.overlays.find((o) => o.id === id) ?? doc.audio.find((a) => a.id === id)
  if (!x?.assetId || blocked()) return
  const plain = (y: { speed?: number; ramp?: unknown[] }) => (y.speed ?? 1) === 1 && !y.ramp?.length
  const end = 'kind' in x ? x.end : audioEnd(x), others = [
    ...placeClips(doc.clips).filter((p) => p.clip.kind === 'video').map((p) => ({ assetId: p.clip.assetId!, name: p.clip.name, start: p.start, end: p.end, in: p.clip.in, plain: plain(p.clip), main: 1 })),
    ...doc.overlays.filter((o) => o.kind === 'video').map((o) => ({ assetId: o.assetId!, name: o.name ?? 'the video', start: o.start, end: o.end, in: o.in ?? 0, plain: plain(o), main: 0, id: o.id })),
    ...doc.audio.map((a) => ({ assetId: a.assetId, name: a.name, start: a.start, end: audioEnd(a), in: a.in, plain: plain(a), main: 0, id: a.id })),
  ].filter((o) => !('id' in o && o.id === id) && o.assetId !== x.assetId && o.plain)
  // The main track comes first, and then whatever it has the most time in common with.
  const near = (o: { start: number; end: number }) => Math.min(o.end, end) - Math.max(o.start, x.start), to = others.sort((a, b) => b.main - a.main || near(b) - near(a))[0]
  if (!plain(x)) { toast('Set its speed to Normal first'); return }
  if (!to) { toast('There is nothing else with sound to line it up with. Clips at another speed do not count.'); return }
  await slow(`Listening to ${x.name ?? 'the recording'} and ${to.name}`, async (tell, signal) => {
    const a = await levelsOf(to.assetId)
    tell(0.4)
    const b = await levelsOf(x.assetId!)
    if (signal.aborted) throw new ExportCancelled()
    if (!a || !b) { toast(`${a ? x.name ?? 'This recording' : to.name} has no sound to compare`); return }
    tell(0.7)
    await new Promise((r) => setTimeout(r, 30))
    // Ten minutes are plenty to recognise a moment, and keep this quick.
    const first = Math.floor(to.in * LEVEL_RATE), most = 600 * LEVEL_RATE, by = offsetBetween(a.subarray(first, Math.min(first + most, Math.ceil((to.in + to.end - to.start) * LEVEL_RATE))), b.subarray(0, most))
    if (by === null) { toast(`These two do not clearly sound alike, so nothing was moved`); return }
    const { doc: latest } = get(), y = latest.overlays.find((o) => o.id === id) ?? latest.audio.find((o) => o.id === id)
    if (!y) return
    const start = to.start + by + (y.in ?? 0), early = Math.max(0, -start), at = { start: start + early, in: (y.in ?? 0) + early }
    if (('kind' in y ? y.end - y.start : audioLength(y)) - early < MIN_LENGTH) { toast('It belongs before the start of the video, so it cannot be lined up'); return }
    const next = { ...latest, overlays: latest.overlays.map((o) => (o.id === id ? { ...o, ...at, end: at.start + o.end - o.start - early } : o)), audio: latest.audio.map((o) => (o.id === id ? { ...o, ...at } : o)) }
    change(settle(next, id))
    toast(`Lined up with ${to.name}`, 'success', { label: 'Undo', run: undo })
  })
}

/* Picture in picture */

export type Spot = 'nw' | 'ne' | 'sw' | 'se' | 'all'
/** Puts a picture in a corner, a third as wide as the video, or makes it cover everything. */
export function putInPlace(id: string, spot: Spot): void {
  const { doc } = get(), o = doc.overlays.find((x) => x.id === id), p = getPlayer()
  if (!o || !p || blocked()) return
  const { width: w, height: h } = p.canvas, b = overlayBox(p.canvas.getContext('2d')!, o, w, h, p.picture(o)), tall = b.h / b.w, edge = 0.04 * Math.min(w, h)
  const wide = spot === 'all' ? Math.max(w, h / tall) : Math.min(w * 0.34, (h * 0.45) / tall), side = (near: boolean, all: number, own: number) => (near ? edge + own / 2 : all - edge - own / 2) / all
  put(id, { width: wide / w, angle: 0, ...(spot === 'all' ? { x: 0.5, y: 0.5 } : { x: side(spot[1] === 'w', w, wide), y: side(spot[0] === 'n', h, wide * tall) }) })
}

/* Single frames */

/** One frame of the footage itself, without the look of the clip. */
async function rawFrame(x: Film, at: number): Promise<HTMLCanvasElement | null> {
  const draw = (p: Picture) => { const c = document.createElement('canvas'); c.width = Math.round(p.width); c.height = Math.round(p.height); c.getContext('2d')!.drawImage(p.source, 0, 0, c.width, c.height); return c }
  if (x.kind === 'image') { const url = x.assetId && await assetUrl(x.assetId), img = url && await loadImageElement(url).catch(() => null); return img ? draw({ source: img, width: img.naturalWidth, height: img.naturalHeight }) : null }
  const a = x.assetId ? await getAsset(x.assetId) : undefined
  if (!a) return null
  const r = await pageReader(a.blob, a.name)
  try { const p = await r.at(at); return p ? draw(p) : null } finally { await r.close() }
}
const sourceNow = (x: Film, t: number) => isClip(x) ? sourceTime(placeClips(get().doc.clips).find((p) => p.clip.id === x.id)!, t) : overlaySource(x, t)

const HOLD = 2
/** Stops the picture at the playhead for a moment. What comes after it moves along. */
export async function freezeFrame(): Promise<void> {
  const { selected, doc } = get(), t = now(), here = placeClips(doc.clips).filter((p) => t >= p.start && t < p.end).at(-1)
  const chosen = itemOf(doc, selected), x = chosen && 'kind' in chosen && chosen.kind === 'video' ? chosen : selected && selected.type !== 'clip' ? undefined : here?.clip
  const on = x && (isClip(x) ? placeClips(doc.clips).find((p) => p.clip.id === x.id)! : x)
  if (!x || !on || x.kind !== 'video' || t < on.start || t >= on.end) { toast('Move the playhead to the moment of a video clip that should stand still'); return }
  if (blocked()) return
  const project = get().id
  try {
    const c = await rawFrame(x, sourceNow(x, t))
    if (!c) throw new Error('The file of this clip is missing')
    const blob = await canvasToBlob(c, 'image/webp', 0.95), a = await createImageAsset(blob, `${x.name ?? 'Video'} at ${t.toFixed(1)} s`, c.width, c.height)
    addAssets([a])
    const { doc: latest } = get(), y = find(x.id)
    if (get().id !== project || !y) return
    const quiet = { fadeIn: undefined, fadeOut: undefined, reversed: undefined, speed: undefined, ramp: undefined, stops: undefined, muted: undefined }
    if (isClip(y)) {
      const still: VideoClip = { ...clipNow(y, sourceNow(y, t)), ...quiet, id: uid(), kind: 'image', assetId: a.id, name: a.name, in: 0, out: HOLD, sourceDuration: HOLD, volume: 0, transition: { kind: 'none', duration: 0.6 }, slide: undefined }
      change(insertPart(latest, { ...emptyVideo(), clips: [still] }, t), { type: 'clip', id: still.id })
    } else {
      const still: VideoOverlay = { ...overlayNow(y, overlaySource(y, t)), ...quiet, id: uid(), kind: 'image', assetId: a.id, name: a.name, start: t, end: t + HOLD, in: undefined, sourceDuration: undefined, volume: undefined, effect: 'none', exit: undefined }
      const first = { ...y, end: t, exit: undefined, fadeOut: undefined }, rest: VideoOverlay = { ...y, id: uid(), start: t + HOLD, end: y.end + HOLD, in: overlaySource(y, t), effect: 'none', fadeIn: undefined }
      const parts = [...(t - y.start >= MIN_LENGTH ? [first] : []), still, ...(y.end - t >= MIN_LENGTH ? [rest] : [])]
      change(parts.reduce((d, p) => settle(d, p.id), { ...latest, overlays: latest.overlays.flatMap((o) => (o.id === y.id ? parts : [o])) }), { type: 'overlay', id: still.id })
    }
    getPlayer()?.seek(t + 0.05)
    toast(`The picture stands still for ${HOLD} seconds. Drag its end to make it longer.`, undefined, { label: 'Undo', run: undo })
  } catch (e) { report('export', e); toast(errorMessage(e), 'error') }
}

/** The picture at the playhead as it will look in the finished video. */
export async function frameNow(): Promise<{ canvas: HTMLCanvasElement; name: string } | null> {
  const { doc, width, height, title } = get()
  if (!duration(doc)) { toast('Add something to the video first'); return null }
  return { canvas: await pictureAt(doc, width, height, now()), name: `${title || 'Video'} at ${now().toFixed(1)} s` }
}
export async function keepFrame(where: 'library' | 'download'): Promise<Asset | undefined> {
  try {
    const f = await frameNow()
    if (!f) return
    const blob = await canvasToBlob(f.canvas, 'image/png')
    if (where === 'download') { downloadBlob(blob, `${safeFileName(f.name)}.png`); return }
    const a = await createImageAsset(blob, f.name, f.canvas.width, f.canvas.height)
    addAssets([a])
    return a
  } catch (e) { report('export', e); toast(errorMessage(e), 'error') }
}

/* Another file in the same place */

/** Puts files in the empty places of a template, starting with one of them. */
export function fillPlaces(files: Asset[], first?: string): boolean {
  const { doc } = get(), { doc: next, filled, again, left } = fillAll(doc, files, first)
  if (!filled) return false
  const open = placesIn(doc), at = open.find((p) => p.id === first) ?? open[0]
  change(next, first && filled === 1 ? { type: doc.clips.some((c) => c.id === first) ? 'clip' : 'overlay', id: first } : null)
  if (filled === 1) getPlayer()?.seek((at.start + at.end) / 2)
  if (left) toast(`All places are filled. ${left === 1 ? '1 file was' : `${left} files were`} not needed.`)
  else if (again) toast(filled === 1 ? `${files[0].name} is shorter than its place, so it plays again until the end` : `${again === 1 ? 'One video is' : `${again} videos are`} shorter than the place, so it plays again until the end`)
  return true
}
export const choosePlace = (first?: string): void => pickAssets({ title: first ? 'Choose what goes here' : 'Choose your videos and pictures', accepts: canFill, multiple: true, onPick: (l) => void fillPlaces(l, first) })

/** Puts another file where a clip is. Its time, look and movement stay. */
export function replaceMedia(id: string, a: Asset): void {
  const { doc } = get(), sound = doc.audio.find((x) => x.id === id)
  if (blocked()) return
  if (placesIn(doc).some((p) => p.id === id)) { fillPlaces([a], id); return }
  if (sound) { const long = a.duration ?? 1; change({ ...doc, audio: doc.audio.map((x) => (x.id === id ? { ...x, assetId: a.id, name: a.name, in: 0, out: Math.min(sound.out - sound.in, long), sourceDuration: long, line: undefined, ramp: rebase(sound.ramp, sound.in) } : x)) }); return }
  const x = find(id), fresh = clipFrom(a)
  if (!x || !fresh) return
  const film = fresh.kind === 'video', was = spanOf(x), pace = film ? { speed: x.speed, ramp: rebase(x.ramp, was.from) } : {}, had = isClip(x) ? clipLength(x) : x.end - x.start, long = film ? fresh.sourceDuration : Infinity, use = Math.min(sourceAfter(pace, 0, had), long)
  // A film counts moments of its file, a picture counts seconds on screen.
  const stops = x.kind === 'video' ? rebase(x.stops, was.from, film ? 1 : had / Math.max(0.01, was.to - was.from)) : x.stops
  const same = { kind: fresh.kind as 'video' | 'image', assetId: a.id, name: a.name, in: 0, sourceDuration: film ? long : had, reversed: undefined, crop: undefined, line: undefined, speed: undefined, ramp: undefined, ...pace, stops, volume: film ? x.volume || 1 : 0 }
  put(id, isClip(x) ? { ...same, out: use } : { ...same, end: x.start + playedFor(pace, 0, use), ...(a.width && a.height ? { ratio: a.height / a.width } : {}) })
  const now = playedFor(pace, 0, use)
  if (film && now < had - 0.05) toast(`${a.name} is shorter, so this part now lasts ${now.toFixed(1)} seconds`)
}

/** Lifts a clip to a track on top, where it looks the same, and puts something else in its place on the main track. */
export function putBehind(id: string, a: Asset): void {
  const { doc, width, height } = get(), p = placeClips(doc.clips).find((x) => x.clip.id === id), fresh = clipFrom(a)
  if (!p || !fresh) return
  const c = p.clip, source = useLibrary.getState().assets.find((x) => x.id === c.assetId), crop = { left: 0, top: 0, right: 0, bottom: 0, ...c.crop }
  const sw = (source?.width ?? width) * (1 - crop.left - crop.right), sh = (source?.height ?? height) * (1 - crop.top - crop.bottom)
  const k = (c.fit === 'cover' ? Math.max : Math.min)(width / sw, height / sh) * (c.zoom ?? 1), long = clipLength(c)
  const front: VideoOverlay = { ...clipToOverlay(c, p.start, height / width), width: (sw * k) / width, x: 0.5 + (c.offsetX ?? 0), y: 0.5 + (c.offsetY ?? 0), stops: c.stops?.map((s) => ({ ...s, x: 0.5 + s.x, y: 0.5 + s.y })) }
  // A short film behind a long clip plays again until the end.
  const back: VideoClip[] = [], one = fresh.kind === 'video' ? Math.max(MIN_LENGTH, fresh.sourceDuration) : long
  for (let left = long; left > 0.01; left -= one) {
    const part = Math.min(one, left)
    if (part < MIN_LENGTH && back.length) break
    back.push({ ...fresh, id: uid(), in: 0, out: part, sourceDuration: fresh.kind === 'video' ? fresh.sourceDuration : part, muted: fresh.kind === 'video' ? true : undefined, ...(back.length ? {} : { transition: c.transition }) })
  }
  change(settle({ ...doc, clips: doc.clips.flatMap((x) => (x.id === id ? back : [x])), overlays: [...doc.overlays, front] }, id), { type: 'overlay', id })
  toast(`${a.name} is behind it now, on the main track`, undefined, { label: 'Undo', run: undo })
}

/* Green screen */

/** What the clip shows right now without its look, small. Taken from the player when it has the frame. */
export async function look(x: Film, edge = 96): Promise<ImageData | null> {
  const p = getPlayer(), live = x.kind === 'video' ? p?.frames(x.id, 0) : isClip(x) ? p?.stills.get(x.assetId ?? '') : p?.picture(x)
  const pic = live ?? await rawFrame(x, sourceNow(x, momentOf(x))).catch(() => null)
  if (!pic) return null
  const source = 'source' in pic ? pic.source : pic, k = edge / Math.max(pic.width, pic.height), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  c.width = Math.max(1, Math.round(pic.width * k)); c.height = Math.max(1, Math.round(pic.height * k))
  g.drawImage(source, 0, 0, c.width, c.height)
  return g.getImageData(0, 0, c.width, c.height)
}
export async function findKeyColor(x: Film): Promise<string | null> { const img = await look(x); return img && edgeColor(img) }

/** While this is set, the next click on the preview takes a colour from the clip. */
export const usePick = create<{ id: string; done: (color: string) => void } | { id: '' }>(() => ({ id: '' }))
export const stopPicking = (): void => usePick.setState({ id: '' }, true)

/** The colour of one item at a point of the frame, from 0 to 1, before anything was done to its colours. */
export function colorAt(id: string, fx: number, fy: number): string | null {
  const player = getPlayer(), { doc } = get(), x = find(id)
  if (!player || !x) return null
  const plain = { adjust: undefined, look: undefined, key: undefined, fadeIn: undefined, fadeOut: undefined }, w = player.canvas.width, h = player.canvas.height, t = momentOf(x)
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  c.width = w; c.height = h
  const clips = isClip(x) ? doc.clips.map((o) => (o.id === id ? { ...o, ...plain, behind: undefined } : o)) : []
  new Compositor().draw(g, w, h, { ...doc, tracks: undefined, clips, overlays: isClip(x) ? [] : [{ ...x, ...plain, track: undefined, effect: 'none', exit: undefined, loop: undefined, opacity: 1 }] }, placeClips(clips), t, player.frames, player.stills)
  const r = 2, px = Math.min(w - r * 2 - 1, Math.max(0, Math.round(fx * w) - r)), py = Math.min(h - r * 2 - 1, Math.max(0, Math.round(fy * h) - r))
  return colorAround(g.getImageData(px, py, r * 2 + 1, r * 2 + 1))
}
