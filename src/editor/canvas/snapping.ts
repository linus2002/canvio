import { Textbox, type FabricObject } from 'fabric'
import type { Guide, StageCanvas } from './StageCanvas'

type Axis = 'x' | 'y'
export interface Box { left: number; top: number; width: number; height: number }
/** Everything a moving element can line up with. */
export interface SnapLines { x: number[]; y: number[]; boxes: Box[] }

const edges = (start: number, size: number) => [start, start + size / 2, start + size]

/** Pure matching step: the smallest shift that lines up any edge or centre with a candidate. */
export function nearest(own: number[], candidates: number[], tolerance: number): { shift: number; at: number } | null {
  let best: { shift: number; at: number } | null = null
  for (const o of own) {
    for (const c of candidates) {
      const shift = c - o
      if (Math.abs(shift) <= tolerance && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at: c }
    }
  }
  return best
}

/**
 * Finds a shift that makes gaps equal: halfway between two neighbours, or continuing the gap of a
 * row the element sits next to. Only neighbours that share the element's row or column count.
 */
export function evenSpacing(own: Box, others: Box[], axis: Axis, tolerance: number): { shift: number; gaps: [number, number][] } | null {
  const [start, size, cross, depth] = axis === 'x' ? (['left', 'width', 'top', 'height'] as const) : (['top', 'height', 'left', 'width'] as const)
  const row = others.filter((b) => b[cross] < own[cross] + own[depth] && b[cross] + b[depth] > own[cross]).sort((a, b) => a[start] - b[start])
  const at = own[start], end = at + own[size]
  const before = row.filter((b) => b[start] + b[size] <= at + tolerance).sort((a, b) => a[start] + a[size] - b[start] - b[size])
  const after = row.filter((b) => b[start] >= end - tolerance)
  const tail = (b: Box) => b[start] + b[size]
  const options: { to: number; gaps: (to: number) => [number, number][] }[] = []
  const [b2, b1] = before.slice(-2).length === 2 ? before.slice(-2) : [undefined, before[before.length - 1]]
  const [a1, a2] = after
  if (b1 && a1 && a1[start] - tail(b1) >= own[size]) options.push({ to: (tail(b1) + a1[start] - own[size]) / 2, gaps: (to) => [[tail(b1), to], [to + own[size], a1[start]]] })
  if (b1 && b2 && b1[start] > tail(b2)) options.push({ to: tail(b1) + b1[start] - tail(b2), gaps: (to) => [[tail(b2), b1[start]], [tail(b1), to]] })
  if (a1 && a2 && a2[start] > tail(a1)) options.push({ to: a1[start] - (a2[start] - tail(a1)) - own[size], gaps: (to) => [[to + own[size], a1[start]], [tail(a1), a2[start]]] })
  const best = options.filter((o) => Math.abs(o.to - at) <= tolerance).sort((a, b) => Math.abs(a.to - at) - Math.abs(b.to - at))[0]
  return best ? { shift: best.to - at, gaps: best.gaps(best.to) } : null
}

export function collectLines(canvas: StageCanvas, moving: FabricObject): SnapLines {
  const skip = new Set<FabricObject>([moving, ...canvas.getActiveObjects()])
  const lines: SnapLines = canvas.infinite ? { x: [], y: [], boxes: [] } : { x: edges(0, canvas.pageWidth), y: edges(0, canvas.pageHeight), boxes: [] }
  const p = canvas.print
  if (p) {
    if (p.showBleed && p.bleed) { lines.x.push(-p.bleed, canvas.pageWidth + p.bleed); lines.y.push(-p.bleed, canvas.pageHeight + p.bleed) }
    for (const l of [...p.folds, ...p.guides]) lines[l.axis].push(l.at)
  }
  for (const inset of [canvas.margins, canvas.safeArea, p?.safe, p?.margin]) {
    if (!inset) continue
    lines.x.push(inset.left, canvas.pageWidth - inset.right)
    lines.y.push(inset.top, canvas.pageHeight - inset.bottom)
  }
  for (const o of canvas.getObjects()) {
    if (skip.has(o) || !o.visible || (o as { connector?: unknown }).connector) continue
    const r = o.getBoundingRect()
    lines.x.push(...edges(r.left, r.width))
    lines.y.push(...edges(r.top, r.height))
    // A full-page panel is a backdrop rather than a neighbour.
    if (canvas.infinite || r.width < canvas.pageWidth * 0.98 || r.height < canvas.pageHeight * 0.98) lines.boxes.push(r)
  }
  return lines
}

