import { boardPage, boundsOf, materialize, renderPage, reviveObjects } from '@/editor/canvas/render'
import { sizeOf } from '@/editor/pages/layout'
import { fitPages } from '@/features/templates/fit'
import { category } from '@/features/templates/categories'
import { createImageAsset } from '@/services/assets'
import { addAssets, blankPage, createDesign, loadContent, logActivity, saveContent, settleDraft, useLibrary } from '@/stores/library'
import type { Asset, DesignMeta, PageDoc, ProjectKind, SerializedObject } from '@/types'
import { canvasToBlob, uid } from '@/utils'

/** What is sent: chosen elements, or a page with its background. */
export interface Parcel { name: string; page: PageDoc; width: number; height: number; whole: boolean }

interface Size { width: number; height: number }

/** New ids throughout, with connectors still tied to the elements that came along. */
export function renewed(list: SerializedObject[]): SerializedObject[] {
  const ids = new Map(list.map((o) => [o.id, uid()]))
  const end = (e: { id?: string; x: number; y: number }) => (e.id && ids.has(e.id) ? { ...e, id: ids.get(e.id) } : { x: e.x, y: e.y })
  return list.map((o) => {
    const c = o.connector as { from: Parameters<typeof end>[0]; to: Parameters<typeof end>[0] } | undefined
    return { ...o, id: ids.get(o.id), cell: undefined, ...(c ? { connector: { ...c, from: end(c.from), to: end(c.to) } } : {}) }
  })
}

const pictureOf = async (p: Parcel): Promise<Asset> => {
  const { page, width, height } = p.whole ? p : await boardPage({ ...p.page, background: { type: 'color', color: '#ffffff' } })
  const c = await renderPage(page, width, height, Math.min(2, Math.max(1, 1600 / width), 4000 / Math.max(width, height)), !p.whole)
  const a = await createImageAsset(await canvasToBlob(c, 'image/png'), `${p.name}.png`, c.width, c.height)
  addAssets([a])
  return a
}

/** Moves chosen elements to the middle of the target page, smaller when they would not fit. */
async function placed(p: Parcel, to: Size, share = 0.9): Promise<SerializedObject[]> {
  const list = renewed(await materialize(p.page.objects)), made = await reviveObjects(list), b = boundsOf(made)
  made.forEach((o) => o.dispose())
  const k = Math.min(1, (to.width * share) / b.w, (to.height * share) / b.h)
  const [page] = await fitPages([{ ...p.page, objects: list.map((o) => ({ ...o, left: Number(o.left) - b.x, top: Number(o.top) - b.y, ...(o.connector ? { connector: shift(o.connector as Ends, b.x, b.y) } : {}) })) }], { width: b.w, height: b.h }, { width: b.w * k, height: b.h * k })
  const dx = (to.width - b.w * k) / 2, dy = (to.height - b.h * k) / 2
  return page.objects.map((o) => ({ ...o, left: Number(o.left) + dx, top: Number(o.top) + dy, ...(o.connector ? { connector: shift(o.connector as Ends, -dx, -dy, k) } : {}) }))
}
type Ends = { from: { x: number; y: number }; to: { x: number; y: number } }
const shift = (c: Ends, x: number, y: number, k = 1) => ({ ...c, from: { ...c.from, x: c.from.x * k - x, y: c.from.y * k - y }, to: { ...c.to, x: c.to.x * k - x, y: c.to.y * k - y } })

export async function thumbnail(page: PageDoc, size: Size, board: boolean): Promise<Blob> {
  const p = board ? await boardPage(page) : { page, ...sizeOf(page, size) }
  return canvasToBlob(await renderPage(p.page, p.width, p.height, Math.min(1, 480 / Math.max(p.width, p.height))), 'image/webp', 0.86)
}

/** Adds the parcel to a saved project that is not the open one. */
export async function sendTo(target: DesignMeta, p: Parcel): Promise<void> {
  if (target.kind === 'document') return (await import('@/features/documents/bridge')).appendImagesToDocument(target.id, [await pictureOf(p)])
  if (target.kind === 'video') return (await import('@/features/video/bridge')).appendToVideo(target.id, [await pictureOf(p)])
  if (target.kind === 'email') return (await import('@/features/email/start')).appendToEmail(target.id, [await pictureOf(p)])
  await settleDraft(target.id)
  const content = await loadContent(target.id)
  if (!content) throw new Error('This project could not be opened')
  const pages = [...content.pages], size = { width: target.width, height: target.height }
  if (target.kind === 'whiteboard') {
    const board = pages[0] ?? blankPage(), here = await reviveObjects(board.objects), b = here.length ? boundsOf(here) : { x: 0, y: 0, w: -80, h: 0 }
    here.forEach((o) => o.dispose())
    const list = await placed(p, { width: p.width, height: p.height }, 1)
    pages[0] = { ...board, objects: [...await materialize(board.objects), ...list.map((o) => ({ ...o, left: Number(o.left) + b.x + b.w + 80, top: Number(o.top) + b.y, ...(o.connector ? { connector: shift(o.connector as Ends, -(b.x + b.w + 80), -b.y) } : {}) }))] }
  } else if (p.whole) {
    const [page] = await fitPages([{ ...p.page, objects: renewed(await materialize(p.page.objects)) }], p, size)
    pages.push({ ...page, id: uid(), collage: undefined, size: undefined, locked: undefined })
  } else {
    const last = pages.pop() ?? blankPage()
    // A locked page is left alone; the elements get a page of their own.
    if (last.locked) pages.push(last, { ...blankPage(pages.length + 2), objects: await placed(p, size) })
    else pages.push({ ...last, objects: [...last.objects, ...await placed(p, sizeOf(last, size))] })
  }
  await saveContent(target.id, { pages }, { pageCount: pages.length, thumbnail: await thumbnail(pages[0], size, target.kind === 'whiteboard') })
  void logActivity(target, 'Edited')
}

/** Starts a project of another kind from the parcel. */
export async function sendToNew(kind: ProjectKind, categoryId: string, p: Parcel): Promise<DesignMeta | undefined> {
  const c = category(categoryId), size = kind === 'animation' && p.whole ? { width: p.width, height: p.height } : { width: c.width, height: c.height }
  const made = await createDesign({ title: `${p.name} ${c.singular.toLowerCase()}`, kind, categoryId, ...size, pages: p.whole && kind !== 'whiteboard' ? [] : [blankPage()] })
  if (made) await sendTo(made, p)
  return made && useLibrary.getState().designs.find((d) => d.id === made.id)
}
