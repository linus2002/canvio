import { FabricObject, Group, util } from 'fabric'
import type { CObject } from './fabric'

/* Clipping: an element marked `clipTo` is only drawn where the element under it is. Several in a row share the same
   one. The link is the order of the layers, so moving, hiding or swapping the lower element needs no upkeep. */

type Transformable = FabricObject & { _transformDone?: boolean }
const siblings = (o: FabricObject): FabricObject[] => (o.parent ?? o.canvas)?.getObjects() ?? []

/** The element that decides the shape, if there is one. */
export function baseOf(o: CObject): CObject | undefined {
  if (!o.clipTo) return
  const list = siblings(o) as CObject[]
  for (let i = list.indexOf(o) - 1; i >= 0; i--) if (!list[i].clipTo && !list[i].excludeFromExport) return list[i]
}

/* Two sheets for each level of nesting, kept for the next frame. */
const sheets: [HTMLCanvasElement, HTMLCanvasElement][] = []
let depth = 0
const clean = (c: HTMLCanvasElement, like: HTMLCanvasElement): CanvasRenderingContext2D => {
  const g = c.getContext('2d')!
  if (c.width !== like.width || c.height !== like.height) { c.width = like.width; c.height = like.height } else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height) }
  return g
}
/** Draws as if these were the element's own settings, without marking it as changed. */
function plainly<T>(o: FabricObject, as: Partial<FabricObject>, draw: () => T): T {
  const was = Object.fromEntries(Object.keys(as).map((k) => [k, o[k as keyof FabricObject]]))
  Object.assign(o, as)
  try { return draw() } finally { Object.assign(o, was) }
}

const render = FabricObject.prototype.render
FabricObject.prototype.render = function (this: CObject, ctx: CanvasRenderingContext2D): void {
  const base = this.clipTo && !this.isNotVisible() ? baseOf(this) : undefined
  // Only real canvases can be layered; anything else, such as a recorder, draws the element whole.
  if (!base || !(ctx.canvas instanceof HTMLCanvasElement)) return render.call(this, ctx)
  const [one, two] = (sheets[depth] ??= [document.createElement('canvas'), document.createElement('canvas')]), mine = clean(one, ctx.canvas), its = clean(two, ctx.canvas), now = ctx.getTransform()
  depth++
  try {
    mine.setTransform(now)
    plainly(this, { globalCompositeOperation: 'source-over' }, () => render.call(this, mine))
    // The lower element can be outside a selection that the upper one is in, so it is placed on the page from scratch.
    const around = this.group as Transformable | undefined, above = base.group as Transformable | undefined, was = above?._transformDone
    its.setTransform(now)
    if (around?._transformDone) its.transform(...util.invertTransform(around.calcTransformMatrix()))
    if (above) above._transformDone = false
    try { plainly(base, { globalCompositeOperation: 'source-over', opacity: 1, shadow: null, visible: true }, () => base.render(its)) } finally { if (above) above._transformDone = was }
  } finally { depth-- }
  mine.setTransform(1, 0, 0, 1, 0, 0)
  mine.globalCompositeOperation = 'destination-in'
  mine.drawImage(two, 0, 0)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = this.globalCompositeOperation
  ctx.drawImage(one, 0, 0)
  ctx.restore()
}

export const blended = (o: FabricObject): boolean => o.globalCompositeOperation !== 'source-over'

/** Fabric writes neither blending nor this kind of clipping to SVG, so both are put around what it writes. */
export function prepareSvg(list: FabricObject[]): void {
  for (const o of list as CObject[]) {
    if (o instanceof Group) prepareSvg(o.getObjects())
    const base = baseOf(o), mix = blended(o)
    if (!base && !mix) continue
    const write = o.toSVG, whole = base?.toSVG
    o.toSVG = function (...a) {
      let svg = write.apply(this, a)
      if (base && whole) { const id = `clip-${o.id}`; svg = `<mask id="${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">${plainly(base, { opacity: 1, shadow: null, visible: true }, () => whole.apply(base, a))}</mask><g mask="url(#${id})">${svg}</g>` }
      return mix ? `<g style="mix-blend-mode:${o.globalCompositeOperation}">${svg}</g>\n` : svg
    }
  }
}
