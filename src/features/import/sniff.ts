import { byName, endingOf, format, type Format } from './formats'

/* What a file really is, from its bytes. A name can be wrong by accident or on purpose, so it only decides where the bytes cannot. */

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n))
export interface ZipEntry { name: string; size: number; packed: number }

/** More than any real document needs. A small file that unpacks to gigabytes is made to fill up a computer. */
export const ZIP_LIMITS = { entries: 20_000, total: 1024 * 1024 * 1024, ratio: 400 }

/** The list of contents at the end of a zip, without unpacking anything. */
export async function zipList(file: Blob): Promise<ZipEntry[]> {
  const from = Math.max(0, file.size - 65_557), tail = new DataView(await file.slice(from).arrayBuffer())
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('The file is damaged: its list of contents is missing')
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), at = tail.getUint32(end + 16, true)
  if (count > ZIP_LIMITS.entries) throw new Error('The file holds more parts than CANVIO opens')
  if (at + size > file.size) throw new Error('The file is damaged or was not downloaded completely')
  const b = new Uint8Array(await file.slice(at, at + size).arrayBuffer()), v = new DataView(b.buffer), out: ZipEntry[] = []
  for (let p = 0; p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50;) {
    const n = v.getUint16(p + 28, true)
    out.push({ name: new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true) })
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return out
}
/** Why a zip is not safe to unpack, if so. */
export function zipTrouble(list: ZipEntry[]): string | undefined {
  const total = list.reduce((n, e) => n + e.size, 0), packed = list.reduce((n, e) => n + e.packed, 0)
  if (total > ZIP_LIMITS.total || (total > 50 * 1024 * 1024 && total / Math.max(1, packed) > ZIP_LIMITS.ratio)) return 'It unpacks to far more than a real document would, so it was not opened'
  return undefined
}

/** Names in the first part of the directory of an old Office file, such as "WordDocument". */
async function oldOffice(file: Blob, head: Uint8Array): Promise<string> {
  const v = new DataView(head.buffer, head.byteOffset), sector = 1 << Math.min(12, v.getUint16(30, true)), at = (v.getUint32(48, true) + 1) * sector
  return at < file.size ? new TextDecoder('utf-16le').decode(await file.slice(at, at + 4096).arrayBuffer()) : ''
}

export interface Found { format?: Format; /** The name says it is something else. */ named?: Format; /** Protected with a password. */ locked?: boolean; trouble?: string; list?: ZipEntry[] }

const isText = (b: Uint8Array) => { let odd = 0; for (const x of b) { if (x === 0) return false; if (x < 9 || (x > 13 && x < 32 && x !== 27)) odd++ } return odd <= b.length / 100 }

