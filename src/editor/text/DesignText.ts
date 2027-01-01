import { Path, Textbox, classRegistry } from 'fabric'
import type { Path as FabricPath } from 'fabric'
import { shapePath } from '@/editor/elements/shapes'
import type { CardSpec } from '@/types'
import { layoutArc } from './arc'

/** Tells Fabric's text drawing to use the per-letter positions below, without drawing a path. */
const ON_ARC = { isNotVisible: () => true } as unknown as FabricPath
/** Curved text only breaks where the writer pressed Enter. */
const NO_WRAP = 1e6

interface CharBox { left: number; width: number; kernedWidth: number; renderLeft?: number; renderTop?: number; angle?: number }

/**
 * The text element: Fabric's Textbox with space between paragraphs, text on a curve, and text on a
 * card (sticky notes, topics, flowchart steps) that grows with the words. It keeps
 * the `Textbox` type name, so older designs open as this class.
 */
export class DesignText extends Textbox {
  static type = 'Textbox'
  static textLayoutProperties = [...Textbox.textLayoutProperties, 'paragraphSpacing', 'curve', 'card']
  static cacheProperties = [...Textbox.cacheProperties, 'paragraphSpacing', 'curve', 'card']
  declare paragraphSpacing?: number
  declare curve?: number
  declare card?: CardSpec
  /** While true, line metrics leave out paragraph gaps, for Fabric code that works out positions inside one line. */
  private flat = false

  /** Text is straightened while someone types in it, so the caret lands where they expect. */
  private get bent(): boolean { return !!this.curve && !this.isEditing }

  initDimensions(): void {
    if (!this.initialized) return
    if (!this.curve) {
      super.initDimensions()
      if (this.card) this.height = Math.max(this.card.height, this.wordsHeight() + this.card.pad * 2)
      return
    }
    this.width = NO_WRAP
    super.initDimensions()
    if (this.isEditing) { this.width = this.calcTextWidth() + this.fontSize * 0.2; return }
    const list = this._textLines.map((_, i) => {
      this.getLineWidth(i)
      const boxes = this.boxes(i).slice(0, -1)
      const size = this.getHeightOfLine(i) / this.lineHeight
      return { widths: boxes.map((b) => b.kernedWidth), total: boxes.reduce((s, b) => s + b.kernedWidth, 0), base: 0, ascent: size * (1 - this._fontSizeFraction), descent: size * this._fontSizeFraction }
    })
    let top = 0
    list.forEach((l, i) => { l.base = top + l.ascent - list[0].ascent; top += this.getHeightOfLine(i) })
    const { chars, width, height } = layoutArc(list, this.curve, this.textAlign)
    chars.forEach((line, i) => line.forEach((c, j) => Object.assign(this.boxes(i)[j], { renderLeft: c.x, renderTop: c.y, angle: c.angle })))
    this.width = width
    this.height = height
  }

  private wordsHeight(): number { return super.calcTextHeight() }

  _wrapText(...[lines, width]: Parameters<Textbox['_wrapText']>): ReturnType<Textbox['_wrapText']> {
    return super._wrapText(lines, this.card ? Math.max(this.fontSize, width - this.card.pad * 2) : width)
  }

  /** Words stay inside the padding, and in the middle of the card from top to bottom. */
  _getLineLeftOffset(line: number): number {
    const x = super._getLineLeftOffset(line)
    return !this.card || this.textAlign === 'center' ? x : this.textAlign === 'right' ? x - this.card.pad : x + this.card.pad
  }

  _getTopOffset(): number {
    return super._getTopOffset() + (this.card ? (this.height - this.wordsHeight()) / 2 : 0)
  }

  /** Where the words start in an SVG file, which Fabric works out separately. */
  get wordsTop(): number { return this._getTopOffset() }

