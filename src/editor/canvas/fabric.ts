import {
  FabricObject, Gradient, Group, InteractiveFabricObject, Path, Textbox, config, controlsUtils,
} from 'fabric'
import '@/editor/images/filters'
import './clipDown'
import '@/editor/images/DesignImage'
import { prepareWire } from '@/editor/board/route'
// Loaded for its effect as well: it registers the text class. A plain named import used only as a type would be dropped.
import '@/editor/text/DesignText'
import type { DesignText } from '@/editor/text/DesignText'
import type { CustomProps, GradientStop, ObjectKind } from '@/types'
import { uid } from '@/utils'

/* Fabric 7 positions from the centre by default. Documents here store the top-left corner. */
InteractiveFabricObject.ownDefaults = {
  ...InteractiveFabricObject.ownDefaults,
  originX: 'left',
  originY: 'top',
  borderColor: '#7100d6',
  cornerColor: '#ffffff',
  cornerStrokeColor: '#7100d6',
  cornerStyle: 'circle',
  cornerSize: 11,
  touchCornerSize: 28,
  transparentCorners: false,
  borderScaleFactor: 1.6,
  snapAngle: 45,
  snapThreshold: 4,
}
Object.assign(FabricObject.ownDefaults, { originX: 'left', originY: 'top' })
Textbox.ownDefaults = { ...Textbox.ownDefaults, splitByGrapheme: false }
config.textureSize = 4096

export type CObject = FabricObject & Partial<CustomProps>

export const CUSTOM_PROPS: (keyof CustomProps)[] = [
  'id', 'name', 'kind', 'locked', 'assetId', 'adjust', 'filterPreset', 'filterAmount', 'clipTo', 'cut', 'backing', 'maskShape', 'frameShape', 'chart',
  'list', 'textCase', 'plainText', 'textEffect', 'animation', 'line', 'paragraphSpacing', 'curve',
  'exit', 'loop', 'keys', 'card', 'connector', 'cell', 'source', 'act', 'startHidden', 'block',
]

export const kindOf = (o: CObject): ObjectKind =>
  o.kind ?? (o instanceof Textbox ? 'text' : o instanceof Group ? 'group' : 'shape')

const KIND_NAMES: Record<ObjectKind, string> = {
  text: 'Text', shape: 'Shape', line: 'Line', image: 'Image', frame: 'Frame', chart: 'Chart',
  graphic: 'Graphic', drawing: 'Drawing', group: 'Group', block: 'Interactive block',
}

export const objectName = (o: CObject): string =>
  o.name ?? (o instanceof Textbox ? o.text.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Text' : KIND_NAMES[kindOf(o)])

/** Applies interaction rules that follow from an object's kind and lock state. */
export function prepareObject(o: CObject): CObject {
  o.id ??= uid()
  const locked = !!o.locked
  o.set({
    lockMovementX: locked, lockMovementY: locked, lockRotation: locked, lockScalingX: locked, lockScalingY: locked,
    hasControls: !locked, hoverCursor: locked ? 'default' : 'move', editable: !locked, borderDashArray: locked ? [4, 4] : null,
  })
  const kind = kindOf(o)
  if (o.connector) { prepareWire(o); return o }
  // The layout decides where a collage photo goes and how large it is.
  if (o.cell) o.set({ hasControls: false, lockRotation: true, lockScalingX: true, lockScalingY: true })
  if (kind === 'line') {
    o.setControlsVisibility({ mt: false, mb: false, tl: false, tr: false, bl: false, br: false })
    o.padding = 8
  }
  // Curved text takes its width from the arc, so there is no box to widen.
  if (kind === 'text') o.setControlsVisibility({ mt: false, mb: false, ml: !(o as DesignText).curve, mr: !(o as DesignText).curve })
  if (kind === 'drawing') o.perPixelTargetFind = true
  if (kind === 'chart' || kind === 'graphic') o.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
  return o
}

/** The rotate handle sits below objects, clear of anything stacked above them. */
const objectControls = controlsUtils.createObjectDefaultControls
const textboxControls = controlsUtils.createTextboxDefaultControls
const lowerRotate = <T extends Record<string, { y: number; offsetY: number; withConnection: boolean }>>(controls: T): T => {
  Object.assign(controls.mtr, { y: 0.5, offsetY: 30, withConnection: false })
  return controls
}
InteractiveFabricObject.createControls = () => ({ controls: lowerRotate(objectControls()) })
Textbox.createControls = () => ({ controls: lowerRotate(textboxControls()) })

export function makeGradient(angle: number, stops: GradientStop[]): Gradient<'linear'> {
  const a = (angle * Math.PI) / 180
  const x = Math.cos(a) / 2, y = Math.sin(a) / 2
  return new Gradient({
    type: 'linear', gradientUnits: 'percentage',
    coords: { x1: 0.5 - x, y1: 0.5 - y, x2: 0.5 + x, y2: 0.5 + y },
    colorStops: stops.map((s) => ({ offset: s.offset, color: s.color })),
  })
}

/** Reads back what `makeGradient` wrote, for the colour picker. */
export function readGradient(g: Gradient<'linear'>): { angle: number; stops: GradientStop[] } {
  const c = g.coords
  return {
    angle: Math.round((Math.atan2(c.y2 - c.y1, c.x2 - c.x1) * 180) / Math.PI),
    stops: g.colorStops.map((s) => ({ offset: s.offset, color: s.color })),
  }
}

/** A 100-unit shape path, stretched to cover w x h, as a clip centred on its owner. */
export const maskPath = (d: string, w: number, h: number): Path => {
  const p = new Path(d, { originX: 'center', originY: 'center', strokeWidth: 0 })
  p.set({ left: 0, top: 0, scaleX: w / p.width, scaleY: h / p.height })
  return p
}

export const walk = (objects: FabricObject[], visit: (o: CObject) => void): void => {
  for (const o of objects) {
    visit(o as CObject)
    if (o instanceof Group) walk(o.getObjects(), visit)
  }
}
