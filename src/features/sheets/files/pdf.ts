import { Fonts, drawText, withColor } from '@/features/documents/exportPdf'
import type { CellStyle } from '@/types'
import { parseColor, toHex } from '@/utils/color'
import type { Box } from '../engine/parse'
import { PX, SIZE, type SheetView } from '../model'
import { paintCells, type Pen } from '../paint'
import { chartImage } from '../picture'
import { drawPlot, readChart } from '../plot'

/* Pages for printing. Text stays text, so it can be searched and copied. */

export const PAPERS = { a4: { name: 'A4', w: 210, h: 297 }, letter: { name: 'Letter', w: 215.9, h: 279.4 }, a3: { name: 'A3', w: 297, h: 420 }, legal: { name: 'Legal', w: 215.9, h: 355.6 } } as const
export interface Layout { paper: keyof typeof PAPERS; wide: boolean; fit: 'width' | 'page' | 'none'; grid: boolean; repeat: boolean; footer: boolean }
const MM = 96 / 25.4, PT = 0.75, EDGE = 12 * MM, FOOT = 7 * MM, LIMIT = 1000

export interface Leaf { v: SheetView; box: Box; head: number; k: number }

/** Cuts a sheet into pages between rows and columns, and not through a chart that fits on one page. */
export function leaves(v: SheetView, b: Box, o: Layout): Leaf[] {
  const p = PAPERS[o.paper], pw = (o.wide ? p.h : p.w) * MM - 2 * EDGE, ph = (o.wide ? p.w : p.h) * MM - 2 * EDGE - (o.footer ? FOOT : 0), X = v.cols.start, Y = v.rows.start
  const wide = X[b.c2 + 1] - X[b.c1], high = Y[b.r2 + 1] - Y[b.r1], k = o.fit === 'none' ? 1 : Math.max(0.25, Math.min(1, pw / wide, o.fit === 'page' ? ph / high : 1)), charts = [...v.charts.values()]
  const top = o.repeat && b.r1 === 0 && v.freezeRows > 0 && v.freezeRows <= b.r2 && Y[v.freezeRows] * k < ph / 2 ? v.freezeRows : 0
  const cut = (from: number, to: number, S: ArrayLike<number>, room: (first: boolean) => number, spans: [number, number][]): [number, number][] => {
    const out: [number, number][] = []
    for (let a = from; a <= to;) {
      const max = room(out.length === 0) / k + 0.5
      let z = a
      while (z < to && S[z + 2] - S[a] <= max) z++
      if (z < to) for (const [s, e] of spans) if (s < S[z + 1] - 1 && e > S[z + 1] + 1 && s > S[a] + 1 && e - s <= max) { let n = z; while (n > a && S[n] > s) n--; if (n > a) z = Math.min(z, n - 1) }
      out.push([a, z]); a = z + 1
    }
    return out
  }
  const cols = cut(b.c1, b.c2, X, () => pw, charts.map((c) => [c.x, c.x + c.w])), rows = cut(b.r1, b.r2, Y, (first) => ph - (first ? 0 : Y[top] * k), charts.map((c) => [c.y, c.y + c.h]))
  return cols.flatMap(([c1, c2]) => rows.map(([r1, r2], i) => ({ v, box: { r1, c1, r2, c2 }, head: i && r1 >= top ? top : 0, k }))).filter((l) => X[l.box.c2 + 1] > X[l.box.c1] && Y[l.box.r2 + 1] > Y[l.box.r1])
}

type Step = { t: 'draw'; go: () => void } | { t: 'text'; go: () => Promise<void> }

