import { CloudError, type CloudProvider, type CloudStatus, type Cursor, type Incoming, type Key, type Outgoing, type PushResult } from './provider'

/** Sanity through CANVIO's own server, which holds the token. See server/sanity.mjs. */
const PART = 32 * 1024 * 1024

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let r: Response
  try { r = await fetch(`/api/cloud${path}`, { ...init, headers: { 'X-Canvio': '1', ...init.headers } }) } catch { throw new CloudError('offline', 'The cloud library could not be reached.') }
  // A copy of the app without the server part answers with its own page.
  if (r.ok && r.headers.get('content-type')?.includes('text/html')) throw new CloudError('no-server', 'This copy of CANVIO runs without its cloud server.')
  if (r.ok) return r
  const e = (await r.json().catch(() => ({}))) as { code?: string; message?: string }
  throw new CloudError(e.code ?? 'failed', e.message ?? 'The cloud library had a problem.')
}
const send = async <T>(path: string, body: unknown): Promise<T> => (await call(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })).json() as Promise<T>

export const sanityCloud: CloudProvider = {
  name: 'Sanity',
  async status() {
    try { return (await (await call('/status')).json()) as CloudStatus } catch (e) {
      if (e instanceof CloudError && ['no-server', 'failed'].includes(e.code)) return { configured: false }
      throw e
    }
  },
  push: async (changes: Outgoing[]) => (await send<{ results: PushResult[] }>('/push', { changes })).results,
  changes: async (from: Cursor | null) => (await call(`/changes?${new URLSearchParams({ after: from?.after ?? '', afterId: from?.afterId ?? '' })}`)).json(),
  records: async (keys: Key[]) => (await send<{ changes: Incoming[] }>('/records', { keys })).changes,
  have: async (refs: string[]) => (refs.length ? (await send<{ refs: string[] }>('/files/have', { refs })).refs : []),
  async putFile(ref, file, name, onProgress) {
    const parts: { asset: string; url: string; size: number }[] = []
    for (let n = 0; n * PART < file.size; n++) {
      parts.push(await (await call(`/files/part?ref=${encodeURIComponent(ref)}&n=${n}`, { method: 'POST', body: file.slice(n * PART, (n + 1) * PART), headers: { 'Content-Type': 'application/octet-stream' } })).json())
      onProgress?.(Math.min(1, ((n + 1) * PART) / file.size))
    }
    await send('/files/commit', { ref, name, mime: file.type, size: file.size, parts })
  },
  async getFile(ref) {
    try {
      const r = await call(`/files?ref=${encodeURIComponent(ref)}`), blob = await r.blob()
      // A connection that breaks halfway can look like a complete answer.
      if (blob.size !== Number(r.headers.get('X-File-Size'))) throw new CloudError('offline', 'The file did not arrive completely.')
      return blob.slice(0, blob.size, decodeURIComponent(r.headers.get('X-File-Type') ?? ''))
    } catch (e) { if (e instanceof CloudError && e.code === 'no-file') return undefined; throw e }
  },
}
