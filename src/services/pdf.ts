import { createImageAsset, getAsset } from './assets'
import { openPdf } from './fileInfo'
import { addAssets, blankPage } from '@/stores/library'
import type { Asset, PageDoc } from '@/types'
import { canvasToBlob, errorMessage } from '@/utils'

const MAX_PDF_PAGES = 40

/** Draws each page of a PDF as a picture that fills a design page. */
export const pdfToPages = async (a: Asset): Promise<Flat> => pdfFilePages((await getAsset(a.id))!.blob, a.name)

export interface Flat { pages: PageDoc[]; total: number; width: number; height: number }
/** `only` names the pages to take, counted from 1. Without it the first ones are taken. */
export async function pdfFilePages(blob: Blob, name: string, only?: number[], onPage?: (done: number, of: number) => void): Promise<Flat> {
  try {
    const doc = await openPdf(blob)
    const pages: PageDoc[] = []
    const assets: Asset[] = []
    const wanted = only?.filter((n) => n <= doc.numPages) ?? Array.from({ length: Math.min(doc.numPages, MAX_PDF_PAGES) }, (_, i) => i + 1)
    for (const [i, n] of wanted.entries()) {
      onPage?.(i, wanted.length)
      const p = await doc.getPage(n)
      const base = p.getViewport({ scale: 1 })
      const viewport = p.getViewport({ scale: Math.min(4, 2000 / Math.max(base.width, base.height)) })
      const c = document.createElement('canvas')
      c.width = Math.round(viewport.width)
      c.height = Math.round(viewport.height)
      await p.render({ canvas: c, viewport }).promise
      const img = await createImageAsset(await canvasToBlob(c, 'image/jpeg', 0.92), `${name} page ${n}`, c.width, c.height, { hidden: true })
      assets.push(img)
      pages.push({ ...blankPage(i + 1), background: { type: 'image', assetId: img.id, opacity: 1 }, ...(assets[0].width === img.width && assets[0].height === img.height ? {} : { size: { width: img.width!, height: img.height! } }) })
    }
    const total = doc.numPages
    void doc.loadingTask.destroy()
    addAssets(assets)
    return { pages, total, width: assets[0]?.width ?? 1240, height: assets[0]?.height ?? 1754 }
  } catch (e) {
    throw new Error(/password/i.test(errorMessage(e)) ? 'This PDF is locked with a password' : 'This PDF could not be read')
  }
}
