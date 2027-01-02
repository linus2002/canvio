import { local } from '@/services/storage'
import { ApiError, api } from './api'

/* Sending files so that a weak connection costs a little time and not the whole file. */

const WAITS = [800, 2500, 7000], WHOLE = 8 * 1024 * 1024
const passing = (e: unknown) => e instanceof ApiError && (e.offline || e.status >= 500 || e.code === 'busy' || e.code === 'damaged')
export async function patiently<T>(work: () => Promise<T>, waits = WAITS): Promise<T> {
  for (let turn = 0; ; turn++) {
    try { return await work() } catch (e) {
      if (!passing(e) || turn >= waits.length) throw e
      await new Promise((ok) => setTimeout(ok, waits[turn]))
    }
  }
}

/** The fingerprint the server compares with. Very large files would not fit in memory for it. */
export async function sha256(blob: Blob): Promise<string | undefined> {
  if (!crypto.subtle || blob.size > 64 * 1024 * 1024) return undefined
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

interface Upload { id: string; received: number; part: number }
interface Kept { id: string; upload: string; size: number }

/** Small files go in one piece. Larger ones go in parts, and go on where they stopped, even after the tab was closed. */
export async function sendBytes<T>(path: string, blob: Blob, about: Record<string, string>, { signal, onProgress }: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<T> {
  const print = await sha256(blob), headers = { ...about, ...(print ? { 'x-sha256': print } : {}) }
  if (blob.size <= WHOLE) return patiently(() => api<T>('PUT', path, undefined, { blob, headers }))
  const key = `upload-${path}`, kept = await local.get<Kept>('settings', key)
  let u = kept?.size === blob.size ? await api<Upload>('GET', `/uploads/${kept.upload}`).catch(() => undefined) : undefined
  if (!u) {
    u = await patiently(() => api<Upload>('POST', '/uploads', { size: blob.size }))
    await local.put('settings', { id: key, upload: u.id, size: blob.size } satisfies Kept)
  }
  try {
    for (let at = u.received; at < blob.size; ) {
      signal?.throwIfAborted()
      onProgress?.(at / blob.size)
      let failed = false
      const { id, part } = u
      at = (await patiently(async () => {
        // After a break the server says how much it has.
        if (failed) at = (await api<Upload>('GET', `/uploads/${id}`)).received
        failed = true
        return at >= blob.size ? { received: at } : api<{ received: number }>('PUT', `/uploads/${id}?at=${at}`, undefined, { blob: blob.slice(at, at + part) })
      })).received
    }
    const done = await patiently(() => api<T>('PUT', path, undefined, { headers: { ...headers, 'x-upload': u.id } }))
    await local.remove('settings', key)
    return done
  } catch (e) {
    // What was stopped halfway goes on from there next time.
    if (!passing(e) && !signal?.aborted) await local.remove('settings', key)
    throw e
  }
}
