import { embeddedFontCss } from '@/services/fonts'
import type { Box } from './engine/parse'
import type { SheetView } from './model'
import { paintBox } from './paint'
import { drawPlot, readChart } from './plot'

/* Pictures of cells and charts. */

/** A picture cannot use the fonts of the page around it, so it takes Poppins along. */
const fonts = new Map<string, Promise<string>>()
function poppins(svg: string): Promise<string> {
  const text = [...new Set(svg)].filter((ch) => ch > '~').sort().join('') + 'Aa0', hit = fonts.get(text)
  if (hit) return hit
  const job = embeddedFontCss(['400', '600'].map((weight) => ({ family: 'Poppins', weight, style: 'normal', text }))).catch(() => '')
  if (fonts.size > 20) fonts.clear()
  fonts.set(text, job)
  return job
}
export async function chartImage(svg: string): Promise<HTMLImageElement> {
  const img = new Image(), css = svg.includes('<text') ? await poppins(svg) : ''
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(css ? svg.replace('>', `><style>${css}</style>`) : svg)}`
  await img.decode()
  return img
}
/** The largest size a browser reliably draws. */
const SIDE = 16_000, AREA = 120_000_000
export function pictureSize(v: SheetView, b: Box, k: number): { w: number; h: number; k: number } {
  const w = v.cols.start[b.c2 + 1] - v.cols.start[b.c1], h = v.rows.start[b.r2 + 1] - v.rows.start[b.r1], most = Math.min(k, SIDE / w, SIDE / h, Math.sqrt(AREA / (w * h)))
  return { w: Math.ceil(w * most), h: Math.ceil(h * most), k: most }
}
export async function pictureOf(v: SheetView, b: Box, k: number, grid: boolean): Promise<HTMLCanvasElement> {
  const at = pictureSize(v, b, k), c = paintBox(v, b, at.k, grid), g = c.getContext('2d')!, x = v.cols.start[b.c1], y = v.rows.start[b.r1]
  for (const ch of v.charts.values()) {
    if (ch.x + ch.w <= x || ch.y + ch.h <= y || (ch.x - x) * at.k >= c.width || (ch.y - y) * at.k >= c.height) continue
    g.drawImage(await chartImage(drawPlot(readChart(v, ch), ch.w, ch.h, { back: '#ffffff' }).svg), (ch.x - x) * at.k, (ch.y - y) * at.k, ch.w * at.k, ch.h * at.k)
  }
  return c
}
