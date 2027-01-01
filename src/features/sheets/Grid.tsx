import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { clamp } from '@/utils'
import { dropChart, fill, fitColumns, saveChart, sizeLines, type as typeInto } from './commands'
import { put, take } from './clipboard'
import { colName, type Box } from './engine/parse'
import { general } from './engine/format'
import { extend, gridKey, editKey, page, pasteAs, span } from './keys'
import { PX, SIZE, fontOf, widthOf, type SheetView } from './model'
import { INK, TICK, canvasPen, paintCells } from './paint'
import { drawPlot, readChart, type Tip } from './plot'
import { useSession, useSheet, type Cell, type Session } from './session'
import { canPoint, changeText, commit, point, pointed, shownRefs, startEdit } from './typing'

/* The grid. Everything in it is drawn on one canvas, so a sheet with a million cells costs no more than the
   ones on the screen. A real scrolling element lies on top, and a real text field sits at the active cell. */

export const HEAD = 24
export interface Peer { id: string; name: string; color: string; sheet?: string; cells: { r: number; c: number }[] }
interface Pane { x: number; y: number; w: number; h: number; ox: number; oy: number; box: Box }
type Spot = { on: 'cell'; r: number; c: number } | { on: 'row' | 'col'; i: number; edge?: number } | { on: 'corner' }
const BRAND = '#7100d6', NAME_FOR = 3000

/** What of a sheet is on the screen, and where. */
class Layout {
  side: number
  readonly k: number
  fw: number
  fh: number
  rows: SheetView['rows']
  cols: SheetView['cols']
  constructor(readonly v: SheetView, zoom: number, readonly w: number, readonly h: number, readonly sx: number, readonly sy: number) {
    this.k = zoom; this.rows = v.rows; this.cols = v.cols
    this.side = Math.max(38, 16 + String(v.rowCount).length * 7.5)
    this.fw = this.cols.start[Math.min(v.freezeCols, v.colCount)] * zoom; this.fh = this.rows.start[Math.min(v.freezeRows, v.rowCount)] * zoom
  }
  x(c: number): number { return this.side + this.cols.start[c] * this.k - (c >= this.v.freezeCols ? this.sx : 0) }
  y(r: number): number { return HEAD + this.rows.start[r] * this.k - (r >= this.v.freezeRows ? this.sy : 0) }
  get first(): Cell { const v = this.v; return { r: Math.max(v.freezeRows, this.rows.at((this.sy + this.fh) / this.k)), c: Math.max(v.freezeCols, this.cols.at((this.sx + this.fw) / this.k)) } }
  get last(): Cell { return { r: this.rows.at((this.sy + this.h - HEAD) / this.k), c: this.cols.at((this.sx + this.w - this.side) / this.k) } }
  panes(): Pane[] {
    const { v, first: f, last: l, side, fw, fh, w, h, sx, sy } = this, out: Pane[] = [], x0 = side + fw, y0 = HEAD + fh, fr = v.freezeRows, fc = v.freezeCols
    if (x0 < w && y0 < h && f.r < v.rowCount && f.c < v.colCount) out.push({ x: x0, y: y0, w: w - x0, h: h - y0, ox: side - sx, oy: HEAD - sy, box: { r1: f.r, c1: f.c, r2: l.r, c2: l.c } })
    if (fr && x0 < w) out.push({ x: x0, y: HEAD, w: w - x0, h: fh, ox: side - sx, oy: HEAD, box: { r1: 0, r2: fr - 1, c1: f.c, c2: l.c } })
    if (fc && y0 < h) out.push({ x: side, y: y0, w: fw, h: h - y0, ox: side, oy: HEAD - sy, box: { r1: f.r, r2: l.r, c1: 0, c2: fc - 1 } })
    if (fr && fc) out.push({ x: side, y: HEAD, w: fw, h: fh, ox: side, oy: HEAD, box: { r1: 0, r2: fr - 1, c1: 0, c2: fc - 1 } })
    return out
  }
  col(px: number): number { return this.cols.at((px - this.side + (px - this.side < this.fw ? 0 : this.sx)) / this.k) }
  row(py: number): number { return this.rows.at((py - HEAD + (py - HEAD < this.fh ? 0 : this.sy)) / this.k) }
  spot(px: number, py: number, reach = 4): Spot {
    if (px < this.side && py < HEAD) return { on: 'corner' }
    if (py < HEAD) { const i = this.col(px), left = this.x(i), right = left + this.cols.size(i) * this.k; return { on: 'col', i, edge: right - px <= reach ? i : px - left <= reach && i > 0 ? this.cols.seen(i - 1, -1) : undefined } }
    if (px < this.side) { const i = this.row(py), a = this.y(i), b = a + this.rows.size(i) * this.k; return { on: 'row', i, edge: b - py <= reach ? i : py - a <= reach && i > 0 ? this.rows.seen(i - 1, -1) : undefined } }
    return { on: 'cell', r: this.row(py), c: this.col(px) }
  }
  rect(b: Box): { x: number; y: number; w: number; h: number } { const x = this.x(b.c1), y = this.y(b.r1); return { x, y, w: this.x(b.c2) + this.cols.size(b.c2) * this.k - x, h: this.y(b.r2) + this.rows.size(b.r2) * this.k - y } }
}

interface GridProps { peers?: Peer[]; marks?: Map<string, Set<string>>; /** Locked ranges that are outlined. */ outlines?: { box: Box; color: string }[]; onSpot?: (sheet: string, r: number, c: number) => void }

