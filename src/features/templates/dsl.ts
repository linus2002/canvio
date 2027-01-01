import type { Background, PageDoc, SerializedObject, TransitionKind } from '@/types'
import { shapePath } from '@/editor/elements/shapes'
import { uid } from '@/utils'

/* A small vocabulary for writing templates. Everything returns ordinary document objects. */

type Extra = Record<string, unknown>
const base = (type: string, kind: string, left: number, top: number, extra: Extra): SerializedObject => ({
  type, kind, id: uid(), left, top, originX: 'left', originY: 'top', strokeWidth: 0, ...extra,
})

export interface TextOptions {
  f?: string; wt?: number; c?: string; a?: 'left' | 'center' | 'right'; ls?: number; lh?: number; i?: boolean; o?: number; angle?: number; list?: 'bullet' | 'number'
}

export const text = (t: string, left: number, top: number, width: number, size: number, o: TextOptions = {}): SerializedObject =>
  base('Textbox', 'text', left, top, {
    text: t, width, fontSize: size, fontFamily: o.f ?? 'Poppins', fontWeight: o.wt ?? 400, fontStyle: o.i ? 'italic' : 'normal', fill: o.c ?? '#16211d',
    textAlign: o.a ?? 'left', charSpacing: o.ls ?? 0, lineHeight: o.lh ?? 1.2, opacity: o.o ?? 1, angle: o.angle ?? 0, ...(o.list ? { list: o.list } : {}), styles: [],
  })

export const box = (left: number, top: number, width: number, height: number, fill: string, r = 0, extra: Extra = {}): SerializedObject =>
  base('Rect', 'shape', left, top, { width, height, fill, rx: r, ry: r, ...extra })

export const outline = (left: number, top: number, width: number, height: number, stroke: string, w: number, r = 0): SerializedObject =>
  box(left, top, width, height, 'rgba(0,0,0,0)', r, { stroke, strokeWidth: w, strokeUniform: true })

export const circle = (cx: number, cy: number, r: number, fill: string, extra: Extra = {}): SerializedObject =>
  base('Circle', 'shape', cx - r, cy - r, { radius: r, fill, ...extra })

/** A named shape stretched to a box. */
export const shape = (id: string, left: number, top: number, width: number, height: number, fill: string, extra: Extra = {}): SerializedObject =>
  ({ ...base('Shape', 'shape', left, top, { width, height, fill, ...extra }), shape: id, d: shapePath(id) })

export const rule = (left: number, top: number, length: number, color: string, w = 3): SerializedObject => box(left, top, length, w, color)

export const art = (id: string, left: number, top: number, width: number, colors?: string[], extra: Extra = {}): SerializedObject =>
  ({ type: 'Art', art: id, id: uid(), left, top, width, ...(colors ? { colors } : {}), ...extra })

export const frame = (id: string, left: number, top: number, width: number, height: number, tint = '#d5e4dc', angle = 0): SerializedObject =>
  ({ type: 'Slot', shape: id, id: uid(), left, top, width, height, tint, angle })

export const chart = (left: number, top: number, spec: Extra): SerializedObject => ({ type: 'Graph', id: uid(), left, top, spec })

export const page = (name: string, background: string | Background, objects: SerializedObject[], extra: Partial<PageDoc> = {}): PageDoc => ({
  id: uid(), name, background: typeof background === 'string' ? { type: 'color', color: background } : background, objects, notes: '',
  transition: 'none' as TransitionKind, duration: 5, ...extra,
})

export const gradient = (angle: number, ...colors: string[]): Background => ({
  type: 'gradient', angle, stops: colors.map((color, i) => ({ offset: i / (colors.length - 1), color })),
})

/** Staggers entrances through a page, in the order written. */
export const animated = (p: PageDoc, effect: 'rise' | 'fade' | 'pop' | 'slide' = 'rise'): PageDoc => ({
  ...p, objects: p.objects.map((o, i) => ({ ...o, animation: { effect, delay: Math.round(i * 10) / 100, duration: 0.6 } })),
})
