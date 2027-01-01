import { cleanSheets, seedSheets } from '@shared/sheets.mjs'
import type { FabricObject } from 'fabric'
import { chartObject } from '@/editor/elements/charts'
import { CUSTOM_PROPS } from '@/editor/canvas/fabric'
import { reviveObjects } from '@/editor/canvas/render'
import { createImageAsset } from '@/services/assets'
import { addAssets, loadContent, settleDraft, useLibrary } from '@/stores/library'
import type { Asset, ChartKind, ChartLink, ChartSpec, PageDoc, PlotSpec, SerializedObject } from '@/types'
import { canvasToBlob } from '@/utils'
import { Model } from './model'
import { chartImage } from './picture'
import { PALETTE, drawPlot, readChart } from './plot'

/* Charts outside their spreadsheet. They carry their own numbers, so they always show, and remember where
   the numbers came from, so they can be brought up to date. */

type Target = Pick<ChartLink, 'id' | 'sheet' | 'chart'>
/** Opens each spreadsheet once, however many charts come from it. */
export class Sources {
  private open = new Map<string, Promise<Model | null>>()
  private model(id: string): Promise<Model | null> {
    const hit = this.open.get(id)
    if (hit) return hit
    const d = useLibrary.getState().designs.find((x) => x.id === id && !x.trashedAt)
    const job = d ? settleDraft(id).then(() => loadContent(id)).then((c) => (c?.sheet ? new Model(seedSheets({ sheets: cleanSheets(c.sheet.sheets), title: d.title, width: 1200, height: 750 })) : null), () => null) : Promise.resolve(null)
    this.open.set(id, job)
    return job
  }
  /** Null when the spreadsheet or the chart is gone, or is not for this person. */
  async plot(t: Target): Promise<PlotSpec | null> {
    const m = await this.model(t.id), v = m?.views.get(t.sheet), c = v?.charts.get(t.chart)
    return v && c ? readChart(v, c) : null
  }
  async close(): Promise<void> { for (const m of await Promise.all(this.open.values())) { m?.destroy(); m?.doc.destroy() } this.open.clear() }
}

const NEAR: Record<PlotSpec['kind'], ChartKind> = { column: 'column', bar: 'bar', line: 'line', area: 'area', pie: 'pie', donut: 'donut', scatter: 'line', radar: 'line', combo: 'column' }
/** The chart as a design keeps it. */
export function specOf(plot: PlotSpec, link: ChartLink | undefined, was: Pick<ChartSpec, 'width' | 'height' | 'textColor'>): ChartSpec {
  const now = { ...plot, ...link?.own }
  return {
    width: was.width, height: was.height, kind: NEAR[now.kind], textColor: was.textColor, showValues: !!now.values, colors: PALETTE.map((c, i) => now.colors[i] ?? c),
    rows: now.labels.map((label, i) => ({ label, value: now.series[0]?.values[i] ?? 0 })), plot: JSON.parse(JSON.stringify(now)) as PlotSpec, ...(link ? { link } : {}),
  }
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** The chart with the numbers as they are now, or null when nothing changed. */
export async function fresh(s: ChartSpec, from: Sources): Promise<ChartSpec | null | 'gone'> {
  if (!s.link) return null
  const plot = await from.plot(s.link)
  if (!plot) return 'gone'
  const next = specOf(plot, { ...s.link, title: useLibrary.getState().designs.find((d) => d.id === s.link!.id)?.title ?? s.link.title }, s)
  return same(next.plot, s.plot) ? null : next
}

const KEEP = [...CUSTOM_PROPS.filter((k) => k !== 'chart' && k !== 'kind'), 'scaleX', 'scaleY', 'angle', 'opacity', 'flipX', 'flipY', 'skewX', 'visible', 'shadow', 'clipPath'] as const
/** Draws a saved chart again, in the same place and with everything else about it as it was. */
async function redrawn(o: SerializedObject, spec: ChartSpec): Promise<SerializedObject> {
  const [old] = await reviveObjects([o]), made = await chartObject(spec), was = old as unknown as Record<string, unknown>
  made.set(Object.fromEntries(KEEP.filter((k) => was[k] !== undefined).map((k) => [k, was[k]])) as Partial<FabricObject>)
  made.setPositionByOrigin(old.getRelativeCenterPoint(), 'center', 'center')
  const out = made.toObject([...CUSTOM_PROPS]) as SerializedObject
  old.dispose(); made.dispose()
  return out
}
const linked = (o: SerializedObject): boolean => !!(o.chart as ChartSpec | undefined)?.link || ((o.objects as SerializedObject[] | undefined)?.some(linked) ?? false)
export const hasLinks = (pages: PageDoc[]): boolean => pages.some((p) => !p.locked && p.objects.some(linked))

/** Brings every linked chart up to date. Locked pages are left as they are. */
export async function relink(pages: PageDoc[]): Promise<{ pages: PageDoc[]; changed: number; gone: number }> {
  const from = new Sources()
  let changed = 0, gone = 0
  const look = async (o: SerializedObject): Promise<SerializedObject> => {
    if (!linked(o)) return o
    const spec = o.chart as ChartSpec | undefined
    if (spec?.link) { const next = await fresh(spec, from); if (next === 'gone') { gone++; return o } if (!next) return o; changed++; return redrawn(o, next) }
    const parts = await Promise.all((o.objects as SerializedObject[]).map(look))
    return parts.some((x, i) => x !== (o.objects as SerializedObject[])[i]) ? { ...o, objects: parts } : o
  }
  try {
    const next: PageDoc[] = []
    for (const p of pages) { if (p.locked || !p.objects.some(linked)) { next.push(p); continue } const objects = await Promise.all(p.objects.map(look)); next.push(objects.some((o, i) => o !== p.objects[i]) ? { ...p, objects } : p) }
    return { pages: next, changed, gone }
  } finally { await from.close() }
}

/* In documents a chart is a picture. */

/** Changes whenever the chart would look different. */
export function markOf(plot: PlotSpec): string { let a = 5381, b = 52711; for (const ch of JSON.stringify(plot)) { const n = ch.codePointAt(0)!; a = (Math.imul(a, 33) ^ n) >>> 0; b = (Math.imul(b, 31) + n) >>> 0 } return a.toString(36) + b.toString(36) }

export async function plotPicture(plot: PlotSpec, w = 640, h = 380): Promise<Asset> {
  const k = 2.5, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k)
  // Drawn large from the start, so the writing is sharp.
  const g = c.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(await chartImage(drawPlot(plot, c.width, c.height, { back: '#ffffff', size: 12.5 * k }).svg), 0, 0)
  const a = await createImageAsset(await canvasToBlob(c, 'image/png'), `${plot.title || 'Chart'}.png`, c.width, c.height)
  addAssets([a])
  return a
}
