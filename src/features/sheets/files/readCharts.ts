import type { SheetChart, SheetChartKind } from '@/types'
import { COL, ROW } from '../model'
import { readBox, unquoteName, type Places } from '../engine/parse'
import { all, kid, kids, words, type El } from './xml'

/* Charts of an Excel file. A chart comes along when its numbers stand together in one block, which is how CANVIO keeps them. */

const EMU = 9525
interface Where { sheet: string; places: Places; rows: Record<string, number>; cols: Record<string, number> }
interface Spot { sheet: string; r1: number; c1: number; r2: number; c2: number }

export function readCharts(drawing: El, rels: Map<string, { to: string; type: string }>, read: (p: string | undefined) => El | undefined, w: Where): { charts: SheetChart[]; lost: number; pictures: number } {
  const out: SheetChart[] = []
  let lost = 0, pictures = 0
  const along = (n: number, axis: 'row' | 'col') => { const info = axis === 'row' ? w.rows : w.cols; let x = 0; for (let i = 1; i <= Math.min(n, 100_000); i++) x += info[`h${i}`] ? 0 : info[`s${i}`] ?? (axis === 'row' ? ROW : COL); return x }
  const spot = (e: El | undefined) => { const n = (k: string) => Number(kid(e, k)?.text) || 0; return { x: along(n('col'), 'col') + n('colOff') / EMU, y: along(n('row'), 'row') + n('rowOff') / EMU } }
  for (const a of drawing.kids) {
    if (!/Anchor$/.test(a.name)) continue
    const ref = all(a, 'chart').find((x) => x.at.id), other = all(a, 'graphicData')[0]
    if (!ref) { if (other && /chart/i.test(other.at.uri ?? '')) lost++; else pictures++; continue }
    const spec = readChartPart(read(rels.get(ref.at.id)?.to), w)
    if (!spec) { lost++; continue }
    const from = a.name === 'absoluteAnchor' ? { x: Number(kid(a, 'pos')?.at.x) / EMU || 0, y: Number(kid(a, 'pos')?.at.y) / EMU || 0 } : spot(kid(a, 'from')), to = spot(kid(a, 'to')), ext = kid(a, 'ext')
    const wide = ext ? Number(ext.at.cx) / EMU : to.x - from.x, high = ext ? Number(ext.at.cy) / EMU : to.y - from.y
    out.push({ ...spec, x: Math.round(from.x), y: Math.round(from.y), w: Math.round(Math.max(160, Math.min(2000, wide || 460))), h: Math.round(Math.max(120, Math.min(1600, high || 290))) })
  }
  return { charts: out, lost, pictures }
}

const KINDS: Record<string, SheetChartKind> = { barChart: 'column', bar3DChart: 'column', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'donut', scatterChart: 'scatter', radarChart: 'radar' }
const on = (e: El | undefined) => !!e && e.at.val !== '0' && e.at.val !== 'false'
const said = (t: El | undefined) => { const x = kid(t, 'tx', 'rich'); return x ? all(x, 't').map(words).join('').trim().slice(0, 200) : kid(t, 'tx', 'strRef') ? words(all(t, 'v')[0]).slice(0, 200) : '' }

