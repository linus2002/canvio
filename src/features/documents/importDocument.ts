import { addAssets, createDesign, emptyDocument } from '@/stores/library'
import { uploadFiles } from '@/stores/uploads'
import { toast } from '@/stores/ui'
import type { Asset, DesignMeta, DocumentDoc } from '@/types'
import { cardSize } from './geometry'

const LIMIT = 8 * 1024 * 1024
const ending = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? ''
const isText = (f: File) => ['txt', 'md', 'markdown', 'html', 'htm', 'docx', 'rtf', 'odt', 'text', 'log'].includes(ending(f.name))

export interface Block { type: string; attrs?: Record<string, unknown>; content?: Block[]; text?: string; marks?: unknown[] }
export const pictureBlock = (a: Pick<Asset, 'id' | 'name' | 'width' | 'height'>): Block => ({
  type: 'picture', attrs: { assetId: a.id, ratio: (a.width || 3) / (a.height || 2), width: a.width ? Math.min(100, Math.max(15, Math.round((a.width / 628) * 100))) : 100, align: 'center', alt: a.name.replace(/\.[^.]+$/, '') },
})
export const isPicture = (a: Asset): boolean => a.type === 'image' || a.type === 'svg' || a.type === 'gif'

/** Files are often saved in an older encoding, which shows up as unreadable characters. */
async function readText(f: File): Promise<string> {
  const data = await f.arrayBuffer()
  const mark = new Uint8Array(data.slice(0, 2))
  if (mark[0] === 0xff && mark[1] === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (mark[0] === 0xfe && mark[1] === 0xff) return new TextDecoder('utf-16be').decode(data)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data) } catch { return new TextDecoder('windows-1252').decode(data) }
}

/** Moves pictures that are inside the file to the library. Pictures on other websites are left out. */
async function takePictures(html: string, title: string): Promise<{ html: string; left: number }> {
  // A parsed document runs no scripts and loads nothing.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const el of doc.querySelectorAll('script,style,noscript,iframe,object,embed,template,svg,form>input,button,select,textarea,nav,head')) el.remove()
  let left = 0, n = 0
  const made: Asset[] = []
  const { importFile } = await import('@/services/assets')
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? ''
    const m = /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.exec(src)
    if (!m) { left++; img.remove(); continue }
    try {
      const blob = await (await fetch(src)).blob()
      const kind = m[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg')
      const a = await importFile(new File([blob], `${img.alt.trim().slice(0, 60) || `${title} picture ${++n}`}.${kind}`, { type: blob.type }))
      made.push(a)
      const shown = /^\d+%$/.test(img.style.width) ? parseInt(img.style.width, 10) : null
      const block = pictureBlock(a).attrs!
      const align = img.closest('figure')?.dataset.align
      const figure = doc.createElement('figure')
      if (align) figure.dataset.align = align
      const next = doc.createElement('img')
      next.alt = img.alt
      Object.assign(next.dataset, { asset: a.id, ratio: String(block.ratio), width: String(shown ?? block.width) })
      figure.append(next)
      const holder = img.closest('figure') ?? img.closest('p')
      if (holder && !holder.textContent?.trim() && holder.querySelectorAll('img').length === 1) holder.replaceWith(figure)
      else if (holder) { holder.after(figure); img.remove() } else img.replaceWith(figure)
    } catch { left++; img.remove() }
  }
  if (made.length) addAssets(made)
  // Files made by CANVIO keep the text in one element, with the header and footer around it.
  return { html: (doc.querySelector('main.doc') ?? doc.body).innerHTML, left }
}

/** The text of one file as HTML that is safe to read. `kind` is what the file really is. */
async function htmlOf(f: File, kind: string): Promise<{ html: string; pictures: boolean }> {
  if (kind === 'docx') return { html: await (await import('@/services/office')).docxToHtml(f), pictures: true }
  if (kind === 'odt') return { html: await (await import('@/services/odt')).odtToHtml(f), pictures: true }
  // Its letters are written as codes, so every byte is one character.
  if (kind === 'rtf') return { html: (await import('@/services/rtf')).rtfToHtml(new TextDecoder('latin1').decode(await f.arrayBuffer())), pictures: true }
  const source = await readText(f)
  if (source.includes('\u0000')) throw new Error('binary')
  const { markdownToHtml, textToHtml } = await import('./markdown')
  return ['txt', 'text', 'log'].includes(kind) ? { html: textToHtml(source), pictures: false } : { html: kind.startsWith('htm') ? source : markdownToHtml(source), pictures: true }
}

