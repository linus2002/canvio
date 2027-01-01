/* Reads what a PDF has to know about a TrueType font. */

export interface TrueType {
  data: Uint8Array
  name: string
  /** All measures are in thousandths of the letter size. */
  ascent: number
  descent: number
  capHeight: number
  box: [number, number, number, number]
  angle: number
  glyph: (code: number) => number
  width: (glyph: number) => number
  /** The maker's rules: false when the font may not be put in a document. */
  mayEmbed: boolean
  /** One file with many weights. A PDF can only show its first. */
  variable: boolean
}

export function readTrueType(data: Uint8Array): TrueType {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), tables = new Map<string, { at: number; size: number }>()
  for (let i = 0, n = v.getUint16(4); i < n; i++) { const o = 12 + i * 16; tables.set(String.fromCharCode(...data.subarray(o, o + 4)), { at: v.getUint32(o + 8), size: v.getUint32(o + 12) }) }
  const t = (name: string) => { const x = tables.get(name); if (!x) throw new Error(`The font has no ${name} table`); return x.at }
  const head = t('head'), hhea = t('hhea'), hmtx = t('hmtx'), unit = 1000 / v.getUint16(head + 18), wide = v.getUint16(hhea + 34), os2 = tables.get('OS/2')?.at, post = tables.get('post')?.at
  const glyphs = readCmap(v, t('cmap'))
  const s = (at: number) => Math.round(v.getInt16(at) * unit)
  const use = os2 === undefined ? 0 : v.getUint16(os2 + 8)
  const tall = os2 !== undefined && v.getUint16(os2) >= 2 ? s(os2 + 88) : 700
  return {
    data, name: readName(v, data, tables.get('name')?.at) || 'Font', ascent: s(hhea + 4), descent: s(hhea + 6), capHeight: tall || 700,
    box: [s(head + 36), s(head + 38), s(head + 40), s(head + 42)], angle: post === undefined ? 0 : v.getInt32(post + 4) / 65536,
    glyph: (c) => glyphs.get(c) ?? 0, width: (g) => Math.round(v.getUint16(hmtx + Math.min(g, wide - 1) * 4) * unit * 100) / 100,
    // Bit 1 alone means restricted; bit 9 means only its bitmaps may be embedded.
    mayEmbed: (use & 0xf) !== 2 && !(use & 0x200), variable: tables.has('fvar'),
  }
}

function readCmap(v: DataView, at: number): Map<number, number> {
  const out = new Map<number, number>()
  const subs = Array.from({ length: v.getUint16(at + 2) }, (_, i) => ({ platform: v.getUint16(at + 4 + i * 8), at: at + v.getUint32(at + 8 + i * 8) })).filter((s) => s.platform === 0 || s.platform === 3)
  for (const s of subs) {
    const format = v.getUint16(s.at)
    if (format === 12) {
      for (let i = 0, n = v.getUint32(s.at + 12); i < n; i++) { const g = s.at + 16 + i * 12, from = v.getUint32(g), to = v.getUint32(g + 4), first = v.getUint32(g + 8); for (let c = from; c <= to && c - from < 65536; c++) out.set(c, first + c - from) }
    } else if (format === 4) {
      const n = v.getUint16(s.at + 6) / 2, ends = s.at + 14, starts = ends + n * 2 + 2, deltas = starts + n * 2, offsets = deltas + n * 2
      for (let i = 0; i < n; i++) {
        const from = v.getUint16(starts + i * 2), to = v.getUint16(ends + i * 2), delta = v.getUint16(deltas + i * 2), offset = v.getUint16(offsets + i * 2)
        for (let c = from; c <= to && c !== 0xffff; c++) {
          const raw = offset ? v.getUint16(offsets + i * 2 + offset + (c - from) * 2) : c, g = offset && !raw ? 0 : (raw + delta) & 0xffff
          if (g && !out.has(c)) out.set(c, g)
        }
      }
    }
  }
  return out
}

/** The PostScript name, which print programs list. */
function readName(v: DataView, data: Uint8Array, at?: number): string {
  if (at === undefined) return ''
  const store = at + v.getUint16(at + 4)
  for (let i = 0, n = v.getUint16(at + 2); i < n; i++) {
    const r = at + 6 + i * 12
    if (v.getUint16(r + 6) !== 6) continue
    const from = store + v.getUint16(r + 10), raw = data.subarray(from, from + v.getUint16(r + 8)), text = String.fromCharCode(...(v.getUint16(r) === 1 ? raw : raw.filter((_, k) => k % 2)))
    const clean = text.replace(/[^A-Za-z0-9_-]/g, '')
    if (clean) return clean
  }
  return ''
}
