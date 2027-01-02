import type { PictureJob, PictureReply } from './pictureWorker'

/* Pictures in kinds that designs and downloads do not take, put into one they do. */

export const TURNED_PICTURES = ['bmp', 'dib', 'ico', 'tif', 'tiff', 'heic', 'heif', 'hif', 'jfif']
export interface Turned { blob: Blob; ext: 'png' | 'jpg'; /** In the file it came from. */ pages: number; note?: string }

function inWorker(job: PictureJob, signal?: AbortSignal): Promise<Extract<PictureReply, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./pictureWorker.ts', import.meta.url), { type: 'module', name: 'pictures' })
    const end = () => { w.terminate(); signal?.removeEventListener('abort', stop) }, stop = () => { end(); reject(signal!.reason as Error) }
    if (signal?.aborted) return stop()
    signal?.addEventListener('abort', stop)
    w.onmessage = ({ data }: MessageEvent<PictureReply>) => { end(); if (data.ok) resolve(data); else reject(new Error(data.why)) }
    w.onerror = (e) => { end(); reject(new Error(e.message || 'it could not be opened')) }
    w.postMessage(job, [job.data])
  })
}

/** What the browser itself can open, as a PNG. An icon file gives its largest size. */
async function byBrowser(file: Blob, type: string): Promise<Blob> {
  const bmp = await createImageBitmap(new Blob([file], { type })), c = document.createElement('canvas')
  c.width = bmp.width
  c.height = bmp.height
  c.getContext('2d')!.drawImage(bmp, 0, 0)
  bmp.close()
  const { canvasToBlob } = await import('@/utils')
  return canvasToBlob(c)
}

/** The largest picture in an icon file. Browsers pick one by the size on screen, which here is none. */
async function largestIcon(file: Blob): Promise<Blob> {
  const v = new DataView(await file.arrayBuffer()), n = v.getUint16(4, true)
  let best = { size: -1, bits: 0, at: 0, length: 0, entry: 0 }
  for (let i = 0; i < n && 22 + i * 16 <= v.byteLength; i++) {
    const p = 6 + i * 16, size = v.getUint8(p) || 256, bits = v.getUint16(p + 6, true)
    if (size > best.size || (size === best.size && bits > best.bits)) best = { size, bits, length: v.getUint32(p + 8, true), at: v.getUint32(p + 12, true), entry: p }
  }
  if (best.size < 0 || best.at + best.length > v.byteLength) throw new Error('the icon is damaged')
  // An icon file with only that one picture in it.
  const out = new Uint8Array(22 + best.length), o = new DataView(out.buffer)
  o.setUint16(2, 1, true)
  o.setUint16(4, 1, true)
  out.set(new Uint8Array(v.buffer, best.entry, 16), 6)
  o.setUint32(18, 22, true)
  out.set(new Uint8Array(v.buffer, best.at, best.length), 22)
  return new Blob([out])
}

export async function turnPicture(file: Blob, ext: string, o: { page?: number; signal?: AbortSignal } = {}): Promise<Turned> {
  const end = ext.toLowerCase(), fail = (e: unknown): never => { o.signal?.throwIfAborted(); throw new Error(e instanceof DOMException || !(e as Error).message ? 'the picture is damaged or unreadable' : (e as Error).message) }
  if (end === 'jfif') return { blob: new Blob([file], { type: 'image/jpeg' }), ext: 'jpg', pages: 1 }
  if (end === 'bmp' || end === 'dib') return { blob: await byBrowser(file, 'image/bmp').catch(fail), ext: 'png', pages: 1 }
  if (end === 'ico') return { blob: await largestIcon(file).then((f) => byBrowser(f, 'image/x-icon')).catch(fail), ext: 'png', pages: 1 }
  const tiff = end.startsWith('tif')
  const r = await inWorker({ kind: tiff ? 'tiff' : 'heic', data: await file.arrayBuffer(), page: o.page ?? 0 }, o.signal).catch(fail) as Extract<PictureReply, { ok: true }>
  const jpg = r.blob.type === 'image/jpeg'
  return { blob: r.blob, ext: jpg ? 'jpg' : 'png', pages: r.pages, ...(r.pages > 1 && o.page === undefined ? { note: `It has ${r.pages} pages. The first one was used.` } : {}) }
}
