import { FontFinder, SHAPED, type FontFile, type FontStyle } from '@/services/fontFiles'
import { num, pdfName, type PdfFile } from './file'
import type { Glyphs } from './recorder'
import { readTrueType, type TrueType } from './truetype'

interface Face extends FontFile { tried?: boolean; font?: TrueType; key?: string; used?: Map<number, { code: number; width: number }>; why?: string }

/** The fonts of one file. Each is put in whole, so the letters can still be changed by the people who print it. */
export class Letters {
  private finder = new FontFinder<Face>()
  private ready = new Map<string, { faces: Face[]; bold: boolean; slant: boolean }>()
  private faces: Face[] = []
  /** Why letters of a family had to become pictures. */
  readonly refused = new Map<string, string>()

  private key = (f: FontStyle) => `${f.family}|${f.weight}|${f.italic}`

  /** Loads what a text needs, so that drawing does not have to wait. */
  async prepare(style: FontStyle, text: string): Promise<void> {
    const m = await this.finder.match(style)
    this.ready.set(this.key(style), m)
    if (!m.faces.length) this.refused.set(style.family, 'The font file is missing')
    for (const face of m.faces) {
      if (face.tried || (face.range && ![...text].some((c) => face.range!.some(([a, b]) => c.charCodeAt(0) >= a && c.charCodeAt(0) <= b)))) continue
      face.tried = true
      try {
        const data = await this.finder.read(face), font = data && readTrueType(data)
        const why = !font ? 'This kind of font file cannot be put in a PDF' : !font.mayEmbed ? 'The maker of the font does not allow it in documents' : font.variable ? 'Fonts with variable weights cannot be put in a PDF' : ''
        if (why) { this.refused.set(style.family, why); continue }
        Object.assign(face, { font, key: `F${this.faces.push(face)}`, used: new Map() })
      } catch { this.refused.set(style.family, 'The font file could not be read') }
    }
  }

  /** Splits text by font file, or gives nothing when a letter is in none of them. */
  write(style: FontStyle, text: string, used: Set<string>): Glyphs[] | null {
    const m = this.ready.get(this.key(style))
    if (!m || SHAPED.test(text)) return null
    const runs: (Glyphs & { face: Face })[] = [], has = (f: Face, code: number) => !!f.font && (!f.range || f.range.some(([a, b]) => code >= a && code <= b)) && f.font.glyph(code) > 0
    // Every file of a family has a space. The file with most of the letters comes first, so words are not broken up by another font.
    const faces = m.faces.map((f) => ({ f, n: [...text].filter((c) => has(f, c.charCodeAt(0))).length })).sort((a, b) => b.n - a.n).map((x) => x.f)
    for (const ch of text) {
      const code = ch.charCodeAt(0)
      const face = faces.find((f) => has(f, code)) ?? (/\s/.test(ch) ? faces.find((f) => f.font) : undefined)
      if (!face) return null
      const id = face.font!.glyph(code) || face.font!.glyph(32), width = face.font!.width(id)
      face.used!.set(id, { code, width }); used.add(face.key!)
      const last = runs.at(-1)
      if (last?.face === face) last.glyphs.push({ id, width, text: ch })
      else runs.push({ face, font: face.key!, bold: m.bold, slant: m.slant, glyphs: [{ id, width, text: ch }] })
    }
    return runs
  }

  get names(): string[] { return [...new Set(this.faces.filter((f) => f.used!.size).map((f) => f.font!.name))] }

  /** Writes the fonts that were used and gives their numbers by name. */
  async finish(file: PdfFile, pack: (d: Uint8Array) => Promise<Uint8Array>): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    for (const [i, face] of this.faces.entries()) {
      if (!face.used!.size) continue
      const f = face.font!, name = pdfName(face.range ? `${tag(i)}+${f.name}` : f.name), used = [...face.used!].sort((a, b) => a[0] - b[0])
      const program = file.add(`<</Filter/FlateDecode/Length1 ${f.data.length}>>`, await pack(f.data))
      const about = file.add(`<</Type/FontDescriptor/FontName${name}/Flags 4/FontBBox[${f.box.join(' ')}]/ItalicAngle ${num(f.angle)}/Ascent ${f.ascent}/Descent ${f.descent}/CapHeight ${f.capHeight}/StemV 80/FontFile2 ${program} 0 R>>`)
      const child = file.add(`<</Type/Font/Subtype/CIDFontType2/BaseFont${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${about} 0 R/CIDToGIDMap/Identity/DW 1000/W[${used.map(([g, u]) => `${g}[${num(u.width)}]`).join('')}]>>`)
      const map = `/CIDInit/ProcSet findresource begin 12 dict begin begincmap/CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>>def/CMapName/Adobe-Identity-UCS def/CMapType 2 def 1 begincodespacerange <0000><FFFF> endcodespacerange\n${chunks(used, 100).map((c) => `${c.length} beginbfchar\n${c.map(([g, u]) => `<${hex(g)}><${hex(u.code)}>`).join('\n')}\nendbfchar`).join('\n')}\nendcmap CMapName currentdict/CMap defineresource pop end end`
      const words = file.add('<</Filter/FlateDecode>>', await pack(new TextEncoder().encode(map)))
      out.set(face.key!, file.add(`<</Type/Font/Subtype/Type0/BaseFont${name}/Encoding/Identity-H/DescendantFonts[${child} 0 R]/ToUnicode ${words} 0 R>>`))
    }
    return out
  }
}
/** Files that hold a part of a font are marked by six letters, so that two parts of one font are not taken for the same. */
const tag = (i: number) => `CANV${String.fromCharCode(65 + (Math.floor(i / 26) % 26), 65 + (i % 26))}`
const hex = (v: number) => v.toString(16).padStart(4, '0').toUpperCase()
const chunks = <T,>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n))
