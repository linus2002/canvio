import { sizeOf } from '@/editor/pages/layout'
import { onOneSize } from '@/features/templates/fit'
import { PageScene, renderPage, renderPageSvg } from '@/editor/canvas/render'
import { TRANSITION_SECONDS, drawTransition } from '@/features/animation/engine'
import { paperOf } from '@/features/print/products'
import type { PageDoc, PrintSpec } from '@/types'
import { canvasToBlob, safeFileName } from '@/utils'
import { withDetails, type Details } from './details'
import { ExportCancelled, breathe, encodeMp4, withFallback, type Progress } from './movie'

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'svg' | 'pdf' | 'pptx' | 'gif' | 'mp4' | 'webm'

export interface ExportJob {
  title: string
  categoryId: string
  width: number
  height: number
  pages: PageDoc[]
  format: ExportFormat
  /** Output size relative to the design. */
  scale: number
  /** 0 to 1, for JPG, WebP and PDF. */
  quality: number
  transparent: boolean
  /** With print settings, a PDF gets the size on paper that was chosen. */
  print?: PrintSpec
  /** Frames a second, for video. */
  fps?: number
  /** What a picture file says about itself. */
  details?: Details
  onProgress: Progress
  signal: AbortSignal
}

/** Browsers refuse canvases past roughly this size and return a blank image instead. */
const MAX_EDGE = 16000
const MAX_AREA = 200_000_000
export const maxScale = (w: number, h: number): number => Math.min(MAX_EDGE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)))

/** Real paper widths in millimetres, so prints come out at the right size. */
const PRINT_WIDTH: Record<string, number> = { poster: 420, flyer: 148, brochure: 297, 'business-card': 88.9, invitation: 127, resume: 210, document: 210 }

export function pdfPoints(categoryId: string, w: number, h: number): [number, number] {
  const mm = PRINT_WIDTH[categoryId]
  const width = mm ? (mm / 25.4) * 72 : w * 0.75
  return [width, (width * h) / w]
}

const check = (s: AbortSignal) => { if (s.aborted) throw new ExportCancelled() }

export async function exportDesign(job: ExportJob): Promise<{ blob: Blob; fileName: string }> {
  const name = safeFileName(job.title)
  // Films and slides have one size throughout.
  if (['pptx', 'gif', 'mp4', 'webm'].includes(job.format)) job = { ...job, pages: await onOneSize(job.pages, job) }
  const run = { png: images, jpg: images, webp: images, svg: images, pdf, pptx, gif, mp4: movie, webm: movie }[job.format]
  const out = await run(job)
  return { blob: out.blob, fileName: `${name}.${out.ext}` }
}

type Out = Promise<{ blob: Blob; ext: string }>

/** Browsers that cannot make a WebP hand back a PNG without a word, so that is checked. */
async function picture(c: HTMLCanvasElement, format: 'png' | 'jpg' | 'webp', job: ExportJob): Promise<Blob> {
  const type = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[format], blob = await canvasToBlob(c, type, job.quality)
  if (blob.type !== type) throw new Error('This browser cannot make WebP files. Choose PNG or JPG, or use Chrome, Edge or Firefox.')
  return withDetails(blob, job.details ?? {}, c.width, c.height)
}

async function images(job: ExportJob): Out {
  const { format, pages } = job
  const files: { name: string; blob: Blob }[] = []
  for (const [i, p] of pages.entries()) {
    check(job.signal)
    job.onProgress(i / pages.length, `Page ${i + 1} of ${pages.length}`)
    await breathe()
    const { width: w, height: h } = sizeOf(p, job), scale = Math.min(job.scale, maxScale(w, h))
    const blob = format === 'svg'
      ? new Blob([await renderPageSvg(p, w, h, job.transparent)], { type: 'image/svg+xml' })
      : await picture(await renderPage(p, w, h, scale, format !== 'jpg' && job.transparent), format as 'png', job)
    files.push({ name: `${String(i + 1).padStart(2, '0')} ${safeFileName(p.name)}.${format}`, blob })
  }
  if (files.length === 1) return { blob: files[0].blob, ext: format }
  const { zipSync } = await import('fflate')
  const entries = Object.fromEntries(await Promise.all(files.map(async (f) => [f.name, new Uint8Array(await f.blob.arrayBuffer())] as const)))
  // Images are compressed already, so the archive only stores them.
  return { blob: new Blob([zipSync(entries, { level: format === 'svg' ? 6 : 0 })], { type: 'application/zip' }), ext: 'zip' }
}

