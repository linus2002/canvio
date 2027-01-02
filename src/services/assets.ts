import { cleanSvg } from './svgClean'
import type { Asset, AssetFile, AssetType } from '@/types'
import { canvasToBlob, formatBytes, uid } from '@/utils'
import { fingerprint, fontFacts, guessRole, officeFacts, pdfFacts, seeThrough, smaller } from './fileInfo'
import { TURNED_PICTURES } from './pictures'
import { files, room, storage } from './storage'

const MB = 1024 * 1024
/** Large photos are scaled to this edge: it is the WebGL texture size the photo filters use. */
const MAX_IMAGE_EDGE = 4096

const RULES: Record<string, { type: AssetType; max: number; ext: string[] }> = {
  'image/png': { type: 'image', max: 25 * MB, ext: ['png'] },
  'image/jpeg': { type: 'image', max: 25 * MB, ext: ['jpg', 'jpeg'] },
  'image/webp': { type: 'image', max: 25 * MB, ext: ['webp'] },
  'image/gif': { type: 'gif', max: 25 * MB, ext: ['gif'] },
  'image/svg+xml': { type: 'svg', max: 5 * MB, ext: ['svg'] },
  'video/mp4': { type: 'video', max: 500 * MB, ext: ['mp4'] },
  'video/webm': { type: 'video', max: 500 * MB, ext: ['webm'] },
  'application/pdf': { type: 'pdf', max: 50 * MB, ext: ['pdf'] },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { type: 'docx', max: 100 * MB, ext: ['docx'] },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { type: 'pptx', max: 200 * MB, ext: ['pptx'] },
  'audio/mpeg': { type: 'audio', max: 50 * MB, ext: ['mp3'] },
  'audio/wav': { type: 'audio', max: 100 * MB, ext: ['wav'] },
  'audio/mp4': { type: 'audio', max: 50 * MB, ext: ['m4a'] },
  // What a microphone recording is. Files that end in .webm are taken as videos.
  'audio/webm': { type: 'audio', max: 50 * MB, ext: ['weba'] },
  'font/ttf': { type: 'font', max: 10 * MB, ext: ['ttf'] },
  'font/otf': { type: 'font', max: 10 * MB, ext: ['otf'] },
  'font/woff': { type: 'font', max: 10 * MB, ext: ['woff'] },
  'font/woff2': { type: 'font', max: 10 * MB, ext: ['woff2'] },
  'application/vnd.iccprofile': { type: 'icc', max: 10 * MB, ext: ['icc', 'icm'] },
}

/** Kinds that are put into an MP4 or WebM on the way in, because browsers and exports do not take them as they are. */
const TURNED: Record<string, { type: 'image' | 'video' | 'audio'; max: number }> = {
  ...Object.fromEntries(TURNED_PICTURES.map((x) => [x, { type: 'image' as const, max: 150 * MB }])),
  mov: { type: 'video', max: 500 * MB }, m4v: { type: 'video', max: 500 * MB }, mkv: { type: 'video', max: 500 * MB }, ts: { type: 'video', max: 500 * MB },
  aac: { type: 'audio', max: 50 * MB }, flac: { type: 'audio', max: 200 * MB }, ogg: { type: 'audio', max: 50 * MB }, oga: { type: 'audio', max: 50 * MB }, opus: { type: 'audio', max: 50 * MB },
}
/** Kinds people do try, and that cannot be opened here. */
const REFUSED: Record<string, string> = Object.fromEntries([...['avi', 'wmv', 'flv', 'mpg', 'mpeg', 'vob', '3gp', 'rmvb', 'divx', 'm2ts', 'mts'].map((x) => [x, 'Turn it into an MP4 first, for example with the free program HandBrake.']), ...['wma', 'amr', 'aif', 'aiff', 'ape'].map((x) => [x, 'Turn it into an MP3 first.'])])
export const VIDEO_KINDS = '.mp4,.mov,.webm,.mkv,.m4v,.ts', AUDIO_KINDS = '.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus'
export const MEDIA_ACCEPT = `.png,.jpg,.jpeg,.svg,.gif,.webp,${TURNED_PICTURES.map((x) => `.${x}`).join(',')},.pdf,${VIDEO_KINDS},${AUDIO_KINDS}`
/** Everything the media library can hold. */
export const LIBRARY_ACCEPT = [...Object.values(RULES).flatMap((r) => r.ext), ...Object.keys(TURNED)].map((e) => `.${e}`).join(',')
export const extensionOf = (a: Pick<Asset, 'mime'>): string => RULES[a.mime]?.ext[0] ?? ''
export const isPicture = (a: Pick<Asset, 'type'>): boolean => a.type === 'image' || a.type === 'svg' || a.type === 'gif'
export const IMAGE_ACCEPT = `.png,.jpg,.jpeg,.svg,.gif,.webp,${TURNED_PICTURES.map((x) => `.${x}`).join(',')}`
export const PROFILE_ACCEPT = '.icc,.icm'
export const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2'

