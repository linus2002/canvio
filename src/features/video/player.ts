import { create } from 'zustand'
import { assetUrl } from '@/services/assets'
import { previewUrl, useLight, wantLight } from './light'
import type { VideoDoc, VideoOverlay } from '@/types'
import { clamp } from '@/utils'
import { Compositor, stillKey, type FrameSource, type Picture, type Stills } from './compositor'
import { loadStills } from './stills'
import { useLevels, wantLevels } from './levels'
import { speedAt } from './ramp'
import { audioEnd, audioSource, duration, needLevels, overlaySource, placeClips, sounds, sourceTime, type PlacedClip } from './timeline'

/** The playhead lives outside the document store, so playback does not re-render the editor. */
export const usePlayback = create<{ time: number; playing: boolean; muted: boolean }>(() => ({ time: 0, playing: false, muted: false }))

/** How the preview plays. Nothing here changes the video itself. */
export interface Watching { /** How fast it plays. */ rate: number; loop: boolean; /** Longest edge of the picture. */ edge: number }
const WATCH = 'canvio-preview', USUAL: Watching = { rate: 1, loop: false, edge: 1280 }
export const RATES = [0.25, 0.5, 1, 1.5, 2]
export const EDGES = [{ value: 640, label: 'Fast' }, { value: 1280, label: 'Normal' }, { value: 1920, label: 'Sharp' }]
const remembered = (): Watching => { try { const w = JSON.parse(localStorage.getItem(WATCH) ?? '{}') as Partial<Watching>; return { rate: 1, loop: w.loop === true, edge: EDGES.some((e) => e.value === w.edge) ? w.edge! : USUAL.edge } } catch { return USUAL } }
export const useWatching = create<Watching>(remembered)
export function setWatching(p: Partial<Watching>): void { useWatching.setState(p); try { const { loop, edge } = useWatching.getState(); localStorage.setItem(WATCH, JSON.stringify({ loop, edge })) } catch { /* Private windows may refuse. */ } }

/** One item that needs a media element, and when. */
interface Cue { id: string; assetId: string; tag: 'video' | 'audio'; start: number; end: number; speed: (t: number) => number; source: (t: number) => number; gain: (t: number) => number }

let probe: CanvasRenderingContext2D | null = null
/** Whether a film really gives a picture. A browser can say it has one and then draw nothing. */
function gives(el: HTMLVideoElement): boolean {
  if (el.readyState < 2 || !el.videoWidth) return false
  probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!probe) return true
  probe.clearRect(0, 0, 1, 1)
  probe.drawImage(el, 0, 0, 1, 1)
  return probe.getImageData(0, 0, 1, 1).data[3] > 0
}

/** Seconds before an item starts that its file is opened, and how long it stays open afterwards. */
const AHEAD = 2, BEHIND = 6

/** Plays a document on a canvas. Media elements follow one clock and are corrected when they drift. */
export class Player {
  readonly stills: Stills = new Map()
  private media = new Map<string, HTMLMediaElement>()
  /** The file each element plays, to notice when an item gets another one. */
  private files = new Map<string, string>()
  /** Elements that were asked to move while they were still seeking. */
  private late = new Set<HTMLMediaElement>()
  /** Elements that play louder than a browser lets them, through an amplifier. */
  private amps = new Map<HTMLMediaElement, GainNode>()
  private desk: { ctx: AudioContext; out: AudioNode } | null = null
  private unhear: () => void
  private unlight: () => void
  private cues: Cue[] = []
  private placed: PlacedClip[] = []
  private compositor: Compositor
  /** How often each file was opened again after the browser dropped it. */
  private again = new Map<string, number>()
  private watch = 0
  private raf = 0
  private last = 0
  private dead = false
  constructor(readonly canvas: HTMLCanvasElement, private doc: VideoDoc, /** The editor can play slower, faster or over and over. Viewers play as it is. */ private editing = false) {
    this.compositor = new Compositor(editing)
    usePlayback.setState({ time: 0, playing: false })
    document.addEventListener('visibilitychange', this.onHide)
    this.setDoc(doc)
    // Music goes down for a voice as soon as it is known where the voice is.
    this.unhear = useLevels.subscribe(() => { if (needLevels(this.doc).length) this.setDoc(this.doc) })
    // A film is opened again when its light copy is ready, or when light copies are turned on or off.
    this.unlight = useLight.subscribe((now, old) => { if (this.editing && (now.on !== old.on || (now.ready && now.ready !== old.ready))) this.relight(now.on === old.on ? now.ready : null) })
  }
  private onHide = () => { if (document.hidden) this.pause() }

