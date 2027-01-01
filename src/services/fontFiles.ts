import { getAsset } from './assets'
import { fontInfo } from './fonts'

/* Finds the font files behind a style, for exports that put the letters themselves in a file. */

export interface FontStyle { family: string; weight: number; italic: boolean }
export interface FontFile { url?: string; blob?: Blob; range: [number, number][] | null }
export interface FontMatch<F extends FontFile = FontFile> { faces: F[]; /** The family has no such weight or slant, so browsers imitate it. */ bold: boolean; slant: boolean }

/** Browsers pick the nearest weight in this order when a family does not have the one asked for. */
export function nearestWeight(want: number, have: number[]): number {
  if (have.includes(want)) return want
  const up = have.filter((w) => w > want).sort((a, b) => a - b), down = have.filter((w) => w < want).sort((a, b) => b - a)
  if (want >= 400 && want <= 500) return up.find((w) => w <= 500) ?? down[0] ?? up[0]
  return (want < 400 ? down[0] ?? up[0] : up[0] ?? down[0])
}
const ranges = (css: string): [number, number][] | null =>
  css ? css.split(',').map((r) => { const [a, b] = r.trim().replace(/^U\+/i, '').split('-'); return [parseInt(a.replace(/\?/g, '0'), 16), parseInt((b ?? a).replace(/\?/g, 'f'), 16)] }) : null

/** Scripts whose letters join or stack need shaping, which PDF text written letter by letter cannot do. */
export const SHAPED = /[\u0300-\u036f\u0590-\u08ff\u0900-\u0dff\u0e00-\u0fff\u1000-\u109f\u1780-\u17ff]|[\ud800-\udfff]/

export class FontFinder<F extends FontFile = FontFile> {
  private matches = new Map<string, FontMatch<F>>()
  private rules: { family: string; weight: number; italic: boolean; face: F }[] = []
  constructor() {
    for (const sheet of document.styleSheets) {
      let list: CSSRuleList
      try { list = sheet.cssRules } catch { continue }
      for (const rule of list) {
        if (!(rule instanceof CSSFontFaceRule)) continue
        const s = rule.style
        const src = /url\(["']?([^"')]+)/.exec(s.getPropertyValue('src'))?.[1]
        if (!src) continue
        this.rules.push({
          family: s.getPropertyValue('font-family').replace(/['"]/g, '').trim(), weight: Number(s.getPropertyValue('font-weight')) || 400, italic: s.getPropertyValue('font-style') === 'italic',
          face: { url: new URL(src, sheet.href ?? location.href).href, range: ranges(s.getPropertyValue('unicode-range')) } as F,
        })
      }
    }
  }

  async match(f: FontStyle): Promise<FontMatch<F>> {
    const key = `${f.family}|${f.weight}|${f.italic}`
    const known = this.matches.get(key)
    if (known) return known
    const own = fontInfo(f.family)
    let m: FontMatch<F>
    if (own?.assetId) {
      const a = await getAsset(own.assetId)
      m = { faces: a ? [{ blob: a.blob, range: null } as unknown as F] : [], bold: f.weight >= 600, slant: f.italic }
      const other = [...this.matches].find(([k]) => k.startsWith(`${f.family}|`))
      if (other) m.faces = other[1].faces
    } else {
      const family = this.rules.some((r) => r.family === f.family) ? f.family : 'Poppins'
      const all = this.rules.filter((r) => r.family === family)
      const styled = all.filter((r) => r.italic === f.italic)
      const pool = styled.length ? styled : all
      const weight = nearestWeight(f.weight, [...new Set(pool.map((r) => r.weight))])
      // The app and the design fonts both declare Poppins, so the same subset can be listed twice.
      const faces = new Map<string, F>()
      for (const r of pool) if (r.weight === weight) faces.set(JSON.stringify(r.face.range), r.face)
      m = { faces: [...faces.values()], bold: f.weight >= 600 && weight < 600, slant: f.italic && !styled.length }
    }
    this.matches.set(key, m)
    return m
  }

  /** The file as TrueType, or nothing when it is another kind of font. */
  async read(face: F): Promise<Uint8Array | null> {
    let data = new Uint8Array(face.blob ? await face.blob.arrayBuffer() : await (await fetch(face.url!)).arrayBuffer())
    if (String.fromCharCode(...data.subarray(0, 4)) === 'wOF2') data = new Uint8Array(await (await import('woff2-encoder/decompress')).default(data))
    const kind = new DataView(data.buffer, data.byteOffset).getUint32(0)
    return kind === 0x00010000 || kind === 0x74727565 ? data : null
  }
}
