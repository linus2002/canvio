import type { NavigateFunction } from 'react-router'
import { materialize } from '@/editor/canvas/render'
import { category } from '@/features/templates/categories'
import { fitPages } from '@/features/templates/fit'
import type { Template } from '@/features/templates/types'
import { createDesign } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import type { PageDoc, PrintSpec, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { PRINT_DEFAULTS, cleanPrint } from '../../../shared/print.mjs'
import { boundsOf, extendAll } from './bleed'
import { boxFaces } from './geometry'
import { pixelsOf, product, specFor, type PrintSize, type Product } from './products'
import { bleedPx, pixelSize, ppiFor, toMm, toPx } from './units'

/* Making a design fit a piece of paper, and another one later, without losing what is on it. */

interface Size { width: number; height: number }
/** More pixels than this on a side would be too heavy to edit. */
const MOST = 4900

export const blankPages = (p: Product, count = p.pages.length): PageDoc[] => Array.from({ length: count }, (_, i) => ({ id: uid(), name: p.pages[i] ?? `Page ${i + 1}`, background: { type: 'color' as const, color: '#ffffff' }, objects: [], notes: '', transition: 'none' as const, duration: 5 }))

const withBleed = (pages: PageDoc[], s: Size, print: PrintSpec): PageDoc[] => pages.map((p) => ({ ...p, size: undefined, objects: extendAll(p.objects, s.width, s.height, bleedPx(print)) }))

/** The pages of a template with the settings of its size. */
export async function templatePages(t: Template, s?: PrintSize): Promise<{ pages: PageDoc[]; size: Size; print: PrintSpec } | null> {
  const p = product(t.categoryId)
  if (!p) return null
  const at = s ?? p.sizes[0], c = category(t.categoryId), { width, height } = pixelsOf(p, at), print = specFor(p, at), size = { width, height }
  const fitted = await fitPages(t.build(), c, size)
  const pages = await Promise.all(fitted.map(async (x) => ({ ...x, objects: await materialize(x.objects) })))
  return { pages: withBleed(pages, size, print), size, print }
}

/** A new piece for printing, empty or from a template. */
export async function startPrint(go: NavigateFunction, productId: string, s?: PrintSize, t?: Template): Promise<void> {
  const p = product(productId)
  if (!p) return
  const at = s ?? p.sizes[0], made = t ? await templatePages(t, at) : null
  const size = made?.size ?? pixelsOf(p, at)
  const d = await createDesign({ title: t?.name ?? `Untitled ${p.singular.toLowerCase()}`, categoryId: p.id, width: size.width, height: size.height, pages: made?.pages ?? blankPages(p), print: made?.print ?? specFor(p, at), ...(t ? { extra: { templateId: t.id } } : {}) })
  if (!d) return
  if (t) useProfile.getState().countUse(t.id)
  void go(`/design/${d.id}`)
}

/** A new piece in a size that is not listed. Lengths are in millimetres. */
export async function startCustom(go: NavigateFunction, w: number, h: number, unit: PrintSpec['unit']): Promise<void> {
  const ppi = ppiFor(w, h), { width, height } = pixelSize(w, h, ppi), large = Math.max(w, h) > 900
  const d = await createDesign({ title: 'Untitled print', categoryId: 'custom', width, height, pages: [{ id: uid(), name: 'Page 1', background: { type: 'color', color: '#ffffff' }, objects: [], notes: '', transition: 'none', duration: 5 }], print: cleanPrint({ ...PRINT_DEFAULTS, unit, ppi, dpi: large ? 100 : 300, bleed: large ? 10 : unit === 'in' ? 3.175 : 3 })! })
  if (d) void go(`/design/${d.id}`)
}

export type Fit = 'scale' | 'page'
export interface Change { pages: PageDoc[]; size: Size; print: PrintSpec }

/**
 * Another paper size. `scale` makes everything larger or smaller with the page; `page` leaves every
 * element as large as it prints now and only moves it along with the middle of the page.
 */
export async function resize(pages: PageDoc[], from: Size, print: PrintSpec, w: number, h: number, fit: Fit, patch: Partial<PrintSpec> = {}): Promise<Change> {
  const fits = (Math.max(w, h) / 25.4) * print.ppi, ppi = fits > MOST || fits < 300 ? ppiFor(w, h) : print.ppi
  const size = pixelSize(w, h, ppi), next = { ...print, ...patch, ppi }
  const k = fit === 'page' ? ppi / print.ppi : undefined
  const moved = await Promise.all(pages.map(async (p) => (await fitPages([p], p.size ?? from, size, k))[0]))
  return { pages: withBleed(moved, size, next), size, print: next }
}

export interface Area { x: number; y: number; w: number; h: number }
/** Parts of a flat sheet that end up as sides of their own, in millimetres. */
export function areasOf(p: Pick<PrintSpec, 'look' | 'spine' | 'box'>, w: number, h: number): Area[] {
  if (p.look === 'box' && p.box) return boxFaces(p.box)
  if (p.look === 'cover' && p.spine) { const side = (w - p.spine) / 2; return [{ x: 0, y: 0, w: side, h }, { x: side, y: 0, w: p.spine, h }, { x: side + p.spine, y: 0, w: side, h }] }
  return [{ x: 0, y: 0, w, h }]
}

/** Keeps every element on the side it is on, when a spine or a box gets another size. */
export async function moveAreas(pages: PageDoc[], from: Size, print: PrintSpec, w: number, h: number, patch: Partial<PrintSpec>): Promise<Change> {
  const old = areasOf(print, toMm(from.width, print), toMm(from.height, print)), next = { ...print, ...patch }, ppi = (Math.max(w, h) / 25.4) * print.ppi > MOST ? ppiFor(w, h) : print.ppi
  next.ppi = ppi
  const now = areasOf(next, w, h), size = pixelSize(w, h, ppi), scaled = (a: Area, p: PrintSpec) => ({ x: toPx(a.x, p), y: toPx(a.y, p), w: toPx(a.w, p), h: toPx(a.h, p) })
  const num = (v: unknown, d = 0) => (typeof v === 'number' ? v : d), b = bleedPx(print)
  const place = (o: SerializedObject): SerializedObject => {
    const r = boundsOf(o), cx = r.l + r.w / 2, cy = r.t + r.h / 2
    if (o.type === 'Rect' && !num(o.angle)) {
      // A plain area is moved side by side, so it still ends at the same folds and edges.
      const at = (v: number, axis: 'x' | 'y') => {
        const whole = axis === 'x' ? from.width : from.height, end = axis === 'x' ? size.width : size.height, len = axis === 'x' ? 'w' as const : 'h' as const
        if (v <= 1) return v * (ppi / print.ppi)
        if (v >= whole - 1) return end + (v - whole) * (ppi / print.ppi)
        for (let i = 0; i < old.length; i++) {
          const a = scaled(old[i], print), c = scaled(now[i], next)
          if (Math.abs(v - a[axis]) < 1.5) return c[axis]
          if (Math.abs(v - a[axis] - a[len]) < 1.5) return c[axis] + c[len]
        }
        return null
      }
      const x0 = at(r.l, 'x'), x1 = at(r.l + r.w, 'x'), y0 = at(r.t, 'y'), y1 = at(r.t + r.h, 'y')
      if (x0 !== null && x1 !== null && y0 !== null && y1 !== null) return { ...o, left: x0, top: y0, originX: 'left', originY: 'top', scaleX: (x1 - x0) / num(o.width, 1), scaleY: (y1 - y0) / num(o.height, 1) }
    }
    const i = Math.max(0, old.findIndex((a) => { const s = scaled(a, print); return cx >= s.x - (s.x ? 0 : b) && cx <= s.x + s.w + b && cy >= s.y - b && cy <= s.y + s.h + b })), a = scaled(old[i], print), c = scaled(now[i], next)
    const k = Math.min(c.w / a.w, c.h / a.h), nx = c.x + c.w / 2 + (cx - a.x - a.w / 2) * k, ny = c.y + c.h / 2 + (cy - a.y - a.h / 2) * k
    const moved = { ...o, left: nx + (num(o.left) - cx) * k, top: ny + (num(o.top) - cy) * k }
    return o.type === 'Textbox' ? { ...moved, width: num(o.width) * k, fontSize: num(o.fontSize) * k } : { ...moved, scaleX: num(o.scaleX, 1) * k, scaleY: num(o.scaleY, 1) * k }
  }
  const made = await Promise.all(pages.map(async (p) => ({ ...p, objects: (await materialize(p.objects)).map(place) })))
  return { pages: withBleed(made, size, next), size, print: next }
}

/** Another bleed, with everything that reaches the edge of the page running on to the end of it. */
export async function bleedTo(pages: PageDoc[], size: Size, print: PrintSpec, bleed = print.bleed): Promise<Change> {
  const next = { ...print, bleed }
  return { pages: await Promise.all(pages.map(async (p) => { const s = p.size ?? size, objects = await materialize(p.objects); return { ...p, objects: extendAll(objects, s.width, s.height, bleedPx(next)) } })), size, print: next }
}

/** Print settings for a design that had none, at the size it is closest to. */
export async function setUp(pages: PageDoc[], from: Size, p: Product, s: PrintSize): Promise<Change> {
  const print = specFor(p, s), same = Math.abs(from.width / from.height / (s.w / s.h) - 1) < 0.01
  // The same shape needs no changes at all: the pixels only get a size on paper.
  if (same && from.width >= 300 && from.width <= MOST) { const next = { ...print, ppi: Math.round((from.width / (s.w / 25.4)) * 10000) / 10000 }; return { pages: withBleed(await Promise.all(pages.map(async (x) => ({ ...(x.size ? (await fitPages([x], x.size, from))[0] : x), objects: await materialize(x.objects) }))), from, next), size: from, print: next } }
  const { width, height } = pixelsOf(p, s), size = { width, height }
  const moved = await Promise.all(pages.map(async (x) => (await fitPages([x], x.size ?? from, size))[0]))
  return { pages: withBleed(moved, size, print), size, print }
}
/** What a design was most likely made for. */
export const guessProduct = (categoryId: string | undefined, w: number, h: number): Product => product(categoryId ?? '') ?? (w > h ? product('postcard')! : product('flyer')!)
/** Width and height swapped, with its folds. */
export const turned = (p: PrintSpec): Partial<PrintSpec> => ({ folds: p.folds.map((f) => ({ axis: f.axis === 'x' ? 'y' as const : 'x' as const, at: f.at })), guides: [] })
/** How thick a book is: sheets have two sides. */
export const spineFor = (pages: number, paper: number): number => Math.round((pages / 2) * paper * 100) / 100
