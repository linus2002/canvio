import { Point } from 'fabric'
import { bounds, layOut, nearby, placeFor, seenPage, share, sizeOf, slotAt, slotNear, type Room, type Slot } from '@/editor/pages/layout'
import { bleedPx } from '@/features/print/units'
import { PagePictures } from '@/editor/pages/pictures'
import { useEditor } from '@/stores/editor'
import type { PageDoc } from '@/types'
import { clamp, debounce } from '@/utils'
import type { Sheet, StageCanvas } from './StageCanvas'

const store = useEditor
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface Host {
  /** Makes a page the live one without moving anything on screen. */
  turnTo: (id: string) => void
  /** Something is being dragged, typed or played. */
  busy: () => boolean
}

/**
 * The pages one below another. One of them is live on the canvas, and the canvas viewport belongs to
 * that page; every other page has its place relative to it.
 */
export class PageView {
  readonly pictures: PagePictures
  /** The page the viewport belongs to. */
  anchor = ''
  /** Moved by hand past the edges of the document, where the wheel would not go. */
  private loose = false
  private raf = 0
  private closed = false
  private memo: { pages: PageDoc[]; w: number; h: number; zoom: number; slots: Slot[] } | null = null
  private settleSoon = debounce(() => this.settle(), 140)
  private pictureSoon = debounce(() => this.wantPictures(), 50)

  constructor(private canvas: StageCanvas, private host: Host) {
    this.pictures = new PagePictures(() => { if (!this.closed) canvas.requestRenderAll() }, () => !host.busy())
    canvas.others = () => this.sheets()
  }

  /* Where things are */

  get room(): Room { return { w: this.canvas.width, h: this.canvas.height, inset: store.getState().rulers ? 22 : 0 } }

  slots(zoom = this.canvas.getZoom()): Slot[] {
    const { pages, base } = store.getState(), m = this.memo
    if (m && m.pages === pages && m.w === base.width && m.h === base.height && m.zoom === zoom) return m.slots
    const slots = layOut(pages, base, zoom)
    if (zoom === this.canvas.getZoom()) this.memo = { pages, w: base.width, h: base.height, zoom, slots }
    return slots
  }
  slot(id: string): Slot | undefined { return this.slots().find((s) => s.id === id) }

  /** Where the middle line and the top of the document are on screen. */
  get origin(): { x: number; y: number } {
    const v = this.canvas.viewportTransform, s = this.slot(this.anchor)
    return { x: v[4] - (s?.left ?? 0), y: v[5] - (s?.top ?? 0) }
  }

  /** The page at a point of the canvas, with the point in that page's own units. */
  at(x: number, y: number): { id: string; point: Point } | null {
    if (this.canvas.infinite) return null
    const o = this.origin, s = slotAt(this.slots(), o, x, y), z = this.canvas.getZoom()
    return s ? { id: s.id, point: new Point((x - o.x - s.left) / z, (y - o.y - s.top) / z) } : null
  }

  /** Moves the viewport over to another page, so that nothing changes on screen. */
  hand(to: string): void {
    const a = this.slot(this.anchor), b = this.slot(to), v = this.canvas.viewportTransform
    if (a && b && a !== b) this.canvas.setViewportTransform([v[0], 0, 0, v[3], v[4] + b.left - a.left, v[5] + b.top - a.top])
    this.anchor = to
  }

  private put(x: number, y: number, zoom = this.canvas.getZoom()): void {
    const s = this.slots(zoom).find((p) => p.id === this.anchor)
    this.canvas.setViewportTransform([zoom, 0, 0, zoom, x + (s?.left ?? 0), y + (s?.top ?? 0)])
    this.changed()
  }

  /* Moving */

  /** The wheel and the scroll bars stay on the document; a hand may push it further. */
  scrollBy(dx: number, dy: number, free = false): void {
    this.stop()
    const o = this.origin
    if (free) { this.loose = true; return this.put(o.x + dx, o.y + dy) }
    const b = bounds(this.slots(), this.room)
    const x = clamp(o.x + dx, Math.min(b.minX, o.x), Math.max(b.maxX, o.x)), y = clamp(o.y + dy, Math.min(b.minY, o.y), Math.max(b.maxY, o.y))
    this.loose = x < b.minX - 1 || x > b.maxX + 1 || y < b.minY - 1 || y > b.maxY + 1
    this.put(x, y)
  }

  /** Keeps the point under the pointer in place, on whichever page it is. */
  zoomTo(zoom: number, at = new Point(this.canvas.width / 2, this.canvas.height / 2)): void {
    this.stop()
    const o = this.origin, z = this.canvas.getZoom(), a = slotNear(this.slots(), o.y, at.y), b = this.slots(zoom)[a.index]
    const px = (at.x - o.x - a.left) / z, rel = at.y - o.y - a.top
    // Beside a page the gap does not grow, so only the part on the page is scaled.
    const inside = clamp(rel, 0, a.height), y = at.y - b.top - ((inside / z) * zoom + (rel - inside))
    this.settleAt(at.x - b.left - px * zoom, y, zoom)
  }

  private settleAt(x: number, y: number, zoom: number): void {
    if (this.loose) return this.put(x, y, zoom)
    const b = bounds(this.slots(zoom), this.room)
    this.put(clamp(x, b.minX, b.maxX), clamp(y, b.minY, b.maxY), zoom)
  }

  /** Shows a whole page, or its full width. */
  fit(id: string, width = false): void {
    this.stop()
    const { pages, base } = store.getState(), s = sizeOf(pages.find((p) => p.id === id), base), r = this.room
    const w = r.w - r.inset, h = r.h - r.inset, pad = Math.min(44, w * 0.06)
    const across = (w - pad * 2) / s.width
    const zoom = clamp(width ? across : Math.min(across, (h - 88) / s.height), 0.02, 4)
    this.loose = false
    const slots = this.slots(zoom)
    this.put(r.inset + w / 2, placeFor(slots.find((p) => p.id === id)!, slots, r), zoom)
  }