export interface SnapOptions { guides: boolean; grid: number }

export function snapMove(canvas: StageCanvas, target: FabricObject, lines: SnapLines, options: SnapOptions): Guide[] {
  target.setCoords()
  const tolerance = 6 / canvas.getZoom()
  const guides: Guide[] = []
  for (const axis of ['x', 'y'] as const) {
    const r = target.getBoundingRect()
    const [start, size, prop] = axis === 'x' ? [r.left, r.width, 'left' as const] : [r.top, r.height, 'top' as const]
    const hit = options.guides ? nearest(edges(start, size), lines[axis], tolerance) : null
    const even = options.guides && !hit ? evenSpacing(r, lines.boxes, axis, tolerance) : null
    if (hit) {
      target[prop] += hit.shift
      guides.push({ axis, at: hit.at })
    } else if (even) {
      target[prop] += even.shift
      const across = axis === 'x' ? r.top + r.height / 2 : r.left + r.width / 2
      guides.push({ axis, at: across, gaps: even.gaps })
    } else if (options.grid) {
      target[prop] += Math.round(start / options.grid) * options.grid - start
    }
    target.setCoords()
  }
  return guides
}

/** Lines up the edge being dragged. The opposite edge stays where it is. */
export function snapResize(canvas: StageCanvas, target: FabricObject, corner: string, lines: SnapLines, options: SnapOptions): Guide[] {
  // Edges of a turned element do not run along the page, so there is nothing to line up.
  if (Math.abs(target.angle % 360) > 0.01 || target.skewX || target.skewY) return []
  const dirX = corner.includes('l') ? -1 : corner.includes('r') ? 1 : 0
  const dirY = corner.startsWith('t') ? -1 : corner.startsWith('b') ? 1 : 0
  target.setCoords()
  const w = target.getScaledWidth(), h = target.getScaledHeight()
  const c = target.getCenterPoint()
  const tolerance = 6 / canvas.getZoom()
  const edge = (axis: Axis, dir: number, centre: number, size: number) => {
    if (!dir) return null
    const at = centre + (dir * size) / 2
    const hit = options.guides ? nearest([at], lines[axis], tolerance) : null
    if (hit) return { ...hit, axis, dir, size, guide: true }
    if (!options.grid) return null
    const to = Math.round(at / options.grid) * options.grid
    return { shift: to - at, at: to, axis, dir, size, guide: false }
  }
  const hits = [edge('x', dirX, c.x, w), edge('y', dirY, c.y, h)].filter((x) => x !== null)
  if (!hits.length) return []
  const anchor = { x: c.x - (dirX * w) / 2, y: c.y - (dirY * h) / 2 }
  const uniform = dirX !== 0 && dirY !== 0
  let nw = w, nh = h
  let used = hits
  if (uniform) {
    // Corners keep the proportions, so only the closer of the two edges can be met exactly.
    const best = hits.sort((a, b) => Number(b.guide) - Number(a.guide) || Math.abs(a.shift) - Math.abs(b.shift))[0]
    const k = (best.size + best.dir * best.shift) / best.size
    nw = w * k
    nh = h * k
    used = [best]
  } else for (const hit of hits) { if (hit.axis === 'x') nw = w + hit.dir * hit.shift; else nh = h + hit.dir * hit.shift }
  if (nw < 1 || nh < 1) return []
  resizeTo(target, nw, nh, !uniform)
  const x = anchor.x + (dirX * target.getScaledWidth()) / 2, y = anchor.y + (dirY * target.getScaledHeight()) / 2
  const at = target.getCenterPoint()
  at.setXY(x, y)
  target.setPositionByOrigin(at, 'center', 'center')
  target.setCoords()
  return used.filter((u) => u.guide).map(({ axis, at: line }) => ({ axis, at: line }))
}

function resizeTo(o: FabricObject, w: number, h: number, side: boolean): void {
  if (o instanceof Textbox && side) return void o.set({ width: w / o.scaleX - o.strokeWidth })
  const s = o.strokeWidth
  const fit = (size: number, length: number, scale: number) => (o.strokeUniform ? (size - s) / length : size / (length + s)) * Math.sign(scale || 1)
  o.set({ scaleX: fit(w, o.width, o.scaleX), scaleY: fit(h, o.height, o.scaleY) })
}