export function Grid({ peers = [], marks, outlines, onSpot }: GridProps) {
  const s = useSession(), frame = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), space = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), field = useRef<HTMLTextAreaElement>(null), knob = useRef<HTMLButtonElement>(null), charts = useRef<HTMLDivElement>(null)
  const guide = useRef<HTMLDivElement>(null), at = useRef<Layout | null>(null), wish = useRef(0), drag = useRef<{ fill?: { from: Box; to: Box | null }; size?: { axis: 'row' | 'col'; i: number; px: number } }>({})
  const arrived = useRef(new Map<string, { where: string; at: number }>())
  const props = useRef({ peers, marks, outlines, onSpot }); props.current = { peers, marks, outlines, onSpot }
  const [touch, setTouch] = useState(false), spots = useRef(new Map<string, [number, number]>())
  const { sheet, active, editing, zoom, tick } = { sheet: useSheet((x) => x.sheet), active: useSheet((x) => x.active), editing: useSheet((x) => x.editing), zoom: useSheet((x) => x.zoom), tick: useSheet((x) => x.tick) }

  const paint = useMemo(() => () => {
    wish.current = 0
    const el = scroller.current, cv = canvas.current
    if (!el || !cv || !space.current) return
    const v = s.view, st = s.get(), W = el.clientWidth, H = el.clientHeight
    if (!W || !H) return
    let l = new Layout(v, st.zoom, W, H, el.scrollLeft, el.scrollTop)
    space.current.style.width = `${l.side + v.cols.end * st.zoom + 80}px`; space.current.style.height = `${HEAD + v.rows.end * st.zoom + 60}px`
    if (el.scrollLeft !== l.sx || el.scrollTop !== l.sy) l = new Layout(v, st.zoom, W, H, el.scrollLeft, el.scrollTop)
    at.current = l
    page.rows = Math.max(1, l.last.r - l.first.r - 1)
    const dpr = Math.min(3, devicePixelRatio || 1), cw = Math.round(W * dpr), ch = Math.round(H * dpr)
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; cv.style.width = `${W}px`; cv.style.height = `${H}px` }
    const g = cv.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    draw(g, s, l, { ...props.current, named: new Set([...arrived.current].filter(([, a]) => Date.now() - a.at < NAME_FOR).map(([id]) => id)) }, drag.current)
    place(l)
  }, [s])
  const ask = useMemo(() => () => { if (!wish.current) wish.current = requestAnimationFrame(paint) }, [paint])
  // Somebody's name shows for a moment after they move, so it doesn't stay over the cell above.
  useEffect(() => {
    const m = arrived.current; let moved = false
    for (const id of m.keys()) if (!peers.some((p) => p.id === id)) m.delete(id)
    for (const p of peers) { const where = `${p.sheet} ${p.cells.map((c) => `${c.r}:${c.c}`)}`; if (m.get(p.id)?.where !== where) { m.set(p.id, { where, at: Date.now() }); moved = true } }
    if (moved) { ask(); setTimeout(ask, NAME_FOR + 50) }
  }, [peers, ask])

  /** Puts the text field, the charts and the touch handle where the cells are. */
  const place = (l: Layout) => {
    const st = s.get(), v = s.view, e = st.editing && st.editing.sheet === v.id ? st.editing : null, a = e ?? st.active, m = v.mergeAt(a.r, a.c) ?? { r1: a.r, r2: a.r, c1: a.c, c2: a.c }, q = l.rect(m), f = field.current
    if (f) {
      const look = v.styleAt(m.r1, m.c1), font = fontOf({ ...look, size: look.size ?? SIZE }, l.k), x = clamp(q.x, l.side, Math.max(l.side, l.w - 40)), y = clamp(q.y, HEAD, Math.max(HEAD, l.h - 20))
      f.style.left = `${x - 1}px`; f.style.top = `${y - 1}px`
      if (e) {
        const formula = e.text[0] === '=', lines = e.text.split('\n'), need = Math.max(...lines.map((t) => widthOf(t, font))) + 16, w = clamp(Math.max(q.w + 1, need), 30, Math.max(60, l.w - x - 4)), line = (look.size ?? SIZE) * PX * 1.45 * l.k, rows = lines.reduce((n, t) => n + Math.max(1, Math.ceil((widthOf(t, font) + 12) / w)), 0)
        Object.assign(f.style, { width: `${w}px`, height: `${Math.min(l.h - y - 4, Math.max(q.h + 1, rows * line + 6))}px`, font, lineHeight: `${line}px`, color: look.color ?? INK, background: look.fill ?? '#fff', textAlign: formula ? 'left' : look.align ?? 'left', opacity: '1' })
      } else Object.assign(f.style, { width: `${Math.max(10, Math.min(q.w, l.w - x))}px`, height: `${Math.max(10, Math.min(q.h, 60))}px`, opacity: '0' })
    }
    const b = s.range, z = l.rect(b), kn = knob.current
    if (kn) { const x = z.x + z.w, y = z.y + z.h, seen = x > l.side && y > HEAD && x < l.w && y < l.h; kn.style.transform = `translate(${x - 14}px, ${y - 14}px)`; kn.style.visibility = seen ? 'visible' : 'hidden' }
    const box = charts.current
    if (box) {
      const inn = box.firstElementChild as HTMLElement, fx = l.sx > 0 ? l.fw : 0, fy = l.sy > 0 ? l.fh : 0
      box.style.clipPath = `inset(${HEAD + fy}px 0 0 ${l.side + fx}px)`
      inn.style.transform = `translate(${l.side - l.sx}px, ${HEAD - l.sy}px) scale(${l.k})`
    }
  }

  /* Following what happens */

  useLayoutEffect(() => { ask() })
  // Before the first paint, so the keyboard is in the grid as soon as it is there.
  useLayoutEffect(() => {
    const el = scroller.current!, ro = new ResizeObserver(() => { cancelAnimationFrame(wish.current); paint() }), off = s.store.subscribe(ask)
    ro.observe(el)
    let off2 = false
    void document.fonts.ready.then(() => { if (!off2) { ask() } })
    const loaded = () => { s.view.remeasure(); ask() }
    document.fonts.addEventListener('loadingdone', loaded)
    s.reveal = (r, c) => {
      paint()
      const l = at.current; if (!l) return
      const v = s.view, m = v.mergeAt(r, c) ?? { r1: r, r2: r, c1: c, c2: c }
      if (c >= v.freezeCols) { const x = l.cols.start[m.c1] * l.k, x2 = l.cols.start[m.c2 + 1] * l.k, room = l.w - l.side; if (x < l.sx + l.fw || x2 - x > room - l.fw) el.scrollLeft = x - l.fw; else if (x2 > l.sx + room) el.scrollLeft = x2 - room + 1 }
      if (r >= v.freezeRows) { const y = l.rows.start[m.r1] * l.k, y2 = l.rows.start[m.r2 + 1] * l.k, room = l.h - HEAD; if (y < l.sy + l.fh || y2 - y > room - l.fh) el.scrollTop = y - l.fh; else if (y2 > l.sy + room) el.scrollTop = y2 - room + 1 }
      ask()
    }
    s.focus = () => field.current?.focus({ preventScroll: true })
    return () => { off2 = true; ro.disconnect(); off(); cancelAnimationFrame(wish.current); wish.current = 0; document.fonts.removeEventListener('loadingdone', loaded); s.reveal = () => undefined; s.focus = () => undefined }
  }, [s, ask, paint])
  // Every sheet remembers how far it was scrolled.
  useLayoutEffect(() => {
    const el = scroller.current!, was = spots.current.get(sheet) ?? [0, 0]
    paint(); el.scrollLeft = was[0]; el.scrollTop = was[1]; paint()
    if (!matchMedia('(pointer: coarse)').matches && !document.querySelector('dialog[open]') && !s.get().editing) s.focus()
  }, [sheet, paint, s])
  useEffect(() => { props.current.onSpot?.(sheet, active.r, active.c) }, [sheet, active])

  // The field shows the text, and the cursor goes where a click or a suggestion put it.
  useLayoutEffect(() => {
    const f = field.current
    if (!editing || !f || document.activeElement !== f) return
    if (f.selectionStart !== editing.at[0] || f.selectionEnd !== editing.at[1]) f.setSelectionRange(editing.at[0], editing.at[1])
  }, [editing])
  useEffect(() => { if (editing?.in === 'cell' && document.activeElement !== field.current) { field.current?.focus({ preventScroll: true }); field.current?.setSelectionRange(editing.at[0], editing.at[1]) } }, [editing?.in, editing?.r, editing?.c]) // eslint-disable-line react-hooks/exhaustive-deps

  /* The mouse */

  const where = (e: { clientX: number; clientY: number }) => { const b = scroller.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
  /** Follows the pointer until it is let go, and scrolls when it leaves the grid. */
  const follow = (move: (x: number, y: number) => void, up?: () => void) => {
    let last = { clientX: 0, clientY: 0 }, on = false, timer = 0
    const el = scroller.current!
    const run = () => {
      timer = 0
      const l = at.current!, p = where(last), dx = p.x > l.w - 6 ? p.x - l.w + 14 : p.x < l.side && l.sx ? p.x - l.side - 8 : 0, dy = p.y > l.h - 6 ? p.y - l.h + 14 : p.y < HEAD && l.sy ? p.y - HEAD - 8 : 0
      if (dx || dy) { el.scrollLeft += clamp(dx, -60, 60); el.scrollTop += clamp(dy, -60, 60); paint(); timer = requestAnimationFrame(run) }
      const now = at.current!
      move(clamp(p.x, now.side + 1, now.w - 2), clamp(p.y, HEAD + 1, now.h - 2))
    }
    const moved = (e: PointerEvent) => { last = e; on = true; if (!timer) run() }
    const end = () => { removeEventListener('pointermove', moved); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); cancelAnimationFrame(timer); up?.(); ask() }
    addEventListener('pointermove', moved); addEventListener('pointerup', end); addEventListener('pointercancel', end)
    return () => on
  }
  const handleAt = (x: number, y: number): boolean => { const l = at.current!, { ranges, editing: e, chart } = s.get(); if (s.readOnly || e || chart || ranges.length > 1) return false; const q = l.rect(ranges[0]); return Math.abs(x - q.x - q.w) <= 6 && Math.abs(y - q.y - q.h) <= 6 }
  /** Small things in a cell that can be pressed. */
  const press = (r: number, c: number, x: number, y: number): boolean => {
    const l = at.current!, v = s.view, m = v.mergeAt(r, c), q = l.rect(m ?? { r1: r, r2: r, c1: c, c2: c }), f = v.filter && v.place(v.filter.range)
    if (f && r === f.r1 && c >= f.c1 && c <= f.c2 && x > q.x + q.w - 20 && y > q.y + q.h - 22) { if (!s.readOnly) s.set({ over: { kind: 'filter', r, c } }); return true }
    const k = v.checkAt(r, c)
    if (!k || s.readOnly) return false
    if (k.kind === 'list' && x > q.x + q.w - 18 * l.k) { s.go(r, c, false); s.set({ over: { kind: 'list', r: m?.r1 ?? r, c: m?.c1 ?? c } }); return true }
    if (k.kind === 'checkbox') { const a = TICK * l.k + 6, mid = q.x + q.w / 2, al = v.styleAt(r, c).align; if (al === 'left' ? x < q.x + a + 6 : al === 'right' ? x > q.x + q.w - a - 6 : Math.abs(x - mid) < a / 2 + 2) { s.go(r, c, false); tickBox(s); return true } }
    return false
  }
  const down = (e: React.PointerEvent) => {
    const { x, y } = where(e), l = at.current
    if (!l || x > l.w || y > l.h) return
    setTouch(e.pointerType === 'touch')
    if (e.pointerType === 'touch') return
    const t = l.spot(x, y), v = s.view, right = e.button === 2
    e.preventDefault()
    s.set({ over: null })
    if (e.button > 0 && !right) return
    // Pointing at cells for a formula.
    if (!right && t.on !== 'corner' && canPoint(s)) {
      const all = (i: number, j: number): Box => (t.on === 'row' ? { r1: Math.min(i, j), r2: Math.max(i, j), c1: 0, c2: v.colCount - 1 } : { c1: Math.min(i, j), c2: Math.max(i, j), r1: 0, r2: v.rowCount - 1 })
      const was = pointed(), a: Cell = t.on === 'cell' ? (e.shiftKey && was ? was.anchor : { r: t.r, c: t.c }) : { r: t.on === 'row' ? t.i : 0, c: t.on === 'col' ? t.i : 0 }
      const to = (px: number, py: number) => { const n = at.current!; if (t.on === 'cell') point(s, span(a, { r: n.row(py), c: n.col(px) }), a); else point(s, all(t.i, t.on === 'row' ? n.row(py) : n.col(px)), a) }
      to(x, y); follow(to)
      return
    }
    if (handleAt(x, y) && !right) {
      const from = s.range
      drag.current.fill = { from, to: null }
      follow((px, py) => {
        const n = at.current!, r = n.row(py), c = n.col(px), dr = r > from.r2 ? r - from.r2 : r < from.r1 ? r - from.r1 : 0, dc = c > from.c2 ? c - from.c2 : c < from.c1 ? c - from.c1 : 0
        const far = Math.abs(n.y(r) - n.y(clamp(r, from.r1, from.r2))) >= Math.abs(n.x(c) - n.x(clamp(c, from.c1, from.c2)))
        drag.current.fill = { from, to: !dr && !dc ? null : dr && (far || !dc) ? { ...from, r1: Math.min(from.r1, r), r2: Math.max(from.r2, r) } : { ...from, c1: Math.min(from.c1, c), c2: Math.max(from.c2, c) } }
        ask()
      }, () => { const f = drag.current.fill; drag.current.fill = undefined; if (f?.to) { const to = f.to; if (s.run(() => { fill(s.view, f.from, to); return true })) s.select(to, s.get().active) } })
      return
    }
    if (t.on !== 'cell' && t.on !== 'corner' && t.edge !== undefined && !right && !s.readOnly) {
      if (!commit(s)) return
      const axis = t.on, i = t.edge, lines = axis === 'col' ? l.cols : l.rows, start = axis === 'col' ? l.x(i) : l.y(i), show = (p: number) => { const gd = guide.current!; gd.style.display = 'block'; Object.assign(gd.style, axis === 'col' ? { left: `${p}px`, top: '0', width: '2px', height: '100%' } : { top: `${p}px`, left: '0', height: '2px', width: '100%' }) }
      const size = { axis, i, px: lines.size(i) }
      drag.current.size = size
      const moved = follow((px, py) => { size.px = clamp(((axis === 'col' ? px : py) - start) / l.k, 4, 1200); show(start + size.px * l.k) }, () => {
        guide.current!.style.display = 'none'; drag.current.size = undefined
        if (!moved()) return
        const { ranges } = s.get(), whole = ranges.filter((b) => (axis === 'col' ? b.r1 === 0 && b.r2 >= s.view.rowCount - 1 : b.c1 === 0 && b.c2 >= s.view.colCount - 1)), all = whole.flatMap((b) => { const from = axis === 'col' ? b.c1 : b.r1, to = axis === 'col' ? b.c2 : b.r2; return i >= from && i <= to ? Array.from({ length: Math.min(5000, to - from + 1) }, (_, n) => from + n) : [] })
        s.run(() => sizeLines(s.view, axis, all.length ? all : [i], Math.round(size.px)))
      })
      return
    }
    if (s.get().editing && !commit(s)) return
    const { active: a, ranges } = s.get(), R = v.rowCount - 1, C = v.colCount - 1
    if (t.on === 'corner') { s.set({ ranges: [{ r1: 0, c1: 0, r2: R, c2: C }], chart: null }); s.focus(); return }
    if (t.on === 'cell') {
      if (right) { if (!s.isSelected(t.r, t.c)) s.go(t.r, t.c, false); s.focus(); return }
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey && press(t.r, t.c, x, y)) { s.focus(); return }
      if (e.shiftKey) extend(s, t, false)
      else { const m = v.mergeAt(t.r, t.c), b = m ?? { r1: t.r, r2: t.r, c1: t.c, c2: t.c }; s.select(b, { r: b.r1, c: b.c1 }, e.ctrlKey || e.metaKey) }
      s.focus()
      follow((px, py) => { const n = at.current!, to = { r: n.row(py), c: n.col(px) }, b = s.view.whole(span(s.get().active, to)), now = s.range; if (b.r1 !== now.r1 || b.r2 !== now.r2 || b.c1 !== now.c1 || b.c2 !== now.c2) extend(s, to, false) })
      return
    }
    const row = t.on === 'row', line = (i: number, j: number): Box => (row ? { r1: Math.min(i, j), r2: Math.max(i, j), c1: 0, c2: C } : { c1: Math.min(i, j), c2: Math.max(i, j), r1: 0, r2: R })
    const inLines = ranges.some((b) => (row ? b.c1 === 0 && b.c2 >= C && t.i >= b.r1 && t.i <= b.r2 : b.r1 === 0 && b.r2 >= R && t.i >= b.c1 && t.i <= b.c2))
    if (right && inLines) { s.focus(); return }
    const from = e.shiftKey ? (row ? a.r : a.c) : t.i, seen = row ? { r: t.i, c: v.cols.seen(0, 1) } : { r: v.rows.seen(0, 1), c: t.i }
    const pick = (i: number, add: boolean) => { const b = line(from, i); s.set({ active: e.shiftKey ? a : seen, ranges: add ? [...s.get().ranges, b] : [b], chart: null }) }
    pick(t.i, !e.shiftKey && (e.ctrlKey || e.metaKey)); s.focus()
    if (!right) follow((px, py) => { const n = at.current!, b = line(from, row ? n.row(py) : n.col(px)); s.set({ ranges: [...s.get().ranges.slice(0, -1), b] }) })
  }
  /** A finger scrolls. A tap selects, and a second tap on the same cell types. */
  const tap = (e: React.MouseEvent) => {
    if ((e.nativeEvent as PointerEvent).pointerType !== 'touch') return
    const { x, y } = where(e), l = at.current!, t = l.spot(x, y, 0), v = s.view
    if (x > l.w || y > l.h) return
    if (t.on === 'cell') {
      if (canPoint(s)) { point(s, { r1: t.r, r2: t.r, c1: t.c, c2: t.c }, t); return }
      const { active: a, editing: e2, chart } = s.get(), m = v.mergeAt(t.r, t.c), same = (m ? m.r1 === a.r && m.c1 === a.c : a.r === t.r && a.c === t.c) && !e2 && !chart
      if (e2 && !commit(s)) return
      if (press(t.r, t.c, x, y)) return
      if (same) startEdit(s); else s.go(t.r, t.c, false)
      return
    }
    if (s.get().editing && !commit(s)) return
    if (t.on === 'corner') s.set({ ranges: [{ r1: 0, c1: 0, r2: v.rowCount - 1, c2: v.colCount - 1 }] })
    else if (t.on === 'row') s.set({ active: { r: t.i, c: 0 }, ranges: [{ r1: t.i, r2: t.i, c1: 0, c2: v.colCount - 1 }], chart: null })
    else s.set({ active: { r: 0, c: t.i }, ranges: [{ c1: t.i, c2: t.i, r1: 0, r2: v.rowCount - 1 }], chart: null })
  }
  const twice = (e: React.MouseEvent) => {
    const { x, y } = where(e), l = at.current!, t = l.spot(x, y), v = s.view
    if (x > l.w || y > l.h || s.readOnly) return
    if (t.on === 'col' && t.edge !== undefined) {
      const near = t.edge, b = s.range, many = b.r1 === 0 && b.r2 >= v.rowCount - 1 && near >= b.c1 && near <= b.c2
      s.run(() => fitColumns(v, many ? Array.from({ length: b.c2 - b.c1 + 1 }, (_, i) => b.c1 + i) : [near])); return
    }
    if (t.on === 'row' && t.edge !== undefined) { s.run(() => sizeLines(v, 'row', [t.edge!], null)); return }
    if (handleAt(x, y)) {
      // Fills down as far as the column beside it goes.
      const b = s.range, side = b.c1 > 0 && v.value(b.r1, b.c1 - 1) !== null ? b.c1 - 1 : b.c2 + 1 < v.colCount && v.value(b.r1, b.c2 + 1) !== null ? b.c2 + 1 : -1
      let r = b.r2; if (side >= 0) while (r + 1 < v.rowCount && v.value(r + 1, side) !== null) r++
      if (r > b.r2) { const to = { ...b, r2: r }; if (s.run(() => { fill(v, b, to); return true })) s.select(to, s.get().active) }
      return
    }
    if (t.on === 'cell' && !s.get().editing && v.checkAt(t.r, t.c)?.kind !== 'checkbox') startEdit(s)
  }
  const hover = (e: React.PointerEvent) => {
    const l = at.current, el = scroller.current!
    if (!l || e.buttons) return
    const { x, y } = where(e), t = l.spot(x, y)
    el.style.cursor = handleAt(x, y) ? 'crosshair' : t.on === 'col' ? (t.edge !== undefined && !s.readOnly ? 'col-resize' : 'default') : t.on === 'row' ? (t.edge !== undefined && !s.readOnly ? 'row-resize' : 'default') : t.on === 'corner' ? 'default' : 'cell'
    let say = ''
    if (t.on === 'cell') {
      const v = s.view, val = v.value(t.r, t.c)
      if (val && typeof val === 'object') say = `${val.code}: ${val.why}`
      else { const p = props.current.peers.find((q) => q.sheet === v.id && q.cells.some((d) => d.r === t.r && d.c === t.c)); if (p) say = p.name }
    }
    if (el.title !== say) el.title = say
  }
  const menu = (e: React.MouseEvent) => {
    e.preventDefault()
    const l = at.current, { x, y } = where(e)
    if (!l || x > l.w || y > l.h) return
    const t = l.spot(x, y)
    if (t.on === 'cell' && touch && !s.isSelected(t.r, t.c)) s.go(t.r, t.c, false)
    s.set({ over: { kind: 'menu', x: e.clientX, y: e.clientY, on: t.on === 'corner' ? 'cell' : t.on } })
  }
  const grow = (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); follow((x, y) => { const n = at.current!; extend(s, { r: n.row(y), c: n.col(x) }, false) }) }

  useEffect(() => { if (import.meta.env.DEV && frame.current) Object.assign(frame.current, { __grid: { s, at } }) }, [s])
  const v = s.view, value = v.text(active.r, active.c), name = `${colName(active.c)}${active.r + 1}`
  void tick; void zoom
  const typing = editing && editing.sheet === sheet
  return (
    <div ref={frame} className="paper relative min-h-0 min-w-0 flex-1 select-none overflow-hidden bg-[#f4f1f8]" data-testid="grid" data-sheet={sheet} onKeyDown={(e) => { if (e.target === field.current) return; if (s.get().chart && !(e.target as HTMLElement).closest('input,textarea,select,[role=dialog]') && gridKey(s, e)) e.preventDefault() }}>
      <canvas ref={canvas} className="pointer-events-none absolute left-0 top-0" aria-hidden />
      <div ref={scroller} className="sheet-scroll absolute inset-0 overflow-auto" style={{ overflowAnchor: 'none', overscrollBehavior: 'contain' }} onScroll={() => { const el = scroller.current!; spots.current.set(s.get().sheet, [el.scrollLeft, el.scrollTop]); cancelAnimationFrame(wish.current); paint() }}
        onPointerDown={down} onClick={tap} onDoubleClick={twice} onPointerMove={hover} onContextMenu={menu} tabIndex={-1}>
        <div ref={space} />
      </div>
      <div ref={charts} className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute left-0 top-0 origin-top-left"><Charts s={s} /></div></div>
      <div ref={guide} className="pointer-events-none absolute hidden bg-brand" />
      <textarea
        ref={field}
        className="absolute resize-none overflow-hidden whitespace-pre-wrap break-words border-2 border-brand px-1 py-0.5 outline-none [box-shadow:0_4px_14px_rgba(27,18,38,.16)]"
        style={{ opacity: 0, pointerEvents: typing && editing.in === 'cell' ? 'auto' : 'none', caretColor: INK }}
        aria-label={typing ? `${name}, editing` : `${name}, ${value || 'empty'}`}
        aria-roledescription="spreadsheet cell" autoComplete="off" autoCorrect="off" spellCheck={false} data-testid="cell-field"
        readOnly={s.readOnly} value={typing ? editing.text : ''}
        onChange={(e) => { const t = e.target; if (s.get().editing) changeText(s, t.value, [t.selectionStart, t.selectionEnd]); else startEdit(s, { text: t.value, over: true }) }}
        onSelect={(e) => { const t = e.currentTarget, now = s.get().editing; if (now && document.activeElement === t && t.value === now.text && (now.at[0] !== t.selectionStart || now.at[1] !== t.selectionEnd)) changeText(s, now.text, [t.selectionStart, t.selectionEnd]) }}
        onKeyDown={(e) => { if (s.get().editing ? editKey(s, e) : gridKey(s, e)) { e.preventDefault(); e.stopPropagation() } }}
        onPointerDown={() => { const now = s.get().editing; if (now) s.set({ editing: { ...now, over: false } }) }}
        onCopy={(e) => { if (s.get().editing) return; e.preventDefault(); give(e, take(s, false)) }}
        onCut={(e) => { if (s.get().editing) return; e.preventDefault(); give(e, take(s, !s.readOnly)) }}
        onPaste={(e) => { if (s.get().editing) return; e.preventDefault(); put(s, { text: e.clipboardData.getData('text/plain'), html: e.clipboardData.getData('text/html') }, pasteAs.values ? 'values' : 'all'); pasteAs.values = false }}
      />
      {touch && <button ref={knob} type="button" aria-label="Change the selection" className="absolute left-0 top-0 grid size-7 place-items-center" style={{ touchAction: 'none' }} onPointerDown={grow}><span className="size-3.5 rounded-full border-2 border-white bg-brand shadow" /></button>}
      <span className="sr-only" role="status" aria-live="polite">{typing ? '' : `${name} ${value || 'empty'}`}</span>
    </div>
  )
}
const give = (e: React.ClipboardEvent, t: { text: string; html: string } | undefined) => { if (!t) return; e.clipboardData.setData('text/plain', t.text); if (t.html) e.clipboardData.setData('text/html', t.html) }
export function tickBox(s: Session): void { const { active: a, ranges } = s.get(), v = s.view; s.run(() => typeInto(v, ranges, v.value(a.r, a.c) === true ? 'FALSE' : 'TRUE', a)) }

