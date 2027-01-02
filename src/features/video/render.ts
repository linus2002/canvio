import type { AudioCodec, Input, VideoCodec, WrappedCanvas } from 'mediabunny'
import { ExportCancelled, breathe, encodeMp4, remaining, withFallback, type Progress, type Quality } from '@/editor/export/movie'
import type { VideoDoc } from '@/types'
import { Compositor, context, surface, type FrameSource, type Picture, type Stills } from './compositor'
import { measure, openMix } from './mixer'
import { duration, needLevels, overlaySource, placeClips, sounds, sourceTime } from './timeline'
import { stack } from './rows'
import { encodeSound, isSound, type SoundFormat } from './soundOnly'

/* Makes the file. Runs in a worker; only the fallback for old browsers calls it from the page. */

export type Format = 'mp4' | 'webm' | 'gif' | SoundFormat
export interface RenderJob {
  doc: VideoDoc
  width: number
  height: number
  fps: number
  format: Format
  quality: Quality
  bitrate?: number
  codec?: VideoCodec
  soundCodec?: AudioCodec
  inParts?: boolean
  /** Library files by id. These are references, so large videos are read piece by piece. */
  files: Map<string, Blob>
  stills: Stills
}
/** Reads the pictures of one item in order. */
export interface FrameReader { at: (time: number) => Promise<Picture | null>; close: () => Promise<void> }

/** The picture needs the page's own video player, which a worker does not have. */
export class NeedsPage extends Error {}

export const renderMovie = (job: RenderJob, onProgress: Progress, signal: AbortSignal, viaPage?: (file: Blob, name: string) => Promise<FrameReader>): Promise<Blob> => withFallback((software) => render(job, onProgress, signal, viaPage, software))

async function render(job: RenderJob, onProgress: Progress, signal: AbortSignal, viaPage: ((file: Blob, name: string) => Promise<FrameReader>) | undefined, software: boolean): Promise<Blob> {
  const { doc, fps } = job
  const width = Math.max(2, Math.round(job.width / 2) * 2), height = Math.max(2, Math.round(job.height / 2) * 2)
  const seconds = duration(doc), placed = placeClips(doc.clips)
  if (seconds <= 0) throw new Error('Add a clip, text or audio before you download')
  const mb = await import('mediabunny')
  const inputs = new Map<string, Input>()
  const open = async (id: string, name: string): Promise<Input> => {
    let input = inputs.get(id)
    if (!input) {
      const file = job.files.get(id)
      if (!file) throw new Error(`${name} is missing from your uploads`)
      input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) })
      inputs.set(id, input)
    }
    return input
  }

  // Something that makes room for a voice has to know when there is one.
  const levels = new Map<string, Float32Array | null>()
  if (job.format !== 'gif') for (const x of needLevels(doc)) { if (!levels.size) onProgress(0, 'Listening for voices'); levels.set(x.id, await measure(await open(x.id, x.name))) }
  if (isSound(job.format)) {
    const mix = await openMix(sounds(doc, placed, levels), open)
    try {
      if (!mix) throw new Error('Nothing in this video makes a sound')
      return await encodeSound(mix, seconds, job.format, job.quality, onProgress, signal)
    } finally { await mix?.close(); inputs.forEach((i) => i.dispose()) }
  }

  const films = [
    ...placed.filter((p) => p.clip.kind === 'video').map((p) => ({ id: p.clip.id, assetId: p.clip.assetId!, name: p.clip.name, start: p.start, end: p.end, source: (t: number) => sourceTime(p, t) })),
    ...stack(doc).filter((o) => o.kind === 'video').map((o) => ({ id: o.id, assetId: o.assetId!, name: o.name ?? 'A video', start: o.start, end: o.end, source: (t: number) => overlaySource(o, t) })),
  ]
  const times = Array.from({ length: Math.max(1, Math.round(seconds * fps)) }, (_, i) => i / fps)

  const reader = async (f: (typeof films)[number]): Promise<FrameReader> => {
    const track = await (await open(f.assetId, f.name)).getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) {
      if (!viaPage) throw new NeedsPage()
      return viaPage(job.files.get(f.assetId)!, f.name)
    }
    const first = await track.getFirstTimestamp()
    // One request per output frame, in order, so each stretch of a file is decoded only once.
    const wanted = times.filter((t) => t >= f.start && t < f.end).map((t) => Math.max(first, f.source(t)))
    const stream: AsyncGenerator<WrappedCanvas | null, void, unknown> = new mb.CanvasSink(track, { poolSize: 2 }).canvasesAtTimestamps(wanted)
    let now: Picture | null = null
    return {
      at: async () => { const r = await stream.next(); if (!r.done && r.value) { const { canvas } = r.value; now = { source: canvas, width: canvas.width, height: canvas.height } } return now },
      close: async () => { await stream.return() },
    }
  }

  // Found out before any work is done, so a switch to the page does not start halfway.
  if (!viaPage) for (const f of new Map(films.map((x) => [x.assetId, x])).values()) {
    const track = await (await open(f.assetId, f.name)).getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new NeedsPage()
  }

  const mix = job.format === 'gif' ? null : await openMix(sounds(doc, placed, levels), open)
  const readers = new Map<string, FrameReader>(), now = new Map<string, Picture | null>()
  const compositor = new Compositor()
  const frames: FrameSource = (id) => now.get(id) ?? null
  const draw = async (ctx: CanvasRenderingContext2D, t: number) => {
    for (const f of films) {
      if (t >= f.end) { const r = readers.get(f.id); if (r) { readers.delete(f.id); now.delete(f.id); await r.close() } continue }
      if (t < f.start) continue
      let r = readers.get(f.id)
      if (!r) { r = await reader(f); readers.set(f.id, r) }
      now.set(f.id, await r.at(f.source(t)))
    }
    compositor.draw(ctx, ctx.canvas.width, ctx.canvas.height, doc, placed, t, frames, job.stills)
  }
  try {
    if (job.format === 'gif') return await encodeGif(width, height, times, fps, job.quality, draw, onProgress, signal)
    return await encodeMp4({ software, width, height, fps, duration: seconds, container: job.format, quality: job.quality, bitrate: job.bitrate, codec: job.codec, soundCodec: job.soundCodec, inParts: job.inParts, sound: mix, draw, onProgress, signal })
  } finally {
    await Promise.all([...readers.values()].map((r) => r.close()))
    await mix?.close()
    inputs.forEach((i) => i.dispose())
  }
}

const COLORS: Record<Quality, number> = { small: 48, good: 128, best: 256 }

async function encodeGif(w: number, h: number, times: number[], fps: number, quality: Quality, draw: (ctx: CanvasRenderingContext2D, t: number) => Promise<void>, onProgress: Progress, signal: AbortSignal): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const ctx = context(surface(w, h), { willReadFrequently: true }) as CanvasRenderingContext2D
  const enc = GIFEncoder(), began = performance.now()
  for (const [i, t] of times.entries()) {
    if (signal.aborted) throw new ExportCancelled()
    await draw(ctx, t)
    const { data } = ctx.getImageData(0, 0, w, h)
    const palette = quantize(data, COLORS[quality])
    // GIF counts in hundredths of a second. Rounding the running time keeps the total right.
    const delay = (Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)) * 10
    enc.writeFrame(applyPalette(data, palette), w, h, { palette, delay })
    if (i % 4 === 0) { onProgress(i / times.length, `Frame ${i + 1} of ${times.length}${remaining(began, i / times.length)}`); await breathe() }
  }
  enc.finish()
  return new Blob([enc.bytes()], { type: 'image/gif' })
}
