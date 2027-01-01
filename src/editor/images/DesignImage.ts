import { FabricImage, Path, Point, Rect, classRegistry, util } from 'fabric'

const ORIGIN = new Point(0, 0)

/** The outline of a photo's mask or rounded corners, in the photo's own coordinates. */
function clipOutline(clip: unknown): string | null {
  if (clip instanceof Path) {
    return util.joinPath(util.transformPath(clip.path, [clip.scaleX, 0, 0, clip.scaleY, 0, 0], clip.pathOffset))
  }
  if (clip instanceof Rect) {
    const w = clip.width, h = clip.height, r = Math.min(clip.rx, w / 2, h / 2), l = -w / 2, t = -h / 2
    return `M${l + r} ${t}H${l + w - r}A${r} ${r} 0 0 1 ${l + w} ${t + r}V${t + h - r}A${r} ${r} 0 0 1 ${l + w - r} ${t + h}H${l + r}A${r} ${r} 0 0 1 ${l} ${t + h - r}V${t + r}A${r} ${r} 0 0 1 ${l + r} ${t}Z`
  }
  return null
}

/** Fabric's image, with borders that follow a mask or rounded corners instead of being cut off by them. */
export class DesignImage extends FabricImage {
  static type = 'Image'

  private get outline(): string | null { return this.stroke && this.strokeWidth ? clipOutline(this.clipPath) : null }

  drawObject(...a: Parameters<FabricImage['drawObject']>): void {
    const [ctx, forClipping] = a
    const d = forClipping ? null : this.outline
    if (!d) return super.drawObject(...a)
    const stroke = this.stroke
    this.stroke = null
    try { super.drawObject(...a) } finally { this.stroke = stroke }
    ctx.save()
    const k = this.strokeUniform ? this.getObjectScaling() : { x: 1, y: 1 }
    const path = new Path2D()
    path.addPath(new Path2D(d), new DOMMatrix([k.x, 0, 0, k.y, 0, 0]))
    ctx.scale(1 / k.x, 1 / k.y)
    this._setLineDash(ctx, this.strokeDashArray)
    this._setStrokeStyles(ctx, this)
    ctx.stroke(path)
    ctx.restore()
  }

  toSVG(...a: Parameters<FabricImage['toSVG']>): string {
    const d = this.outline
    if (!d) return super.toSVG(...a)
    const { stroke, strokeWidth } = this
    this.stroke = null
    let image: string
    try { image = super.toSVG(...a) } finally { this.stroke = stroke }
    const dash = this.strokeDashArray?.length ? ` stroke-dasharray="${this.strokeDashArray.join(' ')}"` : ''
    const m = this.calcTransformMatrix()
    // A uniform border keeps its width when the photo is stretched, so the outline is moved instead of the drawing.
    const placed = this.strokeUniform ? { d: util.joinPath(util.transformPath(new Path(d).path, m, ORIGIN)), at: '' } : { d, at: `transform="${util.matrixToSVG(m)}" ` }
    return `${image}<path ${placed.at}d="${placed.d}" opacity="${this.opacity}" fill="none" stroke="${String(stroke)}" stroke-width="${strokeWidth}" stroke-linecap="${this.strokeLineCap}"${dash} />\n`
  }
}
classRegistry.setClass(DesignImage, 'Image')