/** One file as the content of a document. Its pictures go to the library. */
export async function blocksOf(f: File, kind = ending(f.name)): Promise<{ content: Block[]; left: number }> {
  const { htmlToJson } = await import('./schema'), { html, pictures } = await htmlOf(f, kind), taken = pictures ? await takePictures(html, f.name.replace(/\.[^.]+$/, '')) : { html, left: 0 }
  return { content: (htmlToJson(taken.html) as Block).content ?? [], left: taken.left }
}

/** Opens text, Markdown and web pages as one document, with any pictures after the text. */
export async function documentFromFiles(files: File[]): Promise<DesignMeta | undefined> {
  const content: Block[] = []
  const pictures: File[] = []
  let title = '', web = 0
  for (const f of files) {
    if (!isText(f)) { if (/^(png|jpe?g|svg|gif|webp)$/.test(ending(f.name))) pictures.push(f); else toast(`${f.name} cannot be opened as a document. Use Word, OpenDocument, rich text, text, Markdown, web page or picture files.`, 'error'); continue }
    if (f.size > LIMIT && !/^(docx|odt|rtf)$/.test(ending(f.name))) { toast(`${f.name} is larger than 8 MB. Split it up, or save it without pictures first.`, 'error'); continue }
    const name = f.name.replace(/\.[^.]+$/, '').trim() || 'Document'
    try {
      const got = await blocksOf(f)
      web += got.left
      if (content.length) content.push({ type: 'pageBreak' })
      content.push(...got.content)
      title ||= name
    } catch { toast(`${f.name} could not be read. Check that it is a Word, OpenDocument, rich text, text, Markdown or web page file.`, 'error') }
  }
  if (pictures.length) {
    const assets = (await uploadFiles(pictures)).filter(isPicture)
    content.push(...assets.map(pictureBlock))
    title ||= assets.length ? `${assets[0].name.replace(/\.[^.]+$/, '')}${assets.length > 1 ? ' and more' : ''}` : ''
  }
  if (!content.length) return undefined
  if (web) toast(`${web === 1 ? 'One picture was' : `${web} pictures were`} left out, because CANVIO does not load pictures from other websites. Download and add them yourself.`)
  if (!content.some((b) => b.type !== 'pageBreak' && b.type !== 'picture')) content.push({ type: 'paragraph' })
  const empty = emptyDocument()
  const document: DocumentDoc = { ...empty, content: { type: 'doc', content } }
  return createDesign({ title: title.slice(0, 120), categoryId: 'writer', ...cardSize(empty.settings), kind: 'document', document })
}

const fileOf = async (a: Asset): Promise<Blob> => {
  const f = await (await import('@/services/assets')).getAsset(a.id)
  if (!f) throw new Error(`${a.name} is missing from this browser`)
  return f.blob
}

/** The text of a Word file, ready for a document. Its pictures go to the library. */
export async function wordContent(a: Asset): Promise<Block[]> {
  const [{ docxToHtml }, { htmlToJson }] = await Promise.all([import('@/services/office'), import('./schema')])
  const { html } = await takePictures(await docxToHtml(await fileOf(a)), a.name.replace(/\.[^.]+$/, ''))
  return (htmlToJson(html) as Block).content ?? []
}

/** Opens a Word file from the library as a new document. The file itself stays as it is. */
export async function documentFromAsset(a: Asset): Promise<DesignMeta | undefined> {
  const content = await wordContent(a), empty = emptyDocument()
  return createDesign({ title: a.name.replace(/\.[^.]+$/, '').slice(0, 120), categoryId: 'writer', ...cardSize(empty.settings), kind: 'document', document: { ...empty, content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] } } })
}

/** Each page of a PDF as a picture, up to 30. */
export async function pdfPictures(a: Asset): Promise<Asset[]> {
  const [{ openPdf }, { createImageAsset }, { canvasToBlob }] = await Promise.all([import('@/services/fileInfo'), import('@/services/assets'), import('@/utils')])
  const pdf = await openPdf(await fileOf(a)), made: Asset[] = [], last = Math.min(30, pdf.numPages)
  try {
    for (let n = 1; n <= last; n++) {
      const page = await pdf.getPage(n), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      made.push(await createImageAsset(await canvasToBlob(canvas), `${a.name.replace(/\.[^.]+$/, '')} page ${n}.png`, canvas.width, canvas.height, { hidden: true }))
    }
    if (pdf.numPages > last) toast(`Added the first ${last} of ${pdf.numPages} pages`)
  } finally { void pdf.loadingTask.destroy() }
  addAssets(made)
  return made
}
