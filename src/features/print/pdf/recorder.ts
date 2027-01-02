import { parseColor } from '@/utils/color'
import { num } from './file'

/* Stands in for a canvas while an element draws itself, and writes what it is told as PDF. Lines stay lines and letters stay
   letters. Whatever a PDF cannot say exactly is refused, and that element is added as a picture instead. */

export type Matrix = [number, number, number, number, number, number]
export const times = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]
const inverse = (m: Matrix): Matrix => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d] }
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
export const grows = (m: Matrix): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))

/** Said when an element cannot be written as lines and letters. */
export class NotVector extends Error {}

export interface Stop { at: number; color: string }
export class PdfGradient {
  stops: Stop[] = []
  constructor(readonly kind: 'linear' | 'radial', readonly coords: number[]) {}
  addColorStop(at: number, color: string): void { this.stops.push({ at, color }) }
}
export interface Picture { from: CanvasImageSource; sx: number; sy: number; sw: number; sh: number; /** Its size on the page, in design pixels. */ w: number; h: number }
export interface Glyphs { font: string; slant: boolean; bold: boolean; glyphs: { id: number; width: number; text: string }[] }

/** What the recorder needs from the file that is being made. Every answer is the name of something in it. */
export interface Supplies {
  color: (rgb: [number, number, number], stroke: boolean, large: boolean) => string
  alpha: (fill: number, stroke: number, blend?: string) => string
  gradient: (g: PdfGradient) => string
  picture: (p: Picture) => string
  letters: (style: { family: string; weight: number; italic: boolean }, text: string) => Glyphs[] | null
  /** A part that is put on the page in one go, such as a faded group. */
  form: (body: string) => string
  /** Fills larger than this, in design pixels on the short side, count as areas. */
  area: number
}

type Style = string | PdfGradient | CanvasPattern | CanvasGradient
interface State { m: Matrix; fillStyle: Style; strokeStyle: Style; globalAlpha: number; lineWidth: number; lineCap: string; lineJoin: string; miterLimit: number; lineDashOffset: number; dash: number[]; font: string }

const CAPS: Record<string, number> = { butt: 0, round: 1, square: 2 }, JOINS: Record<string, number> = { miter: 0, round: 1, bevel: 2 }
/** How far imitated italics lean, and how much imitated bold adds. */
const LEAN = 0.2, WEIGHT = 1 / 28

export class Recorder {
  private out: string[] = []
  private path: { op: string; p: number[] }[] = []
  private at: [number, number] = [0, 0]
  private start: [number, number] = [0, 0]
  private states: State[] = []
  private s: State = { m: IDENTITY, fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1, lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, lineDashOffset: 0, dash: [], font: '' }
  /** Only collects outlines, for clipping. */
  tracing = false
  readonly canvas: HTMLCanvasElement
  private ruler: CanvasRenderingContext2D
  // Written by Fabric and of no use here: shadows are added separately.
  shadowColor = ''; shadowBlur = 0; shadowOffsetX = 0; shadowOffsetY = 0; textBaseline = 'alphabetic'; textAlign = 'left'; direction = 'ltr'; imageSmoothingEnabled = true; imageSmoothingQuality = 'high'

  constructor(private supplies: Supplies) {
    this.canvas = document.createElement('canvas')
    this.ruler = this.canvas.getContext('2d')!
  }

  get text(): string { return this.out.join('\n') }
  /** To go back to when an element turns out to need a picture. */
  mark(): { out: number; states: number; s: State } { return { out: this.out.length, states: this.states.length, s: { ...this.s } } }
  rewind(m: { out: number; states: number; s: State }): void { this.out.length = m.out; this.states.length = m.states; this.s = { ...m.s }; this.path = []; this.tracing = false }
  raw(line: string): void { this.out.push(line) }