/** File signatures, so a renamed file is caught before it reaches the library. */
async function signatureMatches(file: Blob, type: AssetType, mime: string): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const ascii = String.fromCharCode(...b)
  switch (mime) {
    case 'image/png': return b[0] === 0x89 && ascii.slice(1, 4) === 'PNG'
    case 'image/jpeg': return b[0] === 0xff && b[1] === 0xd8
    case 'image/webp': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP'
    case 'image/gif': return ascii.startsWith('GIF8')
    case 'application/pdf': return ascii.startsWith('%PDF')
    case 'video/webm': case 'audio/webm': return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3
    case 'video/mp4': case 'audio/mp4': return ascii.slice(4, 8) === 'ftyp'
    case 'audio/wav': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE'
    case 'audio/mpeg': return ascii.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
    case 'font/ttf': case 'font/otf': return ascii.startsWith('OTTO') || ascii.startsWith('true') || (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0)
    case 'font/woff': return ascii.startsWith('wOFF')
    case 'font/woff2': return ascii.startsWith('wOF2')
    case 'application/vnd.iccprofile': return (await file.slice(36, 40).text()) === 'acsp'
  }
  if (type === 'docx' || type === 'pptx') return ascii.startsWith('PK')
  return type !== 'svg' || /<svg[\s>]/i.test(await file.slice(0, 4096).text())
}

const extOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''
export function classify(file: { name: string; size: number }): { type: AssetType; mime: string; turn?: true } | { error: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '', turn = TURNED[ext]
  if (REFUSED[ext]) return { error: `${file.name}: ${ext.toUpperCase()} files cannot be opened here. ${REFUSED[ext]}` }
  const hit = turn ? ['', turn] as const : Object.entries(RULES).find(([, r]) => r.ext.includes(ext))
  if (!hit) return { error: `${file.name}: this file type is not supported` }
  const [mime, rule] = hit
  if (file.size === 0) return { error: `${file.name}: the file is empty` }
  if (file.size > rule.max) return { error: `${file.name}: larger than the ${rule.max / MB} MB limit for this type` }
  return { type: rule.type, mime, ...(turn ? { turn: true as const } : {}) }
}

/** A file as the library keeps it: checked, and put into another kind of file when it has to be. */
async function opened(file: File, o: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<{ file: Blob; name: string; type: AssetType; mime: string; note?: string }> {
  const c = classify(file)
  if ('error' in c) throw new Error(c.error)
  if (!c.turn) {
    if (!(await signatureMatches(file, c.type, c.mime))) throw new Error(`${file.name}: the contents do not match the file extension`)
    return { file, name: file.name, type: c.type, mime: c.mime }
  }
  if (c.type === 'image') {
    const ext = extOf(file.name)
    try {
      const r = await (await import('./pictures')).turnPicture(file, ext, { signal: o.signal }), mime = r.ext === 'jpg' ? 'image/jpeg' : 'image/png'
      return { file: r.blob, name: `${file.name.replace(/\.[^.]+$/, '')}.${r.ext}`, type: 'image', mime, note: r.note ?? (ext === 'jfif' ? undefined : `Turned into a ${r.ext.toUpperCase()}, so every editor and download can use it`) }
    } catch (e) { o.signal?.throwIfAborted(); throw new Error(`${file.name}: ${(e as Error).message}`) }
  }
  const { runJob } = await import('@/features/video/mediaJobs')
  try {
    const r = await runJob<import('@/features/video/convert').Converted>({ kind: 'convert', file }, (share) => o.onProgress?.(share), o.signal ?? new AbortController().signal)
    return { file: r.blob, name: `${file.name.replace(/\.[^.]+$/, '')}.${r.ext}`, type: r.mime.startsWith('video') ? 'video' : 'audio', mime: r.mime, note: r.note }
  } catch (e) { o.signal?.throwIfAborted(); throw new Error(`${file.name}: ${(e as Error).message}`) }
}

export const loadImageElement = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The image could not be read'))
    img.src = src
  })