async function pdf(job: ExportJob): Out {
  const { jsPDF } = await import('jspdf')
  const across = job.print ? (paperOf(job, job.print).w / 25.4) * 72 : pdfPoints(job.categoryId, job.width, job.height)[0]
  /** Pages of another size keep their proportion to the rest. */
  const paper = (p: PageDoc) => { const s = sizeOf(p, job), pw = (across * s.width) / job.width, ph = (pw * s.height) / s.width; return { ...s, pw, ph, orientation: pw > ph ? 'l' as const : 'p' as const } }
  const first = paper(job.pages[0])
  const doc = new jsPDF({ unit: 'pt', format: [first.pw, first.ph], orientation: first.orientation, compress: true })
  doc.setProperties({ title: job.title, creator: 'CANVIO' })
  for (const [i, p] of job.pages.entries()) {
    check(job.signal)
    job.onProgress(i / job.pages.length, `Page ${i + 1} of ${job.pages.length}`)
    await breathe()
    const { width, height, pw, ph, orientation } = paper(p)
    const c = await renderPage(p, width, height, Math.min(job.scale, maxScale(width, height)))
    if (i) doc.addPage([pw, ph], orientation)
    doc.addImage(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', job.quality)).arrayBuffer()), 'JPEG', 0, 0, pw, ph, undefined, 'FAST')
  }
  return { blob: doc.output('blob'), ext: 'pdf' }
}

async function pptx(job: ExportJob): Out {
  const { buildPptx } = await import('./pptx')
  return { blob: await buildPptx(job), ext: 'pptx' }
}

/** When each page starts and how it joins the one before. */
export function pageTimeline(pages: Pick<PageDoc, 'duration' | 'transition' | 'transitionDuration'>[]): { starts: number[]; total: number; at: (t: number) => { index: number; local: number; mix: number } } {
  const starts: number[] = []
  let total = 0
  for (const p of pages) { starts.push(total); total += p.duration }
  return {
    starts, total,
    at: (t) => {
      let index = starts.findLastIndex((s) => t >= s - 1e-6)
      index = Math.max(0, index)
      const local = t - starts[index]
      const joins = index > 0 && pages[index].transition !== 'none'
      return { index, local, mix: joins ? Math.min(1, local / Math.min(pages[index].transitionDuration ?? TRANSITION_SECONDS, pages[index].duration)) : 1 }
    },
  }
}

async function player(job: ExportJob, scale: number) {
  const { pages, width: w, height: h } = job
  const line = pageTimeline(pages)
  const scenes = new Map<number, PageScene>()
  const scene = async (i: number) => {
    let s = scenes.get(i)
    if (!s) {
      s = await PageScene.create(pages[i], w, h, scale)
      s.draw(s.animated ? 0 : Infinity)
      scenes.set(i, s)
      for (const [k, old] of scenes) if (k < i - 1) { old.dispose(); scenes.delete(k) }
    }
    return s
  }
  return {
    line,
    draw: async (ctx: CanvasRenderingContext2D, t: number) => {
      const { index, local, mix } = line.at(t)
      const s = await scene(index)
      if (s.animated && local <= s.settle + 0.1) s.draw(local)
      const { width: cw, height: ch } = ctx.canvas
      if (mix < 1) {
        const before = await scene(index - 1)
        drawTransition(ctx, cw, ch, before.canvas.lowerCanvasEl, s.canvas.lowerCanvasEl, pages[index].transition, mix)
      } else ctx.drawImage(s.canvas.lowerCanvasEl, 0, 0, cw, ch)
    },
    /** True while pixels can still change. */
    moving: async (t: number) => {
      const { index, local, mix } = line.at(t)
      const s = await scene(index)
      return mix < 1 || (s.animated && local <= s.settle + 0.1)
    },
    dispose: () => scenes.forEach((s) => s.dispose()),
  }
}

async function movie(job: ExportJob): Out {
  const container = job.format === 'webm' ? 'webm' as const : 'mp4' as const
  const scale = Math.min(job.scale, 3840 / Math.max(job.width, job.height))
  const p = await player(job, scale)
  try {
    const blob = await withFallback((software) => encodeMp4({ software, width: job.width * scale, height: job.height * scale, fps: job.fps ?? 30, container, duration: p.line.total, draw: p.draw, onProgress: job.onProgress, signal: job.signal }))
    return { blob, ext: container }
  } finally { p.dispose() }
}

async function gif(job: ExportJob): Out {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const scale = Math.min(job.scale, 1000 / Math.max(job.width, job.height))
  const w = Math.round(job.width * scale), h = Math.round(job.height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const p = await player(job, scale)
  const enc = GIFEncoder()
  const step = 1 / 15
  try {
    let t = 0
    while (t < p.line.total - 1e-6) {
      check(job.signal)
      const { index } = p.line.at(t)
      const end = p.line.starts[index + 1] ?? p.line.total
      // A still page needs one long frame rather than many identical ones.
      const hold = (await p.moving(t)) ? Math.min(step, end - t) : end - t
      await p.draw(ctx, t)
      const { data } = ctx.getImageData(0, 0, w, h)
      const palette = quantize(data, 256)
      enc.writeFrame(applyPalette(data, palette), w, h, { palette, delay: Math.max(20, Math.round(hold * 1000)) })
      t += hold
      job.onProgress(t / p.line.total, 'Drawing frames')
      await breathe()
    }
    enc.finish()
    return { blob: new Blob([enc.bytes()], { type: 'image/gif' }), ext: 'gif' }
  } finally { p.dispose() }
}
