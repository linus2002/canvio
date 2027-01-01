import { ActiveSelection, type FabricObject } from 'fabric'
import { baseOf, isAnimated, keysAt, poseObject, putKey, type AnimatedBase } from '@/features/animation/engine'
import { clamp } from '@/utils'
import type { CObject } from './fabric'
import type { StageCanvas } from './StageCanvas'

interface Look { x: number; y: number; sx: number; sy: number; angle: number; opacity: number; color: string; w: number; h: number }
/** An element that is shown somewhere other than where it rests. */
interface Held { base: AnimatedBase; left: number; top: number; seen: Look }

/** The short way round between two directions. */
const turn = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180
const near = (a: number, b: number, d = 1e-3) => Math.abs(a - b) <= d

/**
 * Shows the open page at one moment of its animation. Documents only ever hold elements at rest, so
 * everything that reads the canvas does it through `atRest`. A change made while the playhead stands
 * at a moment becomes a keyframe there, or moves the resting place of an element without keyframes.
 */
export class Poser {
  time: number | null = null
  private held = new Map<FabricObject, Held>()
  constructor(private canvas: StageCanvas, private frameHeight: () => number, private bake: (o: CObject) => void) {}

  get active(): boolean { return this.time !== null }
  has(o: FabricObject): boolean { return this.held.has(o) }

  seek(t: number | null): void {
    this.loose(() => { this.absorb(); this.time = t; this.pose() })
  }

  /** Runs with every element where the document has it, then shows the moment again. */
  atRest<T>(run: () => T): T {
    if (!this.active) return run()
    return this.loose(() => {
      this.absorb()
      this.held.forEach((h) => this.settle(h))
      try { return run() } finally { this.pose() }
    })
  }

  /** Lets go of elements that are about to be rebuilt. They are posed again after the next commit. */
  release(list: FabricObject[]): void {
    if (!this.active || !list.some((o) => this.held.has(o))) return
    this.loose(() => {
      this.absorb()
      for (const o of list) { const h = this.held.get(o); if (h) { this.settle(h); this.held.delete(o) } }
    })
  }

  /** Moves everything to the playhead, picking up elements that were added or have changed their animation. */
  pose(): void {
    const on = new Set(this.canvas.getObjects())
    for (const o of this.held.keys()) if (!on.has(o)) this.held.delete(o)
    for (const o of on as Set<CObject>) {
      let h = this.held.get(o)
      if (this.time === null || o.excludeFromExport || !isAnimated(o)) {
        if (h) { this.settle(h); this.held.delete(o) }
        continue
      }
      if (!h) { h = { base: baseOf(o), left: o.left, top: o.top, seen: look(o) }; this.held.set(o, h) }
      Object.assign(h.base, { animation: o.animation, exit: o.exit, loop: o.loop, keys: o.keys })
      poseObject(h.base, this.time, this.frameHeight())
      h.seen = look(o)
    }
  }

  private settle(h: Held): void {
    const o = h.base.object
    // Colour is put back even when its keyframes were just removed.
    poseObject({ ...h.base, keys: h.base.keys ?? [] }, Infinity, this.frameHeight())
    o.set({ left: h.left, top: h.top })
    o.setCoords()
  }

  /** Members of a multiple selection are measured from its centre, so it is taken apart for a moment. */
  private loose<T>(run: () => T): T {
    const a = this.canvas.getActiveObject()
    if (!(a instanceof ActiveSelection)) return run()
    const list = a.getObjects()
    this.canvas.discardActiveObject()
    try { return run() } finally {
      const left = list.filter((o) => this.canvas.contains(o))
      if (left.length > 1) this.canvas.setActiveObject(new ActiveSelection(left, { canvas: this.canvas }))
      else if (left.length) this.canvas.setActiveObject(left[0])
    }
  }

  private absorb(): void {
    if (this.time === null) return
    for (const h of this.held.values()) this.absorbOne(h, this.time)
  }

  private absorbOne(h: Held, t: number): void {
    const b = h.base, o = b.object as CObject, was = h.seen, now = look(o)
    const sized = !near(now.w, was.w, 0.01) || !near(now.h, was.h, 0.01)
    if (!sized && near(now.x, was.x, 0.01) && near(now.y, was.y, 0.01) && near(now.sx, was.sx, 1e-4) && near(now.sy, was.sy, 1e-4) && near(turn(was.angle, now.angle), 0, 0.01) && near(now.opacity, was.opacity) && now.color === was.color) return
    const rx = now.sx / (was.sx || 1), ry = now.sy / (was.sy || 1)
    const k = b.keys?.length ? keysAt(b.keys, t) : null
    // Effects such as a fade also change what is seen; only the part that belongs to the element is stored.
    const effect = clamp(was.opacity / Math.max(0.001, b.opacity * (k?.opacity ?? 1)), 0.001, 1)
    if (k && !sized && near(rx, ry, 0.01)) {
      const at = Math.round(t * 100) / 100
      const before = b.keys!.findLast((x) => x.at <= at + 0.02)
      const recolored = now.color !== was.color
      const next = {
        at, dx: k.dx + now.x - was.x, dy: k.dy + now.y - was.y, scale: Math.max(0.01, k.scale * rx), angle: k.angle + turn(was.angle, now.angle),
        opacity: near(now.opacity, was.opacity) ? k.opacity : clamp(now.opacity / (b.opacity * effect), 0, 1), ease: before?.ease ?? ('smooth' as const), ...(recolored ? { fill: now.color } : k.fill ? { fill: k.fill } : {}),
      }
      // Once one keyframe has a colour they all need one, or there is nothing to blend from.
      o.keys = putKey(recolored ? b.keys!.map((x) => ({ ...x, fill: x.fill ?? b.color })) : b.keys!, next)
      b.keys = o.keys
      return
    }
    const s = k?.scale ?? 1
    b.center = { x: b.center.x + (now.x - was.x) / (sized ? s : 1), y: b.center.y + (now.y - was.y) / (sized ? s : 1) }
    b.scaleX *= rx
    b.scaleY *= ry
    b.angle += turn(was.angle, now.angle)
    if (!near(now.opacity, was.opacity)) b.opacity = clamp(now.opacity / (effect * (k?.opacity ?? 1)), 0, 1)
    if (now.color !== was.color) b.color = now.color
    poseObject({ ...b, keys: b.keys ?? [] }, Infinity, this.frameHeight())
    this.bake(o)
    h.base = baseOf(o)
    h.left = o.left
    h.top = o.top
    h.seen = look(o)
  }
}

function look(o: FabricObject): Look {
  const c = o.getCenterPoint(), kind = (o as CObject).kind
  const paint = kind === 'line' || kind === 'drawing' ? o.stroke : o.fill
  return { x: c.x, y: c.y, sx: o.scaleX, sy: o.scaleY, angle: o.angle, opacity: o.opacity, color: typeof paint === 'string' ? paint : '', w: o.width, h: o.height }
}
