import type { VideoClip, VideoDoc, VideoOverlay } from '@/types'
import { clamp, uid } from '@/utils'
import type { Mark } from './deck'

/* Where the screen and the camera go. The preview while recording and the finished project use the same sums. */

export type LayoutId = 'screen' | 'bubble' | 'corner' | 'side' | 'camera' | 'tutorial' | 'demo'
export type CameraShape = 'circle' | 'rounded' | 'square'
export interface Layout { id: LayoutId; name: string; hint: string; /** Its name when slides take the place of the screen. */ slides?: string; screen: boolean; camera: boolean; /** Seconds of title at the start. */ title?: number }
export const LAYOUTS: Layout[] = [
  { id: 'screen', name: 'Screen only', hint: 'Your screen fills the picture', slides: 'Slides with voice', screen: true, camera: false },
  { id: 'bubble', name: 'Screen with camera', hint: 'You in a circle in the corner', slides: 'Slides with camera', screen: true, camera: true },
  { id: 'corner', name: 'Picture in picture', hint: 'You in a larger box on top', slides: 'Larger camera', screen: true, camera: true },
  { id: 'side', name: 'Side by side', hint: 'Screen and camera next to each other', slides: 'Side by side', screen: true, camera: true },
  { id: 'camera', name: 'Camera only', hint: 'Just you, filling the picture', screen: false, camera: true },
  { id: 'tutorial', name: 'Tutorial', hint: 'A title first, then your screen in a frame', slides: 'Title first', screen: true, camera: true, title: 4 },
  { id: 'demo', name: 'Product demo', hint: 'Your screen in a frame on a colour', slides: 'In a frame', screen: true, camera: false },
]
export const layoutOf = (id: string | null | undefined): Layout => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[1]

export const SHAPES = [
  { id: '16:9', name: 'Wide', width: 1920, height: 1080 },
  { id: '9:16', name: 'Tall', width: 1080, height: 1920 },
  { id: '1:1', name: 'Square', width: 1080, height: 1080 },
  { id: '4:5', name: 'Portrait', width: 1080, height: 1350 },
] as const

/** Everything as shares of the frame: the middle, and the width. Height follows from the shape. */
export interface Place { x: number; y: number; width: number }
export interface Look { layout: LayoutId; width: number; height: number; background: string; camera: { shape: CameraShape; mirror: boolean; place?: Place } }
export const newLook = (layout: LayoutId, size: { width: number; height: number } = SHAPES[0]): Look => ({
  layout, width: size.width, height: size.height, background: layout === 'tutorial' ? '#4b00a8' : layout === 'demo' ? '#e6d3ff' : '#1b1226',
  camera: { shape: layout === 'bubble' ? 'circle' : 'rounded', mirror: true },
})

/** In frame pixels, top left corner. */
export interface Rect { x: number; y: number; w: number; h: number; round: number }
/** Height over width of the camera in the picture. */
const camRatio = (l: Look): number => (l.layout === 'bubble' || l.camera.shape === 'circle' ? 1 : l.layout === 'side' ? (l.width >= l.height ? 1.25 : 0.72) : 0.75)
const fitIn = (x: number, y: number, w: number, h: number, ratio: number) => { const k = Math.min(w, h / ratio); return { x: x + (w - k) / 2, y: y + (h - k * ratio) / 2, w: k, h: k * ratio } }

