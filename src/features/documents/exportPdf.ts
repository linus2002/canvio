import type { jsPDF } from 'jspdf'
import { FontFinder, SHAPED, type FontFile } from '@/services/fontFiles'
import { loadDesignFonts } from '@/services/fonts'
import type { DocumentDoc } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import { fontMetrics, readPages, type Op, type TextFont } from './ops'
import { withRendered } from './render'

interface Face extends FontFile { name?: string; map?: Record<number, number>; tried?: boolean }

function base64(data: Uint8Array): string {
  let s = ''
  for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, i + 8192))
  return btoa(s)
}

export class Fonts {
  private finder = new FontFinder<Face>()
  private count = 0
  constructor(private pdf: jsPDF) {}

  private async load(face: Face): Promise<void> {
    if (face.tried) return
    face.tried = true
    try {
      const data = await this.finder.read(face)
      if (!data) return
      const name = `F${++this.count}`
      this.pdf.addFileToVFS(`${name}.ttf`, base64(data))
      this.pdf.addFont(`${name}.ttf`, name, 'normal')
      this.pdf.setFont(name, 'normal')
      const meta = (this.pdf.getFont() as unknown as { fontName: string; metadata: { cmap?: { unicode?: { codeMap: Record<number, number> } } } })
      if (meta.fontName !== name || !meta.metadata.cmap?.unicode) return
      face.map = meta.metadata.cmap.unicode.codeMap
      face.name = name
    } catch { /* The text is drawn as a picture instead. */ }
  }

  /** Splits text by font file, or gives nothing when a letter is in none of them. */
  async pick(f: TextFont, text: string): Promise<{ parts: { name: string; text: string }[]; bold: boolean; slant: boolean } | null> {
    if (SHAPED.test(text)) return null
    const m = await this.finder.match(f)
    const parts: { name: string; text: string }[] = []
    for (const ch of text) {
      const code = ch.charCodeAt(0)
      let name: string | undefined
      for (const face of m.faces) {
        if (face.range && !face.range.some(([a, b]) => code >= a && code <= b)) continue
        await this.load(face)
        if (face.map?.[code]) { name = face.name; break }
      }
      if (!name) return null
      const last = parts.at(-1)
      if (last?.name === name) last.text += ch
      else parts.push({ name, text: ch })
    }
    return { parts, bold: m.bold, slant: m.slant }
  }
}

const PT = 0.75
const SLANT = 0.2

export async function documentPdf(doc: DocumentDoc, title: string, options: { signal: AbortSignal; onProgress: (f: number, label: string) => void }): Promise<Blob> {
  const { signal, onProgress } = options
  onProgress(0, 'Laying out pages')
  await loadDesignFonts()
  const { jsPDF } = await import('jspdf')
  return withRendered(doc, async ({ host, sheet, pages }) => {
    const size: [number, number] = [sheet.width * PT, sheet.height * PT]
    const orientation = size[0] > size[1] ? 'landscape' : 'portrait'
    const pdf = new jsPDF({ unit: 'pt', format: size, orientation, compress: true, putOnlyUsedFonts: true })
    pdf.setProperties({ title, creator: 'CANVIO' })
    const fonts = new Fonts(pdf)
    const all = readPages(host, sheet, pages)
    const pictures = new Map<string, { data: string; format: 'PNG' | 'JPEG' }>()
    const outline: { level: number; item: unknown }[] = []
    for (let i = 0; i < all.length; i++) {
      signal.throwIfAborted()
      onProgress(0.1 + 0.85 * (i / all.length), `Page ${i + 1} of ${all.length}`)
      await new Promise((r) => setTimeout(r))
      if (i) pdf.addPage(size, orientation)
      for (const o of all[i]) {
        if (o.type === 'text') await drawText(pdf, fonts, o)
        else if (o.type === 'rect') withColor(pdf, o.color, () => pdf.rect(o.x * PT, o.y * PT, o.w * PT, o.h * PT, 'F'))
        else if (o.type === 'dot') withColor(pdf, o.color, () => { pdf.setLineWidth(0.7); pdf.circle(o.x * PT, o.y * PT, o.r * PT, o.hollow ? 'S' : 'F') })
        else if (o.type === 'link') pdf.link(o.x * PT, o.y * PT, o.w * PT, o.h * PT, { url: o.url })
        else if (o.type === 'heading') {
          while (outline.length && outline.at(-1)!.level >= o.level) outline.pop()
          const item = (pdf as unknown as { outline: { add: (parent: unknown, title: string, o: { pageNumber: number }) => unknown } }).outline.add(outline.at(-1)?.item ?? null, o.text, { pageNumber: i + 1 })
          outline.push({ level: o.level, item })
        } else {
          const key = `${o.img.src}|${Math.round(o.w)}`
          const pic = pictures.get(key) ?? picture(o)
          pictures.set(key, pic)
          pdf.addImage(pic.data, pic.format, o.x * PT, o.y * PT, o.w * PT, o.h * PT, key, 'FAST')
        }
      }
    }
    onProgress(0.97, 'Writing the file')
    await new Promise((r) => setTimeout(r))
    return pdf.output('blob')
  }, signal)
}

