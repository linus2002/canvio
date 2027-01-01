import type { PrintLine, PrintSpec } from '@/types/print'
import { toPx } from './units'

/* Where the production lines of a page are. Design pixels unless it says millimetres. Pure numbers, so it can be tested. */

export interface PageLine { axis: 'x' | 'y'; at: number; kind: 'fold' | 'spine' }

/** The back of a sheet is printed the other way round, so what is left on the front is right on the back. */
const mirrored = (list: PrintLine[], width: number): PrintLine[] => list.map((l) => (l.axis === 'x' ? { axis: l.axis, at: width - l.at } : l))

/** Folds and the two edges of a spine, in millimetres, for a page of this size. */
export function foldsOf(p: PrintSpec, width: number, height: number, back: boolean): { axis: 'x' | 'y'; at: number; kind: 'fold' | 'spine' }[] {
  const inside = (l: PrintLine) => l.at > 0 && l.at < (l.axis === 'x' ? width : height)
  const folds = (back ? mirrored(p.folds, width) : p.folds).filter(inside).map((l) => ({ ...l, kind: 'fold' as const }))
  const spine = p.look === 'cover' && p.spine > 0 && p.spine < width ? [-1, 1].map((s) => ({ axis: 'x' as const, at: width / 2 + (s * p.spine) / 2, kind: 'spine' as const })) : []
  return [...folds, ...spine].sort((a, b) => a.at - b.at)
}

export function linesOf(p: PrintSpec, width: number, height: number, back: boolean): PageLine[] {
  const k = toPx(1, p)
  return foldsOf(p, width / k, height / k, back).map((l) => ({ ...l, at: l.at * k }))
}

/** The parts a page is divided into by its folds or spine, from left to right (or top to bottom). Millimetres. */
export function panelsOf(p: PrintSpec, width: number, height: number, back = false): { axis: 'x' | 'y'; parts: { at: number; size: number; spine: boolean }[] } {
  const lines = foldsOf(p, width, height, back), axis = lines[0]?.axis ?? 'x', whole = axis === 'x' ? width : height
  const cuts = [0, ...lines.filter((l) => l.axis === axis).map((l) => l.at), whole]
  return { axis, parts: cuts.slice(1).map((end, i) => ({ at: cuts[i], size: end - cuts[i], spine: p.look === 'cover' && p.spine > 0 && i === 1 && cuts.length === 4 })) }
}

/** The six faces of a folded box on its flat sheet, in millimetres: a strip of four sides with a lid above and a base below the front. */
export interface Face { id: 'left' | 'front' | 'right' | 'back' | 'top' | 'bottom'; x: number; y: number; w: number; h: number }
/** The strip that is glued under the last side. */
export const GLUE = 12
export function boxFaces({ w, h, d }: { w: number; h: number; d: number }): Face[] {
  return [
    { id: 'left', x: 0, y: d, w: d, h }, { id: 'front', x: d, y: d, w, h }, { id: 'right', x: d + w, y: d, w: d, h }, { id: 'back', x: d + w + d, y: d, w, h },
    { id: 'top', x: d, y: 0, w, h: d }, { id: 'bottom', x: d, y: d + h, w, h: d },
  ]
}
export const boxSheet = ({ w, h, d }: { w: number; h: number; d: number }): { width: number; height: number; folds: PrintLine[] } => ({
  width: (w + d) * 2 + GLUE, height: h + d * 2,
  folds: [d, d + w, d + w + d, (d + w) * 2].map((at) => ({ axis: 'x' as const, at })).concat([d, d + h].map((at) => ({ axis: 'y' as const, at })) as never),
})

/* Marks around a page. Millimetres from the corner of the trimmed page. */

export const MARK = { gap: 2, length: 5, weight: 0.0882 }
/** Room needed around the cut for the marks that are asked for. */
export const markRoom = (p: Pick<PrintSpec, 'bleed' | 'marks'>): number => {
  const m = p.marks
  return m.crop || m.registration || m.bars || m.info ? Math.max(p.bleed, MARK.gap) + MARK.length + 4 : p.bleed
}
/** Crop marks start outside the bleed, so none of them can end up on the finished piece. */
export function cropMarks(w: number, h: number, bleed: number): [number, number, number, number][] {
  const from = Math.max(bleed, MARK.gap), to = from + MARK.length
  return [
    [-to, 0, -from, 0], [0, -to, 0, -from], [w + from, 0, w + to, 0], [w, -to, w, -from],
    [-to, h, -from, h], [0, h + from, 0, h + to], [w + from, h, w + to, h], [w, h + from, w, h + to],
  ]
}
/** Centres of the registration targets, in the middle of each side. */
export const targets = (w: number, h: number, bleed: number): [number, number][] => { const d = Math.max(bleed, MARK.gap) + MARK.length / 2 + 0.5; return [[w / 2, -d], [w / 2, h + d], [-d, h / 2], [w + d, h / 2]] }

/* Booklets */

/** Pages side by side on the printer's sheets of a stapled booklet: outside then inside of every sheet, by page number from 0. Missing pages are null. */
export function bookletSheets(count: number): [number | null, number | null][] {
  const n = Math.ceil(count / 4) * 4, at = (i: number) => (i < count ? i : null), out: [number | null, number | null][] = []
  for (let s = 0; s < n / 4; s++) { out.push([at(n - 1 - s * 2), at(s * 2)]); out.push([at(s * 2 + 1), at(n - 2 - s * 2)]) }
  return out
}
/** Pages as they lie open in front of a reader: the cover alone, then pairs. */
export function readerSpreads(count: number): (number | null)[][] {
  const out: (number | null)[][] = count ? [[null, 0]] : []
  for (let i = 1; i < count; i += 2) out.push([i, i + 1 < count ? i + 1 : null])
  return out
}