  get fillStyle(): Style { return this.s.fillStyle }
  set fillStyle(v: Style) { this.s.fillStyle = v }
  get strokeStyle(): Style { return this.s.strokeStyle }
  set strokeStyle(v: Style) { this.s.strokeStyle = v }
  get globalAlpha(): number { return this.s.globalAlpha }
  set globalAlpha(v: number) { this.s.globalAlpha = v }
  get lineWidth(): number { return this.s.lineWidth }
  set lineWidth(v: number) { if (v > 0) this.s.lineWidth = v }
  get lineCap(): string { return this.s.lineCap }
  set lineCap(v: string) { this.s.lineCap = v }
  get lineJoin(): string { return this.s.lineJoin }
  set lineJoin(v: string) { this.s.lineJoin = v }
  get miterLimit(): number { return this.s.miterLimit }
  set miterLimit(v: number) { this.s.miterLimit = v }
  get lineDashOffset(): number { return this.s.lineDashOffset }
  set lineDashOffset(v: number) { this.s.lineDashOffset = v || 0 }
  get font(): string { return this.s.font }
  set font(v: string) { this.s.font = v }
  get globalCompositeOperation(): string { return 'source-over' }
  set globalCompositeOperation(v: string) { if (v && v !== 'source-over') throw new NotVector('blending') }
  get filter(): string { return 'none' }
  set filter(v: string) { if (v && v !== 'none') throw new NotVector('filter') }

