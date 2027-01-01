import { equal } from '@shared/pages.mjs'
import type { SheetDoc } from '@/types'

const some = (n: number, what: string) => `${n.toLocaleString()} ${what}${n === 1 ? '' : 's'}`
export interface CellRef { sheet: string; row: string; col: string }

/** What changed from one state of a spreadsheet to the next, in words, and which cells now read differently. */
export function compareSheets(was: SheetDoc[], now: SheetDoc[]): { words: string[]; cells: CellRef[] } {
  const words: string[] = [], cells: CellRef[] = [], before = new Map(was.map((s) => [s.id, s])), after = new Set(now.map((s) => s.id))
  for (const s of now) if (!before.has(s.id)) words.push(`Sheet ${s.name} added`)
  for (const s of was) if (!after.has(s.id)) words.push(`Sheet ${s.name} deleted`)
  for (const s of now) {
    const old = before.get(s.id)
    if (!old) continue
    if (old.name !== s.name) words.push(`Sheet ${old.name} renamed to ${s.name}`)
    let filled = 0, emptied = 0, changed = 0
    const note = (k: string) => { const [row, col] = k.split('_'); cells.push({ sheet: s.id, row, col }) }
    for (const [k, v] of Object.entries(s.cells)) if (!(k in old.cells)) { filled++; note(k) } else if (!equal(old.cells[k], v)) { changed++; note(k) }
    for (const k of Object.keys(old.cells)) if (!(k in s.cells)) { emptied++; note(k) }
    const lines = (part: 'rowInfo' | 'colInfo', sign: string) => Object.keys(s[part]).filter((k) => k[0] === sign && !(k in old[part])).length
    const looks = [...new Set([...Object.keys(s.styles), ...Object.keys(old.styles)])].filter((k) => !equal(s.styles[k], old.styles[k])).length
    const parts = [
      filled && `${some(filled, 'cell')} filled in`, changed && `${some(changed, 'cell')} changed`, emptied && `${some(emptied, 'cell')} emptied`,
      lines('rowInfo', '+') && `${some(lines('rowInfo', '+'), 'row')} inserted`, lines('rowInfo', '-') && `${some(lines('rowInfo', '-'), 'row')} deleted`,
      lines('colInfo', '+') && `${some(lines('colInfo', '+'), 'column')} inserted`, lines('colInfo', '-') && `${some(lines('colInfo', '-'), 'column')} deleted`,
      looks && 'formatting changed', !equal(old.charts, s.charts) && 'charts changed', !equal(old.rules, s.rules) && 'colour rules changed', !equal(old.checks, s.checks) && 'data checks changed', !equal(old.locks, s.locks) && 'protected ranges changed', !equal(old.merges, s.merges) && 'merged cells changed',
    ].filter(Boolean)
    if (parts.length) words.push(`${s.name}: ${parts.join(', ')}`)
  }
  const kept = (l: SheetDoc[], o: { has(id: string): boolean }) => l.filter((s) => o.has(s.id)).map((s) => s.id).join()
  if (kept(was, after) !== kept(now, before)) words.push('Sheets reordered')
  return { words, cells }
}
