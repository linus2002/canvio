import { create } from 'zustand'
import { report } from '@/services/problems'
import { room, storageErrorMessage } from '@/services/storage'
import type { DesignMeta, VideoDoc } from '@/types'
import { errorMessage, uid } from '@/utils'
import { putVideo } from '@/features/video/bridge'
import { slideParts } from '@/features/video/ripple'
import { Deck, readDeck } from './deck'
import { finishRecording, videoOf } from './finish'
import { layoutOf, newLook, type LayoutId, type Look } from './layouts'
import { dropDraft, holdDraft, saveDraft, savePiece, type Draft, type Into, type PieceTrack, type TrackKey } from './pieces'
import { pickMime, qualityOf, timeLeft, whyNot, type QualityId } from './support'

/* One recording at a time: the streams, the recorders and the clock. The screen, the camera and the microphone are
   recorded to files of their own. Nothing is drawn meanwhile, so recording goes on when this window is out of sight. */

export type Phase = 'setup' | 'countdown' | 'recording' | 'paused' | 'saving' | 'done' | 'failed'
export interface Device { id: string; name: string }
export interface Sound { noise: boolean; echo: boolean; level: boolean }
interface Session {
  phase: Phase
  title: string
  look: Look
  quality: QualityId
  countdown: boolean
  /** Seconds still to count before it starts. */
  count: number
  screen: MediaStream | null
  camera: MediaStream | null
  mic: MediaStream | null
  wantMic: boolean
  cameraId: string
  micId: string
  cameras: Device[]
  mics: Device[]
  sound: Sound
  /** The camera can blur what is behind you by itself. */
  blur: boolean | null
  quiet: boolean
  note: string | null
  seconds: number
  bytes: number
  /** Seconds that still fit in this browser, when it says. */
  left: number | null
  progress: { share: number; label: string }
  made: DesignMeta | null
  /** The recording as it was before a new take went in. */
  before: VideoDoc | null
  error: string | null
  /** The presentation that is recorded in the place of the screen, and the slide that is on. */
  deck: Deck | null
  slide: number
  /** Only one slide is recorded again, for this recording. */
  into: Into | null
}
const START: Session = {
  phase: 'setup', title: '', look: newLook('bubble'), quality: 'good', countdown: true, count: 0, screen: null, camera: null, mic: null, wantMic: true, cameraId: '', micId: '', cameras: [], mics: [],
  sound: { noise: true, echo: true, level: true }, blur: null, quiet: false, note: null, seconds: 0, bytes: 0, left: null, progress: { share: 0, label: '' }, made: null, before: null, error: null, deck: null, slide: 0, into: null,
}
export const useSession = create<Session>(() => START)
const { getState: get, setState: set } = useSession

export const isLive = (p: Phase = get().phase): boolean => p === 'countdown' || p === 'recording' || p === 'paused'
const halt = (s: MediaStream | null) => s?.getTracks().forEach((t) => { t.onended = null; t.stop() })
const say = (note: string | null) => set({ note })

/* Devices */

async function listDevices(): Promise<void> {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => [])
  const pick = (kind: MediaDeviceKind, word: string) => all.filter((d) => d.kind === kind && d.deviceId).map((d, i) => ({ id: d.deviceId, name: d.label || `${word} ${i + 1}` }))
  set({ cameras: pick('videoinput', 'Camera'), mics: pick('audioinput', 'Microphone') })
}

