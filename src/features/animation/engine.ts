import type { FabricObject } from 'fabric'
import type { AnimationEffect, CustomProps, Easing, ElementAnimation, Keyframe, LoopAnimation, LoopEffect, TransitionKind } from '@/types'
import { clamp } from '@/utils'
import { mix, parseColor } from '@/utils/color'

export const EFFECTS: { value: AnimationEffect; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'slide', label: 'Slide in' },
  { value: 'pan', label: 'Pan' },
  { value: 'pop', label: 'Pop' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'spin', label: 'Rotate' },
  { value: 'pulse', label: 'Pulse' },
]

export const LOOPS: { value: LoopEffect; label: string }[] = [
  { value: 'pulse', label: 'Pulse' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'float', label: 'Float' },
  { value: 'sway', label: 'Sway' },
  { value: 'swing', label: 'Swing' },
  { value: 'spin', label: 'Rotate' },
  { value: 'blink', label: 'Blink' },
]

export const EASINGS: { value: Easing; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'linear', label: 'Even' },
  { value: 'in', label: 'Speed up' },
  { value: 'out', label: 'Slow down' },
  { value: 'hold', label: 'Jump at the end' },
]

export const TRANSITIONS: { value: TransitionKind; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'slide', label: 'Slide' },
  { value: 'push', label: 'Push' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'dip', label: 'Fade through black' },
]

/** Seconds a page transition takes when the page does not say. */
export const TRANSITION_SECONDS = 0.6

export const easeOut = (t: number): number => 1 - (1 - t) ** 3
export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const backOut = (t: number): number => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
const bounceOut = (t: number): number => {
  const n = 7.5625, d = 2.75
  if (t < 1 / d) return n * t * t
  if (t < 2 / d) return n * (t - 1.5 / d) ** 2 + 0.75
  if (t < 2.5 / d) return n * (t - 2.25 / d) ** 2 + 0.9375
  return n * (t - 2.625 / d) ** 2 + 0.984375
}
const EASE: Record<Easing, (t: number) => number> = { smooth: easeInOut, linear: (t) => t, in: (t) => t ** 3, out: easeOut, hold: (t) => (t >= 1 ? 1 : 0) }

/** Distances are fractions of the frame height. */
export interface Pose { dx: number; dy: number; scale: number; angle: number; opacity: number }
const REST: Pose = { dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1 }

/** Where an entrance effect puts an element `t` seconds in. */
export function poseAt(effect: AnimationEffect, delay: number, duration: number, t: number): Pose {
  const p = duration <= 0 ? (t >= delay ? 1 : 0) : clamp((t - delay) / duration, 0, 1)
  const e = easeOut(p)
  if (effect === 'none' || p >= 1) return REST
  const fade = clamp(p * 1.6, 0, 1)
  switch (effect) {
    case 'fade': return { ...REST, opacity: e }
    case 'rise': return { ...REST, dy: (1 - e) * 0.08, opacity: fade }
    case 'drop': return { ...REST, dy: -(1 - e) * 0.08, opacity: fade }
    case 'slide': return { ...REST, dx: -(1 - e) * 0.14, opacity: fade }
    case 'pan': return { ...REST, dx: -(1 - easeInOut(p)) * 0.5, opacity: clamp(p * 4, 0, 1) }
    case 'pop': return { ...REST, scale: Math.max(0.01, 0.5 + 0.5 * backOut(p)), opacity: fade }
    case 'bounce': return { ...REST, dy: -(1 - bounceOut(p)) * 0.3, opacity: clamp(p * 5, 0, 1) }
    case 'zoom': return { ...REST, scale: Math.max(0.01, 0.1 + 0.9 * e), opacity: fade }
    case 'spin': return { ...REST, angle: -90 * (1 - e), scale: 0.6 + 0.4 * e, opacity: fade }
    case 'pulse': return { ...REST, scale: 1 + 0.18 * Math.sin(p * Math.PI * 2) * (1 - p), opacity: clamp(p * 4, 0, 1) }
  }
}