export async function sheetPdf(parts: { v: SheetView; box: Box }[], title: string, o: Layout, run: { signal: AbortSignal; onProgress: (f: number, label: string) => void }): Promise<{ blob: Blob; pages: number }> {
  const all = parts.flatMap((p) => leaves(p.v, p.box, o)), p = PAPERS[o.paper], size: [number, number] = [(o.wide ? p.h : p.w) * MM * PT, (o.wide ? p.w : p.h) * MM * PT], way = o.wide ? 'landscape' : 'portrait'
  if (!all.length) throw new Error('There is nothing to print.')
  if (all.length > LIMIT) throw new Error(`That would be ${all.length.toLocaleString('en')} pages. Select fewer cells, or fit the columns on one page.`)
  const { jsPDF } = await import('jspdf'), pdf = new jsPDF({ unit: 'pt', format: size, orientation: way, compress: true, putOnlyUsedFonts: true }), fonts = new Fonts(pdf)
  pdf.setProperties({ title, creator: 'CANVIO' })
  let steps: Step[] = []
  const draw = (go: () => void) => { steps.push({ t: 'draw', go }) }
  const fontFor = (s: CellStyle, k: number) => ({ family: s.font ?? 'Poppins', css: `"${s.font ?? 'Poppins'}", Poppins, sans-serif`, weight: s.bold ? 700 : 400, italic: !!s.italic, size: (s.size ?? SIZE) * PX * k })
  const pen: Pen = {
    rect: (x, y, w, h, color) => { if (w > 0 && h > 0) draw(() => withColor(pdf, color, () => pdf.rect(x * PT, y * PT, w * PT, h * PT, 'F'))) },
    line: (x1, y1, x2, y2, color, width, dash) => draw(() => withColor(pdf, color, () => { pdf.setLineWidth(width * PT * 0.8); pdf.setLineDashPattern(dash ? dash.map((d) => d * PT) : [], 0); pdf.line(x1 * PT, y1 * PT, x2 * PT, y2 * PT, 'S'); if (dash) pdf.setLineDashPattern([], 0) })),
    shape: (points, color, stroke) => draw(() => withColor(pdf, color, () => { const [[x, y], ...rest] = points; if (stroke) pdf.setLineWidth(stroke * PT); pdf.lines(rest.map(([a, b], i) => [(a - points[i][0]) * PT, (b - points[i][1]) * PT]), x * PT, y * PT, [1, 1], stroke ? 'S' : 'F', !stroke) })),
    text: (t, x, y, w, s, k, color, turn) => steps.push({ t: 'text', go: async () => {
      const font = fontFor(s, k)
      if (!turn) return drawText(pdf, fonts, { type: 'text', x, y, w, text: t, font, color, space: false })
      const rad = (-turn.angle * Math.PI) / 180, X = turn.x + x * Math.cos(rad) - y * Math.sin(rad), Y = turn.y + x * Math.sin(rad) + y * Math.cos(rad), pick = await fonts.pick(font, t)
      if (pick) {
        const c = toHex(parseColor(color) ?? { r: 0, g: 0, b: 0, a: 1 }), pt = font.size * PT
        let along = 0
        pdf.setTextColor(c); pdf.setFontSize(pt)
        for (const q of pick.parts) { pdf.setFont(q.name, 'normal'); if (pick.bold) { pdf.setDrawColor(c); pdf.setLineWidth(pt / 28) } pdf.text(q.text, X * PT + along * Math.cos(rad), Y * PT + along * Math.sin(rad), { angle: turn.angle, renderingMode: pick.bold ? 'fillThenStroke' : 'fill' }); along += pdf.getStringUnitWidth(q.text) * pt }
        return
      }
      const side = Math.ceil(w + font.size * 3), z = 4, cv = document.createElement('canvas'); cv.width = cv.height = side * z
      const g = cv.getContext('2d')!; g.scale(z, z); g.translate(side / 2, side / 2); g.rotate(rad); g.font = `${font.italic ? 'italic ' : ''}${font.weight} ${font.size}px ${font.css}`; g.fillStyle = color; g.fillText(t, x, y)
      pdf.addImage(cv.toDataURL('image/png'), 'PNG', (turn.x - side / 2) * PT, (turn.y - side / 2) * PT, side * PT, side * PT, undefined, 'FAST')
    } }),
    clip: (x, y, w, h, inside) => { draw(() => { pdf.saveGraphicsState(); pdf.rect(x * PT, y * PT, w * PT, h * PT, null as unknown as undefined); pdf.clip(); pdf.discardPath() }); inside(); draw(() => { pdf.restoreGraphicsState() }) },
  }
  const pictures = new Map<string, string>()
  for (let i = 0; i < all.length; i++) {
    run.signal.throwIfAborted()
    run.onProgress(0.95 * (i / all.length), `Page ${i + 1} of ${all.length}`)
    await new Promise((ok) => setTimeout(ok))
    if (i) pdf.addPage(size, way)
    const { v, box, head, k } = all[i], X = v.cols.start, Y = v.rows.start, top = EDGE + (head ? Y[head] * k : 0), wide = (X[box.c2 + 1] - X[box.c1]) * k, high = (Y[box.r2 + 1] - Y[box.r1]) * k, ox = EDGE - X[box.c1] * k, oy = top - Y[box.r1] * k
    steps = []
    if (head) pen.clip(EDGE - 1, EDGE - 1, wide + 1, Y[head] * k + 1, () => paintCells(pen, v, { ...box, r1: 0, r2: head - 1 }, ox, EDGE, k, { grid: o.grid }))
    pen.clip(EDGE - 1, top - 1, wide + 1, high + 1, () => paintCells(pen, v, box, ox, oy, k, { grid: o.grid }))
    if (o.grid) { pen.line(EDGE - 0.5, EDGE, EDGE - 0.5, top + high, '#e2dcea', 1); pen.line(EDGE, EDGE - 0.5, EDGE + wide, EDGE - 0.5, '#e2dcea', 1) }
    for (const s of steps) { if (s.t === 'draw') s.go(); else await s.go() }
    for (const [id, c] of v.charts) {
      const x = ox + c.x * k, y = oy + c.y * k
      if (x >= EDGE + wide || y >= top + high || x + c.w * k <= EDGE || y + c.h * k <= top) continue
      const key = `${v.id}|${id}`
      if (!pictures.has(key)) { const img = await chartImage(drawPlot(readChart(v, c), c.w, c.h, { back: '#ffffff' }).svg), cv = document.createElement('canvas'); cv.width = c.w * 3; cv.height = c.h * 3; const g = cv.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); pictures.set(key, cv.toDataURL('image/png')) }
      pdf.saveGraphicsState(); pdf.rect(EDGE * PT, top * PT, wide * PT, high * PT, null as unknown as undefined); pdf.clip(); pdf.discardPath()
      pdf.addImage(pictures.get(key)!, 'PNG', x * PT, y * PT, c.w * k * PT, c.h * k * PT, key, 'FAST'); pdf.restoreGraphicsState()
    }
    if (o.footer) {
      const font = fontFor({ size: 8 }, 1), y = size[1] / PT - EDGE + 4, page = `${i + 1} of ${all.length}`, g = document.createElement('canvas').getContext('2d')!
      g.font = `400 ${font.size}px ${font.css}`
      for (const [t, right] of [[v.name, false], [page, true]] as const) { const w = g.measureText(t).width; await drawText(pdf, fonts, { type: 'text', x: right ? size[0] / PT - EDGE - w : EDGE, y, w, text: t, font, color: '#6b6078', space: false }) }
    }
  }
  run.onProgress(0.97, 'Writing the file')
  return { blob: pdf.output('blob'), pages: all.length }
}
