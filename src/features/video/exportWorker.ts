import { errorMessage } from '@/utils'
import { NeedsPage, renderMovie, type RenderJob } from './render'
import type { FaceData } from './stills'

export type WorkerReply = { type: 'progress'; fraction: number; label: string } | { type: 'done'; blob: Blob } | { type: 'page' } | { type: 'error'; message: string }

const scope = self as unknown as { fonts: FontFaceSet; postMessage: (m: WorkerReply) => void; onmessage: ((e: MessageEvent<{ job: RenderJob; faces: FaceData[] }>) => void) | null }

scope.onmessage = async ({ data: { job, faces } }) => {
  try {
    await Promise.all(faces.map(async (f) => scope.fonts.add(await new FontFace(f.family, f.src, { weight: f.weight, style: f.style, unicodeRange: f.unicodeRange }).load())))
    // Cancelling ends the whole worker, so there is nothing to listen for here.
    const blob = await renderMovie(job, (fraction, label) => scope.postMessage({ type: 'progress', fraction, label }), new AbortController().signal)
    scope.postMessage({ type: 'done', blob })
  } catch (e) { scope.postMessage(e instanceof NeedsPage ? { type: 'page' } : { type: 'error', message: errorMessage(e) }) }
}