export function withColor(pdf: jsPDF, css: string, draw: () => void): void {
  const c = parseColor(css) ?? { r: 0, g: 0, b: 0, a: 1 }
  const hex = toHex(c)
  pdf.setFillColor(hex)
  pdf.setDrawColor(hex)
  if (c.a < 1) { pdf.saveGraphicsState(); pdf.setGState(pdf.GState({ opacity: c.a, 'stroke-opacity': c.a })) }
  draw()
  if (c.a < 1) pdf.restoreGraphicsState()
}

/** Pictures are stored at about 240 dots per inch: sharp in print, without the weight of the original. */
function picture(o: Extract<Op, { type: 'image' }>): { data: string; format: 'PNG' | 'JPEG' } {
  const c = document.createElement('canvas')
  const k = 2.5
  c.width = Math.max(1, Math.round(o.w * k))
  c.height = Math.max(1, Math.round(o.h * k))
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(o.img, 0, 0, c.width, c.height)
  const px = g.getImageData(0, 0, c.width, c.height).data
  let clear = false
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break }
  return clear ? { data: c.toDataURL('image/png'), format: 'PNG' } : { data: c.toDataURL('image/jpeg', 0.9), format: 'JPEG' }
}

export async function drawText(pdf: jsPDF, fonts: Fonts, o: Extract<Op, { type: 'text' }>): Promise<void> {
  const pick = await fonts.pick(o.font, o.text)
  if (!pick) { rasterText(pdf, o); return }
  const c = parseColor(o.color) ?? { r: 0, g: 0, b: 0, a: 1 }
  const size = o.font.size * PT
  pdf.setTextColor(toHex(c))
  pdf.setFontSize(size)
  const wide = pick.parts.map((p) => { pdf.setFont(p.name, 'normal'); return pdf.getStringUnitWidth(p.text) * size })
  // Browsers and PDF readers round letter widths differently. The difference is spread out so every word starts and ends where it does on screen.
  const spread = (o.w * PT - wide.reduce((a, b) => a + b, 0)) / o.text.length
  const charSpace = Math.abs(spread) > 0.002 ? spread : 0
  if (c.a < 1) { pdf.saveGraphicsState(); pdf.setGState(pdf.GState({ opacity: c.a })) }
  let x = o.x * PT
  pick.parts.forEach((p, i) => {
    pdf.setFont(p.name, 'normal')
    const text = o.space && i === pick.parts.length - 1 ? `${p.text} ` : p.text
    if (pick.bold) { pdf.setDrawColor(toHex(c)); pdf.setLineWidth(size / 28) }
    // The slant pushes text sideways by its height above the foot of the page, which is taken off again.
    pdf.text(text, pick.slant ? x - SLANT * (pdf.internal.pageSize.getHeight() - o.y * PT) : x, o.y * PT, { charSpace, renderingMode: pick.bold ? 'fillThenStroke' : 'fill', ...(pick.slant ? { angle: pdf.Matrix(1, 0, SLANT, 1, 0, 0) as unknown as number } : {}) })
    x += wide[i] + charSpace * p.text.length
  })
  if (c.a < 1) pdf.restoreGraphicsState()
}

function rasterText(pdf: jsPDF, o: Extract<Op, { type: 'text' }>): void {
  const m = fontMetrics(o.font), k = 4, pad = o.font.size * 0.3
  const up = Math.max((m.up / 100) * o.font.size, o.font.size) + 2, h = up + Math.max((m.down / 100) * o.font.size, o.font.size * 0.3) + 2, w = o.w + pad * 2
  const c = document.createElement('canvas')
  c.width = Math.ceil(w * k)
  c.height = Math.ceil(h * k)
  const g = c.getContext('2d')!
  g.scale(k, k)
  g.fontKerning = 'none'
  g.fillStyle = o.color
  g.font = `${o.font.italic ? 'italic ' : ''}${o.font.weight} ${o.font.size}px ${o.font.css}`
  g.fillText(o.text, pad, up)
  pdf.addImage(c.toDataURL('image/png'), 'PNG', (o.x - pad) * PT, (o.y - up) * PT, w * PT, h * PT, undefined, 'FAST')
}
