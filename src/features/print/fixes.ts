import { fitPages } from '@/features/templates/fit'
import type { Asset, Background, PageDoc, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { bleedTo, type Change } from './setup'
import { BACKDROP, sorted, type Item, type Problem } from './preflight'
import type { PrintSpec } from '@/types/print'

/* What the buttons next to a problem do. They work on the saved form of the pages, so each is one undo step. */

interface Size { width: number; height: number }
const n = (v: unknown, d = 0) => (typeof v === 'number' ? v : d)

/** Changes elements by id, also inside groups. */
function each(list: SerializedObject[], ids: Set<string>, make: (o: SerializedObject) => SerializedObject): SerializedObject[] {
  return list.map((o) => { const x = Array.isArray(o.objects) ? { ...o, objects: each(o.objects as SerializedObject[], ids, make) } : o; return ids.has(String(o.id)) ? make(x) : x })
}

/** Another picture in the same place: it fills the same frame, with the same mask and border. */
export function swapPicture(o: SerializedObject, a: Pick<Asset, 'id' | 'width' | 'height'>): SerializedObject {
  const sx = n(o.scaleX, 1), sy = n(o.scaleY, 1), w = n(o.width) * sx, h = n(o.height) * sy, aw = a.width || w, ah = a.height || h
  const k = Math.max(w / aw, h / ah), width = w / k, height = h / k, fx = sx / k, fy = sy / k, clip = o.clipPath as SerializedObject | undefined
  const next: SerializedObject = { ...o, assetId: a.id, src: `asset:${a.id}`, width, height, cropX: (aw - width) / 2, cropY: (ah - height) / 2, scaleX: k, scaleY: k }
  delete next.source
  // Masks are measured in the pixels of the picture, which has more of them now.
  if (clip) next.clipPath = { ...clip, left: n(clip.left) * fx, top: n(clip.top) * fy, scaleX: n(clip.scaleX, 1) * fx, scaleY: n(clip.scaleY, 1) * fy }
  if (!o.strokeUniform && n(o.strokeWidth)) next.strokeWidth = n(o.strokeWidth) * ((fx + fy) / 2)
  return next
}
export const replacePicture = (pages: PageDoc[], item: Item, a: Asset): PageDoc[] => pages.map((p, i) => (i !== item.page ? p : item.id === BACKDROP ? { ...p, background: { ...p.background, assetId: a.id } as Background } : { ...p, objects: each(p.objects, new Set([item.own ?? item.id]), (o) => swapPicture(o, a)) }))

/** Applies the fix of one problem. Pages that are locked are left alone by the editor. */
export async function repair(problem: Problem, pages: PageDoc[], size: Size, print: PrintSpec): Promise<Change> {
  const on = new Map<number, Item[]>(), same = { pages, size, print }
  for (const x of problem.items) on.set(x.page, [...(on.get(x.page) ?? []), x])
  const edit = (make: (p: PageDoc, items: Item[]) => PageDoc) => ({ ...same, pages: pages.map((p, i) => (on.has(i) && !p.locked ? make(p, on.get(i)!) : p)) })
  switch (problem.fix?.kind) {
    case 'extend': { const done = await bleedTo(pages.filter((_, i) => i === problem.page), size, print); return { ...same, pages: pages.map((p, i) => (i === problem.page && !p.locked ? done.pages[0] : p)) } }
    case 'add-bleed': return bleedTo(pages, size, print, 3)
    case 'inset': return edit((p, items) => ({ ...p, objects: p.objects.map((o) => { const m = items.find((x) => x.id === o.id)?.move; return m ? { ...o, left: n(o.left) + m[0], top: n(o.top) + m[1] } : o }) }))
    case 'remove': return edit((p, items) => ({ ...p, objects: p.objects.filter((o) => o.locked || !items.some((x) => x.id === o.id)) }))
    case 'black': return edit((p, items) => ({ ...p, objects: each(p.objects, new Set(items.map((x) => x.own ?? x.id)), (o) => ({ ...o, fill: '#000000' })) }))
    case 'sort': { const shown = sorted(pages.filter((p) => !p.hidden)); return { ...same, pages: pages.map((p) => (p.hidden ? p : shown.shift()!)) } }
    case 'fill': {
      const more = (4 - (pages.length % 4)) % 4, blank = (i: number): PageDoc => ({ id: uid(), name: `Page ${pages.length + i}`, background: { type: 'color', color: '#ffffff' }, objects: [], notes: '', transition: 'none', duration: 5 })
      return { ...same, pages: [...pages.slice(0, -1), ...Array.from({ length: more }, (_, i) => blank(i)), pages[pages.length - 1]] }
    }
    case 'size': return { ...same, pages: await Promise.all(pages.map(async (p) => (p.size ? { ...(await fitPages([p], p.size, size))[0], size: undefined } : p))) }
    case 'remove-pages': { const left = pages.filter((_, i) => !on.has(i)); return { ...same, pages: left.length ? left : pages } }
    case 'profile': return { ...same, print: { ...print, color: { ...print.color, profile: 'fogra39', profileName: '' } } }
    default: return same
  }
}