  save(): void { this.states.push({ ...this.s }); if (!this.tracing) this.out.push('q') }
  restore(): void { const s = this.states.pop(); if (s) { this.s = s; if (!this.tracing) this.out.push('Q') } }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void { this.s.m = times(this.s.m, [a, b, c, d, e, f]) }
  setTransform(): void { throw new NotVector('transform') }
  getTransform(): Matrix { return this.s.m }
  translate(x: number, y: number): void { this.transform(1, 0, 0, 1, x, y) }
  scale(x: number, y: number): void { this.transform(x, 0, 0, y, 0, 0) }
  rotate(a: number): void { const c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0) }
  setLineDash(v: number[]): void { this.s.dash = [...v] }
  getLineDash(): number[] { return [...this.s.dash] }
  setMatrix(m: Matrix): void { this.s.m = m }

  /* Outlines are kept in page coordinates, as a canvas keeps them: a later change of scale does not move them. */
  private add(op: string, ...xy: number[]): void {
    const [a, b, c, d, e, f] = this.s.m, p: number[] = []
    for (let i = 0; i < xy.length; i += 2) p.push(a * xy[i] + c * xy[i + 1] + e, b * xy[i] + d * xy[i + 1] + f)
    this.path.push({ op, p })
    if (xy.length) this.at = [xy[xy.length - 2], xy[xy.length - 1]]
  }
  beginPath(): void { this.path = [] }
  moveTo(x: number, y: number): void { this.add('m', x, y); this.start = [x, y] }
  lineTo(x: number, y: number): void { this.add(this.path.length ? 'l' : 'm', x, y) }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void { if (!this.path.length) this.moveTo(a, b); this.add('c', a, b, c, d, x, y) }
  quadraticCurveTo(a: number, b: number, x: number, y: number): void { const [px, py] = this.path.length ? this.at : [a, b]; this.bezierCurveTo(px + (2 * (a - px)) / 3, py + (2 * (b - py)) / 3, x + (2 * (a - x)) / 3, y + (2 * (b - y)) / 3, x, y) }
  closePath(): void { if (this.path.length) { this.path.push({ op: 'h', p: [] }); this.at = this.start } }
  rect(x: number, y: number, w: number, h: number): void { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath() }
  arc(x: number, y: number, r: number, from: number, to: number, back = false): void { this.ellipse(x, y, r, r, 0, from, to, back) }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number, back = false): void {
    const full = Math.PI * 2
    let sweep = to - from
    if (!back && sweep >= full) sweep = full; else if (back && sweep <= -full) sweep = -full
    else if (!back) sweep = ((sweep % full) + full) % full; else sweep = -(((-sweep % full) + full) % full)
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), step = sweep / n, k = (4 / 3) * Math.tan(step / 4), c = Math.cos(turn), s = Math.sin(turn)
    const on = (px: number, py: number): [number, number] => [x + px * rx * c - py * ry * s, y + px * rx * s + py * ry * c]
    const first = on(Math.cos(from), Math.sin(from))
    if (this.path.length) this.lineTo(...first); else this.moveTo(...first)
    for (let i = 0; i < n; i++) {
      const a = from + i * step, b = a + step, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
      this.add('c', ...on(ca - k * sa, sa + k * ca), ...on(cb + k * sb, sb - k * cb), ...on(cb, sb))
    }
  }

  private outline(m: Matrix = IDENTITY): string {
    const i = m === IDENTITY ? m : inverse(m)
    return this.path.map(({ op, p }) => { let t = ''; for (let k = 0; k < p.length; k += 2) t += `${num(i[0] * p[k] + i[2] * p[k + 1] + i[4])} ${num(i[1] * p[k] + i[3] * p[k + 1] + i[5])} `; return t + op }).join(' ')
  }
  private large(): boolean {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
    for (const { p } of this.path) for (let k = 0; k < p.length; k += 2) { l = Math.min(l, p[k]); r = Math.max(r, p[k]); t = Math.min(t, p[k + 1]); b = Math.max(b, p[k + 1]) }
    return Math.min(r - l, b - t) >= this.supplies.area
  }
  /** The command for a plain colour, or nothing when it cannot be seen. */
  private ink(style: Style, stroke: boolean, large = false): { set: string; alpha: string } | null {
    if (typeof style !== 'string') throw new NotVector('pattern')
    const c = parseColor(style)
    if (!c) throw new NotVector('colour')
    const a = c.a * this.s.globalAlpha
    if (a <= 0) return null
    return { set: this.supplies.color([c.r, c.g, c.b], stroke, large), alpha: a < 1 ? `${this.supplies.alpha(stroke ? 1 : a, stroke ? a : 1)} gs ` : '' }
  }

  fill(how?: unknown, rule?: string): void {
    if (this.tracing) return
    if (how instanceof Path2D) throw new NotVector('path')
    if (!this.path.length) return
    const odd = how === 'evenodd' || rule === 'evenodd', { fillStyle } = this.s
    if (fillStyle instanceof PdfGradient) {
      const alpha = this.s.globalAlpha < 1 ? `${this.supplies.alpha(this.s.globalAlpha, 1)} gs ` : ''
      this.out.push(`q ${alpha}${this.outline()} ${odd ? 'W*' : 'W'} n ${this.s.m.map(num).join(' ')} cm ${this.supplies.gradient(fillStyle)} sh Q`)
      return
    }
    const ink = this.ink(fillStyle, false, this.large())
    if (ink) this.out.push(`q ${ink.alpha}${ink.set} ${this.outline()} ${odd ? 'f*' : 'f'} Q`)
  }
  fillRect(x: number, y: number, w: number, h: number): void { const keep = this.path; this.path = []; this.rect(x, y, w, h); this.fill(); this.path = keep }
  strokeRect(x: number, y: number, w: number, h: number): void { const keep = this.path; this.path = []; this.rect(x, y, w, h); this.stroke(); this.path = keep }
  clearRect(): void { throw new NotVector('erasing') }

  private pen(): string {
    const s = this.s, dash = s.dash.some((v) => v > 0) ? `[${(s.dash.length % 2 ? [...s.dash, ...s.dash] : s.dash).map(num).join(' ')}] ${num(s.lineDashOffset)} d ` : ''
    return `${num(s.lineWidth)} w ${CAPS[s.lineCap] ?? 0} J ${JOINS[s.lineJoin] ?? 0} j ${num(Math.max(1, s.miterLimit))} M ${dash}`
  }
  stroke(path?: unknown): void {
    if (this.tracing) return
    if (path) throw new NotVector('path')
    if (!this.path.length) return
    const ink = this.ink(this.s.strokeStyle, true)
    // The pen is scaled and turned like the element, so the outline is written in the element's own coordinates.
    if (ink && grows(this.s.m) > 1e-9) this.out.push(`q ${ink.alpha}${ink.set} ${this.s.m.map(num5).join(' ')} cm ${this.pen()}${this.outline(this.s.m)} S Q`)
  }
  clip(rule?: unknown): void { this.out.push(this.path.length ? `${this.outline()} ${rule === 'evenodd' ? 'W*' : 'W'} n` : '0 0 0 0 re W n'); this.path = [] }

  createLinearGradient(...c: number[]): PdfGradient { return new PdfGradient('linear', c) }
  createRadialGradient(...c: number[]): PdfGradient { return new PdfGradient('radial', c) }
  createPattern(): never { throw new NotVector('pattern') }
  getImageData(): never { throw new NotVector('pixels') }
  putImageData(): never { throw new NotVector('pixels') }

  measureText(t: string): TextMetrics { this.ruler.font = this.s.font; return this.ruler.measureText(t) }
  private write(text: string, x: number, y: number, stroke: boolean): void {
    if (this.tracing || !text) return
    const f = /^(?:(italic|oblique|normal)\S*\s+)?(?:normal\s+)?(\d+|normal|bold)\s+([\d.]+)px\s+(.+)$/.exec(this.s.font)
    if (!f) throw new NotVector('font')
    const size = Number(f[3]), ink = this.ink(stroke ? this.s.strokeStyle : this.s.fillStyle, stroke)
    if (!ink || !size) return
    const weight = f[2] === 'bold' ? 700 : f[2] === 'normal' ? 400 : Number(f[2])
    const runs = this.supplies.letters({ family: f[4].split(',')[0].replace(/["']/g, '').trim(), weight, italic: f[1] === 'italic' || f[1] === 'oblique' }, text)
    if (!runs) throw new NotVector('font')
    let done = '', body = ''
    for (const run of runs) {
      const from = x + this.measureText(done).width
      // Letters are put where the screen has them; the numbers in between are the difference to the font's own spacing.
      let line = '', expected = 0, open = false
      for (const g of run.glyphs) {
        const at = x + this.measureText(done).width - from, off = ((expected - at) / size) * 1000
        if (Math.abs(off) > 0.5 && line) { line += `${open ? '>' : ''} ${num(off)} `; open = false; expected = at }
        line += `${open ? '' : '<'}${g.id.toString(16).padStart(4, '0')}`; open = true
        expected += (g.width / 1000) * size
        done += g.text
      }
      const bold = run.bold && !stroke
      body += `/${run.font} ${num(size)} Tf ${stroke ? '1' : bold ? '2' : '0'} Tr ${bold ? `${num(size * WEIGHT)} w ` : ''}1 0 ${run.slant ? num(LEAN) : '0'} -1 ${num(from)} ${num(y)} Tm [${line}${open ? '>' : ''}] TJ `
    }
    const both = runs.some((r) => r.bold) && !stroke ? `${this.ink(this.s.fillStyle, true)!.set} ` : ''
    this.out.push(`q ${ink.alpha}${ink.set} ${both}${this.s.m.map(num5).join(' ')} cm ${stroke ? this.pen() : ''}BT ${body}ET Q`)
  }
  fillText(t: string, x: number, y: number): void { this.write(t, x, y, false) }
  strokeText(t: string, x: number, y: number): void { this.write(t, x, y, true) }

  drawImage(from: CanvasImageSource, ...a: number[]): void {
    const el = from as HTMLCanvasElement & HTMLImageElement, W = el.naturalWidth || el.width, H = el.naturalHeight || el.height
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length >= 8 ? a : [0, 0, W, H, a[0], a[1], a[2] ?? W, a[3] ?? H]
    if (!sw || !sh || !dw || !dh || this.s.globalAlpha <= 0) return
    const [p, q, r, s] = this.s.m, name = this.supplies.picture({ from, sx, sy, sw, sh, w: dw * Math.hypot(p, q), h: dh * Math.hypot(r, s) })
    const alpha = this.s.globalAlpha < 1 ? `${this.supplies.alpha(this.s.globalAlpha, 1)} gs ` : ''
    this.out.push(`q ${alpha}${times(this.s.m, [dw, 0, 0, -dh, dx, dy + dh]).map(num5).join(' ')} cm ${name} Do Q`)
  }

  /** Draws something on its own first and then puts it on the page faded, so overlapping parts do not show through each other. */
  faded(alpha: number, draw: () => void, blend?: string): void {
    const keep = this.out
    this.out = []
    let body: string
    try { draw(); body = this.out.join('\n') } finally { this.out = keep }
    if (body) this.out.push(`q ${this.supplies.alpha(alpha, alpha, blend)} gs ${this.supplies.form(body)} Do Q`)
  }
}
/** Matrices need more digits than places: a small error in a scale is multiplied by the size of the page. */
const num5 = (v: number): string => { const s = v.toFixed(7); return s.replace(/\.?0+$/, '') || '0' }