export async function openScreen(): Promise<void> {
  const q = qualityOf(get().quality), ask = { video: { frameRate: { ideal: q.fps, max: q.fps }, width: { max: q.edge }, height: { max: q.edge } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include', surfaceSwitching: 'include', selfBrowserSurface: 'exclude' } as DisplayMediaStreamOptions
  // Chrome would otherwise jump to what was chosen before the recording is started.
  const Controller = (window as { CaptureController?: new () => { setFocusBehavior: (b: string) => void } }).CaptureController
  const controller = Controller && new Controller()
  try { controller?.setFocusBehavior('no-focus-change') } catch { /* Whole screens have no window to jump to. */ }
  let s: MediaStream
  try { s = await navigator.mediaDevices.getDisplayMedia({ ...ask, ...(controller ? { controller } : {}) } as DisplayMediaStreamOptions) } catch (e) { const why = whyNot(e, 'screen'); if (why) say(why); return }
  if (get().phase !== 'setup') { halt(s); return }
  closeScreen()
  const [video] = s.getVideoTracks()
  // Letters matter more than smooth movement.
  if ('contentHint' in video) video.contentHint = 'detail'
  video.onended = () => { if (isLive()) { say('Sharing was stopped, so the recording ended.'); void stop() } else set({ screen: null }) }
  set({ screen: s, note: null })
}
export const closeScreen = (): void => { get().deck?.close(); halt(get().screen); set({ screen: null, deck: null }) }

/* Slides */

let asking = ''
/** Puts a presentation in the place of the screen. With `into`, only that slide is recorded, laid out as it was. */
export async function openDeck(id: string, into: Into | null = null): Promise<void> {
  if (get().phase !== 'setup' || asking === id) return
  asking = id
  try {
    const d = await readDeck(id)
    if (!d) { say('This presentation is gone, or has no pages.'); return }
    const old = into && (await videoOf(into.id)), part = old && slideParts(old).find((p) => p.clips.includes(into.clip)), page = part ? d.pages.findIndex((p) => p.id === part.page) : 0
    if (into && (!part || page < 0)) { say(part ? 'This slide is no longer in the presentation.' : 'This part is no longer in the recording.'); return }
    if (get().phase !== 'setup') return
    const k = 1920 / Math.max(d.width, d.height), { look } = get()
    if (old?.deck) set({ look: old.deck.look })
    else set({ look: { ...(layoutOf(look.layout).screen ? look : newLook('bubble')), width: Math.round((d.width * k) / 2) * 2, height: Math.round((d.height * k) / 2) * 2 } })
    place({ id, ...d }, page)
    set({ into })
  } catch (e) { say(errorMessage(e)) } finally { asking = '' }
}
function place(d: Pick<Deck, 'id' | 'title' | 'pages' | 'width' | 'height'>, at: number): void {
  const q = qualityOf(get().quality)
  closeScreen()
  const deck = new Deck(d.id, d.title, d.pages, d.width, d.height, q.edge, Math.min(30, q.fps), at, mark)
  set({ deck, screen: deck.stream, slide: deck.at })
}
/** Remembers when a slide came on, so the recording can be cut there. */
function mark(i: number): void {
  const w = work, { phase, deck } = get()
  if (!w?.draft.deck || !deck || (phase !== 'recording' && phase !== 'paused')) return
  const { id, name } = deck.pages[i]
  w.draft.deck.marks.push({ at: elapsed(w), page: id, name })
  void saveDraft({ ...w.draft }).catch(() => undefined)
}
/** Another slide. Not while only one is recorded again. */
export function goSlide(i: number): void {
  const { deck, into, phase } = get()
  if (!deck || into || phase === 'saving' || !deck.go(i)) return
  set({ slide: deck.at })
}
export function setQuality(quality: QualityId): void { set({ quality }); const { deck, phase } = get(); if (deck && phase === 'setup') place(deck, deck.at) }

export async function openCamera(id = get().cameraId): Promise<void> {
  const q = qualityOf(get().quality)
  let s: MediaStream
  try { s = await navigator.mediaDevices.getUserMedia({ video: { ...(id ? { deviceId: { exact: id } } : { facingMode: 'user' }), width: { ideal: get().look.layout === 'camera' ? Math.min(1920, q.edge) : 1280 }, height: { ideal: get().look.layout === 'camera' ? 1080 : 720 }, frameRate: { ideal: Math.min(30, q.fps) } } }) } catch (e) { say(whyNot(e, 'camera')); return }
  if (get().phase !== 'setup') { halt(s); return }
  halt(get().camera)
  const [t] = s.getVideoTracks(), can = (t.getCapabilities?.() as { backgroundBlur?: boolean[] } | undefined)?.backgroundBlur
  t.onended = () => { if (isLive()) say('The camera stopped. The rest is still being recorded.'); else set({ camera: null }) }
  set({ camera: s, cameraId: t.getSettings().deviceId ?? id, blur: can?.includes(true) && can.includes(false) ? !!(t.getSettings() as { backgroundBlur?: boolean }).backgroundBlur : null, note: null })
  await listDevices()
}
export const closeCamera = (): void => { halt(get().camera); set({ camera: null, blur: null }) }
export async function setBlur(on: boolean): Promise<void> {
  const t = get().camera?.getVideoTracks()[0]
  try { await t?.applyConstraints({ backgroundBlur: on } as MediaTrackConstraints); set({ blur: on }) } catch { say('The camera could not change its background.') }
}

export async function openMic(id = get().micId): Promise<void> {
  const { noise, echo, level } = get().sound
  let s: MediaStream
  try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), noiseSuppression: noise, echoCancellation: echo, autoGainControl: level } }) } catch (e) { set({ wantMic: false }); say(whyNot(e, 'microphone')); return }
  if (get().phase !== 'setup') { halt(s); return }
  halt(get().mic)
  const [t] = s.getAudioTracks()
  t.onended = () => { if (isLive()) say('The microphone stopped. The rest is still being recorded.'); else set({ mic: null }) }
  set({ mic: s, micId: t.getSettings().deviceId ?? id, wantMic: true, quiet: false, note: null })
  await listDevices()
}
export const closeMic = (): void => { halt(get().mic); set({ mic: null, wantMic: false }) }
export function setSound(p: Partial<Sound>): void { set((s) => ({ sound: { ...s.sound, ...p } })); if (get().mic) void openMic() }
/** Silence instead of your voice, without a gap in the recording. */
export function setQuiet(quiet: boolean): void { get().mic?.getAudioTracks().forEach((t) => { t.enabled = !quiet }); set({ quiet }) }

