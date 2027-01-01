import type { DocumentDoc, DocumentSettings } from '@/types'

/** Pages are laid out in CSS pixels, so a millimetre on screen is a millimetre in the exported file. */
export const MM = 96 / 25.4
/** Project cards keep page sizes at 150 dots per inch, like the other studios. */
const CARD_MM = 150 / 25.4
/** Space between two pages on screen. */
export const GAP = 24

export const PAPERS: Record<DocumentSettings['paper'], { name: string; w: number; h: number; note: string }> = {
  a4: { name: 'A4', w: 210, h: 297, note: '210 × 297 mm' },
  letter: { name: 'Letter', w: 215.9, h: 279.4, note: '8.5 × 11 in' },
  legal: { name: 'Legal', w: 215.9, h: 355.6, note: '8.5 × 14 in' },
  a5: { name: 'A5', w: 148, h: 210, note: '148 × 210 mm' },
}

export interface Sheet {
  width: number
  height: number
  top: number
  left: number
  right: number
  bottom: number
  /** Room for text on one page. */
  textWidth: number
  textHeight: number
  /** From the top of one page to the top of the next. */
  stride: number
}

export const paperSize = (s: Pick<DocumentSettings, 'paper' | 'orientation'>): { w: number; h: number } => {
  const { w, h } = PAPERS[s.paper] ?? PAPERS.a4
  return s.orientation === 'landscape' ? { w: h, h: w } : { w, h }
}

/** The smallest text area a page may be left with, in millimetres. */
export const MIN_TEXT = 40

export function sheetOf(s: DocumentSettings): Sheet {
  const { w, h } = paperSize(s)
  const m = safeMargins(s)
  const width = w * MM, height = h * MM
  const top = m.top * MM, bottom = m.bottom * MM, left = m.left * MM, right = m.right * MM
  return { width, height, top, bottom, left, right, textWidth: width - left - right, textHeight: height - top - bottom, stride: height + GAP }
}

/** Margins that leave room for text, whatever was typed or read from a file. */
export function safeMargins(s: DocumentSettings): DocumentSettings['margins'] {
  const { w, h } = paperSize(s)
  const fit = (a: number, b: number, room: number): [number, number] => {
    const x = Math.max(0, Number(a) || 0), y = Math.max(0, Number(b) || 0)
    const k = x + y > room ? room / (x + y) : 1
    return [x * k, y * k]
  }
  const [top, bottom] = fit(s.margins.top, s.margins.bottom, h - MIN_TEXT)
  const [left, right] = fit(s.margins.left, s.margins.right, w - MIN_TEXT)
  return { top, right, bottom, left }
}

export const cardSize = (s: Pick<DocumentSettings, 'paper' | 'orientation'>): { width: number; height: number } => {
  const { w, h } = paperSize(s)
  return { width: Math.round(w * CARD_MM), height: Math.round(h * CARD_MM) }
}

/** The paper that comes closest to a size picked on the start screen. */
export function paperFor(width: number, height: number): Pick<DocumentSettings, 'paper' | 'orientation'> {
  const orientation = width > height ? 'landscape' : 'portrait'
  let best: DocumentSettings['paper'] = 'a4', off = Infinity
  for (const paper of Object.keys(PAPERS) as DocumentSettings['paper'][]) {
    const c = cardSize({ paper, orientation })
    const d = Math.abs(c.width - width) + Math.abs(c.height - height)
    if (d < off) { off = d; best = paper }
  }
  return { paper: best, orientation }
}

export const untouched = (d: DocumentDoc): boolean => d.content === '<p></p>'

/** What a page number shows, or nothing when the page has none. */
export const pageLabel = (s: DocumentSettings, index: number): string =>
  s.numbers === 'none' || (s.cleanFirst && index === 0) ? '' : String(s.numberStart + index)

export type Slot = 'left' | 'center' | 'right'
/** Header and footer text, with the page number joined on when both share a place. */
export function pageLines(s: DocumentSettings, index: number): { header: [Slot, string][]; footer: [Slot, string][] } {
  if (s.cleanFirst && index === 0) return { header: [], footer: [] }
  const n = pageLabel(s, index)
  const footer: [Slot, string][] = []
  if (s.footer && n && s.numbers === s.footerAlign) footer.push([s.footerAlign, `${s.footer}  ·  ${n}`])
  else {
    if (s.footer) footer.push([s.footerAlign, s.footer])
    if (n) footer.push([s.numbers as Slot, n])
  }
  return { header: s.header ? [[s.headerAlign, s.header]] : [], footer }
}
