import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, HeadingLevel, ImageRun, LevelFormat, LineRuleType, PageNumber, PageOrientation, Packer, Paragraph,
  ShadingType, Table, TableCell, TableLayoutType, TableRow, TabStopType, TextRun, UnderlineType, VerticalAlign, WidthType,
  type IParagraphOptions, type IRunOptions, type ParagraphChild,
} from 'docx'
import type { DocumentDoc, DocumentSettings } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import { paperSize, safeMargins, sheetOf, type Sheet, type Slot } from './geometry'
import type { Json } from './schema'

export interface DocxPicture { data: Uint8Array; type: 'png' | 'jpg' }
export type LoadPicture = (assetId: string, width: number, height: number) => Promise<DocxPicture | null>

const TWIP = 1440 / 96
const mm = (v: number) => Math.round((v * 1440) / 25.4)
const hex = (c: unknown): string | undefined => { const p = typeof c === 'string' ? parseColor(c) : null; return p ? toHex(p).slice(1) : undefined }
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.BOTH } as const
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4] as const
/** Points: size, line height, space above, space below. The same values as the stylesheet. */
export const STYLES = {
  body: [11, 1.55, 0, 7], title: [30, 1.18, 0, 6], subtitle: [14, 1.4, 0, 14], lead: [13, 1.55, 0, 10], caption: [9, 1.45, 0, 9],
  h1: [20, 1.3, 12, 6], h2: [15, 1.3, 10, 5], h3: [12.5, 1.3, 8, 3], h4: [11, 1.3, 6, 2],
} as const
const INK = '1B1226', SOFT = '5F5570', LINE = 'D0C6DE', ACCENT = '7100D6', FONT = 'Poppins'

interface Place { room: number; list?: { reference: string; level: number }; quote?: boolean; header?: boolean; tight?: boolean; inList?: number; cell?: boolean }

/** Word needs a list definition for every list, or the second numbered one would carry on counting. */
class Build {
  lists: { reference: string; levels: { level: number; format: (typeof LevelFormat)[keyof typeof LevelFormat]; text: string; alignment: (typeof AlignmentType)[keyof typeof AlignmentType]; start?: number; style: object }[] }[] = []
  breakNext = false
  constructor(private sheet: Sheet, private load: LoadPicture) {}