/** The way out is the entrance run backwards, after which the element is gone. */
export function exitPose(a: ElementAnimation, t: number): Pose {
  if (a.effect === 'none' || t <= a.delay) return REST
  if (t >= a.delay + a.duration) return { ...REST, opacity: 0 }
  return poseAt(a.effect, 0, 1, 1 - (t - a.delay) / a.duration)
}

export function loopPose(l: LoopAnimation, t: number): Pose {
  if (t < l.delay) return REST
  const p = (t - l.delay) / Math.max(0.1, l.period), wave = Math.sin(p * Math.PI * 2)
  switch (l.effect) {
    case 'pulse': return { ...REST, scale: 1 + 0.05 * (1 - Math.cos(p * Math.PI * 2)) }
    case 'bounce': return { ...REST, dy: -Math.abs(Math.sin(p * Math.PI)) * 0.05 }
    case 'float': return { ...REST, dy: wave * 0.015 }
    case 'sway': return { ...REST, dx: wave * 0.02 }
    case 'swing': return { ...REST, angle: wave * 8 }
    case 'spin': return { ...REST, angle: (p % 1) * 360 }
    case 'blink': return { ...REST, opacity: 0.6 + 0.4 * Math.cos(p * Math.PI * 2) }
  }
}

export type KeyValues = Omit<Keyframe, 'at' | 'ease'>
export const KEY_REST: KeyValues = { dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1 }

/** The movement at one moment. Before the first keyframe and after the last, the element holds still. */
export function keysAt(keys: Keyframe[], t: number): KeyValues {
  if (!keys.length) return KEY_REST
  const i = keys.findLastIndex((k) => k.at <= t + 1e-6)
  if (i < 0) return keys[0]
  const a = keys[i], b = keys[i + 1]
  if (!b) return a
  const p = EASE[a.ease](clamp((t - a.at) / Math.max(1e-6, b.at - a.at), 0, 1))
  const mid = (x: number, y: number) => x + (y - x) * p
  const from = a.fill ?? b.fill, to = b.fill ?? a.fill
  return { dx: mid(a.dx, b.dx), dy: mid(a.dy, b.dy), scale: mid(a.scale, b.scale), angle: mid(a.angle, b.angle), opacity: mid(a.opacity, b.opacity), ...(from && to ? { fill: mix(from, to, p) } : {}) }
}

/** Writes a keyframe at a moment, replacing one already there. */
export const putKey = (keys: Keyframe[], k: Keyframe): Keyframe[] =>
  [...keys.filter((x) => Math.abs(x.at - k.at) > 0.02), k].sort((a, b) => a.at - b.at)

type Moving = Pick<CustomProps, 'animation' | 'exit' | 'loop' | 'keys'>

export const isAnimated = (o: Moving): boolean => (!!o.animation && o.animation.effect !== 'none') || (!!o.exit && o.exit.effect !== 'none') || !!o.loop || !!o.keys?.length

/** Seconds until nothing about the element changes any more. */
export const settleTime = (o: Moving): number => o.loop ? Infinity : Math.max(
  o.animation && o.animation.effect !== 'none' ? o.animation.delay + o.animation.duration : 0, o.exit && o.exit.effect !== 'none' ? o.exit.delay + o.exit.duration : 0, o.keys?.at(-1)?.at ?? 0)

export interface AnimatedBase extends Moving {
  object: FabricObject
  center: { x: number; y: number }
  scaleX: number
  scaleY: number
  angle: number
  opacity: number
  /** The property that carries the element's colour, when it has a plain one. */
  paint: 'fill' | 'stroke' | null
  color: string
}

const paintOf = (o: FabricObject & { kind?: string }): AnimatedBase['paint'] => {
  const key = o.kind === 'line' || o.kind === 'drawing' ? 'stroke' : 'fill'
  return o.isType('Group', 'Image') || typeof o[key] !== 'string' || !parseColor(o[key] as string) ? null : key
}

export function baseOf(object: FabricObject): AnimatedBase {
  const { animation, exit, loop, keys } = object as FabricObject & Moving
  const c = object.getCenterPoint(), paint = paintOf(object)
  return {
    object, animation, exit, loop, keys, center: { x: c.x, y: c.y }, scaleX: object.scaleX, scaleY: object.scaleY, angle: object.angle, opacity: object.opacity,
    paint, color: paint ? String(object[paint]) : '',
  }
}

