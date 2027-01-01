import type { PrintSpec, PrintUnit } from '@/types/print'

export const MM_PER_INCH = 25.4
/** Design pixels to a millimetre. */
export const perMm = (p: Pick<PrintSpec, 'ppi'>): number => p.ppi / MM_PER_INCH
export const toPx = (mm: number, p: Pick<PrintSpec, 'ppi'>): number => mm * perMm(p)
export const toMm = (px: number, p: Pick<PrintSpec, 'ppi'>): number => px / perMm(p)
/** How far artwork runs past the cut, in design pixels. */
export const bleedPx = (p?: PrintSpec | null): number => (p ? toPx(p.bleed, p) : 0)

/** How many of a unit make a millimetre. Pixels depend on the design. */
const PER_MM: Record<Exclude<PrintUnit, 'px'>, number> = { mm: 1, cm: 0.1, in: 1 / MM_PER_INCH }
export const DECIMALS: Record<PrintUnit, number> = { mm: 2, cm: 3, in: 4, px: 1 }
export const UNIT_NAMES: Record<PrintUnit, string> = { mm: 'Millimetres', cm: 'Centimetres', in: 'Inches', px: 'Pixels' }

const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places
/** A length in millimetres, as a number in the unit that is shown. */
export const shown = (mm: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): number => round(p.unit === 'px' ? toPx(mm, p) : mm * PER_MM[p.unit], DECIMALS[p.unit])
/** The other way: what somebody typed, in millimetres. */
export const typed = (v: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): number => (p.unit === 'px' ? toMm(v, p) : v / PER_MM[p.unit])
/** A length on the page in the unit that is shown. */
export const pageToUnit = (px: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): number => shown(toMm(px, p), p)
export const unitToPage = (v: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): number => toPx(typed(v, p), p)
/** What one press of an arrow key adds in a field for lengths. */
export const STEPS: Record<PrintUnit, number> = { mm: 1, cm: 0.1, in: 0.0625, px: 1 }
/**
 * A page is a whole number of design pixels, which is a hair off the size that was asked for. This gives
 * the size that was meant, in millimetres: the roundest number that is less than half a pixel away.
 */
export function tidy(px: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): number {
  const mm = toMm(px, p), slack = toMm(0.51, p)
  for (let d = 0; d <= 3; d++) for (const unit of [...new Set([p.unit === 'px' ? 'mm' : p.unit, 'mm', 'in'] as const)]) { const back = round(mm * PER_MM[unit], d) / PER_MM[unit]; if (Math.abs(back - mm) <= slack) return Math.round(back * 10000) / 10000 }
  return mm
}
export const lengthText = (mm: number, p: Pick<PrintSpec, 'unit' | 'ppi'>): string => `${shown(mm, p)} ${p.unit}`
export const sizeText = (w: number, h: number, unit: PrintUnit): string => { const p = { unit, ppi: 150 }, r = (v: number) => round(shown(v, p), unit === 'mm' ? 1 : 2); return `${r(w)} × ${r(h)} ${unit}` }

/** The longest side a design may have, in pixels. Large pieces get fewer pixels to the inch. */
const MOST = 4800
const LEAST = 300
/**
 * Design pixels to the inch for a piece of this size. This only sets how fine positions are: words and
 * shapes are printed from their outlines and photos from their own pixels, whatever the number is.
 */
export function ppiFor(w: number, h: number): number {
  const inches = Math.max(w, h) / MM_PER_INCH, fits = [300, 200, 150, 100, 72, 50, 36, 25, 20, 15, 10, 5].find((v) => v * inches <= MOST) ?? 2
  return Math.min(fits, inches < 6 ? 300 : 150) * inches < LEAST ? Math.min(1200, Math.ceil(LEAST / inches)) : Math.min(fits, inches < 6 ? 300 : 150)
}
export const pixelSize = (w: number, h: number, ppi: number): { width: number; height: number } => ({ width: Math.max(40, Math.round((w / MM_PER_INCH) * ppi)), height: Math.max(40, Math.round((h / MM_PER_INCH) * ppi)) })
