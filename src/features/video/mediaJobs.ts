import { ExportCancelled, type Progress } from '@/editor/export/movie'
import type { ReverseJob } from './reverse'

/* Slow work on whole files. It happens in a worker, so the editor stays quick and stopping is immediate. */

export type Job = ReverseJob
export type JobReply = { type: 'progress'; fraction: number; label: string } | { type: 'done'; blob: Blob } | { type: 'error'; message: string }

export function runJob(job: Job, onProgress: Progress, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mediaWorker.ts', import.meta.url), { type: 'module', name: 'media' })
    const stop = () => { worker.terminate(); signal.removeEventListener('abort', cancel) }
    const cancel = () => { stop(); reject(new ExportCancelled()) }
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel)
    worker.onmessage = ({ data }: MessageEvent<JobReply>) => {
      if (data.type === 'progress') return onProgress(data.fraction, data.label)
      stop()
      if (data.type === 'done') resolve(data.blob)
      else reject(new Error(data.message))
    }
    worker.onerror = (e) => { stop(); reject(new Error(e.message || 'This stopped unexpectedly. Close other programs and try again.')) }
    worker.postMessage(job)
  })
}