/** Browsers need explicit dimensions to draw an SVG onto a canvas. */
function sizeSvg(text: string): { text: string; width: number; height: number; original: { width: number; height: number } } {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('This SVG file is not valid')
  // Programs, links and anything from other sites are taken out before the drawing is stored or shown.
  cleanSvg(doc)
  const vb = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  const num = (v: string | null) => (v && !v.endsWith('%') ? parseFloat(v) : NaN)
  const width = num(svg.getAttribute('width')) || vb?.[2] || 512
  const height = num(svg.getAttribute('height')) || vb?.[3] || 512
  // Small icons are given a larger intrinsic size so they stay sharp when scaled up.
  const k = Math.max(1, 1024 / Math.max(width, height))
  if (!vb) svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width * k))
  svg.setAttribute('height', String(height * k))
  return { text: new XMLSerializer().serializeToString(doc), width: width * k, height: height * k, original: { width, height } }
}

export function probeMedia(blob: Blob, kind: 'video' | 'audio'): Promise<{ duration: number; width?: number; height?: number; poster?: Blob }> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind)
    const url = URL.createObjectURL(blob)
    // Some damaged files neither load nor fail.
    const stuck = setTimeout(() => { done(); reject(new Error(`the ${kind} file could not be read`)) }, 45_000)
    const done = () => { clearTimeout(stuck); el.onerror = null; el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url) }
    el.preload = 'auto'
    el.muted = true
    el.onerror = () => { done(); reject(new Error(`This browser cannot play the ${kind} file`)) }
    if (el instanceof HTMLVideoElement) {
      el.onloadeddata = () => { el.currentTime = Math.min(0.5, el.duration / 3) }
      el.onseeked = async () => {
        const k = Math.min(1, 480 / Math.max(el.videoWidth, el.videoHeight))
        const c = document.createElement('canvas')
        c.width = Math.round(el.videoWidth * k)
        c.height = Math.round(el.videoHeight * k)
        c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height)
        const out = { duration: el.duration, width: el.videoWidth, height: el.videoHeight, poster: await canvasToBlob(c, 'image/jpeg', 0.8) }
        done()
        resolve(out)
      }
    } else {
      el.onloadedmetadata = () => { const duration = el.duration; done(); resolve({ duration }) }
    }
    el.src = url
  })
}

type Prepared = Omit<AssetFile, 'id' | 'createdAt'>

