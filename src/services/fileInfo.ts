import type { Asset, AssetRole } from '@/types'
import { canvasToBlob } from '@/utils'

/* What can be learned from the bytes of a file. Nothing here touches the library. */

const CHUNK = 4 * 1024 * 1024
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

/** Reads piece by piece, so a long video never has to fit in memory. The result is a digest of the pieces' digests. */
export async function fingerprint(file: Blob, onProgress?: (share: number) => void, signal?: AbortSignal): Promise<string | undefined> {
  // Browsers offer hashing on secure addresses only. Without it, duplicates are not noticed.
  if (!crypto.subtle) return undefined
  const parts: Uint8Array[] = []
  for (let at = 0; at < file.size; at += CHUNK) {
    signal?.throwIfAborted()
    parts.push(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.slice(at, at + CHUNK).arrayBuffer())))
    onProgress?.(Math.min(1, (at + CHUNK) / file.size))
  }
  signal?.throwIfAborted()
  return hex(await crypto.subtle.digest('SHA-256', await new Blob(parts as BlobPart[]).arrayBuffer()))
}

/** A see-through picture keeps some of that when it is shrunk, so a small copy is enough to tell. */
export function seeThrough(source: CanvasImageSource, width: number, height: number): boolean {
  const k = Math.min(1, 160 / Math.max(width, height)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width * k))
  c.height = Math.max(1, Math.round(height * k))
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(source, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true
  return false
}

/** A first guess at what a picture is for. People can change it in the file's details. */
export function guessRole(a: Pick<Asset, 'type' | 'mime' | 'alpha' | 'width' | 'height'>, original?: { width: number; height: number }): AssetRole | undefined {
  if (a.type === 'gif') return 'graphic'
  if (a.type === 'image') return a.alpha ? 'graphic' : 'photo'
  if (a.type !== 'svg') return undefined
  const { width, height } = original ?? { width: a.width ?? 0, height: a.height ?? 0 }
  return Math.max(width, height) <= 256 && Math.max(width, height) / Math.max(1, Math.min(width, height)) < 1.35 ? 'icon' : 'illustration'
}

/** A small copy for lists. Pictures that are small already are their own preview. */
export async function smaller(source: CanvasImageSource, width: number, height: number, edge = 480): Promise<Blob | undefined> {
  const k = edge / Math.max(width, height)
  if (k >= 0.8) return undefined
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width * k))
  c.height = Math.max(1, Math.round(height * k))
  c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height)
  return canvasToBlob(c, 'image/webp', 0.84)
}

/* Fonts */

export interface FontFacts { name: string; weights: number[]; italic: boolean; variable: boolean }

const WEIGHT_NAMES: Record<number, string> = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }
export const weightName = (w: number): string => WEIGHT_NAMES[Math.round(w / 100) * 100] ?? String(w)

