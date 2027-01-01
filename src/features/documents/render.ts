import { fontInfo, loadDesignFonts } from '@/services/fonts'
import { assetUrl } from '@/services/assets'
import type { DocumentDoc } from '@/types'
import { sheets, strips } from './chrome'
import { sheetOf, type Sheet } from './geometry'
import { insertGaps, paginate } from './paginate'
import { contentHtml } from './schema'
import { DOC_CSS } from './styles'

export interface Rendered { host: HTMLElement; root: HTMLElement; sheet: Sheet; pages: number }

/** Loads every face the text uses. Lines measured with a stand-in font would break in other places. */
export async function loadFacesIn(root: HTMLElement): Promise<void> {
  await loadDesignFonts()
  const uses = new Map<string, string>()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const s = getComputedStyle(n.parentElement!)
    const font = `${s.fontStyle} ${s.fontWeight} 20px ${s.fontFamily}`
    uses.set(font, (uses.get(font) ?? '') + n.textContent)
  }
  uses.set('400 20px Poppins', `${uses.get('400 20px Poppins') ?? ''}0123456789`)
  await Promise.all([...uses].map(([font, text]) => document.fonts.load(font, [...new Set(text)].join('')).catch(() => [])))
}
export const firstFamily = (css: string): string => css.split(',')[0].replace(/["']/g, '').trim()
export const knownFont = (css: string): string => (fontInfo(firstFamily(css)) ? firstFamily(css) : 'Poppins')

export async function fillPictures(root: HTMLElement): Promise<void> {
  await Promise.all([...root.querySelectorAll<HTMLImageElement>('img[data-asset]')].map(async (img) => {
    const url = await assetUrl(img.dataset.asset!)
    if (url) { img.src = url; await img.decode().catch(() => undefined) } else img.removeAttribute('src')
  }))
}

/** Lays a document out in pages inside `host`, without the editor. */
export async function renderDocument(doc: DocumentDoc, host: HTMLElement, options: { between?: string; signal?: AbortSignal } = {}): Promise<Rendered> {
  const sheet = sheetOf(doc.settings)
  const frame = document.createElement('div')
  frame.style.cssText = `position:relative;width:${sheet.width}px`
  const style = document.createElement('style')
  style.textContent = DOC_CSS
  const root = document.createElement('div')
  root.className = 'doc'
  root.style.cssText = `position:absolute;left:${sheet.left}px;top:${sheet.top}px;width:${sheet.textWidth}px;--doc-text:${sheet.textHeight}px`
  root.innerHTML = contentHtml(doc)
  frame.append(style, root)
  host.replaceChildren(frame)
  await Promise.all([fillPictures(root), loadFacesIn(root)])
  options.signal?.throwIfAborted()
  const { breaks, pages } = paginate(root, sheet.textHeight, sheet.stride, (frame.getBoundingClientRect().width || sheet.width) / sheet.width)
  insertGaps(breaks)
  frame.style.height = `${pages * sheet.stride - (sheet.stride - sheet.height)}px`
  root.before(sheets(doc.settings, pages))
  root.after(strips(doc.settings, pages, options.between ?? '#eeeaf4'))
  return { host: frame, root, sheet, pages }
}

/** For exports: laid out where nobody sees it, and taken away afterwards. */
export async function withRendered<T>(doc: DocumentDoc, work: (r: Rendered) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;contain:layout style;visibility:visible'
  host.setAttribute('aria-hidden', 'true')
  document.body.append(host)
  try { return await work(await renderDocument(doc, host, { signal })) } finally { host.remove() }
}
