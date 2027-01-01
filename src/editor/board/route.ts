import { Control, Group, Path, Point, type Canvas, type FabricObject, type StaticCanvas } from 'fabric'
import type { ConnectorEnd, ConnectorSpec, CustomProps } from '@/types'
import { connectorPath, type Box } from './connectors'

type Item = FabricObject & Partial<CustomProps>
type Wire = Path & Partial<CustomProps> & { connector: ConnectorSpec }
const isWire = (o: FabricObject): o is Wire => !!(o as Item).connector

/** Elements by id, with the contents of ordinary groups. */
function index(objects: FabricObject[], map = new Map<string, FabricObject>()): Map<string, FabricObject> {
  for (const o of objects as Item[]) {
    if (o.connector) continue
    if (o.id) map.set(o.id, o)
    if (o instanceof Group && (o as Item).kind === 'group') index(o.getObjects(), map)
  }
  return map
}

function boxOf(end: ConnectorEnd, map: Map<string, FabricObject>): Box {
  const o = end.id ? map.get(end.id) : undefined
  if (!o) return { x: end.x, y: end.y, w: 0, h: 0 }
  o.setCoords()
  const r = o.getBoundingRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}

function drawWire(o: Wire, map: Map<string, FabricObject>): void {
  let { connector: c } = o
  const at = o.getCenterPoint(), dx = at.x - o.pathOffset.x, dy = at.y - o.pathOffset.y
  if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
    // The line itself was moved, so its loose ends go along.
    const move = (e: ConnectorEnd) => ({ ...e, x: e.x + dx, y: e.y + dy })
    c = { ...c, from: move(c.from), to: move(c.to) }
  }
  const r = connectorPath(boxOf(c.from, map), boxOf(c.to, map), c.route, c, o.strokeWidth)
  const next = new Path(r.d)
  const round = (v: number) => Math.round(v * 10) / 10
  o.set({
    path: next.path, width: next.width, height: next.height, pathOffset: next.pathOffset, scaleX: 1, scaleY: 1, angle: 0, flipX: false, flipY: false, dirty: true,
    connector: { ...c, from: { ...c.from, x: round(r.from[0]), y: round(r.from[1]) }, to: { ...c.to, x: round(r.to[0]), y: round(r.to[1]) } },
  } as Partial<Path>)
  o.setPositionByOrigin(next.pathOffset, 'center', 'center')
  o.setCoords()
}

/** Leads every connector back to its elements. Those in a multiple selection wait until they are let go. */
export function routeAll(objects: FabricObject[]): void {
  const wires = objects.filter((o): o is Wire => isWire(o) && !o.group)
  if (!wires.length) return
  const map = index(objects)
  wires.forEach((w) => drawWire(w, map))
}

/** The topmost element under a point that a connector can hold on to. */
export function targetAt(canvas: StaticCanvas, p: Point, skip?: FabricObject): Item | undefined {
  return canvas.getObjects().findLast((o) => o !== skip && o.visible && !o.excludeFromExport && !isWire(o) && (o as Item).kind !== 'drawing' && (o as Item).kind !== 'line' && (o.setCoords(), o.containsPoint(p))) as Item | undefined
}

export interface Host extends Canvas { hot: Box | null }
export const highlight = (canvas: Host, o: FabricObject | undefined): void => {
  const r = o?.getBoundingRect()
  canvas.hot = r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null
}

const endControl = (end: 'from' | 'to') => new Control({
  cursorStyle: 'crosshair', actionName: 'connect',
  positionHandler: (_d, _m, o) => {
    const c = (o as Wire).connector[end]
    return new Point(c.x, c.y).transform(o.canvas!.viewportTransform)
  },
  actionHandler: (_e, t, x, y) => {
    const o = t.target as Wire, canvas = o.canvas as Host
    const hit = targetAt(canvas, new Point(x, y), o)
    // Both ends on one element would have no length.
    const other = o.connector[end === 'from' ? 'to' : 'from'].id
    o.connector = { ...o.connector, [end]: hit?.id && hit.id !== other ? { id: hit.id, x, y } : { x, y } }
    drawWire(o, index(canvas.getObjects()))
    highlight(canvas, hit?.id === other ? undefined : hit)
    return true
  },
})

/** A connector is shaped by its two ends rather than by a box. */
export function prepareWire(o: Item): void {
  if (!isWire(o)) return
  const held = !!(o.connector.from.id || o.connector.to.id)
  o.controls = { from: endControl('from'), to: endControl('to') }
  o.set({ hasBorders: false, lockMovementX: o.locked || held, lockMovementY: o.locked || held, lockRotation: true, perPixelTargetFind: true, hoverCursor: held ? 'pointer' : 'move' })
}

export const makeWire = (from: ConnectorEnd, to: ConnectorEnd, look: Partial<ConnectorSpec> & { stroke?: string; strokeWidth?: number; name?: string } = {}): Path & Item => {
  const { stroke = '#55635d', strokeWidth = 3, name = 'Connector', ...rest } = look
  const p = new Path('M0 0L1 1', { fill: '', stroke, strokeWidth, strokeUniform: true, strokeLineCap: 'round', strokeLineJoin: 'round' })
  return Object.assign(p, { kind: 'line' as const, name, connector: { route: 'elbow' as const, start: 'none' as const, end: 'arrow' as const, ...rest, from, to } })
}