async function prepare(file: Blob, name: string, type: AssetType, mime: string): Promise<Prepared> {
  const base = { name, type, mime, size: file.size }
  if (type === 'svg') {
    const s = sizeSvg(await file.text())
    const blob = new Blob([s.text], { type: mime }), made = { ...base, size: blob.size, width: s.width, height: s.height, alpha: true, blob }
    return { ...made, role: guessRole(made, s.original) }
  }
  const blob = new Blob([file], { type: mime })
  if (type === 'image' || type === 'gif') {
    const bmp = await createImageBitmap(file).catch(() => { throw new Error(type === 'gif' ? 'the GIF is damaged or unreadable' : 'the image is damaged or unreadable') })
    try {
      const alpha = mime !== 'image/jpeg' && seeThrough(bmp, bmp.width, bmp.height)
      const poster = await smaller(bmp, bmp.width, bmp.height)
      const k = type === 'gif' ? 1 : Math.min(1, MAX_IMAGE_EDGE / Math.max(bmp.width, bmp.height))
      let made: Prepared = { ...base, width: bmp.width, height: bmp.height, alpha, blob, poster }
      if (k < 1) {
        const c = document.createElement('canvas')
        c.width = Math.round(bmp.width * k)
        c.height = Math.round(bmp.height * k)
        c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
        const fitted = await canvasToBlob(c, mime, 0.92)
        made = { ...made, size: fitted.size, width: c.width, height: c.height, blob: fitted }
      }
      return { ...made, role: guessRole(made) }
    } finally { bmp.close() }
  }
  if (type === 'video' || type === 'audio') {
    try { return { ...base, ...(await probeMedia(blob, type)), blob } } catch (e) {
      const why = type === 'video' && (await (await import('@/features/video/convert')).whyUnplayable(blob))
      throw why ? new Error(why) : e
    }
  }
  if (type === 'pdf') return { ...base, ...(await pdfFacts(blob)), blob }
  if (type === 'docx' || type === 'pptx') return { ...base, ...(await officeFacts(blob, type)), blob }
  // Opened by the same engine that will print with it, so a profile in the library always works. Its own name is kept as the description.
  if (type === 'icc') return { ...base, description: await (await import('@/features/print/color')).testProfile(new Uint8Array(await blob.arrayBuffer())), blob }
  // The browser has the last word on whether a font works. A font that says little about itself is still fine.
  const font = await fontFacts(new Uint8Array(await file.arrayBuffer())).catch(() => undefined)
  return { ...base, family: familyFromFile(name), ...(font ? { font } : {}), blob }
}

