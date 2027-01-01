import { Canvas, type FabricObject } from 'fabric'
import { cropMarks, targets, type PageLine } from '@/features/print/geometry'
import { inDark } from '@/services/theme'
import type { Inset } from './areas'

/** `gaps` marks equal spaces: measured along the axis and drawn at `at` on the other one. */
export interface Guide { axis: 'x' | 'y'; at: number; gaps?: [number, number][] }

/** What is shown on a printed piece while it is made, in design pixels. None of it is part of the design. */
export interface PrintView {
  bleed: number
  showBleed: boolean
  trim: boolean
  safe: Inset | null
  margin: Inset | null
  folds: PageLine[]
  /** `mm` is the length of a millimetre. */
  marks: { crop: boolean; registration: boolean; mm: number } | null
  guides: { axis: 'x' | 'y'; at: number }[]
}
export const LINE_COLORS = { bleed: '#d22f27', trim: '#16211d', safe: '#1b7f52', margin: '#2f6f9f', fold: '#a000e8', spine: '#b45309', guide: '#0b87a3' }

/** A page that is not being edited, where it is on screen. */
export interface Sheet { x: number; y: number; w: number; h: number; image: HTMLCanvasElement | null; paper: string; dim: boolean }

/** Above this many pixels a stored copy of the background costs more than drawing it. */
const MAX_BACKDROP = 12_000_000

/** The colour around the page, see-through enough to show what hangs off it. The same as "stage" in index.css. */
const veil = (a: number): string => (inDark() ? `rgba(17,12,25,${a})` : `rgba(238,234,244,${a})`)

/** A Fabric canvas that fills the workspace and draws one page inside it. */
export class StageCanvas extends Canvas {
  declare pageWidth: number
  declare pageHeight: number
  declare pageBackground: FabricObject | null
  declare guides: Guide[]
  declare gridSize: number
  declare margins: Inset | null
  declare safeArea: Inset | null
  declare print: PrintView | null
  /** A whiteboard has no page edges: the paper goes on in every direction. */
  declare infinite: boolean
  /** The element a connector would hold on to if it were let go now. */
  declare hot: { x: number; y: number; w: number; h: number } | null
  /** The other pages of the design that are in view. */
  declare others: (() => Sheet[]) | null
  /** What the page looked like when it was last seen, shown until its elements are ready. */
  declare standIn: HTMLCanvasElement | null
  /** The background as last drawn, so photos and patterns are not redrawn on every frame of a drag. */
  private backdrop: { of: FabricObject; w: number; h: number; image: HTMLCanvasElement } | null = null

  private pageRect(): [number, number, number, number] {
    const [zoom, , , , x, y] = this.viewportTransform
    return [x, y, this.pageWidth * zoom, this.pageHeight * zoom]
  }

  /** The page with its bleed, which the background is drawn for. */
  private paperRect(): [number, number, number, number] {
    const [x, y, w, h] = this.pageRect(), b = (this.print?.bleed ?? 0) * this.getZoom()
    return [x - b, y - b, w + b * 2, h + b * 2]
  }
  /** The part that is not veiled. */
  private openRect(): [number, number, number, number] { return this.print?.showBleed ? this.paperRect() : this.pageRect() }