function readChartPart(space: El | undefined, w: Where): Omit<SheetChart, 'x' | 'y' | 'w' | 'h'> | null {
  const chart = kid(space, 'chart'), area = kid(chart, 'plotArea')
  if (!chart || !area) return null
  const plots = area.kids.filter((k) => /Chart$/.test(k.name)), at = (e: El | undefined): Spot | null => {
    const f = words(all(e, 'f')[0]).trim(), cut = f.lastIndexOf('!'), b = cut > 0 && !/^\(|,/.test(f) ? readBox(f.slice(cut + 1)) : null, sheet = b && w.places.sheetId(unquoteName(f.slice(0, cut)))
    return b && sheet && b.r1 !== null && b.c1 !== null ? { sheet, r1: b.r1, c1: b.c1, r2: b.r2!, c2: b.c2! } : null
  }
  if (!plots.length || plots.some((p) => !KINDS[p.name])) return null
  const turned = plots.some((p) => kid(p, 'barDir')?.at.val === 'bar')
  let kind = KINDS[plots[0].name]
  if (kind === 'column' && turned) kind = 'bar'
  if (plots.length > 1) { const l = new Set(plots.map((p) => KINDS[p.name])); if (l.size > 1) { if (turned || [...l].some((x) => x !== 'column' && x !== 'line')) return null; kind = 'combo' } }
  const sers = plots.flatMap((p) => kids(p, 'ser').map((s) => ({ s, as: KINDS[p.name] === 'line' ? ('line' as const) : ('column' as const), n: Number(kid(s, 'order')?.at.val) || 0 }))).sort((a, b) => a.n - b.n)
  if (!sers.length) return null
  const vals = sers.map(({ s }) => at(kid(s, 'val') ?? kid(s, 'yVal'))), cats = sers.map(({ s }) => at(kid(s, 'cat') ?? kid(s, 'xVal'))), names = sers.map(({ s }) => at(kid(s, 'tx')))
  const v0 = vals[0], cat = cats.find(Boolean) ?? null
  if (!v0 || vals.some((v) => !v || v.sheet !== v0.sheet)) return null
  const flat = (v: Spot) => v.r1 === v.r2, byRow = v0.c1 === v0.c2 && flat(v0) ? !!cat && flat(cat) && cat.c1 !== cat.c2 : flat(v0)
  // Turned on its side, both directions read the same.
  const turn = (b: Spot): Spot => (byRow ? { sheet: b.sheet, r1: b.c1, r2: b.c2, c1: b.r1, c2: b.r2 } : b), v = vals.map((x) => turn(x!)), c = cat && turn(cat), t = names.map((x) => x && turn(x)), first = v[0]
  if (v.some((x, i) => x.c1 !== x.c2 || x.c1 !== first.c1 + i || x.r1 !== first.r1 || x.r2 !== first.r2)) return null
  if (c && (c.sheet !== first.sheet || c.r1 !== first.r1 || c.r2 !== first.r2 || c.c1 !== c.c2 || c.c1 !== first.c1 - 1)) return null
  if (kind === 'scatter' && !c) return null
  const named = first.r1 > 0 && t.every((x, i) => x && x.sheet === first.sheet && x.r1 === first.r1 - 1 && x.r2 === x.r1 && x.c1 === v[i].c1)
  const box = turn({ sheet: first.sheet, r1: first.r1 - (named ? 1 : 0), r2: first.r2, c1: first.c1 - (c ? 1 : 0), c2: first.c1 + v.length - 1 })
  const id = (axis: 'row' | 'col', n: number) => w.places.lineId(first.sheet, axis, n), paint = (e: El | undefined) => { const x = kid(e, 'spPr'), f = kid(x, 'solidFill', 'srgbClr') ?? kid(x, 'ln', 'solidFill', 'srgbClr'); return f && /^[0-9a-f]{6}$/i.test(f.at.val ?? '') ? `#${f.at.val.toLowerCase()}` : undefined }
  const round = kind === 'pie' || kind === 'donut', colors = round ? kids(sers[0].s, 'dPt').sort((a, b) => Number(kid(a, 'idx')?.at.val) - Number(kid(b, 'idx')?.at.val)).map(paint) : sers.map(({ s }) => paint(s))
  const axes = area.kids.filter((k) => /Ax$/.test(k.name)), low = kind === 'scatter' ? axes.find((x) => ['b', 't'].includes(kid(x, 'axPos')?.at.val ?? '')) ?? axes[0] : axes.find((x) => x.name !== 'valAx'), side = kind === 'scatter' ? axes.find((x) => x !== low) : axes.find((x) => x.name === 'valAx')
  const limit = (k: string) => { const x = Number(kid(side, 'scaling', k)?.at.val); return kid(side, 'scaling', k) && Number.isFinite(x) ? x : undefined }, grouping = kid(plots[0], 'grouping')?.at.val ?? '', legend = kid(chart, 'legend')
  const xTitle = said(kid(low, 'title')), yTitle = said(kid(side, 'title')), min = limit('min'), max = limit('max'), labels = all(area, 'dLbls').some((d) => on(kid(d, 'showVal')) || on(kid(d, 'showPercent')))
  return {
    kind, title: said(kid(chart, 'title')), range: `${id('row', box.r1)}_${id('col', box.c1)}:${id('row', box.r2)}_${id('col', box.c2)}`, ...(first.sheet === w.sheet ? {} : { sheet: first.sheet }),
    legend: !legend ? 'none' : ({ t: 'top', b: 'bottom' } as Record<string, SheetChart['legend']>)[kid(legend, 'legendPos')?.at.val ?? 'r'] ?? 'right', ...(byRow ? { byRow: true } : {}),
    headRow: byRow ? !!c : named, headCol: byRow ? named : !!c, ...(/tacked$/.test(grouping) ? { stacked: true } : {}), ...(sers.every(({ s }) => on(kid(s, 'smooth'))) && kind === 'line' ? { smooth: true } : {}), ...(labels ? { values: true } : {}),
    colors: colors.length && colors.every(Boolean) ? (colors as string[]) : [], ...(xTitle ? { xTitle } : {}), ...(yTitle ? { yTitle } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}),
    ...(kind === 'combo' ? { as: Object.fromEntries(sers.map((x, i) => [i, x.as])) } : {}),
  }
}
