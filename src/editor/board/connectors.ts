import type { ConnectorRoute, LineCap } from '@/types'

export interface Box { x: number; y: number; w: number; h: number }
type P = [number, number]
type Side = 'left' | 'right' | 'top' | 'bottom'
const NORMAL: Record<Side, P> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }
const r1 = (v: number) => Math.round(v * 10) / 10
const mid = (b: Box): P => [b.x + b.w / 2, b.y + b.h / 2]

const sidePoint = (b: Box, s: Side): P => {
  const [cx, cy] = mid(b), [nx, ny] = NORMAL[s]
  return [cx + (nx * b.w) / 2, cy + (ny * b.h) / 2]
}

/** The sides that face each other. A loose end is a box without size. */
export function facingSides(a: Box, b: Box): [Side, Side] {
  const [ax, ay] = mid(a), [bx, by] = mid(b)
  // The clear distance decides, so wide boxes above each other still join top to bottom.
  const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
  if (gapX >= gapY) return bx >= ax ? ['right', 'left'] : ['left', 'right']
  return by >= ay ? ['bottom', 'top'] : ['top', 'bottom']
}

/** Where the line from the centre of a box towards a point leaves the box. */
function edgeTowards(b: Box, [px, py]: P): P {
  const [cx, cy] = mid(b), dx = px - cx, dy = py - cy
  if (!b.w || !b.h || (!dx && !dy)) return [cx, cy]
  const k = Math.min(b.w / 2 / (Math.abs(dx) || 1e-9), b.h / 2 / (Math.abs(dy) || 1e-9), 1)
  return [cx + dx * k, cy + dy * k]
}

function cap(kind: LineCap, [x, y]: P, [fx, fy]: P, weight: number): string {
  if (kind === 'none') return ''
  const s = weight * 3.2 + 6
  if (kind === 'dot') { const r = weight * 1.4 + 2; return `M${r1(x - r)} ${r1(y)}A${r1(r)} ${r1(r)} 0 1 0 ${r1(x + r)} ${r1(y)}A${r1(r)} ${r1(r)} 0 1 0 ${r1(x - r)} ${r1(y)}` }
  const a = Math.atan2(y - fy, x - fx)
  const wing = (d: number): P => [x - s * Math.cos(a + d), y - s * Math.sin(a + d)]
  const [l, r] = [wing(0.5), wing(-0.5)]
  return `M${r1(l[0])} ${r1(l[1])}L${r1(x)} ${r1(y)}L${r1(r[0])} ${r1(r[1])}`
}

/** The drawing for a connector, in page coordinates, and the points where it touches its elements. */
export function connectorPath(a: Box, b: Box, route: ConnectorRoute, caps: { start: LineCap; end: LineCap }, weight: number): { d: string; from: P; to: P } {
  if (route === 'straight') {
    const p = edgeTowards(a, mid(b)), q = edgeTowards(b, mid(a))
    return { from: p, to: q, d: `M${r1(p[0])} ${r1(p[1])}L${r1(q[0])} ${r1(q[1])}${cap(caps.start, p, q, weight)}${cap(caps.end, q, p, weight)}` }
  }
  const [sa, sb] = facingSides(a, b)
  const p = sidePoint(a, sa), q = sidePoint(b, sb), n = NORMAL[sa], m = NORMAL[sb]
  if (route === 'curved') {
    const reach = Math.max(24, (Math.abs(q[0] - p[0]) * Math.abs(n[0]) + Math.abs(q[1] - p[1]) * Math.abs(n[1])) / 2)
    const c1: P = [p[0] + n[0] * reach, p[1] + n[1] * reach], c2: P = [q[0] + m[0] * reach, q[1] + m[1] * reach]
    return { from: p, to: q, d: `M${r1(p[0])} ${r1(p[1])}C${[c1, c2, q].map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' ')}${cap(caps.start, p, c1, weight)}${cap(caps.end, q, c2, weight)}` }
  }
  const across = n[0] !== 0
  const turn = across ? (p[0] + q[0]) / 2 : (p[1] + q[1]) / 2
  const pts: P[] = across ? [p, [turn, p[1]], [turn, q[1]], q] : [p, [p[0], turn], [q[0], turn], q]
  const d = pts.reduce((s, [x, y], i) => `${s}${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`, '')
  // The arrow follows the last stretch even when it has no length.
  return { from: p, to: q, d: `${d}${cap(caps.start, p, [p[0] + n[0], p[1] + n[1]], weight)}${cap(caps.end, q, [q[0] + m[0], q[1] + m[1]], weight)}` }
}
