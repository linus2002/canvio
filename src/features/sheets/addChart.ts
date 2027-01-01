import type { SheetChart, SheetChartKind } from '@/types'
import { filled, saveChart, tableNear } from './commands'
import type { Box } from './engine/parse'
import type { SheetView } from './model'
import type { Session } from './session'
import { toast } from '@/stores/ui'

/** A place next to the numbers where the chart covers no filled cells and no other chart. */
export function freeSpot(v: SheetView, at: Box, w: number, h: number): { x: number; y: number } {
  const end = v.calc.used(), top = v.rows.start[at.r1] + 8, left = v.cols.start[at.c1] + 24, beside = v.cols.start[at.c2 + 1] + 24
  const free = ({ x, y }: { x: number; y: number }) => {
    for (const c of v.charts.values()) if (x < c.x + c.w + 8 && x + w + 8 > c.x && y < c.y + c.h + 8 && y + h + 8 > c.y) return false
    const r2 = Math.min(end.r, v.rows.at(y + h)), c2 = Math.min(end.c, v.cols.at(x + w))
    for (let r = v.rows.at(y); r <= r2; r++) for (let c = v.cols.at(x); c <= c2; c++) { const t = v.value(r, c); if (t !== null && t !== '') return false }
    return true
  }
  const spots = [{ x: beside, y: top }, { x: v.cols.start[Math.min(v.colCount, end.c + 1)] + 24, y: top }, { x: left, y: v.rows.start[at.r2 + 1] + 24 }]
  for (const c of v.charts.values()) spots.push({ x: c.x + c.w + 20, y: c.y }, { x: c.x, y: c.y + c.h + 20 })
  spots.push({ x: left, y: v.rows.start[Math.min(v.rowCount, end.r + 1)] + 24 })
  return spots.find(free) ?? { x: beside, y: top + v.charts.size * 24 }
}

/** Puts a chart of the selected cells beside them, or of the table around the active cell. */
export function addChart(s: Session, kind: SheetChartKind = 'column'): string | undefined {
  const v = s.view, { active: a } = s.get(), b = s.range, one = b.r1 === b.r2 && b.c1 === b.c2, at = one ? tableNear(v, a.r, a.c) : filled(v, b)
  if (!at || (at.r1 === at.r2 && at.c1 === at.c2)) { toast('Select the cells with the numbers for the chart first'); return undefined }
  // Wider than tall usually means that every row is a series.
  const rows = at.r2 - at.r1 + 1, cols = at.c2 - at.c1 + 1
  const w = 460, h = 290, { x, y } = freeSpot(v, at, w, h)
  const spec: SheetChart = { kind, range: v.ref(at), title: '', legend: kind === 'pie' || kind === 'donut' ? 'right' : 'bottom', colors: [], ...(cols > rows && rows <= 4 ? { byRow: true } : {}), x, y, w, h }
  const id = s.run(() => saveChart(v, null, spec))
  if (id) { s.set({ chart: id, panel: 'chart' }); showChart(s, id) }
  return id
}
export function showChart(s: Session, id: string): void { const c = s.view.charts.get(id); if (c) s.reveal(s.view.rows.at(c.y + Math.min(c.h, 260)), s.view.cols.at(c.x + Math.min(c.w, 320))) }