/* Drawing */

function draw(g: CanvasRenderingContext2D, s: Session, l: Layout, o: { peers: Peer[]; named: Set<string>; marks?: Map<string, Set<string>>; outlines?: { box: Box; color: string }[] }, drag: { fill?: { from: Box; to: Box | null } }): void {
  const { v, w: W, h: H, side, k, fw, fh } = l, st = s.get(), pen = canvasPen(g), e = st.editing?.sheet === v.id ? st.editing : null
  const endX = side + v.cols.end * k - l.sx, endY = HEAD + v.rows.end * k - l.sy
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H)
  if (endX < W) { g.fillStyle = '#f4f1f8'; g.fillRect(Math.max(side, endX), HEAD, W, H) }
  if (endY < H) { g.fillStyle = '#f4f1f8'; g.fillRect(side, Math.max(HEAD, endY), W, H) }
  const filter = v.filter && v.place(v.filter.range), chart = st.chart ? v.charts.get(st.chart) : undefined, source = chart && (!chart.sheet || chart.sheet === v.id) ? v.place(chart.range) : null
  const refs = shownRefs(s).filter((r) => r.sheet === v.id), live = pointed(), cut = st.clip?.cut?.sheet === v.id ? st.clip.cut.box : null
  for (const p of l.panes()) {
    g.save(); g.beginPath(); g.rect(p.x, p.y, p.w, p.h); g.clip()
    g.fillStyle = '#ffffff'; g.fillRect(p.x, p.y, Math.min(p.w, p.ox + v.cols.end * k - p.x), Math.min(p.h, p.oy + v.rows.end * k - p.y))
    paintCells(pen, v, p.box, p.ox, p.oy, k, { grid: !v.noGrid, tools: true, marks: o.marks?.get(v.id), skip: e })
    const rect = (b: Box) => { const x = p.ox + v.cols.start[b.c1] * k, y = p.oy + v.rows.start[b.r1] * k; return { x, y, w: v.cols.start[b.c2 + 1] * k + p.ox - x, h: v.rows.start[b.r2 + 1] * k + p.oy - y } }
    const near = (b: Box) => b.r1 <= p.box.r2 + 1 && b.r2 >= p.box.r1 - 1 && b.c1 <= p.box.c2 + 1 && b.c2 >= p.box.c1 - 1
    const frame = (b: Box, color: string, wide: number, dash?: number[], tint?: string) => { if (!near(b)) return; const q = rect(b); if (tint) { g.fillStyle = tint; g.fillRect(q.x, q.y, q.w - 1, q.h - 1) } g.strokeStyle = color; g.lineWidth = wide; g.setLineDash(dash ?? []); const x = Math.round(q.x) - (b.c1 ? 0.5 : -wide / 2), y = Math.round(q.y) - (b.r1 ? 0.5 : -wide / 2); g.strokeRect(x, y, Math.round(q.x + q.w) - 0.5 - x, Math.round(q.y + q.h) - 0.5 - y); g.setLineDash([]) }
    // Buttons of the filter.
    if (filter && filter.r1 >= p.box.r1 && filter.r1 <= p.box.r2) for (let c = Math.max(filter.c1, p.box.c1); c <= Math.min(filter.c2, p.box.c2); c++) {
      if (!v.cols.size(c)) continue
      const q = rect({ r1: filter.r1, r2: filter.r1, c1: c, c2: c }), on = !!v.filter!.rules[v.colId(c)], x = q.x + q.w - 18, y = q.y + q.h - 19
      g.fillStyle = on ? BRAND : '#ffffff'; g.strokeStyle = on ? BRAND : '#b9adc7'; g.lineWidth = 1; g.beginPath(); g.roundRect(x + 0.5, y + 0.5, 15, 15, 4); g.fill(); g.stroke()
      pen.shape([[x + 4.5, y + 6], [x + 11.5, y + 6], [x + 8, y + 10.5]], on ? '#ffffff' : '#5d4f70')
    }
    for (const h of st.found) if (h.sheet === v.id && h.r >= p.box.r1 && h.r <= p.box.r2 && h.c >= p.box.c1 && h.c <= p.box.c2) frame({ r1: h.r, r2: h.r, c1: h.c, c2: h.c }, '#e39a00', 1.5, undefined, 'rgba(255,196,0,.22)')
    for (const x of o.outlines ?? []) frame(x.box, x.color, 1.5, [5, 3], `${x.color}14`)
    if (source) frame(source, '#0f52e0', 1.5, undefined, 'rgba(15,82,224,.06)')
    if (!chart) {
      // The selection, with the active cell left clear.
      const m = v.mergeAt(st.active.r, st.active.c) ?? { r1: st.active.r, r2: st.active.r, c1: st.active.c, c2: st.active.c }, a = rect(m)
      if (!e) for (const b of st.ranges) if (near(b)) { const q = rect(b); g.beginPath(); g.rect(q.x, q.y, q.w - 1, q.h - 1); if (m.r1 >= b.r1 && m.r2 <= b.r2 && m.c1 >= b.c1 && m.c2 <= b.c2) g.rect(a.x, a.y, a.w - 1, a.h - 1); g.fillStyle = 'rgba(113,0,214,.09)'; g.fill('evenodd') }
      if (!e) { for (const b of st.ranges) if (st.ranges.length > 1 || b.r1 !== m.r1 || b.r2 !== m.r2 || b.c1 !== m.c1 || b.c2 !== m.c2) frame(b, BRAND, 1); frame(m, BRAND, 2) }
      if (!e && !s.readOnly && st.ranges.length === 1 && near(st.ranges[0])) { const q = rect(st.ranges[0]), x = Math.round(q.x + q.w), y = Math.round(q.y + q.h); g.fillStyle = '#ffffff'; g.fillRect(x - 5, y - 5, 9, 9); g.fillStyle = BRAND; g.fillRect(x - 4, y - 4, 7, 7) }
    }
    if (cut) frame(cut, BRAND, 1.5, [5, 4])
    else if (st.clip?.shown?.sheet === v.id) frame(st.clip.shown.box, BRAND, 1.5, [5, 4])
    if (drag.fill?.to) frame(drag.fill.to, BRAND, 1.5, [4, 3])
    for (const r of refs) frame(r.box, r.color, live && live.sheet === v.id && r.from === live.from ? 2 : 1.5, live && r.from === live.from ? [5, 3] : undefined, `${r.color}12`)
    for (const q of o.peers) if (q.sheet === v.id) q.cells.forEach((c, i) => { const m = v.mergeAt(c.r, c.c) ?? { r1: c.r, r2: c.r, c1: c.c, c2: c.c }; if (!near(m)) return; frame(m, q.color, 2); if (i || !o.named.has(q.id)) return; const b = rect(m); g.font = '600 10px Poppins, sans-serif'; const wide = g.measureText(q.name).width + 8, up = b.y - 15 >= p.y; g.fillStyle = q.color; g.beginPath(); g.roundRect(b.x - 1, up ? b.y - 15 : b.y + b.h - 1, wide, 15, 3); g.fill(); g.fillStyle = '#ffffff'; g.fillText(q.name, b.x + 3, (up ? b.y - 15 : b.y + b.h - 1) + 11) })
    g.restore()
  }
  if (v.freezeRows && fh) pen.line(side, HEAD + fh - 0.5, Math.min(W, endX), HEAD + fh - 0.5, '#a597b8', 1.5)
  if (v.freezeCols && fw) pen.line(side + fw - 0.5, HEAD, side + fw - 0.5, Math.min(H, endY), '#a597b8', 1.5)

  /* Headers */
  const picked = (axis: 'row' | 'col', i: number) => { let out = 0; if (chart) return 0; for (const b of st.ranges) if (axis === 'row' ? i >= b.r1 && i <= b.r2 : i >= b.c1 && i <= b.c2) out = Math.max(out, (axis === 'row' ? b.c1 === 0 && b.c2 >= v.colCount - 1 : b.r1 === 0 && b.r2 >= v.rowCount - 1) ? 2 : 1); return out }
  const paper = (n: number) => (n === 2 ? BRAND : n ? '#e6d9f7' : '#f7f4fb'), inkOn = (n: number) => (n === 2 ? '#ffffff' : n ? '#4b00a8' : '#5d4f70')
  g.font = '500 11px Poppins, sans-serif'
  const bar = (axis: 'row' | 'col', from: number, to: number, a: number, z: number) => {
    g.save(); g.beginPath(); if (axis === 'col') g.rect(a, 0, z - a, HEAD); else g.rect(0, a, side, z - a); g.clip()
    for (let i = from; i <= to; i++) {
      const size = (axis === 'col' ? v.cols : v.rows).size(i) * k
      if (!size) continue
      const p = Math.round(axis === 'col' ? l.x(i) : l.y(i)), n = picked(axis, i), len = Math.round((axis === 'col' ? l.x(i) : l.y(i)) + size) - p
      g.fillStyle = paper(n); if (axis === 'col') g.fillRect(p, 0, len, HEAD - 1); else g.fillRect(0, p, side - 1, len)
      g.fillStyle = '#d6cde1'; if (axis === 'col') g.fillRect(p + len - 1, 0, 1, HEAD); else g.fillRect(0, p + len - 1, side, 1)
      // Hidden lines leave a mark, so nobody wonders where they went.
      if (i > 0 && (axis === 'col' ? v.cols : v.rows).size(i - 1) === 0) { g.fillStyle = axis === 'row' && v.sifted.has(v.rowId(i - 1)) ? '#0f9fb3' : BRAND; if (axis === 'col') g.fillRect(p, 3, 2, HEAD - 7); else g.fillRect(3, p, side - 7, 2) }
      if (len < 9) continue
      const t = axis === 'col' ? colName(i) : general(i + 1); g.fillStyle = inkOn(n)
      const wide = g.measureText(t).width
      if (axis === 'col') g.fillText(t, p + (len - wide) / 2, HEAD / 2 + 4); else if (len > 10) g.fillText(t, (side - wide) / 2, p + len / 2 + 4)
    }
    g.restore()
  }
  g.fillStyle = '#f7f4fb'; g.fillRect(0, 0, W, HEAD); g.fillRect(0, 0, side, H)
  const f = l.first, z = l.last
  bar('col', f.c, z.c, side + fw, W); if (v.freezeCols) bar('col', 0, v.freezeCols - 1, side, side + fw)
  bar('row', f.r, z.r, HEAD + fh, H); if (v.freezeRows) bar('row', 0, v.freezeRows - 1, HEAD, HEAD + fh)
  g.fillStyle = '#cfc4dc'; g.fillRect(0, HEAD - 1, W, 1); g.fillRect(side - 1, 0, 1, H)
  g.fillStyle = '#f7f4fb'; g.fillRect(0, 0, side - 1, HEAD - 1); pen.shape([[side - 7, HEAD - 14], [side - 7, HEAD - 6], [side - 15, HEAD - 6]], '#b9adc7')
}

