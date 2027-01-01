import type { CellBorder, CellStyle } from '@/types'
import { general, isDateFormat, show } from './engine/format'
import type { Box } from './engine/parse'
import { isError, type Value } from './engine/values'
import { PX, SIZE, fontOf, widthOf, wrapText, type SheetView } from './model'

/* Draws cells. The screen, pictures and the PDF all come from here, each with its own pen. */

export const INK = '#1b1226', GRID = '#e2dcea', PAD = 5
const LINE = 1.45

export interface Pen {
  rect(x: number, y: number, w: number, h: number, color: string): void
  line(x1: number, y1: number, x2: number, y2: number, color: string, width: number, dash?: number[]): void
  shape(points: [number, number][], color: string, stroke?: number): void
  /** `x` is the left end and `y` the baseline. `k` is the size of a sheet pixel. */
  text(t: string, x: number, y: number, w: number, s: CellStyle, k: number, color: string, turn?: { angle: number; x: number; y: number }): void
  clip(x: number, y: number, w: number, h: number, draw: () => void): void
}

export function canvasPen(g: CanvasRenderingContext2D): Pen {
  return {
    rect(x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h) },
    line(x1, y1, x2, y2, color, width, dash) { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash ?? []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); if (dash) g.setLineDash([]) },
    shape(points, color, stroke) { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (stroke) { g.strokeStyle = color; g.lineWidth = stroke; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); g.lineCap = 'butt'; g.lineJoin = 'miter' } else { g.closePath(); g.fillStyle = color; g.fill() } },
    text(t, x, y, _w, s, k, color, turn) {
      g.fillStyle = color
      const font = fontOf(s, k)
      if (g.font !== font) g.font = font
      if (!turn) { g.fillText(t, x, y); return }
      g.save(); g.translate(turn.x, turn.y); g.rotate((-turn.angle * Math.PI) / 180); g.fillText(t, x, y); g.restore()
    },
    clip(x, y, w, h, draw) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); draw(); g.restore() },
  }
}

/** A number in the room there is: fewer decimals when nobody chose a format, and # when even that is too wide. */
export function fitNumber(v: Value, text: string, nf: string | undefined, font: string, room: number): string {
  if (widthOf(text, font) <= room) return text
  if (typeof v === 'number' && (!nf || nf === 'General')) for (let n = 10; n > 0; n--) { const t = general(Number(v.toPrecision(n))); if (widthOf(t, font) <= room) return t }
  return '#'.repeat(Math.max(1, Math.floor(room / Math.max(1, widthOf('#', font)))))
}

const wraps = new Map<string, string[]>()
const wrapped = (t: string, font: string, w: number): string[] => { const key = `${font}|${Math.round(w)}|${t}`, has = wraps.get(key); if (has) return has; if (wraps.size > 4000) wraps.clear(); const made = wrapText(t, font, w); wraps.set(key, made); return made }

export interface PaintOptions {
  grid: boolean
  /** Buttons such as the arrow of a dropdown. Pictures and PDFs leave them out. */
  tools?: boolean
  /** Cells with a comment, as `row,column`. */
  marks?: Set<string>
  /** A cell whose text is being changed right now. */
  skip?: { r: number; c: number } | null
}
export const TICK = 13

