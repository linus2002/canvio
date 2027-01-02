import type { Block } from '@/features/documents/importDocument'
import { category } from '@/features/templates/categories'
import { chart as chartJson } from '@/features/templates/dsl'
import { imageJson } from '@/editor/images/imageJson'
import { createImageAsset } from '@/services/assets'
import { addAssets, blankPage, createDesign, useLibrary } from '@/stores/library'
import type { DesignMeta, ProjectKind } from '@/types'
import { canvasToBlob } from '@/utils'
import { asHtml } from './clipboard'
import type { Box } from './engine/parse'
import { markOf, plotPicture, specOf } from './links'
import { pictureOf } from './picture'
import { readChart } from './plot'
import type { Session } from './session'

/* Charts and cells, sent to the other studios. */

/** What goes: a chart, or a block of cells. */
export type Goods = { chart: string } | { box: Box }
export interface Place { kind: ProjectKind; categoryId: string; name: string }
export const PLACES: Place[] = [
  { kind: 'design', categoryId: 'presentation', name: 'Presentation' }, { kind: 'design', categoryId: 'infographic', name: 'Infographic' }, { kind: 'document', categoryId: 'writer', name: 'Document' },
  { kind: 'design', categoryId: 'poster', name: 'Poster' }, { kind: 'whiteboard', categoryId: 'whiteboard', name: 'Whiteboard' },
]

export async function sendSheet(s: Session, id: string, goods: Goods, to: DesignMeta | Place): Promise<DesignMeta> {
  const v = s.view, made = !('id' in to), title = s.get().title
  const target = made ? await createDesign({ title: `${title} ${category(to.categoryId).singular.toLowerCase()}`, kind: to.kind, categoryId: to.categoryId, width: category(to.categoryId).width, height: category(to.categoryId).height, pages: [blankPage()] }) : to
  if (!target) throw new Error('The project could not be made')
  if ('chart' in goods) {
    const c = v.charts.get(goods.chart)
    if (!c) throw new Error('That chart is not on this sheet any more')
    const plot = readChart(v, c), link = { id, sheet: v.id, chart: goods.chart, title }
    if (target.kind === 'document') {
      const a = await plotPicture(plot, c.w, c.h), { appendToDocument } = await import('@/features/documents/bridge')
      await appendToDocument(target.id, [{ type: 'picture', attrs: { assetId: a.id, ratio: a.width! / a.height!, width: 100, align: 'center', alt: `${plot.title || 'Chart'}: ${plot.series.map((x) => x.name).join(', ')}`, link: { id, sheet: v.id, chart: goods.chart, mark: markOf(plot) } } }], a)
    } else {
      // As large as fits well, in the shape it has on the sheet.
      const room = { w: target.width * 0.8, h: target.height * 0.7 }, k = Math.min(room.w / c.w, room.h / c.h), spec = specOf(plot, link, { width: Math.round(c.w * k), height: Math.round(c.h * k), textColor: '#1b1226' })
      await place(target, plot.title || 'Chart', chartJson(0, 0, spec as unknown as Record<string, unknown>), spec.width, spec.height)
    }
  } else if (target.kind === 'document') {
    const [{ appendToDocument }, { htmlToJson }] = await Promise.all([import('@/features/documents/bridge'), import('@/features/documents/schema')])
    await appendToDocument(target.id, [...((htmlToJson(asHtml(v, goods.box)) as unknown as Block).content ?? []), { type: 'paragraph' }])
  } else {
    const c = await pictureOf(v, goods.box, 3, false), a = await createImageAsset(await canvasToBlob(c, 'image/png'), `${title} ${v.name}.png`, c.width, c.height)
    addAssets([a])
    const w = c.width / 3, h = c.height / 3, k = Math.max(1, Math.min((target.width * 0.8) / w, (target.height * 0.7) / h))
    await place(target, v.name, imageJson(a, { x: 0, y: 0, w: w * k, h: h * k }, 'contain'), w * k, h * k)
  }
  return useLibrary.getState().designs.find((d) => d.id === target.id) ?? target
}
async function place(target: DesignMeta, name: string, o: ReturnType<typeof imageJson>, width: number, height: number): Promise<void> {
  const { sendTo } = await import('@/features/transfer/transfer')
  // A video may be dark, so there it comes with its white paper.
  await sendTo(target, { name, whole: target.kind === 'video', width, height, page: { ...blankPage(), objects: [o] } })
}
