/* What a picture file says about itself: how large it prints, and who made it. It is written straight into the finished
   file, so the picture is not compressed a second time. The same place is where a camera leaves the place and time of a
   photo, which is taken out of every photo that leaves in its first form. */

export interface Details { /** Dots per inch on paper. */ dpi?: number; title?: string; author?: string; copyright?: string }

const text = new TextEncoder(), latin = (s: string): number[] => [...s].map((c) => c.charCodeAt(0))
const join = (...l: ArrayLike<number>[]): Uint8Array<ArrayBuffer> => { const out = new Uint8Array(l.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of l) { out.set(p, at); at += p.length } return out }
const be16 = (n: number): number[] => [(n >> 8) & 255, n & 255], be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const le32 = (n: number): number[] => be32(n).reverse()
const words = (d: Details): boolean => !!(d.title || d.author || d.copyright)
const dots = (d: Details): number => Math.round(Math.min(2400, Math.max(1, d.dpi ?? 72)))

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
const crc = (b: Uint8Array): number => { let c = ~0; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0 }

/** The older form, which every program reads. Byte order is that of Motorola. */
function exif(d: Details, turn = 1): Uint8Array<ArrayBuffer> {
  const rows: [number, number, number, number[]][] = [], str = (tag: number, v?: string) => { if (v) { const b = [...text.encode(v), 0]; rows.push([tag, 2, b.length, b]) } }
  str(0x010e, d.title)
  if (turn !== 1) rows.push([0x0112, 3, 1, [...be16(turn), 0, 0]])
  if (d.dpi) rows.push([0x011a, 5, 1, [...be32(dots(d)), ...be32(1)]], [0x011b, 5, 1, [...be32(dots(d)), ...be32(1)]], [0x0128, 3, 1, [...be16(2), 0, 0]])
  str(0x013b, d.author); str(0x8298, d.copyright)
  let at = 8 + 2 + rows.length * 12 + 4
  const list: number[] = [], rest: number[] = []
  for (const [tag, type, n, v] of rows) {
    list.push(...be16(tag), ...be16(type), ...be32(n))
    if (v.length <= 4) list.push(...v, ...Array<number>(4 - v.length).fill(0))
    else { list.push(...be32(at)); const even = v.length % 2 ? [...v, 0] : v; rest.push(...even); at += even.length }
  }
  return join(latin('MM'), be16(42), be32(8), be16(rows.length), list, be32(0), rest)
}
const safe = (s: string): string => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** The newer form, for letters of every language. */
const xmp = (d: Details): Uint8Array<ArrayBuffer> => {
  const all = (tag: string, v?: string) => (v ? `<dc:${tag}><rdf:Alt><rdf:li xml:lang="x-default">${safe(v)}</rdf:li></rdf:Alt></dc:${tag}>` : '')
  return text.encode(`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">${all('title', d.title)}${d.author ? `<dc:creator><rdf:Seq><rdf:li>${safe(d.author)}</rdf:li></rdf:Seq></dc:creator>` : ''}${all('rights', d.copyright)}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`)
}

function png(b: Uint8Array, d: Details): Uint8Array<ArrayBuffer> {
  const chunk = (type: string, data: ArrayLike<number>) => { const body = join(latin(type), data); return join(be32(data.length), body, be32(crc(body))) }, more: Uint8Array[] = []
  if (d.dpi) { const m = Math.round(dots(d) / 0.0254); more.push(chunk('pHYs', [...be32(m), ...be32(m), 1])) }
  for (const [key, v] of [['Title', d.title], ['Author', d.author], ['Copyright', d.copyright]] as const) if (v) more.push(chunk('iTXt', join(latin(key), [0, 0, 0, 0, 0], text.encode(v))))
  // The first part of a PNG, its size, is always 33 bytes long.
  return join(b.subarray(0, 33), ...more, b.subarray(33))
}

const segment = (mark: number, data: ArrayLike<number>): Uint8Array<ArrayBuffer> => join([0xff, mark], be16(data.length + 2), data)
/** The parts of a JPEG before the picture itself: where each begins and ends, and what kind it is. */
function* parts(b: Uint8Array): Generator<{ mark: number; from: number; to: number }> {
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff;) {
    const mark = b[at + 1]
    if (mark === 0xff) { at++; continue }
    if (mark === 0xda) return
    const to = at + 2 + b[at + 2] * 256 + b[at + 3]
    if (to > b.length) return
    yield { mark, from: at, to }
    at = to
  }
}
const starts = (b: Uint8Array, at: number, s: string): boolean => latin(s).every((c, i) => b[at + i] === c)
function jpeg(b: Uint8Array, d: Details): Uint8Array<ArrayBuffer> {
  const head: Uint8Array[] = [segment(0xe0, [...latin('JFIF'), 0, 1, 1, 1, ...be16(dots(d)), ...be16(dots(d)), 0, 0])]
  head.push(segment(0xe1, join(latin('Exif'), [0, 0], exif({ ...d, dpi: dots(d) }))))
  if (words(d)) head.push(segment(0xe1, join(latin('http://ns.adobe.com/xap/1.0/'), [0], xmp(d))))
  const first = [...parts(b)].find((p) => p.mark === 0xe0 && starts(b, p.from + 4, 'JFIF'))
  return join([0xff, 0xd8], ...head, first ? b.subarray(first.to) : b.subarray(2))
}