  private drawBackdrop(ctx: CanvasRenderingContext2D, bg: FabricObject): void {
    const [x, y, w, h] = this.paperRect(), bleed = this.print?.bleed ?? 0
    const dpr = this.getRetinaScaling()
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr)
    if (pw * ph > MAX_BACKDROP || pw < 1 || ph < 1) {
      this.backdrop = null
      ctx.save()
      ctx.transform(...this.viewportTransform)
      bg.render(ctx)
      ctx.restore()
      return
    }
    if (this.backdrop?.of !== bg || this.backdrop.w !== pw || this.backdrop.h !== ph) {
      const image = this.backdrop?.image ?? document.createElement('canvas')
      image.width = pw
      image.height = ph
      const g = image.getContext('2d')!
      g.scale(pw / (this.pageWidth + bleed * 2), ph / (this.pageHeight + bleed * 2))
      g.translate(bleed, bleed)
      bg.render(g)
      this.backdrop = { of: bg, w: pw, h: ph, image }
    }
    ctx.drawImage(this.backdrop.image, x, y, w, h)
  }

  /** Dots that thin out as the board gets smaller, so there are never too many to draw. */
  private drawBoard(ctx: CanvasRenderingContext2D): void {
    const [zoom, , , , ox, oy] = this.viewportTransform
    ctx.save()
    const paper = this.pageBackground?.fill
    ctx.fillStyle = typeof paper === 'string' ? paper : '#ffffff'
    ctx.fillRect(0, 0, this.width, this.height)
    let step = 40 * zoom
    while (step < 22) step *= 4
    const r = Math.min(1.5, step / 26)
    ctx.fillStyle = 'rgba(22,33,29,0.2)'
    for (let x = ((ox % step) + step) % step; x < this.width; x += step) for (let y = ((oy % step) + step) % step; y < this.height; y += step) ctx.fillRect(x - r / 2, y - r / 2, r, r)
    ctx.restore()
  }

  _renderBackground(ctx: CanvasRenderingContext2D): void {
    if (this.infinite) return this.drawBoard(ctx)
    const [x, y, w, h] = this.openRect()
    ctx.save()
    ctx.shadowColor = 'rgba(22,33,29,0.16)'
    ctx.shadowBlur = 18 * this.getRetinaScaling()
    ctx.shadowOffsetY = 4 * this.getRetinaScaling()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x, y, w, h)
    ctx.restore()
    if (this.pageBackground) this.drawBackdrop(ctx, this.pageBackground)
    if (this.standIn) ctx.drawImage(this.standIn, ...this.pageRect())
  }

  private drawOthers(ctx: CanvasRenderingContext2D): void {
    const list = this.others?.() ?? []
    if (!list.length) return
    ctx.save()
    for (const s of list) {
      ctx.save()
      ctx.shadowColor = 'rgba(22,33,29,0.16)'
      ctx.shadowBlur = 18 * this.getRetinaScaling()
      ctx.shadowOffsetY = 4 * this.getRetinaScaling()
      ctx.fillStyle = s.paper
      ctx.fillRect(s.x, s.y, s.w, s.h)
      ctx.restore()
      if (s.image) ctx.drawImage(s.image, s.x, s.y, s.w, s.h)
      if (s.dim) { ctx.fillStyle = veil(0.6); ctx.fillRect(s.x, s.y, s.w, s.h) }
    }
    // Something on its way to another page stays visible above it.
    const moving = this._currentTransform?.action === 'drag' ? this.getActiveObject() : undefined
    if (moving) {
      ctx.globalAlpha = 0.85
      ctx.transform(...this.viewportTransform)
      moving.render(ctx)
    }
    ctx.restore()
  }

  /** Runs after objects and before selection handles: veils whatever hangs off the page. */
  _renderOverlay(ctx: CanvasRenderingContext2D): void {
    const [x, y, w, h] = this.pageRect()
    const zoom = this.getZoom()
    ctx.save()
    if (this.hot) {
      ctx.lineWidth = 2
      this.dashed(ctx, [x + this.hot.x * zoom - 3, y + this.hot.y * zoom - 3, this.hot.w * zoom + 6, this.hot.h * zoom + 6], '#7100d6', [])
    }
    if (this.infinite) { ctx.lineWidth = 1; this.drawGuides(ctx, x, y, zoom); ctx.restore(); return }
    ctx.beginPath()
    ctx.rect(0, 0, this.width, this.height)
    ctx.rect(...this.openRect())
    ctx.fillStyle = veil(0.93)
    ctx.fill('evenodd')
    this.drawOthers(ctx)
    ctx.lineWidth = 1
    if (this.gridSize > 0) {
      const step = this.gridSize * zoom
      if (step > 5) {
        ctx.beginPath()
        for (let i = step; i < w - 0.5; i += step) { ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h) }
        for (let i = step; i < h - 0.5; i += step) { ctx.moveTo(x, y + i); ctx.lineTo(x + w, y + i) }
        ctx.strokeStyle = 'rgba(113,0,214,0.18)'
        ctx.stroke()
      }
    }
    const inner = (i: Inset): [number, number, number, number] => [x + i.left * zoom, y + i.top * zoom, w - (i.left + i.right) * zoom, h - (i.top + i.bottom) * zoom]
    if (this.safeArea) {
      const r = inner(this.safeArea)
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.rect(...r)
      ctx.fillStyle = 'rgba(233,84,107,0.12)'
      ctx.fill('evenodd')
      this.dashed(ctx, r, '#c93a52', [6, 4])
    }
    if (this.margins) this.dashed(ctx, inner(this.margins), '#2f6f9f', [3, 3])
    if (this.print) this.drawPrint(ctx, this.print, inner)
    this.drawGuides(ctx, x, y, zoom)
    ctx.restore()
  }

  private dashed(ctx: CanvasRenderingContext2D, [x, y, w, h]: [number, number, number, number], color: string, dash: number[]): void {
    ctx.save()
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h))
    ctx.restore()
  }

  private drawPrint(ctx: CanvasRenderingContext2D, p: PrintView, inner: (i: Inset) => [number, number, number, number]): void {
    const [x, y, w, h] = this.pageRect(), zoom = this.getZoom()
    const line = (axis: 'x' | 'y', at: number, color: string, dash: number[], from: number, to: number) => {
      const s = Math.round((axis === 'x' ? x : y) + at * zoom) + 0.5
      ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.beginPath()
      if (axis === 'x') { ctx.moveTo(s, from); ctx.lineTo(s, to) } else { ctx.moveTo(from, s); ctx.lineTo(to, s) }
      ctx.stroke()
    }
    ctx.save()
    const b = p.bleed * zoom
    for (const f of p.folds) line(f.axis, f.at, LINE_COLORS[f.kind], f.kind === 'fold' ? [8, 4] : [2, 3], (f.axis === 'x' ? y : x) - b, (f.axis === 'x' ? y + h : x + w) + b)
    ctx.restore()
    if (p.margin) this.dashed(ctx, inner(p.margin), LINE_COLORS.margin, [3, 3])
    if (p.safe) this.dashed(ctx, inner(p.safe), LINE_COLORS.safe, [6, 4])
    // The cut is dark with a light edge, so it shows on any artwork and in both themes.
    if (p.trim) { ctx.save(); ctx.lineWidth = 3; this.dashed(ctx, [x, y, w, h], 'rgba(255,255,255,0.75)', []); ctx.restore(); this.dashed(ctx, [x, y, w, h], LINE_COLORS.trim, []) }
    if (p.showBleed && p.bleed > 0) this.dashed(ctx, this.paperRect(), LINE_COLORS.bleed, [])
    if (p.marks) {
      const k = p.marks.mm * zoom, W = w / k, H = h / k, bleed = p.bleed / p.marks.mm
      ctx.save()
      ctx.beginPath()
      if (p.marks.crop) for (const [x1, y1, x2, y2] of cropMarks(W, H, bleed)) { ctx.moveTo(x + x1 * k, y + y1 * k); ctx.lineTo(x + x2 * k, y + y2 * k) }
      if (p.marks.registration) for (const [cx, cy] of targets(W, H, bleed)) {
        const px = x + cx * k, py = y + cy * k
        ctx.moveTo(px + 1.5 * k, py); ctx.arc(px, py, 1.5 * k, 0, Math.PI * 2)
        ctx.moveTo(px - 2.5 * k, py); ctx.lineTo(px + 2.5 * k, py); ctx.moveTo(px, py - 2.5 * k); ctx.lineTo(px, py + 2.5 * k)
      }
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.stroke()
      ctx.lineWidth = 1; ctx.strokeStyle = LINE_COLORS.trim; ctx.stroke()
      ctx.restore()
    }
    ctx.save()
    for (const g of p.guides) line(g.axis, g.at, LINE_COLORS.guide, [], 0, g.axis === 'x' ? this.height : this.width)
    ctx.restore()
  }

  private drawGuides(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number): void {
    if (!this.guides.length) return
    ctx.beginPath()
    for (const g of this.guides) {
      const flip = g.axis === 'y'
      // Coordinates are written for the x axis and swapped for the y axis.
      const to = (method: 'moveTo' | 'lineTo', a: number, b: number) => (flip ? ctx[method](b, a) : ctx[method](a, b))
      if (g.gaps) {
        const across = Math.round((flip ? x : y) + g.at * zoom) + 0.5
        for (const [a, b] of g.gaps) {
          const from = (flip ? y : x) + a * zoom, end = (flip ? y : x) + b * zoom
          to('moveTo', from, across); to('lineTo', end, across)
          for (const p of [from, end]) { to('moveTo', p, across - 5); to('lineTo', p, across + 5) }
        }
      } else {
        const p = Math.round((flip ? y : x) + g.at * zoom) + 0.5
        to('moveTo', p, 0)
        to('lineTo', p, flip ? this.width : this.height)
      }
    }
    ctx.strokeStyle = '#ff5a1f'
    ctx.stroke()
  }

  dispose(): Promise<boolean> {
    this.backdrop = null
    return super.dispose()
  }
}