  private list(ordered: boolean, start: number, level: number): string {
    const reference = `${ordered ? 'numbers' : 'bullets'}-${this.lists.length + 1}`
    const formats = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN]
    this.lists.push({
      reference,
      levels: Array.from({ length: 9 }, (_, i) => ({
        level: i, format: ordered ? formats[Math.min(i, 2)] : LevelFormat.BULLET, text: ordered ? `%${i + 1}.` : ['•', '◦', '▪'][Math.min(i, 2)],
        alignment: AlignmentType.LEFT, ...(ordered && i === level ? { start } : {}), style: { paragraph: { indent: { left: 400 * (i + 1), hanging: 400 } } },
      })),
    })
    return reference
  }

  runs(nodes: Json[] | undefined, base: Partial<IRunOptions> = {}): { children: ParagraphChild[]; largest: number } {
    const children: ParagraphChild[] = []
    let largest = 0
    for (const n of nodes ?? []) {
      if (n.type === 'hardBreak') { children.push(new TextRun({ break: 1 })); continue }
      if (n.type !== 'text' || !n.text) continue
      let options: Record<string, unknown> = { ...base, text: n.text }
      let href = ''
      for (const m of n.marks ?? []) {
        const a = m.attrs ?? {}
        if (m.type === 'bold') options.bold = true
        else if (m.type === 'italic') options.italics = true
        else if (m.type === 'underline') options.underline = { type: UnderlineType.SINGLE }
        else if (m.type === 'strike') options.strike = true
        else if (m.type === 'code') options = { ...options, font: 'Consolas', shading: { type: ShadingType.CLEAR, fill: 'F3EEF9' } }
        else if (m.type === 'link') href = String(a.href ?? '')
        else if (m.type === 'textStyle') {
          if (a.fontFamily) options.font = String(a.fontFamily).split(',')[0].replace(/["']/g, '').trim()
          const size = parseFloat(String(a.fontSize ?? ''))
          if (size) { options.size = Math.round(size * 2); largest = Math.max(largest, size) }
          const color = hex(a.color), back = hex(a.backgroundColor)
          if (color) options.color = color
          if (back) options.shading = { type: ShadingType.CLEAR, fill: back }
        }
      }
      if (/^(https?:|mailto:|tel:)/i.test(href)) children.push(new ExternalHyperlink({ link: href, children: [new TextRun({ color: ACCENT, underline: { type: UnderlineType.SINGLE }, ...options })] }))
      else children.push(new TextRun(options))
    }
    return { children, largest }
  }

  paragraph(n: Json, at: Place): Paragraph {
    const a = n.attrs ?? {}
    const level = n.type === 'heading' ? Math.min(4, Math.max(1, Number(a.level) || 1)) : 0
    const variant = !level && typeof a.variant === 'string' && a.variant in STYLES ? (a.variant as 'title' | 'subtitle' | 'lead' | 'caption') : null
    const [size, line, above, below] = STYLES[level ? (`h${level}` as 'h1') : variant ?? 'body']
    const { children, largest } = this.runs(n.content, at.header ? { bold: true } : {})
    // Lines are as tall as the largest letters on them, which is what the browser does as well.
    const height = Math.max(size, largest) * (Number(a.lineHeight) || line)
    const after = a.spaceAfter !== null && a.spaceAfter !== undefined ? Number(a.spaceAfter) : at.tight ? 0 : at.list || at.inList ? 3 : below
    const left = Number(a.indent ?? 0) * 360 + (at.quote ? 260 : 0) + (at.inList ?? 0) * 400
    const options: IParagraphOptions = {
      children, alignment: ALIGN[a.textAlign as keyof typeof ALIGN] ?? AlignmentType.LEFT,
      ...(level ? { heading: HEADINGS[level - 1], keepNext: !at.cell } : variant ? { style: variant[0].toUpperCase() + variant.slice(1) } : {}),
      spacing: { before: above * 20, after: Math.round(after * 20), line: Math.round(height * 20), lineRule: LineRuleType.EXACT },
      ...(at.list ? { numbering: { reference: at.list.reference, level: at.list.level } } : left ? { indent: { left } } : {}),
      ...(at.quote ? { border: { left: { style: BorderStyle.SINGLE, size: 18, color: ACCENT, space: 10 } } } : {}),
      ...(this.breakNext ? { pageBreakBefore: true } : {}),
    }
    this.breakNext = false
    return new Paragraph(options)
  }

  async picture(n: Json, at: Place): Promise<Paragraph | null> {
    const a = n.attrs ?? {}
    const ratio = Number(a.ratio) || 1.5
    const width = Math.min((at.room * (Number(a.width) || 100)) / 100, (this.sheet.textHeight - 18) * ratio), height = width / ratio
    const pic = await this.load(String(a.assetId ?? ''), width, height)
    if (!pic) return null
    const pageBreakBefore = this.breakNext
    this.breakNext = false
    const alt = String(a.alt ?? '')
    return new Paragraph({
      alignment: ALIGN[a.align as keyof typeof ALIGN] ?? AlignmentType.CENTER, spacing: { before: 60, after: 180 }, pageBreakBefore,
      children: [new ImageRun({ type: pic.type, data: pic.data, transformation: { width: Math.round(width), height: Math.round(height) }, altText: { name: alt || 'Picture', title: alt, description: alt } })],
    })
  }

  async table(n: Json, at: Place): Promise<(Paragraph | Table)[]> {
    const rows = n.content ?? []
    const first = rows[0]?.content ?? []
    const wide: number[] = first.flatMap((c) => { const span = Number(c.attrs?.colspan) || 1, w = c.attrs?.colwidth as number[] | null; return Array.from({ length: span }, (_, i) => w?.[i] || 0) })
    const known = wide.reduce((a, b) => a + b, 0), open = wide.filter((w) => !w).length
    const spare = open ? Math.max(at.room - known, 36 * open) / open : 0
    const total = known + spare * open || 1
    const cols = wide.map((w) => Math.round((((w || spare) * at.room) / total) * TWIP))
    const look = n.attrs?.look
    const none = { style: BorderStyle.NONE, size: 0, color: 'auto' }, thin = { style: BorderStyle.SINGLE, size: 6, color: LINE }
    const out: TableRow[] = []
    // Cells that reach down from an earlier row take up columns here.
    const taken: number[] = cols.map(() => 0)
    for (const r of rows) {
      const cells: TableCell[] = []
      let col = 0
      const used: [number, number, number][] = []
      for (const c of r.content ?? []) {
        while (taken[col] > 0) col++
        const span = Number(c.attrs?.colspan) || 1, down = Number(c.attrs?.rowspan) || 1, head = c.type === 'tableHeader'
        const width = cols.slice(col, col + span).reduce((a, b) => a + b, 0)
        const fill = hex(c.attrs?.fill) ?? (head && look !== 'lines' && look !== 'none' ? 'F6F0FD' : undefined)
        const pad = c.attrs?.fill ? [140, 180] : look === 'none' ? [0, 0] : [90, 130]
        const line = head && look === 'lines' ? { style: BorderStyle.SINGLE, size: 12, color: INK } : thin
        const children = await this.blocks(c.content, { room: width / TWIP - (pad[1] * 2) / TWIP, header: head, cell: true }, true)
        cells.push(new TableCell({
          children, columnSpan: span, rowSpan: down, verticalAlign: VerticalAlign.TOP, width: { size: width, type: WidthType.DXA },
          margins: { top: pad[0], bottom: pad[0], left: look === 'lines' && !c.attrs?.fill ? 0 : pad[1], right: look === 'none' && !c.attrs?.fill ? 280 : pad[1] },
          ...(fill ? { shading: { type: ShadingType.CLEAR, fill } } : {}),
          borders: look === 'none' ? { top: none, bottom: none, left: none, right: none } : look === 'lines' ? { top: none, left: none, right: none, bottom: line } : { top: thin, bottom: thin, left: thin, right: thin },
        }))
        used.push([col, span, down])
        col += span
      }
      for (let i = 0; i < taken.length; i++) if (taken[i]) taken[i]--
      for (const [from, span, down] of used) for (let i = from; i < from + span; i++) taken[i] = Math.max(taken[i], down - 1)
      if (cells.length) out.push(new TableRow({ children: cells, cantSplit: true, tableHeader: r === rows[0] && first.every((c) => c.type === 'tableHeader') }))
    }
    if (!out.length) return []
    const thinLine = (after: number, pageBreakBefore = false) => new Paragraph({ pageBreakBefore, spacing: { before: 0, after, line: 20, lineRule: LineRuleType.EXACT } })
    // Word glues neighbouring tables together, and has nowhere else to keep the space below one.
    // Without these the library draws its own black frame around every table.
    const edge = look === 'none' || look === 'lines' ? none : thin
    const borders = { top: edge, bottom: edge, left: edge, right: edge, insideHorizontal: edge, insideVertical: edge }
    const lead = this.breakNext ? [thinLine(0, true)] : []
    this.breakNext = false
    return [...lead, new Table({ rows: out, borders, columnWidths: cols, layout: TableLayoutType.FIXED, width: { size: cols.reduce((a, b) => a + b, 0), type: WidthType.DXA } }), thinLine(180)]
  }

  async blocks(nodes: Json[] | undefined, at: Place, cell = false): Promise<(Paragraph | Table)[]> {
    const out: (Paragraph | Table)[] = []
    const list = nodes ?? []
    for (let i = 0; i < list.length; i++) {
      const n = list[i], place = cell && i === list.length - 1 ? { ...at, tight: true } : at
      if (n.type === 'paragraph' || n.type === 'heading') out.push(this.paragraph(n, place))
      else if (n.type === 'pageBreak') { if (this.breakNext) out.push(new Paragraph({ pageBreakBefore: true })); this.breakNext = true }
      else if (n.type === 'picture') { const p = await this.picture(n, at); if (p) out.push(p) }
      else if (n.type === 'horizontalRule') { out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 1 } }, spacing: { before: 0, after: 200, line: 200, lineRule: LineRuleType.EXACT }, pageBreakBefore: this.breakNext })); this.breakNext = false }
      else if (n.type === 'table') out.push(...await this.table(n, at))
      else if (n.type === 'blockquote') out.push(...await this.blocks(n.content, { ...at, quote: true, room: at.room - 18 }))
      else if (n.type === 'bulletList' || n.type === 'orderedList') {
        const level = at.inList ?? 0
        const reference = this.list(n.type === 'orderedList', Number(n.attrs?.start) || 1, level)
        for (const item of n.content ?? []) {
          const [head, ...rest] = item.content ?? []
          if (head) out.push(this.paragraph(head, { ...at, list: { reference, level } }))
          out.push(...await this.blocks(rest, { ...at, inList: level + 1, room: at.room - 27 }))
        }
      }
    }
    if (cell && (!out.length || out.at(-1) instanceof Table)) out.push(new Paragraph({}))
    return out
  }
}