/** Draws the cells of `box`, with the sheet's corner at `ox`, `oy`. */
export function paintCells(pen: Pen, v: SheetView, box: Box, ox: number, oy: number, k: number, o: PaintOptions): void {
  const { rows, cols } = v, X = (c: number) => ox + cols.start[c] * k, Y = (r: number) => oy + rows.start[r] * k
  const rs: number[] = [], cs: number[] = []
  for (let r = box.r1; r <= box.r2; r++) if (rows.size(r) > 0) rs.push(r)
  for (let c = box.c1; c <= box.c2; c++) if (cols.size(c) > 0) cs.push(c)
  if (!rs.length || !cs.length) return
  const x1 = X(cs[0]), x2 = X(cs.at(-1)! + 1), y1 = Y(rs[0]), y2 = Y(rs.at(-1)! + 1)
  const merges = v.mergesIn(box), joined = (r: number, c: number) => merges.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2)
  if (o.grid) {
    for (const r of rs) pen.line(x1, Math.round(Y(r + 1)) - 0.5, x2, Math.round(Y(r + 1)) - 0.5, GRID, 1)
    for (const c of cs) pen.line(Math.round(X(c + 1)) - 0.5, y1, Math.round(X(c + 1)) - 0.5, y2, GRID, 1)
  }
  interface Todo { r: number; c: number; x: number; y: number; w: number; h: number; s: CellStyle; fill?: string; bar?: { share: number; color: string }; merged: boolean }
  const todo: Todo[] = []
  const add = (r: number, c: number, m?: Box) => {
    const look = v.model.lookAt(v, r, c), own = v.styleAt(r, c), s = look?.style ? { ...own, ...look.style } : own
    const x = Math.round(X(c)), y = Math.round(Y(r)), w = Math.round(X(m ? m.c2 + 1 : c + 1)) - x, h = Math.round(Y(m ? m.r2 + 1 : r + 1)) - y
    const plain = look?.fill ?? s.fill, fill = plain === 'none' ? undefined : plain
    if (m) pen.rect(x, y, w - 1, h - 1, '#ffffff')
    if (fill) pen.rect(x - (o.grid ? 1 : 0), y - (o.grid ? 1 : 0), w + (o.grid ? 1 : 0), h + (o.grid ? 1 : 0), fill)
    todo.push({ r, c, x, y, w, h, s, fill, bar: look?.bar, merged: !!m })
  }
  for (const m of merges) add(m.r1, m.c1, m)
  for (const r of rs) for (const c of cs) if (!merges.length || !joined(r, c)) add(r, c)

  // Text that is too long for its cell runs on over empty ones, also from cells that are out of view.
  const empty = (r: number, c: number) => { const x = v.value(r, c); return (x === null || x === '') && !joined(r, c) && !v.checkAt(r, c) }
  const beyond: Todo[] = []
  for (const r of rs) {
    for (const [from, way] of [[cs[0] - 1, -1], [cs.at(-1)! + 1, 1]] as const) for (let c = from, n = 0; n < 40 && c >= 0 && c < v.colCount; c += way, n++) {
      if (cols.size(c) === 0) continue
      if (empty(r, c)) continue
      if (typeof v.value(r, c) === 'string' && !v.mergeAt(r, c)) { const s = v.styleAt(r, c); beyond.push({ r, c, x: X(c), y: Math.round(Y(r)), w: cols.size(c) * k, h: rows.size(r) * k, s, merged: false }) }
      break
    }
  }
  for (const t of [...beyond, ...todo]) {
    if (o.skip && o.skip.r === t.r && o.skip.c === t.c) continue
    if (t.bar) pen.rect(t.x + 1, t.y + 2, Math.max(0, (t.w - 3) * t.bar.share), t.h - 5, t.bar.color)
    paintText(t)
  }
  // Borders come last, so no fill lies over them.
  for (const t of todo) {
    const { s } = t
    if (s.top) edge(t.x - 0.5, t.y - 0.5, t.x + t.w - 0.5, t.y - 0.5, s.top)
    if (s.left) edge(t.x - 0.5, t.y - 0.5, t.x - 0.5, t.y + t.h - 0.5, s.left)
    if (s.bottom) edge(t.x - 0.5, t.y + t.h - 0.5, t.x + t.w - 0.5, t.y + t.h - 0.5, s.bottom)
    if (s.right) edge(t.x + t.w - 0.5, t.y - 0.5, t.x + t.w - 0.5, t.y + t.h - 0.5, s.right)
  }

  function edge(a: number, b: number, c: number, d: number, l: CellBorder): void {
    const w = Math.max(1, (l.kind === 'thick' ? 3 : l.kind === 'medium' ? 2 : 1) * Math.min(k, 1.5))
    if (l.kind === 'double') { const flat = b === d; for (const n of [-1, 1]) pen.line(a + (flat ? 0 : n), b + (flat ? n : 0), c + (flat ? 0 : n), d + (flat ? n : 0), l.color, 1); return }
    pen.line(a, b, c, d, l.color, w, l.kind === 'dashed' ? [4, 3] : l.kind === 'dotted' ? [1, 2] : undefined)
  }

  function paintText(t: Todo): void {
    const { r, c, s } = t, value = v.value(r, c), check = v.checks.size ? v.checkAt(r, c) : undefined, pad = PAD * k
    if (o.marks?.has(`${r},${c}`)) pen.shape([[t.x + t.w - 8, t.y], [t.x + t.w - 1, t.y], [t.x + t.w - 1, t.y + 7]], '#ff8a3d')
    if (check?.kind === 'checkbox' && (typeof value === 'boolean' || value === null)) {
      const a = TICK * k, bx = s.align === 'left' ? t.x + pad : s.align === 'right' ? t.x + t.w - pad - a : t.x + (t.w - a) / 2, by = t.y + (t.h - a) / 2
      if (value) { pen.rect(bx, by, a, a, s.color ?? '#7100d6'); pen.shape([[bx + a * 0.22, by + a * 0.52], [bx + a * 0.43, by + a * 0.73], [bx + a * 0.8, by + a * 0.3]], '#ffffff', Math.max(1.2, 1.8 * k)) }
      else { pen.rect(bx, by, a, a, '#8a7d9c'); pen.rect(bx + 1, by + 1, a - 2, a - 2, '#ffffff') }
      return
    }
    let right = t.x + t.w - pad
    if (check?.kind === 'list' && o.tools) { const a = right - 8 * k, m = t.y + t.h - 12 * k; pen.shape([[a, m - 2 * k], [a + 8 * k, m - 2 * k], [a + 4 * k, m + 3 * k]], '#8a7d9c'); right = a - 3 * k }
    if (check && value !== null && check.action === 'warn' && v.refuses(r, c, value)) pen.shape([[t.x + t.w - 7, t.y], [t.x + t.w - 1, t.y], [t.x + t.w - 1, t.y + 6]], '#c2312b')
    if (value === null || value === '') return
    const f = v.filter && o.tools && v.place(v.filter.range)
    if (f && r === f.r1 && c >= f.c1 && c <= f.c2) right -= 18 * k
    const { text, color: said } = show(value, s.nf), num = typeof value === 'number', font = fontOf(s, k), left = t.x + pad, room = right - left
    const align = s.align ?? (num ? 'right' : typeof value === 'boolean' || isError(value) ? 'center' : 'left')
    const color = said ?? s.color ?? (isError(value) ? '#c2312b' : INK), size = (s.size ?? SIZE) * PX * k, line = size * LINE
    if (s.angle && text) {
      const w = widthOf(text, font), rad = (s.angle * Math.PI) / 180, tall = Math.abs(Math.sin(rad)) * w
      const px = align === 'left' ? left + size / 2 : align === 'right' ? right - size / 2 : t.x + t.w / 2, py = s.valign === 'top' ? t.y + pad + tall / 2 : s.valign === 'middle' ? t.y + t.h / 2 : t.y + t.h - pad - tall / 2
      pen.clip(t.x, t.y, t.w - 1, t.h - 1, () => pen.text(text, -w / 2, size * 0.35, w, s, k, color, { angle: s.angle!, x: px, y: py }))
      return
    }
    const lines = text === null ? [fitNumber(null, '#'.repeat(200), 'x', font, room)] : num ? [fitNumber(value, text, s.nf, font, room)] : s.wrap ? wrapped(text, font, Math.max(8, room)) : text.split('\n')
    const high = lines.length * line, top = s.valign === 'top' ? t.y + 2 * k : s.valign === 'middle' ? t.y + (t.h - high) / 2 : t.y + t.h - high - 2 * k
    const y0 = high > t.h ? Math.min(top, s.valign === 'bottom' || !s.valign ? top : t.y) : top
    const wide = Math.max(...lines.map((l) => widthOf(l, font)))
    // How far it may run on to either side.
    let from = t.x, to = t.x + t.w - 1
    if (wide > room && !num && !s.wrap && !t.merged && typeof value === 'string') {
      const over = align === 'center' ? (wide - room) / 2 : wide - room
      if (align !== 'right') for (let x = c + 1, need = over; need > 0 && x < v.colCount && empty(r, x); x++) { need -= cols.size(x) * k; to += cols.size(x) * k }
      if (align !== 'left') for (let x = c - 1, need = over; need > 0 && x >= 0 && empty(r, x); x--) { need -= cols.size(x) * k; from -= cols.size(x) * k }
    }
    from = Math.max(from, x1); to = Math.min(to, x2)
    if (to <= from) return
    const draw = () => lines.forEach((l, i) => {
      if (!l) return
      const w = widthOf(l, font), x = align === 'left' ? left : align === 'right' ? right - w : left + (room - w) / 2, y = y0 + i * line + line * 0.72
      pen.text(l, x, y, w, s, k, color)
      if (s.underline) pen.line(x, y + size * 0.14, x + w, y + size * 0.14, color, Math.max(1, size / 14))
      if (s.strike) pen.line(x, y - size * 0.28, x + w, y - size * 0.28, color, Math.max(1, size / 14))
    })
    // The lines between cells stop where text runs over them.
    if (o.grid && to - from > t.w + 1 && !t.fill) for (let x = Math.max(c, cs[0]); x < v.colCount && X(x + 1) < to - 1; x++) if (X(x + 1) > from) pen.rect(Math.round(X(x + 1)) - 1, t.y, 1, t.h - 1, v.styleAt(r, x).fill ?? '#ffffff')
    if (wide > room || high > t.h) pen.clip(from, t.y, to - from, t.h - 1, draw); else draw()
  }
}