/** The name an uploaded font goes by in designs. */
export const familyFromFile = (name: string): string =>
  name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/['"\\]/g, '').trim() || 'Uploaded font'

/** Bytes first, then the record, so a record never points at nothing. A crash in between leaves only a stray file, which the storage page can clear. */
export async function saveAsset({ blob, poster, ...facts }: AssetFile): Promise<Asset> {
  const fileRef = facts.fileRef ?? `file-${uid()}`
  await files.put(fileRef, blob)
  const thumbRef = poster && `thumb-${uid()}`
  try {
    if (poster) await files.put(thumbRef!, poster)
    const asset: Asset = { ...facts, fileRef, ...(thumbRef ? { thumbRef } : {}) }
    await storage.put('assets', asset)
    return asset
  } catch (e) {
    await Promise.all([files.remove(fileRef), thumbRef && files.remove(thumbRef)]).catch(() => undefined)
    throw e
  }
}

/** Checks a file and makes it ready, without putting it into anybody's library. */
export async function prepareFile(file: File): Promise<Prepared> {
  const c = await opened(file)
  return prepare(c.file, c.name, c.type, c.mime).catch((e: Error) => { throw new Error(`${file.name}: ${e.message}`) })
}

export interface ImportOptions {
  signal?: AbortSignal
  onProgress?: (share: number) => void
  /** Something the person should know about a file that did go in. */
  onNote?: (note: string) => void
  /** Returns a file that is already in the library, to use instead of storing the same bytes again. */
  same?: (hash: string) => Asset | undefined
}

export async function importFile(file: File, extra: Partial<Asset> = {}, o: ImportOptions = {}): Promise<Asset> {
  const kind = classify(file)
  if ('error' in kind) throw new Error(kind.error)
  const hash = await fingerprint(file, (f) => o.onProgress?.(f * (kind.turn ? 0.2 : 0.5)), o.signal)
  const known = hash && o.same?.(hash)
  if (known) return known
  const space = await room()
  if (space && space.free < file.size * 1.1) throw new Error(`${file.name}: there is not enough room. It needs ${formatBytes(file.size)} and this browser has ${formatBytes(space.free)} left`)
  const c = await opened(file, { signal: o.signal, onProgress: (f) => o.onProgress?.(0.2 + f * 0.6) })
  let prepared
  try {
    prepared = await prepare(c.file, c.name, c.type, c.mime)
  } catch (e) {
    throw new Error(`${file.name}: ${(e as Error).message}`)
  }
  o.signal?.throwIfAborted()
  o.onProgress?.(0.85)
  const now = Date.now()
  const asset = await saveAsset({ ...prepared, id: uid(), hash, source: 'upload', createdAt: now, updatedAt: now, ...extra })
  o.onProgress?.(1)
  if (c.note) o.onNote?.(c.note)
  return asset
}

export async function createImageAsset(blob: Blob, name: string, width: number, height: number, extra: Partial<Asset> = {}): Promise<Asset> {
  const bmp = await createImageBitmap(blob).catch(() => null)
  const alpha = !!bmp && blob.type !== 'image/jpeg' && seeThrough(bmp, bmp.width, bmp.height)
  const poster = extra.hidden || !bmp ? undefined : await smaller(bmp, bmp.width, bmp.height)
  bmp?.close()
  const now = Date.now()
  return saveAsset({ id: uid(), name, type: 'image', mime: blob.type, size: blob.size, width, height, alpha, role: alpha ? 'graphic' : 'photo', source: 'made', createdAt: now, updatedAt: now, blob, poster, ...extra })
}

/* Reading */

/** Records written before the file store existed hold their own bytes. */
type Stored = Asset & { blob?: Blob; poster?: Blob }

type RemoteFiles = (a: Asset, ref: string, part: 'file' | 'thumb') => Promise<Blob | undefined>
const remotes: RemoteFiles[] = []
/** Lets a connected library supply files that are not on this computer yet. They are asked in turn. */
export const addRemoteFiles = (fn: RemoteFiles): void => { remotes.push(fn) }

async function bytes(a: Stored, part: 'file' | 'thumb'): Promise<Blob | undefined> {
  const ref = part === 'file' ? a.fileRef : a.thumbRef
  if (!ref) return part === 'file' ? a.blob : a.poster
  const here = await files.get(ref)
  if (here) return here
  for (const ask of remotes) { const b = await ask(a, ref, part); if (b) return b }
  return undefined
}

export async function getAsset(id: string): Promise<AssetFile | undefined> {
  const a = await storage.get<Stored>('assets', id)
  const blob = a && (await bytes(a, 'file'))
  return a && blob ? { ...a, blob, poster: await bytes(a, 'thumb') } : undefined
}

/** Moves the bytes of older records to the file store, one file at a time. Stopping halfway is harmless. */
export async function moveOldFiles(moved: (a: Asset) => void): Promise<void> {
  for (const old of await storage.list<Stored>('assets')) {
    if (!old.blob || old.fileRef) continue
    const { blob, poster, ...facts } = old
    const extra: Partial<Asset> = old.type === 'font' ? { family: familyFromFile(old.name), font: await fontFacts(new Uint8Array(await blob.arrayBuffer())).catch(() => undefined) } : {}
    if (old.type === 'image' || old.type === 'svg' || old.type === 'gif') extra.role = guessRole({ ...old, alpha: old.mime === 'image/png' || old.mime === 'image/svg+xml' })
    // The record may have changed while the bytes were being read, for example by a rename.
    const now = await storage.get<Stored>('assets', old.id)
    if (!now?.blob) continue
    const { blob: _b, poster: _p, ...current } = now
    moved(await saveAsset({ ...facts, ...extra, ...current, blob, poster }))
  }
}

/* Object URLs are shared and reused, one per stored file, for as long as the tab lives. */
const urls = new Map<string, Promise<string | null>>()

function urlOf(key: string, read: () => Promise<Blob | undefined>): Promise<string | null> {
  let u = urls.get(key)
  if (!u) {
    u = read().then((b) => (b ? URL.createObjectURL(b) : null))
    urls.set(key, u)
    void u.then((v) => { if (!v) urls.delete(key) }, () => urls.delete(key))
  }
  return u
}
export const assetUrl = (id: string): Promise<string | null> =>
  urlOf(id, async () => { const a = await storage.get<Stored>('assets', id); return a && bytes(a, 'file') })
/** The small preview, or the picture itself when it has none. */
export const thumbUrl = (a: Asset): Promise<string | null> => {
  const own = a as Stored
  if (a.thumbRef || own.poster) return urlOf(`${a.id}:thumb`, () => bytes(own, 'thumb'))
  return isPicture(a) ? assetUrl(a.id) : Promise.resolve(null)
}

export function releaseAssetUrl(id: string): void {
  for (const key of [id, `${id}:thumb`]) {
    void urls.get(key)?.then((u) => u && URL.revokeObjectURL(u))
    urls.delete(key)
  }
}