  cardPath(): Path | null {
    const c = this.card
    if (!c || !this.width || !this.height) return null
    const w = this.width, h = this.height, r = c.shape === 'rounded' ? Math.min(c.corner ?? 0, w / 2, h / 2) : 0
    const p = new Path(r ? `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : shapePath(c.shape), { originX: 'center', originY: 'center', fill: c.fill, stroke: c.stroke ?? null, strokeWidth: c.stroke ? c.strokeWidth ?? 2 : 0, strokeUniform: true, strokeLineJoin: 'round', objectCaching: false })
    const line = c.stroke ? c.strokeWidth ?? 2 : 0
    p.set({ left: 0, top: 0, scaleX: (this.width - line) / p.width, scaleY: (this.height - line) / p.height })
    return p
  }

  private boxes(line: number): CharBox[] { return this.__charBounds[line] as unknown as CharBox[] }

  enlargeSpaces(): void { if (!this.curve) super.enlargeSpaces() }

  /** The gap that follows a line, when it ends a paragraph and is not the last. */
  private gapAfter(line: number): number {
    return this.paragraphSpacing && line < this._textLines.length - 1 && this._styleMap && this.isEndOfWrapping(line) ? this.paragraphSpacing * this.fontSize : 0
  }

  private gapsBefore(line: number): number {
    let sum = 0
    for (let i = 0; i < line; i++) sum += this.gapAfter(i)
    return sum
  }

  getHeightOfLine(line: number): number {
    return super.getHeightOfLine(line) + (this.flat ? 0 : this.gapAfter(line))
  }

  getValueOfPropertyAt(...[line, char, property]: Parameters<Textbox['getValueOfPropertyAt']>): never {
    const value = super.getValueOfPropertyAt(line, char, property)
    // Underlines are laid out without gaps, so the gaps are added back as a shift.
    return (this.flat && property === 'deltaY' ? Number(value ?? 0) + this.gapsBefore(line) : value) as never
  }

  _renderTextDecoration(...a: Parameters<Textbox['_renderTextDecoration']>): void {
    this.flat = !this.bent && !!this.paragraphSpacing
    try { super._renderTextDecoration(...a) } finally { this.flat = false }
  }

  _render(ctx: CanvasRenderingContext2D): void {
    this.cardPath()?.render(ctx)
    this.onArc(() => super._render(ctx))
  }

  _toSVG(): string[] {
    const words = this.onArc(() => super._toSVG())
    const card = this.cardPath()
    return card ? [card.toSVG(), ...words] : words
  }

  private onArc<T>(draw: () => T): T {
    if (!this.bent) return draw()
    this.path = ON_ARC
    try { return draw() } finally { this.path = undefined as unknown as FabricPath }
  }

  /** Measures one line of an SVG export without its paragraph gap. */
  flatly<T>(run: () => T): T {
    this.flat = true
    try { return run() } finally { this.flat = false }
  }

  /** SVG backgrounds for curved text: one turned box behind each letter. */
  arcBackground(rects: (string | number)[], line: number): void {
    const size = this.flatly(() => this.getHeightOfLine(line)) / this.lineHeight
    this.boxes(line).slice(0, -1).forEach((b, i) => {
      const color = this.getValueOfPropertyAt(line, i, 'textBackgroundColor') as string
      if (!color || b.renderLeft === undefined) return
      rects.push(`<rect fill="${color}" x="${-b.width / 2}" y="${-size * (1 - this._fontSizeFraction)}" width="${b.width}" height="${size}" transform="translate(${b.renderLeft} ${b.renderTop}) rotate(${((b.angle ?? 0) * 180) / Math.PI})" />\n`)
    })
  }

  get isBent(): boolean { return this.bent }
}

/* Fabric marks its SVG line writers private, so they are wrapped here rather than overridden above. */
type Writer = (this: DesignText, out: (string | number)[], line: number, left: number, top: number) => void
const base = Textbox.prototype as unknown as Record<'_setSVGTextLineText' | '_setSVGTextLineBg', Writer>
const svgOffsets = (Textbox.prototype as unknown as { _getSVGLeftTopOffsets(this: DesignText): { textLeft: number; textTop: number; lineTop: number } })._getSVGLeftTopOffsets
Object.assign(DesignText.prototype, {
  _getSVGLeftTopOffsets(this: DesignText) {
    const at = svgOffsets.call(this)
    return this.card ? { ...at, textTop: this.wordsTop } : at
  },
  _setSVGTextLineText: function (out, line, left, top) {
    const from = out.length
    this.flatly(() => base._setSVGTextLineText.call(this, out, line, left, top))
    // Fabric leaves no space between a letter's turn and its style, which makes the whole file unreadable.
    for (let i = from; i < out.length; i++) out[i] = String(out[i]).replace(/^(<tspan [^>]*?")style=/, '$1 style=')
  } satisfies Writer,
  _setSVGTextLineBg: function (out, line, left, top) {
    if (this.isBent) this.arcBackground(out, line)
    else this.flatly(() => base._setSVGTextLineBg.call(this, out, line, left, top))
  } satisfies Writer,
})

classRegistry.setClass(DesignText, 'Textbox')