/** The part of a sheet that holds something, with merged cells and charts. */
export function usedBox(v: SheetView): Box | null {
  const u = v.calc.used(), b: Box = { r1: 0, c1: 0, r2: u.r, c2: u.c }
  for (const m of v.mergesIn({ r1: 0, c1: 0, r2: v.rowCount - 1, c2: v.colCount - 1 })) { b.r2 = Math.max(b.r2, m.r2); b.c2 = Math.max(b.c2, m.c2) }
  for (const c of v.charts.values()) { b.r2 = Math.max(b.r2, v.rows.at(c.y + c.h - 1)); b.c2 = Math.max(b.c2, v.cols.at(c.x + c.w - 1)) }
  return b.r2 < 0 || b.c2 < 0 ? null : b
}
export function paintBox(v: SheetView, box: Box, k: number, grid = !v.noGrid): HTMLCanvasElement {
  const w = (v.cols.start[box.c2 + 1] - v.cols.start[box.c1]) * k, h = (v.rows.start[box.r2 + 1] - v.rows.start[box.r1]) * k, c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w) + 1); c.height = Math.max(1, Math.ceil(h) + 1)
  const g = c.getContext('2d')!, pen = canvasPen(g)
  pen.rect(0, 0, c.width, c.height, '#ffffff')
  g.translate(1, 1)
  if (grid) { pen.line(0, -0.5, w, -0.5, GRID, 1); pen.line(-0.5, 0, -0.5, h, GRID, 1) }
  paintCells(pen, v, box, -v.cols.start[box.c1] * k, -v.rows.start[box.r1] * k, k, { grid })
  return c
}
export { isDateFormat }