export function setLayout(id: LayoutId): void {
  const { look } = get(), l = layoutOf(id), fresh = newLook(id, look)
  set({ look: { ...fresh, camera: { ...fresh.camera, mirror: look.camera.mirror } } })
  if (!l.screen) closeScreen()
  if (!l.camera) closeCamera()
}
export const setLook = (p: Partial<Look>): void => set((s) => ({ look: { ...s.look, ...p } }))

/* Recording */

interface Running { rec: MediaRecorder; track: PieceTrack; n: number; ended: Promise<void> }
interface Work { draft: Draft; running: Running[]; letGo: () => void; writes: Promise<unknown>; /** When the clock last started, and what it showed then. */ from: number; before: number; full: boolean; free: number | null; hush?: AudioContext; timer?: ReturnType<typeof setInterval>; wake?: WakeLockSentinel }
let work: Work | null = null
let counting: ReturnType<typeof setTimeout> | undefined

const elapsed = (w: Work) => w.before + (get().phase === 'recording' ? (performance.now() - w.from) / 1000 : 0)
const defaultTitle = () => `${get().deck?.title ?? (layoutOf(get().look.layout).screen ? 'Screen recording' : 'Camera recording')}, ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`
const PIECE_MS = 3000

/** Sound without anything to hear. A screen that stands still sends no pictures, and its file would end with the last one. */
function silence(w: Work): MediaStreamTrack[] {
  const ctx = (w.hush = new AudioContext()), to = ctx.createMediaStreamDestination(), none = ctx.createConstantSource()
  none.offset.value = 0
  none.connect(to)
  none.start()
  void ctx.resume().catch(() => undefined)
  return to.stream.getAudioTracks()
}

/** What is still missing before it can start, or null. */
export function missing(s: Session = get()): string | null {
  const l = layoutOf(s.look.layout)
  if (l.screen && !s.screen) return s.deck === null && asking ? 'The slides are being opened' : 'Choose what to record first'
  if (!l.screen && !s.camera) return 'Turn your camera on first'
  return null
}

export function start(): void {
  if (get().phase !== 'setup' || missing()) return
  set({ phase: 'countdown', count: get().countdown ? 3 : 0, note: null })
  if (!get().countdown) { void begin(); return }
  const tick = () => { const n = get().count - 1; if (get().phase !== 'countdown') return; set({ count: n }); if (n > 0) counting = setTimeout(tick, 1000); else void begin() }
  counting = setTimeout(tick, 1000)
}

