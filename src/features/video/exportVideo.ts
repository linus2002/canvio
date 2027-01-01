import { ExportCancelled, type Progress, type Quality } from '@/editor/export/movie'
import { getAsset } from '@/services/assets'
import type { VideoDoc } from '@/types'
import type { Stills } from './compositor'
import type { WorkerReply } from './exportWorker'
import { renderMovie, type Format, type FrameReader, type RenderJob } from './render'
import { isSound } from './soundOnly'
import { bitmaps, fontFaces, loadStills } from './stills'
import { duration } from './timeline'

/** Reads a file through the browser's own player, for formats the decoder does not know. Slower, but it works. */
async function pageReader(file: Blob, name: string): Promise<FrameReader> {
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

export interface ExportVideo { doc: VideoDoc; width: number; height: number; fps: number; format: Format; quality: Quality; onProgress: Progress; signal: AbortSignal }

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
  const job: Omit<RenderJob, 'stills'> = { doc, width, height, fps, format, quality, files }

  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    const pictures = await bitmaps(stills, Math.max(width, height) * 2)
    const blob = await inWorker({ job: { ...job, stills: pictures }, faces: await fontFaces(doc) }, [...pictures.values()].map((p) => p.source), o.onProgress, signal)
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
