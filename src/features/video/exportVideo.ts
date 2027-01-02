import { ExportCancelled, type Progress, type Quality } from '@/editor/export/movie'
import { getAsset } from '@/services/assets'
import type { VideoDoc } from '@/types'
import type { Picture, Stills } from './compositor'
import type { WorkerReply } from './exportWorker'
import { renderMovie, type Format, type FrameReader, type RenderJob } from './render'
import { isSound } from './soundOnly'
import { stack } from './rows'
import { bitmaps, drawStill, fontFaces, loadStills } from './stills'
import { duration, overlaySource, placeClips, sourceTime } from './timeline'

/** Reads a file through the browser's own player, for formats the decoder does not know. Slower, but it works. */
export async function pageReader(file: Blob, name: string): Promise<FrameReader> {
  const el = document.createElement('video'), url = URL.createObjectURL(file)
  el.muted = true
  el.preload = 'auto'
  const wait = (event: string) => new Promise<void>((ok, no) => { el.addEventListener(event, () => ok(), { once: true }); el.addEventListener('error', () => no(new Error(`This browser cannot decode ${name}`)), { once: true }) })
  const loaded = wait('loadeddata')
  el.src = url
  await loaded
  return {
    at: async (time) => {
      const to = Math.min(time, Math.max(0, el.duration - 0.01))
      if (Math.abs(el.currentTime - to) > 0.001) { const done = wait('seeked'); el.currentTime = to; await done }
      return { source: el, width: el.videoWidth, height: el.videoHeight }
    },
    close: async () => { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url) },
  }
}

/** One moment of a video as a picture, with its footage. */
export async function pictureAt(doc: VideoDoc, width: number, height: number, time: number): Promise<HTMLCanvasElement> {
  const placed = placeClips(doc.clips), t = Math.max(0, Math.min(time, duration(doc) - 0.02)), now = new Map<string, Picture | null>(), open: FrameReader[] = []
  const films = [
    ...placed.filter((p) => p.clip.kind === 'video' && t >= p.start && t < p.end).map((p) => ({ id: p.clip.id, name: p.clip.name, assetId: p.clip.assetId!, at: sourceTime(p, t) })),
    ...stack(doc).filter((x) => x.kind === 'video' && t >= x.start && t < x.end).map((x) => ({ id: x.id, name: x.name ?? 'A video', assetId: x.assetId!, at: overlaySource(x, t) })),
  ]
  try {
    for (const f of films) {
      const a = await getAsset(f.assetId)
      if (!a) continue
      const r = await pageReader(a.blob, f.name)
      open.push(r)
      const p = await r.at(f.at)
      if (!p) continue
      // Kept as it is now, because the player may draw something else a moment later.
      const c = document.createElement('canvas'), k = Math.min(1, 1920 / Math.max(p.width, p.height))
      c.width = Math.max(1, Math.round(p.width * k)); c.height = Math.max(1, Math.round(p.height * k))
      c.getContext('2d')!.drawImage(p.source, 0, 0, c.width, c.height)
      now.set(f.id, { source: c, width: c.width, height: c.height })
    }
    const out = document.createElement('canvas')
    out.width = Math.round(width); out.height = Math.round(height)
    await drawStill(out, doc, t, (id) => now.get(id) ?? null)
    return out
  } finally { await Promise.all(open.map((r) => r.close())) }
}

export interface ExportVideo { doc: VideoDoc; width: number; height: number; fps: number; format: Format; quality: Quality; bitrate?: number; codec?: RenderJob['codec']; soundCodec?: RenderJob['soundCodec']; inParts?: boolean; onProgress: Progress; signal: AbortSignal }

export async function exportVideo(o: ExportVideo): Promise<Blob> {
  const { doc, width, height, fps, format, quality, signal } = o
  if (duration(doc) <= 0) throw new Error('Add a clip, text or audio before you download')
  o.onProgress(0, 'Loading media')
  const stills: Stills = new Map()
  if (!isSound(format)) await loadStills(doc, stills)
  const files = new Map<string, Blob>()
  for (const x of [...doc.clips, ...doc.overlays, ...doc.audio]) {
    if (!x.assetId || files.has(x.assetId) || ('kind' in x && x.kind !== 'video')) continue
    const a = await getAsset(x.assetId)
    if (!a) throw new Error(`${x.name ?? 'A file'} is missing from your uploads`)
    files.set(x.assetId, a.blob)
  }
  if (signal.aborted) throw new ExportCancelled()
  const job: Omit<RenderJob, 'stills'> = { doc, width, height, fps, format, quality, bitrate: o.bitrate, codec: o.codec, soundCodec: o.soundCodec, inParts: o.inParts, files }

  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    const pictures = await bitmaps(stills, Math.max(width, height) * 2)
    const blob = await inWorker({ job: { ...job, stills: pictures }, faces: await fontFaces(doc) }, [...pictures.values()].flatMap((p) => p.frames?.map((f) => f.source) ?? [p.source]), o.onProgress, signal)
    if (blob) return blob
  }
  return renderMovie({ ...job, stills }, o.onProgress, signal, pageReader)
}

/** Null when the worker cannot read one of the videos and the page has to do it. */
function inWorker(message: unknown, transfer: Transferable[], onProgress: Progress, signal: AbortSignal): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve, reject) => {
    const worker = new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module', name: 'video-export' })
    const stop = () => { worker.terminate(); signal.removeEventListener('abort', cancel) }
    const cancel = () => { stop(); reject(new ExportCancelled()) }
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel)
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') return onProgress(data.fraction, data.label)
      stop()
      if (data.type === 'done') resolve(data.blob)
      else if (data.type === 'page') resolve(null)
      else reject(new Error(data.message))
    }
    worker.onerror = (e) => { stop(); reject(new Error(e.message || 'The export stopped unexpectedly. Try a smaller resolution.')) }
    worker.postMessage(message, transfer)
  })
}