  get length(): number { return duration(this.doc) }
  private get rate(): number { return this.editing ? useWatching.getState().rate : 1 }

  setDoc(doc: VideoDoc): void {
    this.doc = doc
    this.placed = placeClips(doc.clips)
    const need = needLevels(doc)
    if (need.length) wantLevels(need.map((x) => x.id))
    const gains = new Map(sounds(doc, this.placed, need.length ? useLevels.getState().map : undefined).map((s) => [s.id, s.gain]))
    const gain = (id: string) => gains.get(id) ?? (() => 0)
    this.cues = [
      ...this.placed.filter((p) => p.clip.kind === 'video' && p.clip.assetId).map((p): Cue => ({ id: p.clip.id, assetId: p.clip.assetId!, tag: 'video', start: p.start, end: p.end, speed: (t) => speedAt(p.clip, sourceTime(p, t)), source: (t) => sourceTime(p, t), gain: gain(p.clip.id) })),
      ...doc.overlays.filter((o) => o.kind === 'video' && o.assetId).map((o): Cue => ({ id: o.id, assetId: o.assetId!, tag: 'video', start: o.start, end: o.end, speed: (t) => speedAt(o, overlaySource(o, t)), source: (t) => overlaySource(o, t), gain: gain(o.id) })),
      ...doc.audio.map((a): Cue => ({ id: a.id, assetId: a.assetId, tag: 'audio', start: a.start, end: audioEnd(a), speed: (t) => speedAt(a, audioSource(a, t)), source: (t) => audioSource(a, t), gain: gain(a.id) })),
    ]
    const known = new Map(this.cues.map((c) => [c.id, c.assetId]))
    for (const id of [...this.media.keys()]) if (known.get(id) !== this.files.get(id)) this.close(id)
    const { time } = usePlayback.getState()
    if (time > this.length) usePlayback.setState({ time: this.length })
    this.sync()
    this.draw()
    if (this.editing) wantLight(this.cues.filter((c) => c.tag === 'video').map((c) => c.assetId))
    void loadStills(doc, this.stills).then(() => { if (!this.dead) this.draw() })
  }

  /** Opens films again at another address: the ones that use this file, or all of them. */
  private relight(file: string | null): void {
    if (this.dead) return
    // While it plays, a change would be seen as a flash. It can wait until the next pause.
    if (file && usePlayback.getState().playing) { const off = usePlayback.subscribe((s) => { if (!s.playing) { off(); this.relight(file) } }); return }
    for (const c of this.cues) if (c.tag === 'video' && (!file || c.assetId === file)) this.close(c.id)
    if (!file) wantLight(this.cues.filter((c) => c.tag === 'video').map((c) => c.assetId))
    this.sync()
    this.draw()
  }