export async function sniff(file: Blob, name: string): Promise<Found> {
  const b = new Uint8Array(await file.slice(0, 4096).arrayBuffer()), named = byName(name), ext = endingOf(name)
  const is = (id: string, more: Partial<Found> = {}): Found => { const f = format(id); return { format: f, ...(named && f && named.id !== f.id ? { named } : {}), ...more } }
  const start = ascii(b, 0, 16)
  if (b[0] === 0x89 && start.slice(1, 4) === 'PNG') return is('png')
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return is('jpg')
  if (start.startsWith('GIF8')) return is('gif')
  if (start.startsWith('RIFF')) { const k = ({ WEBP: 'webp', WAVE: 'wav', 'AVI ': 'avi' } as Record<string, string>)[start.slice(8, 12)]; if (k) return is(k) }
  if (start.startsWith('II*\0') || start.startsWith('MM\0*') || start.startsWith('II+\0') || start.startsWith('MM\0+')) return is('tiff')
  if (start.startsWith('8BPS')) return is('psd')
  if (b[0] === 0xc5 && b[1] === 0xd0 && b[2] === 0xd3 && b[3] === 0xc6) return is('eps')
  // An Illustrator file with "PDF compatible" on is a PDF with a second part that only Illustrator reads.
  if (ascii(b, 0, 1024).includes('%PDF-')) return ext === 'ai' ? is('ai') : is('pdf')
  if (start.startsWith('%!PS')) return is(ext === 'ai' ? 'ai' : 'eps')
  if (start.startsWith('{\\rtf')) return is('rtf')
  if (start.slice(4, 8) === 'ftyp') {
    const brand = start.slice(8, 12)
    if (/^(hei[cxmsf]|hev[cxms]|mif1|msf1)/.test(brand)) return is('heic')
    if (/^avi[fs]/.test(brand)) return { named, trouble: 'AVIF pictures cannot be opened here yet. Save it as PNG or JPG.' }
    if (brand.startsWith('qt')) return is('mov')
    return is(ext === 'm4a' || brand.startsWith('M4A') ? 'm4a' : ext === 'mov' || ext === 'm4v' ? 'mov' : 'mp4')
  }
  if (['moov', 'mdat', 'wide', 'free'].includes(start.slice(4, 8)) && ext === 'mov') return is('mov')
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return is(ascii(b, 0, 64).includes('webm') ? 'webm' : 'mkv')
  if (start.startsWith('OggS')) return is('ogg')
  if (start.startsWith('fLaC')) return is('flac')
  if (start.startsWith('OTTO')) return is('otf')
  if (start.startsWith('wOF2')) return is('woff2')
  if (start.startsWith('wOFF')) return is('woff')
  if (start.startsWith('true') || (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0 && ext !== 'ico')) return is(ext === 'otf' ? 'otf' : 'ttf')
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b[4] > 0) return is('ico')
  if (start.startsWith('BM') && new DataView(b.buffer).getUint32(14, true) < 200) return is('bmp')
  if (ext === 'canvio') return { format: named }
  if (start.startsWith('PK')) {
    let list: ZipEntry[]
    try { list = await zipList(file) } catch (e) { return { format: named, trouble: (e as Error).message } }
    const has = (n: string) => list.some((x) => x.name === n), trouble = zipTrouble(list), more = { list, ...(trouble ? { trouble } : {}) }
    if (has('word/document.xml')) return is('docx', more)
    if (has('ppt/presentation.xml')) return is('pptx', more)
    if (has('xl/workbook.xml')) return is('xlsx', more)
    if (has('document.json') && has('meta.json')) return is('sketch', more)
    if (has('mimetype') && has('content.xml')) {
      const kind = ['odt', 'ods', 'odp'].includes(ext) ? ext : 'odt'
      return is(kind, more)
    }
    if (named && ['fig', 'xd', 'indd', 'pages', 'key', 'cdr'].includes(named.id)) return { format: named, ...more }
    return { named, trouble: trouble ?? (ext === 'zip' ? 'Unpack the zip first, then import the files that were in it.' : named ? `This is not a real ${named.name} file. Its contents are something else.` : undefined), list }
  }
  if (start.startsWith('fig-kiwi')) return is('fig')
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    const inside = await oldOffice(file, b)
    // A new Office file with a password is wrapped in an old one.
    if (inside.includes('EncryptedPackage')) return { format: named, locked: true }
    return is(inside.includes('WordDocument') ? 'doc' : inside.includes('PowerPoint Document') ? 'ppt' : inside.includes('Workbook') || inside.includes('Book') ? 'xls' : named?.how === 'no' ? named.id : 'doc')
  }
  if (start.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return is('mp3')
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return is('aac')
  if (b[0] === 0x47 && b[188] === 0x47) return is('ts')
  // Only names tell the kinds of plain text apart.
  const wide = (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)
  if (wide || isText(b)) {
    const t = ascii(b, 0, b.length)
    if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>[]*(\[[\s\S]*?\])?[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<(\w+:)?svg[\s>]/i.test(t)) return is('svg')
    if (named && ['txt', 'md', 'html', 'csv'].includes(named.id)) return { format: named }
    if (/^\s*<(!doctype html|html)/i.test(t)) return is('html')
    if (!named && /^(txt|json|xml|yaml|yml|ini|srt|vtt)?$/.test(ext) && b.length) return { format: format('txt') }
    return named ? { named, trouble: `This is not a real ${named.name} file. Its contents are text.` } : {}
  }
  return named?.how === 'no' ? { format: named } : { named, trouble: named ? `The contents are not those of a ${named.name} file. It may be damaged, or have the wrong name.` : undefined }
}