type Bit = string | typeof PageNumber.CURRENT
function edgeLine(sheet: Sheet, parts: [Slot, Bit[]][]): Paragraph {
  const width = Math.round(sheet.textWidth * TWIP)
  const at = (slot: Slot) => parts.filter(([p]) => p === slot).flatMap(([, c]) => c)
  const style = { size: 18, color: SOFT }
  const runs = [new TextRun({ ...style, children: at('left') }), new TextRun({ ...style, children: ['\t', ...at('center')] }), new TextRun({ ...style, children: ['\t', ...at('right')] })]
  return new Paragraph({ tabStops: [{ type: TabStopType.CENTER, position: Math.round(width / 2) }, { type: TabStopType.RIGHT, position: width }], spacing: { after: 0 }, children: runs })
}

export async function buildDocx(doc: { content: Json; settings: DocumentSettings }, title: string, load: LoadPicture): Promise<Document> {
  const s = doc.settings, sheet = sheetOf(s), m = safeMargins(s), { w, h } = paperSize(s)
  const b = new Build(sheet, load)
  const children = await b.blocks(doc.content.content, { room: sheet.textWidth })
  if (b.breakNext) children.push(new Paragraph({ pageBreakBefore: true }))
  const style = (key: keyof typeof STYLES, extra: object = {}) => ({ run: { size: Math.round(STYLES[key][0] * 2), color: INK, font: FONT, ...extra }, paragraph: { spacing: { before: STYLES[key][2] * 20, after: STYLES[key][3] * 20 } } })
  const named = (key: 'title' | 'subtitle' | 'lead' | 'caption', extra: object) => { const name = key[0].toUpperCase() + key.slice(1); return { id: name, name, basedOn: 'Normal', next: 'Normal', quickFormat: true, ...style(key, extra) } }
  const footer: [Slot, Bit[]][] = []
  if (s.footer && s.numbers === s.footerAlign) footer.push([s.footerAlign, [`${s.footer}  ·  `, PageNumber.CURRENT]])
  else { if (s.footer) footer.push([s.footerAlign, [s.footer]]); if (s.numbers !== 'none') footer.push([s.numbers, [PageNumber.CURRENT]]) }
  const edge = (v: number) => mm(Math.max(v / 2 - 6, 4))
  const landscape = s.orientation === 'landscape'
  return new Document({
    title, creator: 'CANVIO',
    styles: {
      default: { document: { run: { font: FONT, size: 22, color: INK } }, heading1: style('h1', { bold: true }), heading2: style('h2', { bold: true }), heading3: style('h3', { bold: true }), heading4: style('h4', { bold: true }) },
      paragraphStyles: [named('title', { bold: true }), named('subtitle', { color: SOFT }), named('lead', {}), named('caption', { color: SOFT })],
    },
    numbering: { config: b.lists },
    sections: [{
      properties: {
        titlePage: s.cleanFirst,
        page: {
          // The library turns the paper itself, so it wants the upright size.
          size: { width: mm(landscape ? h : w), height: mm(landscape ? w : h), orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
          margin: { top: mm(m.top), right: mm(m.right), bottom: mm(m.bottom), left: mm(m.left), header: edge(m.top), footer: edge(m.bottom) },
          pageNumbers: { start: s.numberStart },
        },
      },
      headers: { default: new Header({ children: [edgeLine(sheet, s.header ? [[s.headerAlign, [s.header]]] : [])] }), ...(s.cleanFirst ? { first: new Header({ children: [new Paragraph({})] }) } : {}) },
      footers: { default: new Footer({ children: [edgeLine(sheet, footer)] }), ...(s.cleanFirst ? { first: new Footer({ children: [new Paragraph({})] }) } : {}) },
      children,
    }],
  })
}

export async function documentDocx(doc: DocumentDoc, title: string, options: { signal: AbortSignal; onProgress: (f: number, label: string) => void }): Promise<Blob> {
  const { contentJson } = await import('./schema')
  const { pictureBytes } = await import('./pictures')
  options.onProgress(0.05, 'Reading the document')
  let count = 0
  const built = await buildDocx({ content: contentJson(doc), settings: doc.settings }, title, async (id, w, h) => {
    options.signal.throwIfAborted()
    options.onProgress(Math.min(0.85, 0.1 + 0.05 * ++count), `Picture ${count}`)
    return pictureBytes(id, w, h)
  })
  options.signal.throwIfAborted()
  options.onProgress(0.9, 'Writing the file')
  const blob = await Packer.toBlob(built)
  options.signal.throwIfAborted()
  return blob
}