  private open(c: Cue): HTMLMediaElement {
    const el = document.createElement(c.tag)
    el.preload = 'auto'
    // Speeding a clip up also raises its pitch, exactly as the export does.
    el.preservesPitch = false
    if (el instanceof HTMLVideoElement) el.playsInline = true
    let tries = 0
    const redraw = () => {
      if (usePlayback.getState().playing || this.media.get(c.id) !== el) return
      this.draw()
      // A browser can say it has arrived just before it has the picture, and says nothing once it does.
      if (!(el instanceof HTMLVideoElement) || el.seeking || el.error) return
      if (gives(el)) { tries = 0; this.again.delete(c.assetId) } else if (tries++ < 100) setTimeout(redraw, 30)
    }
    el.addEventListener('error', () => { if (el.error && this.media.get(c.id) === el) setTimeout(() => this.reopen(c.id, el), 200) })
    el.addEventListener('canplay', redraw)
    el.addEventListener('seeked', () => { if (this.late.delete(el)) this.sync(); redraw() })
    el.addEventListener('loadeddata', () => { this.sync(); redraw() })
    this.media.set(c.id, el)
    this.files.set(c.id, c.assetId)
    void (this.editing && c.tag === 'video' ? previewUrl(c.assetId) : assetUrl(c.assetId)).then((url) => { if (url && !this.dead && this.media.get(c.id) === el) el.src = url }).catch(() => undefined)
    return el
  }
  /** A browser can drop a film or get stuck on it, for example when the graphics card is busy. Opening it again helps, but not for ever. */
  private reopen(id: string, el: HTMLMediaElement): void {
    const file = this.files.get(id), n = (file && this.again.get(file)) || 0
    if (this.dead || !file || n >= 3 || this.media.get(id) !== el) return
    this.again.set(file, n + 1)
    this.close(id)
    this.sync()
    this.draw()
  }
  /** Looks a moment later whether everything that should be seen has arrived. */
  private look = (): void => {
    const t = this.shown
    if (this.dead || usePlayback.getState().playing) return
    for (const c of this.cues) { const el = this.media.get(c.id); if (c.tag === 'video' && el && t >= c.start && t < c.end && !gives(el as HTMLVideoElement)) this.reopen(c.id, el) }
  }
  private close(id: string): void {
    const el = this.media.get(id)
    if (!el) return
    this.media.delete(id)
    this.files.delete(id)
    this.late.delete(el)
    this.amps.get(el)?.disconnect()
    this.amps.delete(el)
    el.pause()
    el.removeAttribute('src')
    el.load()
  }

  /** The current picture of a video item. */
  frames: FrameSource = (id) => {
    const el = this.media.get(id) as HTMLVideoElement | undefined
    return el && el.readyState >= 2 && el.videoWidth ? { source: el, width: el.videoWidth, height: el.videoHeight } : null
  }
  /** What the browser says about every open film, to find out why one is not seen. */
  report(): string { return [...this.media].map(([id, el]) => `${id}: ready ${el.readyState}, network ${el.networkState}, at ${el.currentTime}${el.seeking ? ', seeking' : ''}${el.src ? '' : ', no address'}${el.error ? `, ${el.error.message}` : ''}${el instanceof HTMLVideoElement && !gives(el) ? ', no picture' : ''}, opened again ${this.again.get(this.files.get(id)!) ?? 0}`).join('; ') || 'nothing is open' }
  picture(o: VideoOverlay): Picture | null { return o.kind === 'video' ? this.frames(o.id, 0) : this.stills.get(stillKey(o)) ?? null }

  /** Past the last frame, keep showing it instead of an empty background. */
  private get shown(): number { return Math.min(usePlayback.getState().time, Math.max(0, this.length - 0.001)) }

  draw(): void {
    if (this.dead) return
    this.compositor.draw(this.canvas.getContext('2d')!, this.canvas.width, this.canvas.height, this.doc, this.placed, this.shown, this.frames, this.stills)
  }

  private seekTo(el: HTMLMediaElement, target: number, slack: number): void {
    const to = Math.min(target, Number.isFinite(el.duration) ? Math.max(0, el.duration - 0.01) : target)
    if (Math.abs(el.currentTime - to) <= slack) return
    if (el.seeking) this.late.add(el)
    else el.currentTime = to
  }

