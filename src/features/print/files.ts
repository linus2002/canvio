import { withoutCamera } from '@/editor/export/details'
import { renderPage, renderPageSvg } from '@/editor/canvas/render'
import { sizeOf } from '@/editor/pages/layout'
import { getAsset } from '@/services/assets'
import { loadDesignFonts } from '@/services/fonts'
import { useLibrary } from '@/stores/library'
import type { PageDoc, PrintSpec } from '@/types'
import { profileName } from './color'
import { jpegDensity, pngDensity } from './density'
import { buildPrintPdf, type PdfReport } from './pdf/build'
import { reportText, type Problem } from './preflight'
import { paperOf } from './products'
import { MM_PER_INCH, bleedPx, sizeText, toMm } from './units'

/* Pages as pictures at their real size, and everything a print shop could ask for in one file. */

export type Kind = 'pdf' | 'png' | 'jpg' | 'svg' | 'zip'
export interface FilesJob {
  title: string; pages: PageDoc[]; numbers: number[]; base: { width: number; height: number }; print: PrintSpec
  /** With the part that is cut off. */
  bleed: boolean
  quality: number; marks: boolean; layout: 'pages' | 'sheets'
  signal: AbortSignal; onProgress: (part: number, label: string) => void
}
export interface FilesDone { blob: Blob; name: string; files: number; /** Lower than asked when a picture would be too large to make. */ dpi?: number; pdf?: PdfReport }

export const safeName = (title: string): string => title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Design'
/** Browsers cannot make pictures beyond this. */
const SIDE = 16000, AREA = 180_000_000
export function sharpness(w: number, h: number, print: PrintSpec): number {
  const k = print.dpi / print.ppi, most = Math.min(SIDE / Math.max(w, h), Math.sqrt(AREA / (w * h)))
  return Math.max(1, Math.floor(Math.min(k, most) * print.ppi + 0.01))
}

export async function pagePicture(p: PageDoc, job: Pick<FilesJob, 'base' | 'print' | 'bleed' | 'quality'>, type: 'png' | 'jpg'): Promise<{ data: Uint8Array; dpi: number }> {
  const { print } = job, s = sizeOf(p, job.base), b = bleedPx(print), edge = job.bleed ? b * 2 : 0, dpi = sharpness(s.width + edge, s.height + edge, print)
  // Scaled to the paper and not to the page, which is a whole number of design pixels and so a hair off.
  const paper = paperOf(s, print), to = (mm: number, px: number) => ((mm / MM_PER_INCH) * dpi) / px
  const c = await renderPage(p, s.width, s.height, [to(paper.w, s.width), to(paper.h, s.height)], false, { bleed: b, keep: job.bleed })
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, type === 'png' ? 'image/png' : 'image/jpeg', job.quality / 100))
  c.width = 0
  if (!blob) throw new Error('This page is too large to make a picture of. Choose a lower resolution in the print settings.')
  const data = new Uint8Array(await blob.arrayBuffer())
  return { data: type === 'png' ? pngDensity(data, dpi) : jpegDensity(data, dpi), dpi }
}
const svgOf = async (p: PageDoc, job: FilesJob): Promise<Uint8Array> => { const s = sizeOf(p, job.base), paper = paperOf(s, job.print); return new TextEncoder().encode(await renderPageSvg(p, s.width, s.height, false, { bleed: bleedPx(job.print), keep: job.bleed }, [paper.w / s.width, paper.h / s.height])) }

const MIME = { png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' }
const pageName = (job: FilesJob, i: number) => `${String(job.numbers[i] + 1).padStart(2, '0')} ${safeName(job.pages[i].name || `Page ${job.numbers[i] + 1}`)}`
/** Already packed formats are only stored, which is much quicker. */
async function zip(files: Record<string, Uint8Array>): Promise<Blob> {
  const { zip: pack } = await import('fflate')
  return new Promise((ok, no) => pack(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: /\.(png|jpe?g|webp|pdf|mp4|gif)$/i.test(k) ? 0 : 6 }]])), (e, d) => (e ? no(e) : ok(new Blob([d as Uint8Array<ArrayBuffer>], { type: 'application/zip' })))))
}

