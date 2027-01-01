import type { Peer as Person } from '@/stores/editor'
import type { CommentThread } from '@/types'
import { colName } from './engine/parse'
import type { Peer } from './Grid'
import type { Session } from './session'

/** The cell a comment or a person is at, wherever it has moved to since. */
export function cellOf(s: Session, t: Pick<CommentThread, 'pageId' | 'objectId'>): { sheet: string; r: number; c: number } | null {
  const v = s.model.views.get(t.pageId), m = /^cell_([^_]+)_([^_]+)$/.exec(t.objectId ?? '')
  if (!v || !m) return null
  const r = v.calc.rows.pos(m[1]), c = v.calc.cols.pos(m[2])
  return r < 0 || c < 0 ? null : { sheet: v.id, r, c }
}
/** Cells with open comments, by sheet. */
export function marksOf(s: Session, threads: CommentThread[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>()
  for (const t of threads) { const at = t.resolved ? null : cellOf(s, t); if (at) m.set(at.sheet, (m.get(at.sheet) ?? new Set()).add(`${at.r},${at.c}`)) }
  return m
}
export const peersOn = (s: Session, people: Person[]): Peer[] =>
  people.map((p) => ({ id: p.id, name: p.name, color: p.color, sheet: p.pageId, cells: (p.selected ?? []).flatMap((x) => { const at = cellOf(s, { pageId: p.pageId, objectId: x }); return at ? [{ r: at.r, c: at.c }] : [] }) }))
/** The name comments and other people know a cell by. */
export const cellName = (s: Session, r: number, c: number): string => { const v = s.view; return `cell_${v.key(Math.min(r, v.rowCount - 1), Math.min(c, v.colCount - 1))}` }
/** Says where a comment is, in words. */
export const placeOf = (s: Session, t: CommentThread): string | undefined => { const at = cellOf(s, t); return at ? `${colName(at.c)}${at.r + 1} on ${s.model.views.get(at.sheet)!.name}` : t.objectId ? 'A deleted cell' : undefined }
/** Goes to a cell by that name, or to its sheet when the cell is gone. */
export function visit(s: Session, sheet: string, objectId?: string): void {
  if (!s.model.views.has(sheet) || s.model.views.get(sheet)!.hidden) return
  const at = cellOf(s, { pageId: sheet, objectId })
  s.open(sheet); if (at) s.go(at.r, at.c)
}