  /** The window or a side panel changed size. The same part of the document stays in the middle. */
  resized(before: { w: number; h: number }, refit: string | null): void {
    if (this.canvas.infinite) return
    if (!refit) {
      const o = this.origin
      return this.settleAt(o.x + (this.canvas.width - before.w) / 2, o.y + (this.canvas.height - before.h) / 2, this.canvas.getZoom())
    }
    const o = this.origin, z = this.canvas.getZoom(), a = slotNear(this.slots(), o.y, before.h / 2)
    const part = (before.h / 2 - o.y - a.top) / Math.max(1, a.height)
    const whole = !!this.slot(refit) && this.isWhole(this.slot(refit)!, o.y, before.h)
    this.fit(refit)
    // Someone who had scrolled to a place between two pages is taken back there, not to the start of the page.
    if (!whole && z) { const b = this.slots()[a.index]; this.settleAt(this.origin.x, this.canvas.height / 2 - b.top - part * b.height, this.canvas.getZoom()) }
  }

  private isWhole(s: Slot, y: number, h = this.canvas.height): boolean { return y + s.top >= this.room.inset - 1 && y + s.top + s.height <= h + 1 }

  scrollTo(id: string, smooth = true): void {
    const slots = this.slots(), s = slots.find((p) => p.id === id)
    if (!s || this.canvas.infinite) return
    this.stop()
    this.loose = false
    const b = bounds(slots, this.room), from = this.origin
    // A page that is zoomed in on keeps its sideways position.
    const to = { x: clamp(from.x, b.minX, b.maxX), y: placeFor(s, slots, this.room) }
    const far = Math.abs(to.y - from.y)
    if (!smooth || calmMotion() || far + Math.abs(to.x - from.x) < 2) return this.put(to.x, to.y)
    // A long way is not flown over page by page.
    const reach = this.canvas.height * 1.5, start = { x: from.x, y: far > reach ? to.y + Math.sign(from.y - to.y) * reach : from.y }
    const began = performance.now(), time = 320
    const frame = () => {
      const k = Math.min(1, (performance.now() - began) / time), e = 1 - (1 - k) ** 3
      this.raf = k < 1 ? requestAnimationFrame(frame) : 0
      this.put(start.x + (to.x - start.x) * e, start.y + (to.y - start.y) * e)
    }
    this.raf = requestAnimationFrame(frame)
  }

  /** Brings a page into view, unless most of it is there already. */
  reveal(id: string): void {
    if (this.canvas.infinite) return
    const s = this.slot(id), o = this.origin
    if (s && share(s, o.y, this.room) < 0.6) return this.scrollTo(id)
    if (!this.loose) { const b = bounds(this.slots(), this.room), x = clamp(o.x, b.minX, b.maxX), y = clamp(o.y, b.minY, b.maxY); if (x !== o.x || y !== o.y) return this.put(x, y) }
    this.changed()
  }

  get view() { const v = this.canvas.viewportTransform; return { zoom: v[0], x: v[4], y: v[5], w: this.canvas.width, h: this.canvas.height } }
  get moving(): boolean { return this.raf !== 0 }
  stop(): void { cancelAnimationFrame(this.raf); this.raf = 0 }
  /** Zoomed in on something: the edges of the document do not matter for now. */
  free(): void { this.stop(); this.loose = true }

  /** After anything that moved or changed the pages. */
  changed(): void {
    if (this.closed) return
    store.setState({ view: this.view })
    this.canvas.requestRenderAll()
    if (this.canvas.infinite) return
    this.pictureSoon()
    this.settleSoon()
  }

  /** Another page is live, so other pictures are needed. */
  touched(): void { this.pictureSoon() }

  /** The page in view becomes the live one once scrolling has come to rest. */
  private settle(): void {
    if (this.closed || this.canvas.infinite) return
    if (this.raf || this.host.busy()) return void this.settleSoon()
    const { pageId, selection, loading } = store.getState(), o = this.origin
    if (loading) return void this.settleSoon()
    const seen = seenPage(this.slots(), o.y, this.room, pageId)
    if (seen === pageId) return
    // While something is selected its page stays live, until it cannot be seen at all.
    if (selection && nearby(this.slots(), o.y, this.room).some((s) => s.id === pageId)) return
    this.host.turnTo(seen)
  }

  /* Pictures of the other pages */

  private wantPictures(): void {
    if (this.closed || this.canvas.infinite) return
    const { pages, base, pageId } = store.getState(), scale = this.canvas.getZoom() * this.canvas.getRetinaScaling()
    this.pictures.want(nearby(this.slots(), this.origin.y, this.room, this.canvas.height * 0.75).filter((s) => s.id !== pageId).slice(0, 24).map((s) => ({ page: pages[s.index], size: sizeOf(pages[s.index], base), scale, bleed: bleedPx(base.print) })))
  }

  private sheets(): Sheet[] {
    const { pages } = store.getState(), o = this.origin
    return nearby(this.slots(), o.y, this.room, 30).filter((s) => s.id !== this.anchor).map((s) => {
      const p = pages[s.index], bg = p.background
      return { x: o.x + s.left, y: o.y + s.top, w: s.width, h: s.height, image: this.pictures.get(p.id), paper: bg.type === 'color' ? bg.color : '#ffffff', dim: !!p.hidden }
    })
  }

  close(): void { this.closed = true; this.stop(); this.settleSoon.cancel(); this.pictureSoon.cancel(); this.pictures.close() }
}