export async function makeFiles(kind: Kind, job: FilesJob, check: () => Promise<Problem[]>): Promise<FilesDone> {
  const { signal, onProgress, title } = job, name = safeName(title)
  if (kind === 'pdf') { const r = await buildPrintPdf(job); return { blob: r.blob, name: `${name}, print.pdf`, files: 1, pdf: r.report } }
  await loadDesignFonts()
  const files: Record<string, Uint8Array> = {}, whole = kind === 'zip'
  let dpi: number | undefined, pdf: PdfReport | undefined
  if (whole) {
    const r = await buildPrintPdf({ ...job, onProgress: (p, l) => onProgress(p * 0.5, l) })
    pdf = r.report
    files[`${name}, print.pdf`] = new Uint8Array(await r.blob.arrayBuffer())
  }
  for (const [i, p] of job.pages.entries()) {
    signal.throwIfAborted()
    onProgress((whole ? 0.5 : 0) + ((whole ? 0.35 : 0.95) * i) / job.pages.length, `Picture ${i + 1} of ${job.pages.length}`)
    await new Promise((r) => setTimeout(r))
    const folder = whole ? 'Pages/' : ''
    if (kind === 'svg') files[`${folder}${pageName(job, i)}.svg`] = await svgOf(p, job)
    else { const type = kind === 'jpg' ? 'jpg' : 'png', made = await pagePicture(p, job, type); dpi = Math.min(dpi ?? Infinity, made.dpi); files[`${folder}${pageName(job, i)}.${type}`] = made.data }
  }
  signal.throwIfAborted()
  const list = Object.entries(files)
  if (!whole && list.length === 1) return { blob: new Blob([list[0][1] as Uint8Array<ArrayBuffer>], { type: MIME[kind as 'png'] }), name: `${name}.${kind}`, files: 1, dpi }
  if (whole) {
    onProgress(0.88, 'Adding the pictures you used')
    const ids = new Set(JSON.stringify(job.pages.map((p) => [p.objects, p.background])).match(/(?<="assetId":")[^"]+/g) ?? []), used = useLibrary.getState().assets.filter((a) => ids.has(a.id)), taken = new Set<string>()
    for (const a of used) {
      signal.throwIfAborted()
      const full = await getAsset(a.id)
      if (!full) continue
      const clean = safeName(a.name), dot = clean.lastIndexOf('.'), stem = dot > 0 ? clean.slice(0, dot) : clean, end = dot > 0 ? clean.slice(dot) : ''
      let file = clean
      for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${stem} ${n}${end}`
      taken.add(file.toLowerCase())
      files[`Pictures/${file}`] = new Uint8Array(await (await withoutCamera(full.blob)).arrayBuffer())
    }
    const { print } = job, paper = paperOf(job.base, print), unit = print.unit === 'px' ? 'mm' : print.unit
    const about = [`Finished size: ${sizeText(paper.w, paper.h, unit)}`, `Bleed: ${print.bleed ? `${+print.bleed.toFixed(2)} mm on every side` : 'none'}`, `Safe margin: ${+print.safe.toFixed(2)} mm`, `Pages: ${job.pages.length}`, `Colours: ${print.color.mode === 'cmyk' ? `CMYK, ${profileName(print.color)}` : 'RGB'}`, ...(print.color.spots.length ? [`Spot colours: ${print.color.spots.map((s) => s.name).join(', ')}`] : []), ...(print.folds.length ? [`Folds: ${print.folds.map((l) => `${+l.at.toFixed(1)} mm from the ${l.axis === 'x' ? 'left' : 'top'}`).join(', ')}`] : []), ...(print.spine ? [`Spine: ${+print.spine.toFixed(2)} mm`] : []), `Fonts in the PDF: ${pdf!.fonts.join(', ') || 'none'}`]
    files['Print check.txt'] = new TextEncoder().encode(reportText(await check(), title, about))
    files['Print settings.json'] = new TextEncoder().encode(JSON.stringify({ title, size: { width: paper.w, height: paper.h, unit: 'mm' }, pages: job.pages.map((p, i) => ({ number: job.numbers[i] + 1, name: p.name, width: +toMm(sizeOf(p, job.base).width, print).toFixed(2), height: +toMm(sizeOf(p, job.base).height, print).toFixed(2) })), print }, null, 2))
  }
  onProgress(0.96, 'Packing')
  return { blob: await zip(files), name: whole ? `${name}, print package.zip` : `${name}, ${kind.toUpperCase()}.zip`, files: Object.keys(files).length, dpi, pdf }
}