/** Where the camera goes unless it was moved. Nothing for layouts where it has a fixed place. */
export function usualPlace(l: Look): Place | null {
  if (!['bubble', 'corner', 'tutorial'].includes(l.layout)) return null
  const wide = l.width >= l.height, width = (l.layout === 'bubble' ? 0.18 : 0.25) * (wide ? 1 : 1.9), m = Math.min(l.width, l.height) * 0.045
  return { x: 1 - width / 2 - m / l.width, y: 1 - (width * l.width * camRatio(l)) / 2 / l.height - m / l.height, width }
}
export const CORNERS = [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']] as const
export function cornerPlace(l: Look, side: 'left' | 'right', end: 'top' | 'bottom'): Place {
  const width = (l.camera.place ?? usualPlace(l)!).width, m = Math.min(l.width, l.height) * 0.045
  const dx = width / 2 + m / l.width, dy = (width * l.width * camRatio(l)) / 2 / l.height + m / l.height
  return { x: side === 'left' ? dx : 1 - dx, y: end === 'top' ? dy : 1 - dy, width }
}

/** `screen` is the height over the width of what is being recorded. */
export function arrange(l: Look, screen: number | null, camera: boolean): { screen: Rect | null; camera: Rect | null; framed: boolean } {
  const { width: W, height: H } = l, S = Math.min(W, H), framed = l.layout === 'tutorial' || l.layout === 'demo'
  const whole = { x: 0, y: 0, w: W, h: H, round: 0 }
  // What was left out, or could not be recorded, leaves its room to the other.
  if (screen === null) return { screen: null, camera: camera ? whole : null, framed: false }
  const pad = framed ? S * 0.07 : 0
  const alone = { ...fitIn(pad, pad, W - pad * 2, H - pad * 2, screen), round: framed ? 0.03 : 0 }
  if (!camera || l.layout === 'screen' || l.layout === 'demo' || l.layout === 'camera') return { screen: alone, camera: null, framed }
  const ratio = camRatio(l), round = l.camera.shape === 'circle' ? 0.5 : l.camera.shape === 'rounded' ? 0.08 : 0
  if (l.layout === 'side') {
    const m = S * 0.035
    if (W >= H) { const cw = (W - m * 3) * 0.28, c = fitIn(W - m - cw, m, cw, H - m * 2, ratio); return { screen: { ...fitIn(m, m, W - cw - m * 3, H - m * 2, screen), round: 0.02 }, camera: { ...c, round }, framed } }
    const top = (H - m * 3) * 0.56
    return { screen: { ...fitIn(m, m, W - m * 2, top, screen), round: 0.02 }, camera: { ...fitIn(m, top + m * 2, W - m * 2, H - top - m * 3, ratio), round }, framed }
  }
  const p = l.camera.place ?? usualPlace(l)!, w = p.width * W, h = w * ratio
  return { screen: alone, camera: { x: p.x * W - w / 2, y: p.y * H - h / 2, w, h, round }, framed }
}

/** One finished file. `start` says when it began, in seconds, on a clock that all files of a recording share. */
export interface Take { kind: 'screen' | 'camera' | 'mic'; assetId: string; name: string; width?: number; height?: number; duration: number; start: number; sound: 'mic' | 'computer' | null }

/** Cuts a picture to another shape without squeezing it. Undefined when it already has that shape. */
function cropTo(from: number, to: number): VideoOverlay['crop'] {
  if (Math.abs(from - to) < 0.01) return undefined
  const x = from < to ? (1 - from / to) / 2 : 0, y = from > to ? (1 - to / from) / 2 : 0
  return { left: x, right: x, top: y, bottom: y }
}
const tidy = (v: number) => Math.round(v * 1e5) / 1e5

/** Cuts the recording of a presentation where the slides changed, so each slide is a clip of its own. `from` is the clock when the clip's file began. */
export function bySlide(clip: VideoClip, marks: Mark[], from: number): VideoClip[] {
  const shortest = 0.3, cuts: { at: number; mark: Mark }[] = []
  for (const mark of marks) {
    const at = Math.max(clip.in, mark.at - from), last = cuts.at(-1)
    if (clip.out - at < shortest && last) continue
    // Slides that were only passed by go to the one that was stopped at.
    if (last && at - last.at < shortest) last.mark = mark; else if (last?.mark.page !== mark.page) cuts.push({ at: cuts.length ? at : clip.in, mark })
  }
  if (!cuts.length) return [clip]
  return cuts.map(({ at, mark }, i) => ({ ...clip, id: uid(), name: mark.name, in: tidy(at), out: i + 1 < cuts.length ? tidy(cuts[i + 1].at) : clip.out, slide: { page: mark.page } }))
}

/** Moves each mark to the picture it belongs to. `times` are the moments of the pictures in the file, which started `from` into the recording. Otherwise a slide could open with a last glimpse of the one before. */
export function onPictures(marks: Mark[], times: number[], from: number): Mark[] {
  return marks.map((m) => {
    const t = m.at - from, near = times.find((x) => x >= t - 0.005)
    return near !== undefined && near - t < 0.3 && t > 0 ? { ...m, at: near + from + 0.0001 } : m
  })
}

/** The project a recording becomes. Screen, camera and microphone stay apart, so each can still be moved, cut or left out. */
export function buildVideo(l: Look, takes: Take[], title?: string, deck?: { id: string; marks: Mark[] }): VideoDoc {
  const screen = takes.find((t) => t.kind === 'screen'), camera = takes.find((t) => t.kind === 'camera'), mic = takes.find((t) => t.kind === 'mic')
  const main = screen ?? camera, doc: VideoDoc = { background: l.background, clips: [], overlays: [], audio: [], tracks: [], ...(deck ? { deck: { id: deck.id, look: l } } : {}) }
  // They begin a moment apart. Everything before the last one started is left out, so picture and sound stay together.
  const begin = Math.max(...takes.map((t) => t.start)), skip = (t: Take) => tidy(Math.min(begin - t.start, Math.max(0, t.duration - 0.2)))
  if (!main) {
    if (mic) { doc.tracks!.push({ id: uid(), kind: 'audio', name: 'Microphone', take: 'mic' }); doc.audio.push({ id: uid(), track: doc.tracks![0].id, assetId: mic.assetId, name: mic.name, start: 0, in: 0, out: mic.duration, sourceDuration: mic.duration, volume: 1 }) }
    return doc
  }
  const W = l.width, H = l.height, ratio = (t: Take) => (t.height ?? 9) / (t.width ?? 16)
  const at = arrange(l, screen ? ratio(screen) : null, !!camera), length = main.duration - skip(main)
  const clip: VideoClip = { id: uid(), kind: 'video', assetId: main.assetId, name: main.name, in: skip(main), out: main.duration, sourceDuration: main.duration, volume: 1, fit: 'contain', transition: { kind: 'none', duration: 0.6 } }
  if (screen) {
    const r = at.screen!, usual = Math.min(W, H / ratio(screen)), zoom = tidy(r.w / usual), x = tidy((r.x + r.w / 2) / W - 0.5), y = tidy((r.y + r.h / 2) / H - 0.5)
    Object.assign(clip, { ...(zoom !== 1 ? { zoom } : {}), ...(x ? { offsetX: x } : {}), ...(y ? { offsetY: y } : {}), ...(r.round ? { round: r.round } : {}), ...(at.framed ? { shade: 0.35 } : {}) })
  } else Object.assign(clip, { fit: 'cover', ...(l.camera.mirror ? { flipX: true } : {}) })
  doc.clips.push(...(deck && screen ? bySlide(clip, deck.marks, screen.start) : [clip]))
  if (screen && camera && at.camera) {
    const r = at.camera, track = { id: uid(), kind: 'overlay' as const, name: 'Camera', take: 'camera' as const }, crop = cropTo(ratio(camera), r.h / r.w)
    doc.tracks!.push(track)
    doc.overlays.push({
      id: uid(), kind: 'video', track: track.id, assetId: camera.assetId, name: camera.name, start: 0, end: tidy(Math.min(length, camera.duration - skip(camera))), in: skip(camera), sourceDuration: camera.duration,
      x: tidy((r.x + r.w / 2) / W), y: tidy((r.y + r.h / 2) / H), width: tidy(r.w / W), ratio: r.h / r.w, opacity: 1, effect: 'none', volume: 1, muted: true,
      ...(crop ? { crop } : {}), ...(l.camera.mirror ? { flipX: true } : {}), ...(r.round ? { round: r.round } : {}), ...(l.layout === 'side' ? {} : { edge: { width: 6, color: '#ffffff' }, shade: 0.3 }),
    })
  }
  // Your voice gets a row of its own, also when it is in the camera's file, so it can be changed by itself.
  const voice = screen ? takes.find((t) => t.sound === 'mic') : mic
  if (voice) {
    const track = { id: uid(), kind: 'audio' as const, name: 'Microphone', take: 'mic' as const }, from = skip(voice)
    doc.tracks!.push(track)
    doc.audio.push({ id: uid(), track: track.id, assetId: voice.assetId, name: 'Microphone', start: 0, in: from, out: tidy(Math.min(voice.duration, from + length)), sourceDuration: voice.duration, volume: 1 })
  }
  const words = layoutOf(l.layout).title
  if (words && title) {
    const track = { id: uid(), kind: 'text' as const, name: 'Title' }
    doc.tracks!.push(track)
    doc.overlays.push({ id: uid(), kind: 'text', track: track.id, role: 'title', text: title, start: 0, end: Math.min(words, length), x: 0.5, y: 0.5, width: 0.8, opacity: 1, effect: 'rise', exit: 'fade', fontFamily: 'Poppins', fontWeight: 700, fontSize: 90, align: 'center', color: '#ffffff', background: '#7100d6' })
  }
  return doc
}

/** Keeps a camera that is dragged mostly inside the frame. */
export const keepIn = (p: Place): Place => ({ x: clamp(p.x, 0.02, 0.98), y: clamp(p.y, 0.02, 0.98), width: clamp(p.width, 0.08, 0.7) })