  private sync(): void {
    const { playing, muted } = usePlayback.getState(), t = this.shown
    clearTimeout(this.watch)
    if (!playing) this.watch = window.setTimeout(this.look, 4000)
    for (const c of this.cues) {
      const on = t >= c.start && t < c.end
      let el = this.media.get(c.id)
      // Only files near the playhead stay open, so a long video does not hold hundreds of decoders.
      if (!on && (t < c.start - AHEAD || t > c.end + BEHIND)) { if (el) this.close(c.id); continue }
      el ??= this.open(c)
      const speed = clamp(c.speed(clamp(t, c.start, c.end)) * this.rate, 0.0625, 16)
      if (el.playbackRate !== speed) { el.defaultPlaybackRate = speed; el.playbackRate = speed }
      if (!on) {
        if (!el.paused) el.pause()
        // Cue what comes next while the current clip plays, so the cut is clean.
        if (t < c.start) this.seekTo(el, c.source(c.start), 0.05)
        continue
      }
      this.loudness(el, c.gain(t))
      el.muted = muted
      this.seekTo(el, c.source(t), playing ? 0.25 * Math.max(1, speed) : 0.01)
      if (!playing) { if (!el.paused) el.pause() } else if (el.paused && !el.ended) void el.play().catch(() => undefined)
    }
  }

  /** A browser only goes up to its own full volume. Anything above that goes through an amplifier, with a limiter behind it. */
  private loudness(el: HTMLMediaElement, g: number): void {
    let amp = this.amps.get(el)
    if (!amp && g > 1 && el.src && typeof AudioContext !== 'undefined') {
      if (!this.desk) {
        const ctx = new AudioContext(), out = new DynamicsCompressorNode(ctx, { threshold: -1, knee: 0, ratio: 20, attack: 0.003, release: 0.12 })
        out.connect(ctx.destination)
        this.desk = { ctx, out }
      }
      const { ctx, out } = this.desk
      amp = ctx.createGain()
      ctx.createMediaElementSource(el).connect(amp).connect(out)
      this.amps.set(el, amp)
    }
    el.volume = amp ? 1 : clamp(g, 0, 1)
    if (!amp) return
    amp.gain.value = Math.max(0, g)
    if (this.desk!.ctx.state === 'suspended') void this.desk!.ctx.resume()
  }

  seek(t: number): void { usePlayback.setState({ time: clamp(t, 0, this.length) }); this.sync(); this.draw() }

  play(): void {
    if (this.length <= 0) return
    if (usePlayback.getState().time >= this.length - 0.05) usePlayback.setState({ time: 0 })
    usePlayback.setState({ playing: true })
    this.last = performance.now()
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
  }
  pause(): void {
    if (!usePlayback.getState().playing) return
    cancelAnimationFrame(this.raf)
    usePlayback.setState({ playing: false })
    this.sync()
  }
  /** Silences the preview only. The exported video keeps its sound. */
  mute(muted: boolean): void { usePlayback.setState({ muted }); this.sync() }
  toggle(): void { if (usePlayback.getState().playing) this.pause(); else this.play() }

  private tick = (now: number): void => {
    let time = usePlayback.getState().time + Math.min(0.25, (now - this.last) / 1000) * this.rate
    this.last = now
    if (time >= this.length && this.editing && useWatching.getState().loop) time = 0
    if (time >= this.length) { usePlayback.setState({ time: this.length }); this.pause(); this.draw(); return }
    usePlayback.setState({ time })
    this.sync()
    this.draw()
    this.raf = requestAnimationFrame(this.tick)
  }

  dispose(): void {
    this.dead = true
    clearTimeout(this.watch)
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.onHide)
    this.unhear()
    this.unlight()
    for (const id of [...this.media.keys()]) this.close(id)
    void this.desk?.ctx.close()
    usePlayback.setState({ playing: false, time: 0 })
  }
}