/** Reads the name, weights and slant that the font states about itself. */
export async function fontFacts(data: Uint8Array): Promise<FontFacts> {
  const kind = String.fromCharCode(...data.subarray(0, 4))
  if (kind === 'wOF2') data = new Uint8Array(await (await import('woff2-encoder/decompress')).default(data))
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const tables = new Map<string, DataView>()
  const count = v.getUint16(kind === 'wOFF' ? 12 : 4)
  for (let i = 0; i < count; i++) {
    const at = kind === 'wOFF' ? 44 + i * 20 : 12 + i * 16
    const tag = String.fromCharCode(...data.subarray(at, at + 4))
    if (!['name', 'OS/2', 'fvar'].includes(tag)) continue
    if (kind === 'wOFF') {
      const from = v.getUint32(at + 4), packed = v.getUint32(at + 8), full = v.getUint32(at + 12), bytes = data.slice(from, from + packed)
      const raw = packed === full ? bytes : new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
      tables.set(tag, new DataView(raw.buffer, raw.byteOffset, raw.byteLength))
    } else tables.set(tag, new DataView(data.buffer, data.byteOffset + v.getUint32(at + 8), v.getUint32(at + 12)))
  }
  const os2 = tables.get('OS/2'), fvar = tables.get('fvar'), names = tables.get('name')
  let name = ''
  if (names) {
    const start = names.getUint16(4)
    let best = -1
    for (let i = 0; i < names.getUint16(2); i++) {
      const at = 6 + i * 12, platform = names.getUint16(at), id = names.getUint16(at + 6)
      if (id !== 1 && id !== 16) continue
      const from = names.byteOffset + start + names.getUint16(at + 10), bytes = new Uint8Array(names.buffer, from, names.getUint16(at + 8))
      const wide = platform === 3 || platform === 0, score = (id === 16 ? 4 : 0) + (wide ? 2 : 0) + (names.getUint16(at + 4) === 0x409 ? 1 : 0)
      if (score > best) { best = score; name = new TextDecoder(wide ? 'utf-16be' : 'latin1').decode(bytes) }
    }
  }
  let weights = [os2?.getUint16(4) || 400]
  let variable = false
  if (fvar) {
    const first = fvar.getUint16(4), axes = fvar.getUint16(8), size = fvar.getUint16(10)
    for (let i = 0; i < axes; i++) {
      const at = first + i * size
      if (fvar.getUint32(at) !== 0x77676874) continue
      const low = fvar.getInt32(at + 4) / 65536, high = fvar.getInt32(at + 12) / 65536
      const steps = [100, 200, 300, 400, 500, 600, 700, 800, 900].filter((w) => w >= low && w <= high)
      if (steps.length > 1) { weights = steps; variable = true }
    }
  }
  return { name: name.trim(), weights, italic: !!os2 && (os2.getUint16(62) & 1) === 1, variable }
}

/* PDF and Office files */

export async function openPdf(blob: Blob) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise
}

/** The first page as a small picture, and how many pages there are. */
export async function pdfFacts(blob: Blob): Promise<{ pages?: number; poster?: Blob }> {
  try {
    const doc = await openPdf(blob), p = await doc.getPage(1), base = p.getViewport({ scale: 1 })
    const viewport = p.getViewport({ scale: 480 / Math.max(base.width, base.height) }), c = document.createElement('canvas')
    c.width = Math.round(viewport.width)
    c.height = Math.round(viewport.height)
    await p.render({ canvas: c, viewport }).promise
    const out = { pages: doc.numPages, poster: await canvasToBlob(c, 'image/webp', 0.84) }
    void doc.loadingTask.destroy()
    return out
  } catch {
    // Locked files can still be kept and downloaded.
    return {}
  }
}

const UNPACKED = 1024 * 1024 * 1024
/** Office files are zips. Only the parts that are asked for are unpacked. */
export async function unzip(blob: Blob, want: (name: string) => boolean): Promise<{ names: string[]; files: Record<string, Uint8Array> }> {
  const { unzipSync } = await import('fflate')
  const names: string[] = []
  let room = UNPACKED
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: (f) => {
    names.push(f.name)
    if (!want(f.name)) return false
    // A file can be made to unpack to far more than a computer holds.
    if ((room -= f.originalSize) < 0) throw new Error('The file unpacks to more than CANVIO opens')
    return true
  } })
  return { names, files }
}

export async function officeFacts(blob: Blob, type: 'docx' | 'pptx'): Promise<{ pages?: number; poster?: Blob }> {
  const { names, files } = await unzip(blob, (n) => /^docProps\/(app\.xml|thumbnail\.jpe?g)$/i.test(n)).catch(() => { throw new Error('the file is damaged or locked with a password') })
  if (!names.includes(type === 'docx' ? 'word/document.xml' : 'ppt/presentation.xml')) throw new Error(`this is not a ${type === 'docx' ? 'Word' : 'PowerPoint'} file`)
  const cover = Object.entries(files).find(([n]) => /thumbnail/i.test(n))?.[1]
  const app = files['docProps/app.xml'] ? new TextDecoder().decode(files['docProps/app.xml']) : ''
  const pages = type === 'pptx' ? names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length : Number(/<Pages>(\d+)<\/Pages>/.exec(app)?.[1]) || undefined
  return { pages, poster: cover && new Blob([cover as BlobPart], { type: 'image/jpeg' }) }
}