export const captureBase = (objects: FabricObject[]): AnimatedBase[] => objects.filter((o) => isAnimated(o as FabricObject & Moving)).map(baseOf)

/** Puts one element where it is at `t`. Without a time it goes back to rest. */
export function poseObject(b: AnimatedBase, t: number, frameHeight: number, exits = true): void {
  const still = !Number.isFinite(t)
  const k = still || !b.keys ? KEY_REST : keysAt(b.keys, t)
  const parts: Pose[] = still ? [] : [
    ...(b.animation ? [poseAt(b.animation.effect, b.animation.delay, b.animation.duration, t)] : []), ...(exits && b.exit ? [exitPose(b.exit, t)] : []), ...(b.loop ? [loopPose(b.loop, t)] : []),
  ]
  const p = parts.reduce((a, x) => ({ dx: a.dx + x.dx, dy: a.dy + x.dy, scale: a.scale * x.scale, angle: a.angle + x.angle, opacity: a.opacity * x.opacity }), REST)
  const scale = Math.max(0.001, p.scale * k.scale)
  const o = b.object
  o.set({ scaleX: b.scaleX * scale, scaleY: b.scaleY * scale, angle: b.angle + p.angle + k.angle, opacity: clamp(b.opacity * p.opacity * k.opacity, 0, 1) })
  if (b.paint && b.keys) o.set({ [b.paint]: k.fill ?? b.color })
  const at = o.getCenterPoint()
  at.setXY(b.center.x + k.dx + p.dx * frameHeight, b.center.y + k.dy + p.dy * frameHeight)
  o.setPositionByOrigin(at, 'center', 'center')
  o.setCoords()
}

export function applyAnimations(bases: AnimatedBase[], t: number, frameHeight: number, exits = true): void {
  for (const b of bases) poseObject(b, t, frameHeight, exits)
}

type Frame = CanvasImageSource

/** Draws the join between two frames. `p` runs from 0 to 1. */
export function drawTransition(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number, from: Frame, to: Frame, kind: TransitionKind, p: number, side: 'left' | 'right' | 'top' | 'bottom' = kind === 'wipe' ? 'left' : 'right'): void {
  const e = easeInOut(clamp(p, 0, 1))
  // One step towards the side the new frame comes from.
  const sx = side === 'right' ? w : side === 'left' ? -w : 0, sy = side === 'bottom' ? h : side === 'top' ? -h : 0
  ctx.save()
  switch (kind) {
    case 'none':
      ctx.drawImage(to, 0, 0, w, h)
      break
    case 'fade':
      ctx.drawImage(from, 0, 0, w, h)
      ctx.globalAlpha = e
      ctx.drawImage(to, 0, 0, w, h)
      break
    case 'dip':
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, w, h)
      ctx.globalAlpha = Math.abs(1 - 2 * p)
      ctx.drawImage(p < 0.5 ? from : to, 0, 0, w, h)
      break
    case 'slide':
      ctx.drawImage(from, 0, 0, w, h)
      ctx.drawImage(to, sx * (1 - e), sy * (1 - e), w, h)
      break
    case 'push':
      ctx.drawImage(from, -sx * e, -sy * e, w, h)
      ctx.drawImage(to, sx * (1 - e), sy * (1 - e), w, h)
      break
    case 'wipe':
      ctx.drawImage(from, 0, 0, w, h)
      ctx.beginPath()
      ctx.rect(side === 'right' ? w * (1 - e) : 0, side === 'bottom' ? h * (1 - e) : 0, sx ? w * e : w, sy ? h * e : h)
      ctx.clip()
      ctx.drawImage(to, 0, 0, w, h)
      break
    case 'zoom': {
      ctx.drawImage(from, 0, 0, w, h)
      const s = 0.8 + 0.2 * e
      ctx.globalAlpha = e
      ctx.drawImage(to, (w * (1 - s)) / 2, (h * (1 - s)) / 2, w * s, h * s)
    }
  }
  ctx.restore()
}