async function begin(): Promise<void> {
  const s = get(), q = qualityOf(s.quality), id = uid()
  const video = pickMime('video'), audio = pickMime('audio'), silent = pickMime('silent')
  try {
    if (!video || !audio || !silent) throw new Error('This browser cannot record. Use a current Chrome, Edge, Firefox or Safari.')
    const draft: Draft = { id, at: Date.now(), title: s.title.trim() || defaultTitle(), look: s.look, tracks: [], seconds: 0, bytes: 0, ...(s.deck ? { deck: { id: s.deck.id, marks: [] } } : {}), ...(s.into ? { into: s.into } : {}) }
    const letGo = (await holdDraft(id)) ?? (() => undefined)
    void navigator.storage?.persist?.().catch(() => false)
    const w: Work = (work = { draft, running: [], letGo, writes: Promise.resolve(), from: 0, before: 0, full: false, free: (await room())?.free ?? null })
    const live = (x: MediaStream | null) => x?.getTracks().filter((t) => t.readyState === 'live') ?? []
    const [screen, camera, mic] = [live(s.screen), live(s.camera), live(s.mic)]
    // With a camera, your voice goes into the same file, so lips and words cannot drift apart.
    const plan: { key: TrackKey; tracks: MediaStreamTrack[]; sound: PieceTrack['sound'] }[] = [
      ...(screen.length ? [screen.some((t) => t.kind === 'audio') ? { key: 'screen' as const, tracks: screen, sound: 'computer' as const } : { key: 'screen' as const, tracks: [...screen, ...silence(w)], sound: null }] : []),
      ...(camera.length ? [{ key: 'camera' as const, tracks: [...camera, ...mic], sound: mic.length ? 'mic' as const : null }] : []),
      ...(!camera.length && mic.length ? [{ key: 'mic' as const, tracks: mic, sound: 'mic' as const }] : []),
    ]
    w.running = plan.map(({ key, tracks, sound }): Running => {
      const size = tracks.find((t) => t.kind === 'video')?.getSettings(), area = ((size?.width ?? 1280) * (size?.height ?? 720)) / (1920 * 1080)
      const type = key === 'mic' ? audio : tracks.some((t) => t.kind === 'audio') ? video : silent
      const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: type, ...(key === 'mic' ? {} : { videoBitsPerSecond: Math.round(q.rate * 1e6 * Math.min(1.6, Math.max(0.35, area ** 0.75))) }), audioBitsPerSecond: 160_000 })
      const track: PieceTrack = { key, mime: rec.mimeType || type, start: 0, sound }
      const ended = new Promise<void>((ok) => { rec.onstop = () => ok() })
      const r: Running = { rec, track, n: 0, ended }
      rec.ondataavailable = (e) => { if (e.data.size) keep(w, r, e.data) }
      rec.onerror = (e) => { report('recording', (e as Event & { error?: unknown }).error ?? 'recorder'); say('Something interrupted the recording. What was recorded is safe.'); void stop() }
      return r
    })
    draft.tracks = w.running.map((r) => r.track)
    await saveDraft(draft)
    // Cancelled in the last moment, before anything was recorded.
    if (work !== w || get().phase !== 'countdown') { letGo(); if (work === w) work = null; void dropDraft(id).catch(() => undefined); return }
    // The first slide starts from its first moment, with its animations.
    if (s.deck) { await s.deck.again(); const { id: page, name } = s.deck.pages[s.deck.at]; draft.deck!.marks = [{ at: 0, page, name }] }
    // Files count from this moment. The browser's own word that it started can come seconds later, when nothing moves on the screen.
    w.from = performance.now()
    for (const r of w.running) { r.track.start = (performance.now() - w.from) / 1000; r.rec.start(PIECE_MS) }
    set({ phase: 'recording', seconds: 0, bytes: 0, note: null, left: null })
    w.timer = setInterval(() => tick(w), 250)
    void navigator.wakeLock?.request('screen').then((l) => { if (work === w) w.wake = l; else void l.release() }, () => undefined)
    await saveDraft({ ...draft })
  } catch (e) { report('recording', e); tearDown(); set({ phase: 'failed', error: errorMessage(e) }) }
}

function keep(w: Work, r: Running, blob: Blob): void {
  const n = r.n++
  w.draft.bytes += blob.size
  w.writes = w.writes.then(async () => {
    await savePiece(w.draft.id, r.track.key, n, blob)
    w.draft.seconds = elapsed(w)
    if (n % 4 === 0) await saveDraft({ ...w.draft })
  }).catch((e) => {
    if (w.full) return
    w.full = true
    report('recording', e)
    say(`${storageErrorMessage(e)} The recording was stopped, and what was stored before that is kept.`)
    void stop()
  })
}