function webp(b: Uint8Array, d: Details, width: number, height: number): Uint8Array<ArrayBuffer> {
  const chunk = (type: string, data: Uint8Array) => join(latin(type), le32(data.length), data, data.length % 2 ? [0] : []), was = starts(b, 12, 'VP8X')
  const alpha = was ? b[20] & 0x10 : starts(b, 12, 'VP8L') && b[24] & 0x10 ? 0x10 : 0, skip = was ? 30 : 12, flags = (was ? b[20] : alpha) | 0x08 | (words(d) ? 0x04 : 0)
  const body = join(latin('WEBP'), chunk('VP8X', join([flags, 0, 0, 0], le32(width - 1).slice(0, 3), le32(height - 1).slice(0, 3))), b.subarray(skip), chunk('EXIF', exif(d)), ...(words(d) ? [chunk('XMP ', xmp(d))] : []))
  return join(latin('RIFF'), le32(body.length), body)
}

/** Writes details into a finished PNG, JPG or WebP. Other files come back as they are. */
export async function withDetails(blob: Blob, d: Details, width: number, height: number): Promise<Blob> {
  if (!d.dpi && !words(d)) return blob
  const b = new Uint8Array(await blob.arrayBuffer()), made = blob.type === 'image/png' ? png(b, d) : blob.type === 'image/jpeg' ? jpeg(b, d) : blob.type === 'image/webp' ? webp(b, d, width, height) : null
  return made ? new Blob([made], { type: blob.type }) : blob
}

/** How the photo has to be turned, or 1. Only looks inside the camera details of a JPEG. */
function turnOf(b: Uint8Array): number {
  for (const p of parts(b)) {
    if (p.mark !== 0xe1 || !starts(b, p.from + 4, 'Exif')) continue
    const at = p.from + 10, v = new DataView(b.buffer, b.byteOffset + at, p.to - at)
    try {
      const le = v.getUint16(0) === 0x4949, dir = v.getUint32(4, le), n = v.getUint16(dir, le)
      for (let i = 0; i < n; i++) if (v.getUint16(dir + 2 + i * 12, le) === 0x0112) { const t = v.getUint16(dir + 10 + i * 12, le); return t > 0 && t < 9 ? t : 1 }
    } catch { /* A broken list says nothing. */ }
  }
  return 1
}
/**
 * A photo without what the camera wrote: place, time, camera and its small preview. Colour profiles stay, and so does the
 * way it has to be turned, because without those it would look different. The picture itself is not touched.
 */
export async function withoutCamera(blob: Blob): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) return blob
  const b = new Uint8Array(await blob.arrayBuffer())
  if (blob.type === 'image/jpeg') {
    if (b[0] !== 0xff || b[1] !== 0xd8) return blob
    const turn = turnOf(b), keep: Uint8Array[] = []
    let end = 2
    // Kept: the basics, colour profiles and the colour kind. Everything else between 0xe1 and 0xef, and comments, goes.
    for (const p of parts(b)) { const own = (p.mark >= 0xe1 && p.mark <= 0xef && !(p.mark === 0xe2 && starts(b, p.from + 4, 'ICC_PROFILE')) && p.mark !== 0xee) || p.mark === 0xfe; if (!own) keep.push(b.subarray(p.from, p.to)); end = p.to }
    // A second picture after the end, such as a depth map, has details of its own.
    return new Blob([join([0xff, 0xd8], ...(turn === 1 ? [] : [segment(0xe1, join(latin('Exif'), [0, 0], exif({}, turn)))]), ...keep, b.subarray(end, lastOf(b, end)))], { type: blob.type })
  }
  if (blob.type === 'image/png') {
    const keep: Uint8Array[] = [b.subarray(0, 8)], v = new DataView(b.buffer)
    for (let at = 8; at + 12 <= b.length;) { const to = at + 12 + v.getUint32(at); if (to > b.length) return blob; if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].some((t) => starts(b, at + 4, t))) keep.push(b.subarray(at, to)); if (starts(b, at + 4, 'IEND')) break; at = to }
    return new Blob([join(...keep)], { type: blob.type })
  }
  const keep: Uint8Array[] = [], v = new DataView(b.buffer)
  for (let at = 12; at + 8 <= b.length;) { const to = at + 8 + v.getUint32(at + 4, true), even = to + (to % 2); if (to > b.length) return blob; if (!starts(b, at, 'EXIF') && !starts(b, at, 'XMP ')) { const c = b.slice(at, Math.min(b.length, even)); if (starts(c, 0, 'VP8X')) c[8] &= ~0x0c; keep.push(c) } at = even }
  const body = join(latin('WEBP'), ...keep)
  return new Blob([join(latin('RIFF'), le32(body.length), body)], { type: blob.type })
}
/** Where the picture ends: its last mark that is not part of the data. */
function lastOf(b: Uint8Array, from: number): number {
  for (let at = from; at + 1 < b.length; at++) if (b[at] === 0xff && b[at + 1] === 0xd9) return at + 2
  return b.length
}
