import type { PlotSeries, PlotSpec, SheetChart, SheetChartKind } from '@/types'
import { show } from './engine/format'
import { widthOf } from './measure'
import type { SheetView } from './model'

/* Charts. The same drawing is used on a sheet, in a design, in a document and in a file. */

/** Checked for colour-blind readers in this order: neighbours stay apart. */
export const PALETTE = ['#7100d6', '#ec6c0c', '#00a58c', '#dd9a00', '#f06ab4', '#0b7d2a', '#3f8ff0', '#a8480f']
const REST = '#a79fb3'
export const CHARTS: { id: SheetChartKind; name: string }[] = [
  { id: 'column', name: 'Column' }, { id: 'bar', name: 'Bar' }, { id: 'line', name: 'Line' }, { id: 'area', name: 'Area' }, { id: 'pie', name: 'Pie' }, { id: 'donut', name: 'Doughnut' }, { id: 'scatter', name: 'Scatter' }, { id: 'radar', name: 'Radar' }, { id: 'combo', name: 'Combo' },
]
export type { PlotSpec, PlotSeries as Series }

/** Reads a chart's cells. Hidden rows and columns are left out, like in every other spreadsheet. */
export function readChart(on: SheetView, c: SheetChart): PlotSpec {
  const v = (c.sheet && on.model.views.get(c.sheet)) || on, at = v.place(c.range), { kind, title, legend, stacked, smooth, values, colors, xTitle, yTitle, min, max, as } = c
  const base: PlotSpec = { kind, title, legend, stacked, smooth, values, colors, xTitle, yTitle, min, max, as, labels: [], series: [] }
  if (!at) return base
  const u = v.calc.used(), rows: number[] = [], cols: number[] = []
  for (let r = at.r1; r <= Math.min(at.r2, Math.max(at.r1, u.r)) && rows.length < 5000; r++) if (v.rows.size(r) > 0) rows.push(r)
  for (let k = at.c1; k <= Math.min(at.c2, Math.max(at.c1, u.c)) && cols.length < 500; k++) if (v.cols.size(k) > 0) cols.push(k)
  if (!rows.length || !cols.length) return base
  const [main, cross] = c.byRow ? [cols, rows] : [rows, cols], get = (i: number, j: number) => (c.byRow ? v.value(j, i) : v.value(i, j)), text = (i: number, j: number) => (c.byRow ? v.text(j, i) : v.text(i, j)), nf = (i: number, j: number) => (c.byRow ? v.styleAt(j, i) : v.styleAt(i, j)).nf
  const isNum = (x: unknown) => typeof x === 'number', { headRow, headCol } = heads(v, c)
  const names = c.byRow ? headCol : headRow, firsts = c.byRow ? headRow : headCol
  const body = names ? main.slice(1) : main, scatter = kind === 'scatter' && cross.length > 1
  const list = scatter || firsts ? cross.slice(1) : cross, first = cross[0]
  base.labels = body.map((i, n) => (firsts || scatter ? text(i, first) : String(n + 1)))
  if (scatter) { base.xs = body.map((i) => { const x = get(i, first); return isNum(x) ? (x as number) : null }); base.xnf = nf(body[0] ?? main[0], first) }
  base.series = list.map((j, n) => ({ name: names ? text(main[0], j) || `Series ${n + 1}` : `Series ${n + 1}`, values: body.map((i) => { const x = get(i, j); return isNum(x) ? (x as number) : null }) }))
  base.nf = list.map((j) => nf(body[0] ?? main[0], j)).find(Boolean)
  // Empty rows below a table do not need a place of their own.
  while (base.labels.length && !base.labels.at(-1) && base.series.every((s) => s.values.at(-1) === null)) { base.labels.pop(); base.xs?.pop(); base.series.forEach((s) => s.values.pop()) }
  return base
}
/** Whether the first row and column hold names. */
export function heads(v: SheetView, c: Pick<SheetChart, 'range' | 'headRow' | 'headCol' | 'kind'>): { headRow: boolean; headCol: boolean } {
  const at = v.place(c.range)
  if (!at) return { headRow: !!c.headRow, headCol: !!c.headCol }
  const word = (r: number, k: number) => { const x = v.value(r, k); return typeof x === 'string' && x !== '' }, some = (n: number, m: number, f: (i: number) => boolean) => { for (let i = n; i <= Math.min(m, n + 50); i++) if (f(i)) return true; return false }
  const wide = at.c2 > at.c1, high = at.r2 > at.r1
  const headRow = c.headRow ?? (high && some(wide ? at.c1 + 1 : at.c1, at.c2, (k) => word(at.r1, k)))
  const dates = (r: number) => /[ymdh]/i.test((v.styleAt(r, at.c1).nf ?? '').replace(/"[^"]*"|\[[^\]]*\]|General/g, ''))
  const headCol = c.headCol ?? (wide && some(headRow ? at.r1 + 1 : at.r1, at.r2, (r) => word(r, at.c1) || dates(r)))
  return { headRow, headCol }
}

export interface Tip { x: number; y: number; title: string; rows: { color: string; name: string; text: string }[] }
export interface Drawn { svg: string; pick: (x: number, y: number) => Tip | null; /** Why there is nothing to see. */ empty?: string }
export interface Look { text?: string; size?: number; back?: string; font?: string }

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const r1 = (n: number) => Math.round(n * 10) / 10
function nice(span: number, n: number): number { const raw = span / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p }

export function drawPlot(s: PlotSpec, w: number, h: number, o: Look = {}): Drawn {
  const ink = o.text ?? '#1b1226', soft = o.text ?? '#6b5f7b', fs = o.size ?? 11, family = o.font ?? 'Poppins', colors = s.colors
  const color = (i: number): string => colors[i] ?? PALETTE[i] ?? REST
  const wide = (t: string, size = fs, weight = 400) => widthOf(t, `${weight} ${size}px "${family}", Poppins, sans-serif`)
  const cut = (t: string, room: number, size = fs) => { if (wide(t, size) <= room) return t; let n = t.length; while (n > 1 && wide(`${t.slice(0, n)}…`, size) > room) n--; return `${t.slice(0, n).trimEnd()}…` }
  const text = (x: number, y: number, t: string, a: 'start' | 'middle' | 'end' = 'middle', fill = soft, size = fs, weight = 400, extra = '') => (t ? `<text x="${r1(x)}" y="${r1(y)}" font-family="${esc(family)}, Poppins, sans-serif" font-size="${r1(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${a}"${extra}>${esc(t)}</text>` : '')
  const said = (v: number, nf = s.nf) => (nf && nf !== 'General' ? show(v, nf).text ?? String(v) : show(Number(v.toPrecision(12)), Number.isInteger(v) ? '#,##0' : '#,##0.###').text ?? String(v))
  let out = o.back ? `<rect width="${w}" height="${h}" fill="${o.back}"/>` : ''
  let top = fs * 1.1, right = w - fs * 1.2, bottom = h - fs, left = fs * 1.2
  if (s.title) { out += text(left, top + fs * 1.05, cut(s.title, right - left, fs * 1.28), 'start', ink, fs * 1.28, 600); top += fs * 2.3 }
  const done = (pick: Drawn['pick'] = () => null, empty?: string): Drawn => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out}</svg>`, pick, empty })
  const nothing = (t: string): Drawn => { out += text(w / 2, (top + bottom) / 2, t); return done(undefined, t) }
  const rows = s.series, n = s.labels.length
  if (!rows.length || !n || rows.every((x) => x.values.every((v) => v === null))) return nothing('There are no numbers in these cells')
  const round = s.kind === 'pie' || s.kind === 'donut'

  // Slices: the smallest go together when there are more than people can tell apart.
  let slices: { name: string; v: number; i: number }[] = []
  if (round) {
    slices = s.labels.map((name, i) => ({ name: name || `Item ${i + 1}`, v: rows[0].values[i] ?? 0, i })).filter((x) => x.v > 0)
    if (!slices.length) return nothing('A pie needs numbers above zero')
    if (slices.length > PALETTE.length) { const big = [...slices].sort((a, b) => b.v - a.v).slice(0, PALETTE.length - 1), rest = slices.filter((x) => !big.includes(x)); slices = [...slices.filter((x) => big.includes(x)), { name: `Other (${rest.length})`, v: rest.reduce((a, x) => a + x.v, 0), i: -1 }] }
    slices.forEach((x, k) => { x.i = x.i < 0 ? 99 : k })
  }
  const keys = round ? slices.map((x) => ({ name: x.name, color: color(x.i) })) : [...rows.slice(0, PALETTE.length).map((x, i) => ({ name: x.name, color: color(i) })), ...(rows.length > PALETTE.length ? [{ name: `${rows.length - PALETTE.length} more`, color: REST }] : [])]
  if (s.legend !== 'none' && (round || rows.length > 1)) {
    const mark = fs * 0.8, gap = fs * 1.3
    const key = (x: number, y: number, k: (typeof keys)[number], t: string) => `<rect x="${r1(x)}" y="${r1(y - mark * 0.88)}" width="${r1(mark)}" height="${r1(mark)}" rx="${r1(mark / 4)}" fill="${k.color}"/>${text(x + mark + fs * 0.5, y, t, 'start')}`
    if (s.legend === 'right') {
      const most = Math.min((right - left) * 0.36, Math.max(...keys.map((k) => wide(k.name))) + mark + fs), fit = Math.floor((bottom - top) / (fs * 1.75))
      keys.slice(0, fit).forEach((k, i) => { out += key(right - most, top + fs * 1.2 + i * fs * 1.75, k, cut(k.name, most - mark - fs * 0.5)) })
      right -= most + fs * 1.2
    } else {
      const lines: { k: (typeof keys)[number]; t: string; x: number }[][] = [[]]
      let x = left
      for (const k of keys) { const t = cut(k.name, (right - left) * 0.45), need = mark + fs * 0.5 + wide(t) + gap; if (x + need - gap > right && lines.at(-1)!.length) { lines.push([]); x = left } lines.at(-1)!.push({ k, t, x }); x += need }
      const use = lines.slice(0, 3), high = use.length * fs * 1.7, y0 = s.legend === 'top' ? top + fs : bottom - high + fs
      use.forEach((l, i) => l.forEach((q) => { out += key(q.x, y0 + i * fs * 1.7, q.k, q.t) }))
      if (s.legend === 'top') top += high + fs * 0.5; else bottom -= high + fs * 0.4
    }
  }
  if (right - left < 24 || bottom - top < 24) return done()

  if (round) {
    const R = Math.min(right - left, bottom - top) / 2 - 2, cx = (left + right) / 2, cy = (top + bottom) / 2, inner = s.kind === 'donut' ? R * 0.6 : 0, total = slices.reduce((a, x) => a + x.v, 0)
    if (R < 8) return done()
    let a = -Math.PI / 2
    const arcs = slices.map((x) => { const from = a; a += (x.v / total) * Math.PI * 2; return { ...x, from, to: a } }), p = (rad: number, t: number) => `${r1(cx + rad * Math.cos(t))} ${r1(cy + rad * Math.sin(t))}`
    for (const x of arcs) {
      const to = Math.min(x.to, x.from + Math.PI * 2 - 0.0001), big = to - x.from > Math.PI ? 1 : 0
      out += `<path d="M${inner ? p(R, x.from) : `${r1(cx)} ${r1(cy)}L${p(R, x.from)}`}A${r1(R)} ${r1(R)} 0 ${big} 1 ${p(R, to)}${inner ? `L${p(inner, to)}A${r1(inner)} ${r1(inner)} 0 ${big} 0 ${p(inner, x.from)}` : ''}Z" fill="${color(x.i)}"${arcs.length > 1 ? ` stroke="${o.back ?? '#ffffff'}" stroke-width="2"` : ''}/>`
      const share = x.v / total
      if (s.values && share > 0.05) { const m = (x.from + to) / 2, d = inner ? (R + inner) / 2 : R * 0.68; out += text(cx + d * Math.cos(m), cy + d * Math.sin(m) + fs * 0.35, `${Math.round(share * 100)}%`, 'middle', onColor(color(x.i)), fs, 600) }
    }
    return done((x, y) => {
      const d = Math.hypot(x - cx, y - cy)
      if (d > R || d < inner) return null
      let t = Math.atan2(y - cy, x - cx); if (t < -Math.PI / 2) t += Math.PI * 2
      const on = arcs.find((q) => t >= q.from && t <= q.to)
      return on ? { x, y, title: on.name, rows: [{ color: color(on.i), name: rows[0].name, text: `${said(on.v)} (${show(on.v / total, '0.0%').text})` }] } : null
    })
  }

  if (s.kind === 'radar') {
    const all = rows.flatMap((x) => x.values.filter((v): v is number => v !== null)), low = s.min ?? Math.min(0, ...all), step = nice(Math.max(1e-9, (s.max ?? Math.max(...all)) - low), 4), high = s.max ?? (Math.ceil(Math.max(...all) / step - 1e-9) * step || 1)
    const cx = (left + right) / 2, cy = (top + bottom) / 2 + fs * 0.3, room = Math.min((right - left) / 2 - fs * 4, (bottom - top) / 2 - fs * 1.6), R = Math.max(12, room), at = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2, d = (v: number) => (Math.max(0, Math.min(1, (v - low) / (high - low || 1)))) * R
    if (n < 3) return nothing('A radar chart needs at least three rows')
    const pt = (i: number, rad: number): [number, number] => [cx + rad * Math.cos(at(i)), cy + rad * Math.sin(at(i))]
    for (let v = low + step; v <= high + step / 1e3; v += step) out += `<path d="M${s.labels.map((_, i) => pt(i, d(v)).map(r1).join(' ')).join('L')}Z" fill="none" stroke="${soft}" stroke-opacity="0.2"/>`
    s.labels.forEach((l, i) => { const [x, y] = pt(i, R), c = Math.cos(at(i)); out += `<path d="M${r1(cx)} ${r1(cy)}L${r1(x)} ${r1(y)}" stroke="${soft}" stroke-opacity="0.2"/>` + text(cx + (R + fs * 0.7) * c, cy + (R + fs * 0.9) * Math.sin(at(i)) + fs * 0.35, cut(l, Math.max(fs * 4, (right - left) / 2 - R)), c > 0.2 ? 'start' : c < -0.2 ? 'end' : 'middle') })
    rows.forEach((x, j) => {
      const pts = x.values.map((v, i) => pt(i, d(v ?? low)))
      out += `<path d="M${pts.map((q) => q.map(r1).join(' ')).join('L')}Z" fill="${color(j)}" fill-opacity="0.12" stroke="${color(j)}" stroke-width="2" stroke-linejoin="round"/>` + pts.map(([a, b]) => `<circle cx="${r1(a)}" cy="${r1(b)}" r="3" fill="${color(j)}"/>`).join('')
    })
    return done((x, y) => {
      if (Math.hypot(x - cx, y - cy) > R + fs * 2) return null
      let t = Math.atan2(y - cy, x - cx) + Math.PI / 2; if (t < 0) t += Math.PI * 2
      const i = Math.round((t / (Math.PI * 2)) * n) % n
      return { x, y, title: s.labels[i], rows: tipRows(i) }
    })
  }

  const scatter = s.kind === 'scatter', flat = s.kind === 'bar', lined = (j: number) => s.kind === 'line' || s.kind === 'area' || (s.kind === 'combo' && (s.as?.[j] ?? (j === rows.length - 1 && j > 0 ? 'line' : 'column')) === 'line')
  const stacked = !!s.stacked && !scatter && s.kind !== 'line', bars = scatter ? [] : rows.map((_, j) => j).filter((j) => !lined(j))
  // How high things reach, with stacks added up.
  let lo = Infinity, hi = -Infinity
  const see = (v: number) => { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  for (let i = 0; i < n; i++) { let up = 0, down = 0; rows.forEach((x, j) => { const v = x.values[i]; if (v === null) return; if (stacked && (s.kind === 'area' || !lined(j))) { if (v >= 0) up += v; else down += v; see(up); see(down) } else see(v) }) }
  if (!scatter && s.kind !== 'line') { lo = Math.min(0, lo); hi = Math.max(0, hi) } else if (lo > 0 && lo < (hi - lo) * 2) lo = 0
  if (lo === hi) { if (hi === 0) hi = 1; else if (hi > 0) lo = Math.min(0, lo); else hi = 0 }
  const scale = (a: number, z: number, room: number, min?: number, max?: number) => { const st = nice(Math.max(1e-12, (max ?? z) - (min ?? a)), Math.max(2, Math.floor(room))), from = min ?? Math.floor(a / st + 1e-9) * st, to = max ?? Math.ceil(z / st - 1e-9) * st, ticks: number[] = []; for (let v = Math.ceil(from / st - 1e-9) * st; v <= to + st / 1e3 && ticks.length < 40; v += st) ticks.push(Number(v.toPrecision(12))); return { from, to: to > from ? to : from + st, ticks } }
  if (s.min !== undefined && s.max !== undefined && s.min >= s.max) return nothing('The lowest value of the axis has to be below the highest')

  if (flat) {
    if (s.yTitle) { out += text((left + right) / 2, bottom - fs * 0.1, cut(s.yTitle, right - left)); bottom -= fs * 1.6 }
    if (s.xTitle) { out += text(left + fs * 0.6, (top + bottom) / 2, cut(s.xTitle, bottom - top), 'middle', soft, fs, 400, ` transform="rotate(-90 ${r1(left + fs * 0.6)} ${r1((top + bottom) / 2)})"`); left += fs * 1.7 }
    bottom -= fs * 1.7
    const most = Math.min((right - left) * 0.34, Math.max(...s.labels.map((l) => wide(l))) + 2); left += most + fs * 0.7
    const ax = scale(lo, hi, (right - left) / (fs * 6), s.min, s.max), X = (v: number) => left + ((Math.max(ax.from, Math.min(ax.to, v)) - ax.from) / (ax.to - ax.from)) * (right - left - (s.values && !stacked ? fs * 3 : 0)), slot = (bottom - top) / n, base = X(Math.max(ax.from, Math.min(ax.to, 0)))
    for (const v of ax.ticks) out += `<path d="M${r1(X(v))} ${r1(top)}V${r1(bottom)}" stroke="${soft}" stroke-opacity="${v === 0 ? 0.55 : 0.16}"/>` + text(X(v), bottom + fs * 1.4, said(v))
    const every = Math.max(1, Math.ceil((fs * 1.3) / slot)), each = Math.min(28, stacked ? slot * 0.66 : (slot * 0.76) / rows.length)
    for (let i = 0; i < n; i++) {
      const mid = top + slot * (i + 0.5)
      if (i % every === 0) out += text(left - fs * 0.7, mid + fs * 0.35, cut(s.labels[i], most), 'end')
      let up = 0, down = 0
      rows.forEach((x, j) => {
        const v = x.values[i]; if (v === null) return
        const from = stacked ? (v >= 0 ? up : down) : 0, y = stacked ? mid - each / 2 : mid - (each * rows.length) / 2 + each * j; if (stacked) { if (v >= 0) up += v; else down += v }
        const a = stacked ? X(from) : base, b = X(from + v), high = Math.max(1, each - (stacked || rows.length > 1 ? 2 : 0))
        out += capped(a, y, b, high, color(j), true, !stacked)
        if (s.values && !stacked) out += text(b + (v >= 0 ? fs * 0.4 : -fs * 0.4), y + high / 2 + fs * 0.32, said(v), v >= 0 ? 'start' : 'end', ink, fs * 0.92)
        else if (s.values && Math.abs(b - a) > wide(said(v)) + 6) out += text((a + b) / 2, y + high / 2 + fs * 0.32, said(v), 'middle', onColor(color(j)), fs * 0.92)
      })
    }
    return done((x, y) => { const i = Math.floor((y - top) / slot); return i >= 0 && i < n && x >= left - most && x <= w ? { x, y, title: s.labels[i], rows: tipRows(i) } : null })
  }

  if (s.xTitle) { out += text((left + right) / 2, bottom, cut(s.xTitle, right - left)); bottom -= fs * 1.7 }
  if (s.yTitle) { out += text(left + fs * 0.6, (top + bottom) / 2, cut(s.yTitle, bottom - top), 'middle', soft, fs, 400, ` transform="rotate(-90 ${r1(left + fs * 0.6)} ${r1((top + bottom) / 2)})"`); left += fs * 1.8 }
  bottom -= fs * 1.7; top += s.values ? fs * 1.4 : fs * 0.4
  const ax = scale(lo, hi, (bottom - top) / (fs * 2.9), s.min, s.max), Y = (v: number) => bottom - ((Math.max(ax.from, Math.min(ax.to, v)) - ax.from) / (ax.to - ax.from)) * (bottom - top)
  left += Math.max(...ax.ticks.map((v) => wide(said(v)))) + fs * 0.7
  for (const v of ax.ticks) out += `<path d="M${r1(left)} ${r1(Y(v))}H${r1(right)}" stroke="${soft}" stroke-opacity="${v === 0 ? 0.55 : 0.16}"/>` + text(left - fs * 0.6, Y(v) + fs * 0.35, said(v), 'end')

  if (scatter) {
    const xs = s.xs ?? s.labels.map((_, i) => i + 1), have = xs.filter((x): x is number => x !== null)
    if (!have.length) return nothing('A scatter plot needs numbers in its first column')
    let a = Math.min(...have), z = Math.max(...have); if (a === z) { a -= 1; z += 1 } else if (a > 0 && a < (z - a) * 2) a = 0
    const bx = scale(a, z, (right - left) / (fs * 6)), X = (v: number) => left + ((v - bx.from) / (bx.to - bx.from)) * (right - left), dots: { x: number; y: number; i: number; j: number }[] = []
    for (const v of bx.ticks) out += `<path d="M${r1(X(v))} ${r1(bottom)}v4" stroke="${soft}" stroke-opacity="0.55"/>` + text(X(v), bottom + fs * 1.4, said(v, s.xnf))
    rows.forEach((q, j) => q.values.forEach((v, i) => { const x = xs[i]; if (v === null || x === null || v < ax.from || v > ax.to) return; dots.push({ x: X(x), y: Y(v), i, j }); out += `<circle cx="${r1(X(x))}" cy="${r1(Y(v))}" r="4.500" fill="${color(j)}" fill-opacity="0.85" stroke="${o.back ?? '#ffffff'}" stroke-width="1"/>` }))
    return done((x, y) => { let best: (typeof dots)[number] | null = null, near = 18; for (const q of dots) { const d = Math.hypot(q.x - x, q.y - y); if (d < near) { near = d; best = q } } return best && { x: best.x, y: best.y, title: rows[best.j].name, rows: [{ color: color(best.j), name: s.xTitle || 'Across', text: said(xs[best.i]!, s.xnf) }, { color: color(best.j), name: s.yTitle || 'Up', text: said(rows[best.j].values[best.i]!) }] } })
  }

  const slot = (right - left) / n, mid = (i: number) => left + slot * (i + 0.5), base = Y(Math.max(ax.from, Math.min(ax.to, 0)))
  // Labels: all of them when they fit, otherwise every second, third and so on.
  const need = Math.min(fs * 8, Math.max(...s.labels.map((l) => wide(l))) + fs), every = Math.max(1, Math.ceil(Math.min(need, fs * 3.4) / slot), n > 14 ? Math.ceil(need / slot) : 1)
  for (let i = 0; i < n; i += every) out += text(mid(i), bottom + fs * 1.4, cut(s.labels[i], slot * every - fs * 0.4))
  const each = Math.min(46, stacked ? slot * 0.62 : (slot * 0.76) / Math.max(1, bars.length))
  for (let i = 0; i < n; i++) {
    let up = 0, down = 0
    bars.forEach((j, k) => {
      const v = rows[j].values[i]; if (v === null) return
      const from = stacked ? (v >= 0 ? up : down) : 0, x = stacked ? mid(i) - each / 2 : mid(i) - (each * bars.length) / 2 + each * k; if (stacked) { if (v >= 0) up += v; else down += v }
      const a = stacked ? Y(from) : base, b = Y(from + v), thick = Math.max(1, each - (bars.length > 1 && !stacked ? 2 : 0))
      out += capped(a, x, b, thick, color(j), false, !stacked)
      if (s.values && !stacked && thick > wide(said(v)) * 0.55) out += text(x + thick / 2, b + (v >= 0 ? -fs * 0.4 : fs * 1.1), said(v), 'middle', ink, fs * 0.92)
      else if (s.values && stacked && Math.abs(a - b) > fs * 1.4) out += text(x + thick / 2, (a + b) / 2 + fs * 0.32, said(v), 'middle', onColor(color(j)), fs * 0.92)
    })
  }
  const under = new Array<number>(n).fill(0)
  rows.forEach((x, j) => {
    if (!lined(j)) return
    const pts: ([number, number] | null)[] = x.values.map((v, i) => { if (v === null) return null; if (stacked && s.kind === 'area') { const y = Y(under[i] + v); return [mid(i), y] } return [mid(i), Y(v)] }), runs: [number, number][][] = []
    pts.forEach((p, i) => { if (!p) return; if (i && pts[i - 1]) runs.at(-1)!.push(p); else runs.push([p]) })
    for (const run of runs) {
      const d = curve(run, !!s.smooth)
      if (s.kind === 'area') {
        const i0 = pts.indexOf(run[0]), floor = stacked ? run.map((_, k) => [run[k][0], Y(under[i0 + k])] as [number, number]).reverse() : null
        out += `<path d="${d}${floor ? `L${floor.map((q) => q.map(r1).join(' ')).join('L')}` : `L${r1(run.at(-1)![0])} ${r1(base)}L${r1(run[0][0])} ${r1(base)}`}Z" fill="${color(j)}" fill-opacity="${stacked ? 0.75 : 0.16}"/>`
      }
      out += `<path d="${d}" fill="none" stroke="${color(j)}" stroke-width="2.200" stroke-linejoin="round" stroke-linecap="round"/>`
      if (n <= 31 || run.length === 1) out += run.map(([a, b]) => `<circle cx="${r1(a)}" cy="${r1(b)}" r="3.500" fill="${color(j)}" stroke="${o.back ?? '#ffffff'}" stroke-width="1.500"/>`).join('')
    }
    if (s.values && (rows.length === 1 || bars.length)) x.values.forEach((v, i) => { const p = pts[i]; if (p && v !== null && i % every === 0) out += text(p[0], p[1] - fs * 0.8, said(v), 'middle', ink, fs * 0.92) })
    if (stacked && s.kind === 'area') x.values.forEach((v, i) => { under[i] += v ?? 0 })
  })
  return done((x, y) => { const i = Math.floor((x - left) / slot); return i >= 0 && i < n && y >= top - fs * 2 && y <= h ? { x: mid(i), y, title: s.labels[i], rows: tipRows(i) } : null })

  function tipRows(i: number): Tip['rows'] { return rows.map((x, j) => ({ color: color(j), name: x.name, text: x.values[i] === null ? 'empty' : said(x.values[i]!) })).slice(0, 12) }
  /** A bar with round corners at the end that carries the value. */
  function capped(a: number, side: number, b: number, thick: number, fill: string, lying: boolean, rounded: boolean): string {
    const len = Math.max(Math.abs(b - a), 0.6), way = b >= a ? 1 : -1, r = rounded ? Math.min(4, thick / 2, len) : 0, e = a + way * len, gap = rounded ? 0 : Math.min(1, len / 3)
    const P = (along: number, across: number) => (lying ? `${r1(along)} ${r1(side + across)}` : `${r1(side + across)} ${r1(along)}`)
    return `<path d="M${P(a, 0)}L${P(e - way * (r + gap), 0)}Q${P(e - way * gap, 0)} ${P(e - way * gap, r)}L${P(e - way * gap, thick - r)}Q${P(e - way * gap, thick)} ${P(e - way * (r + gap), thick)}L${P(a, thick)}Z" fill="${fill}"/>`
  }
}
function curve(p: [number, number][], smooth: boolean): string {
  if (!smooth || p.length < 3) return `M${p.map((q) => q.map(r1).join(' ')).join('L')}`
  // Steepness that never overshoots a value.
  const dx = p.slice(1).map((q, i) => q[0] - p[i][0]), m = p.slice(1).map((q, i) => (q[1] - p[i][1]) / dx[i]), t = p.map((_, i) => (i === 0 ? m[0] : i === p.length - 1 ? m[i - 1] : m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i])))
  return p.slice(1).reduce((d, q, i) => `${d}C${r1(p[i][0] + dx[i] / 3)} ${r1(p[i][1] + (t[i] * dx[i]) / 3)} ${r1(q[0] - dx[i] / 3)} ${r1(q[1] - (t[i + 1] * dx[i]) / 3)} ${r1(q[0])} ${r1(q[1])}`, `M${r1(p[0][0])} ${r1(p[0][1])}`)
}
function onColor(c: string): string { const n = parseInt(c.replace('#', '').slice(0, 6), 16), f = (x: number) => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }, l = 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); return l > 0.36 ? '#1b1226' : '#ffffff' }