/* Charts on the sheet */

function Charts({ s }: { s: Session }) {
  useSheet((x) => x.tick); useSheet((x) => x.sheet)
  const chosen = useSheet((x) => x.chart), v = s.view
  return [...v.charts].map(([id, c]) => <ChartBox key={id} s={s} id={id} on={chosen === id} spec={c} view={v} />)
}
function ChartBox({ s, id, spec: c, view: v, on }: { s: Session; id: string; spec: NonNullable<ReturnType<SheetView['charts']['get']>>; view: SheetView; on: boolean }) {
  const [now, setNow] = useState<{ x: number; y: number; w: number; h: number } | null>(null), [tip, setTip] = useState<Tip | null>(null), box = now ?? c, zoom = useSheet((x) => x.zoom)
  const w = Math.round(box.w), h = Math.round(box.h), data = readChart(v, c), key = JSON.stringify(data)
  const art = useMemo(() => drawPlot(JSON.parse(key), w, h, { back: '#ffffff' }), [key, w, h])
  const start = (e: React.PointerEvent, way?: string) => {
    if (e.button) return
    e.preventDefault(); e.stopPropagation()
    if (s.get().editing && !commit(s)) return
    s.set({ chart: id, over: null })
    if (s.readOnly) return
    const x0 = e.clientX, y0 = e.clientY, from = { x: c.x, y: c.y, w: c.w, h: c.h }
    let last: typeof from | null = null
    const move = (q: PointerEvent) => {
      const dx = (q.clientX - x0) / zoom, dy = (q.clientY - y0) / zoom
      if (!last && Math.hypot(dx, dy) < 3) return
      const n = { ...from }
      if (!way) { n.x = Math.max(0, from.x + dx); n.y = Math.max(0, from.y + dy) }
      else { if (way.includes('e')) n.w = Math.max(160, from.w + dx); if (way.includes('s')) n.h = Math.max(120, from.h + dy); if (way.includes('w')) { n.w = Math.max(160, from.w - dx); n.x = Math.max(0, from.x + from.w - n.w) } if (way.includes('n')) { n.h = Math.max(120, from.h - dy); n.y = Math.max(0, from.y + from.h - n.h) } }
      last = n; setTip(null); setNow(n)
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setNow(null); const n = last; if (n && s.view.charts.has(id)) s.run(() => saveChart(s.view, id, { ...s.view.charts.get(id)!, x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.w), h: Math.round(n.h) })) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const nudge = (e: React.KeyboardEvent) => {
    const way = ({ ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowLeft: [-8, 0], ArrowRight: [8, 0] } as Record<string, [number, number]>)[e.key]
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.set({ chart: id, panel: 'chart' }) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !s.readOnly) { e.preventDefault(); e.stopPropagation(); s.run(() => dropChart(s.view, id)); s.focus() }
    else if (way && !s.readOnly) { e.preventDefault(); e.stopPropagation(); s.run(() => saveChart(s.view, id, { ...c, ...(e.shiftKey ? { w: Math.max(160, c.w + way[0]), h: Math.max(120, c.h + way[1]) } : { x: Math.max(0, c.x + way[0]), y: Math.max(0, c.y + way[1]) }) })) }
  }
  const at = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(); if (e.buttons) return; setTip(art.pick(((e.clientX - b.left) / b.width) * w, ((e.clientY - b.top) / b.height) * h)) }
  return (
    <div role="img" tabIndex={0} aria-label={`${c.title || 'Chart'}: ${data.series.map((x) => x.name).join(', ')}`} data-testid="chart" data-chart={id}
      className={`pointer-events-auto absolute rounded-lg border bg-white outline-none focus-visible:ring-2 focus-visible:ring-brand ${on ? 'border-brand' : 'border-line'}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h, touchAction: on ? 'none' : undefined, cursor: s.readOnly ? 'default' : 'move' }}
      onPointerDown={(e) => start(e)} onPointerMove={at} onPointerLeave={() => setTip(null)} onKeyDown={nudge} onFocus={() => { if (s.get().chart !== id && !s.get().editing) s.set({ chart: id }) }} onDoubleClick={() => { if (!s.readOnly) s.set({ chart: id, panel: 'chart' }) }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); s.set({ chart: id, over: { kind: 'menu', x: e.clientX, y: e.clientY, on: 'cell' } }) }}>
      <Picture svg={art.svg} />
      {tip && (
        <div className="pointer-events-none absolute z-10 min-w-28 max-w-60 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px] shadow-pop" style={{ left: tip.x > w / 2 ? undefined : tip.x + 12, right: tip.x > w / 2 ? w - tip.x + 12 : undefined, top: clamp(tip.y - 20, 4, Math.max(4, h - 40)) }}>
          <p className="mb-0.5 font-medium">{tip.title}</p>
          {tip.rows.map((r, i) => <p key={i} className="flex items-center gap-1.5"><span className="size-2 shrink-0 rounded-sm" style={{ background: r.color }} /><span className="min-w-0 flex-1 truncate text-soft">{r.name}</span><span className="font-medium tabular-nums">{r.text}</span></p>)}
        </div>
      )}
      {on && !s.readOnly && (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((d) => <span key={d} aria-hidden data-way={d} onPointerDown={(e) => start(e, d)} className="absolute size-2.5 rounded-full border-2 border-brand bg-white" style={{ touchAction: 'none', cursor: `${d}-resize`, left: d.includes('w') ? -5 : d.includes('e') ? undefined : 'calc(50% - 5px)', right: d.includes('e') ? -5 : undefined, top: d.includes('n') ? -5 : d.includes('s') ? undefined : 'calc(50% - 5px)', bottom: d.includes('s') ? -5 : undefined }} />)}
    </div>
  )
}

/** Reads the drawing as a picture, never as part of the page, so nothing in it can run. */
function Picture({ svg }: { svg: string }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { host.current!.replaceChildren(document.importNode(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, true)) }, [svg])
  return <div ref={host} className="pointer-events-none size-full overflow-hidden rounded-[7px] [&>svg]:size-full" />
}
