import type { Job, Made } from './worker'

/* Sends slow work to the worker. Stopping a job ends the worker, which is the only way to end a calculation halfway; the
   next job starts a new one. The worker is also let go when nothing has been asked for a while, with the models in it. */

let worker: Worker | null = null, n = 0, noCard = false, rest: ReturnType<typeof setTimeout> | undefined
const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void; step?: (share: number) => void }>()
const end = (why: string) => { worker?.terminate(); worker = null; for (const w of waiting.values()) w.fail(new Error(why)); waiting.clear() }
export const stopped = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError'

function start(): Worker {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'photo' })
  w.onmessage = ({ data }: MessageEvent<{ id: number; lost?: true; share?: number; made?: unknown; error?: string }>) => {
    // A card that failed once is left alone until the page is opened again.
    if (data.lost) { noCard = true; return }
    const job = waiting.get(data.id)
    if (!job) return
    if (data.share !== undefined) return job.step?.(data.share)
    waiting.delete(data.id)
    if (data.error !== undefined) job.fail(new Error(data.error)); else job.done(data.made)
  }
  // Mostly this means the photo was too much for the memory of this computer.
  w.onerror = (e) => { e.preventDefault(); end('This step stopped working. Try it on a smaller part of the photo') }
  return w
}

export function run<J extends Job>(job: J, o: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<Made<J>> {
  clearTimeout(rest)
  o.signal?.throwIfAborted()
  worker ??= start()
  const id = ++n
  return new Promise<Made<J>>((resolve, reject) => {
    const stop = () => { if (!waiting.has(id)) return; waiting.delete(id); end('Another step was stopped'); reject(new DOMException('Stopped', 'AbortError')) }
    o.signal?.addEventListener('abort', stop, { once: true })
    waiting.set(id, { done: resolve as (v: unknown) => void, fail: reject, step: o.onProgress })
    worker!.postMessage({ id, job, noCard })
  }).finally(() => { clearTimeout(rest); if (!waiting.size) rest = setTimeout(() => { if (!waiting.size) end('') }, 60_000) })
}
/** Gives back the memory at once, when the photo window closes. */
export const release = (): void => { clearTimeout(rest); end('The window was closed') }