let lastLook = 0
function tick(w: Work): void {
  const seconds = elapsed(w), { bytes } = w.draft
  set({ seconds, bytes, left: w.free === null || seconds < 5 ? null : timeLeft(w.free, bytes, bytes / seconds) })
  if (seconds - lastLook > 20 || seconds < lastLook) { lastLook = seconds; void room().then((r) => { if (r && work === w) w.free = r.free + w.draft.bytes }) }
  const { left } = get()
  if (left !== null && left < 5 && get().phase === 'recording') { say('This browser is nearly out of room, so the recording was stopped and saved.'); void stop() }
}

export function pause(): void {
  if (!work || get().phase !== 'recording') return
  for (const r of work.running) if (r.rec.state === 'recording') r.rec.pause()
  work.before = elapsed(work)
  set({ phase: 'paused', seconds: work.before })
}
export function resume(): void {
  if (!work || get().phase !== 'paused') return
  for (const r of work.running) if (r.rec.state === 'paused') r.rec.resume()
  work.from = performance.now()
  set({ phase: 'recording' })
}

/** Lets go of everything that listens or watches. The lights of the camera and the sharing bar go off here. */
function tearDown(): void {
  clearTimeout(counting)
  if (work) { clearInterval(work.timer); void work.wake?.release().catch(() => undefined); void work.hush?.close().catch(() => undefined); work.letGo(); work = null }
  const { screen, camera, mic } = get()
  get().deck?.close()
  for (const s of [screen, camera, mic]) halt(s)
  set({ deck: null, screen: null, camera: null, mic: null, blur: null })
}

/** A browser's recorder can fail to say that it stopped. After this long, what is stored is saved without waiting for more. */
const STOP_MS = 20000
async function close(w: Work): Promise<void> {
  const ends = w.running.filter((r) => r.rec.state !== 'inactive')
  for (const r of ends) r.rec.stop()
  let timer = 0
  const late = new Promise<true>((ok) => { timer = window.setTimeout(() => ok(true), STOP_MS) })
  if (await Promise.race([Promise.all(ends.map((r) => r.ended)), late]) === true) { report('recording', new Error('A recorder did not stop')); for (const r of ends) r.rec.ondataavailable = null }
  clearTimeout(timer)
  await w.writes
}

let stopping = false
export async function stop(): Promise<void> {
  const w = work, { phase } = get()
  if (phase === 'countdown') { clearTimeout(counting); set({ phase: 'setup', count: 0 }); return }
  if (!w || stopping || (phase !== 'recording' && phase !== 'paused')) return
  stopping = true
  w.before = elapsed(w)
  clearInterval(w.timer)
  set({ phase: 'saving', seconds: w.before, progress: { share: 0, label: 'Saving' } })
  try {
    await close(w)
    const draft = { ...w.draft, seconds: w.before }
    await saveDraft(draft).catch(() => undefined)
    for (const s of [get().screen, get().camera, get().mic]) halt(s)
    const { made, before } = await finishRecording(draft, (share, label) => set({ progress: { share, label } }))
    tearDown()
    set({ phase: 'done', made, before: before ?? null })
  } catch (e) {
    report('recording', e)
    tearDown()
    set({ phase: 'failed', error: `${errorMessage(e)}. What was recorded is kept, and you can try again from the Recordings page.`.replace('..', '.') })
  } finally { stopping = false }
}

/** Throws the recording away. */
export async function cancel(): Promise<void> {
  const w = work
  if (get().phase === 'countdown' || !w) { void stop(); return }
  clearInterval(w.timer)
  await close(w).catch(() => undefined)
  tearDown()
  await dropDraft(w.draft.id).catch(() => undefined)
  reset()
}

/** Leaving in the middle keeps the pieces. They show up as an interrupted recording. */
export function leave(): void {
  // It is nearly done, and finishes by itself.
  if (get().phase === 'saving') return
  if (work) { for (const r of work.running) if (r.rec.state !== 'inactive') r.rec.stop(); const w = work; void Promise.all(w.running.map((r) => r.ended)).then(() => w.writes) }
  tearDown()
  reset()
}
/** Takes a new take out again. */
export async function oldTake(): Promise<void> {
  const { made, before } = get()
  if (!made || !before) return
  await putVideo(made.id, before)
  set({ before: null })
}
/** Back to the start, with the same choices. */
export function reset(): void {
  get().deck?.close()
  const { look, quality, countdown, sound, cameraId, micId, cameras, mics, wantMic } = get()
  set({ ...START, look, quality, countdown, sound, cameraId, micId, cameras, mics, wantMic })
}
