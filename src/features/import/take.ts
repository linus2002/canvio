import { imageJson } from '@/editor/images/imageJson'
import { MAX_SIZE, MIN_SIZE } from '@/features/templates/categories'
import { createImageAsset } from '@/services/assets'
import { addAssets, blankPage, createDesign, emptyDocument } from '@/stores/library'
import { useUploads } from '@/stores/uploads'
import { uploadFiles } from '@/stores/uploads'
import type { Asset, DesignMeta, PageDoc } from '@/types'
import { canvasToBlob, clamp } from '@/utils'
import type { Choice } from './formats'
import type { Look } from './look'

/* Makes something of a file, in the way that was chosen. Everything here leads to the importers the studios use as well. */

export interface Taken { design?: DesignMeta; assets: Asset[]; notes: string[] }
export interface TakeOptions { pages?: number[]; fonts?: Record<string, string>; signal: AbortSignal; onStep: (share: number, what: string) => void }

const bare = (name: string) => name.replace(/\.[^.]+$/, '').trim() || 'Imported file'
/** The name with the ending of what it really is, because everything after this goes by the ending. */
export const rightName = (file: File, look: Look): File => (look.format!.ext.includes(file.name.split('.').pop()?.toLowerCase() ?? '') ? file : new File([file], `${bare(file.name)}.${look.format!.ext[0]}`, { type: file.type }))

/** Uploads one file, and says why when it was not taken. */
async function keep(file: File): Promise<Asset> {
  const [a] = await uploadFiles([file])
  if (a) return a
  const why = useUploads.getState().items.find((i) => i.file === file)?.note
  throw new Error(why?.replace(`${file.name}: `, '') ?? 'The file could not be added')
}

/** Pages as pictures of themselves. */
async function flatten(pages: PageDoc[], width: number, height: number, name: string, o: TakeOptions, hidden: boolean): Promise<Asset[]> {
  const { renderPage } = await import('@/editor/canvas/render'), out: Asset[] = [], k = Math.min(1, 4096 / Math.max(width, height))
  for (const [i, p] of pages.entries()) {
    o.signal.throwIfAborted()
    o.onStep(0.3 + (0.7 * i) / pages.length, `Page ${i + 1} of ${pages.length}`)
    const c = await renderPage(p, width, height, k)
    out.push(await createImageAsset(await canvasToBlob(c, 'image/jpeg', 0.93), `${name} page ${i + 1}.jpg`, c.width, c.height, { hidden }))
  }
  addAssets(out)
  return out
}
const onPages = (assets: Asset[]): PageDoc[] => assets.map((a, i) => ({ ...blankPage(i + 1), background: { type: 'image', assetId: a.id, opacity: 1 } }))

export async function take(source: File, look: Look, as: Choice, o: TakeOptions): Promise<Taken> {
  const file = rightName(source, look), id = look.format!.id, title = bare(file.name).slice(0, 120), none: Taken = { assets: [], notes: [] }
  const made = async (d: Promise<DesignMeta | undefined>, more: Partial<Taken> = {}): Promise<Taken> => {
    const design = await d
    if (!design) throw new Error('The project could not be stored. Your browser may be out of room.')
    return { ...none, ...more, design }
  }
  o.signal.throwIfAborted()
  if (id === 'canvio') return made((await import('@/services/packageFile')).openPackage(file))
  if (as === 'library') return { ...none, assets: [await keep(file)] }
  if (as === 'sheet') return made((await import('@/features/sheets/files/open')).spreadsheetFromFile(file))
  if (as === 'document') {
    const { blocksOf } = await import('@/features/documents/importDocument'), { cardSize } = await import('@/features/documents/geometry'), { content, left } = await blocksOf(file, look.format!.ext[0]), empty = emptyDocument()
    return made(createDesign({ title, categoryId: 'writer', ...cardSize(empty.settings), kind: 'document', document: { ...empty, content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] } } }), { notes: left ? [`${left === 1 ? 'One picture was' : `${left} pictures were`} left out, because ${left === 1 ? 'it is' : 'they are'} on another website or damaged.`] : [] })
  }
  if (as === 'video') { const a = await keep(file); return made((await import('@/features/video/starters')).videoFromAssets(title, [a]), { assets: [a] }) }
  if (id === 'pptx') {
    const deck = await (await import('@/features/assets/office')).deckPages(file, file.name, { only: o.pages, fonts: o.fonts })
    if (as === 'project') return made(createDesign({ title, categoryId: 'presentation', ...deck }))
    const flat = await flatten(deck.pages, deck.width, deck.height, title, o, as === 'flat')
    return as === 'flat' ? made(createDesign({ title, categoryId: 'presentation', width: deck.width, height: deck.height, pages: onPages(flat).map((p, i) => ({ ...p, notes: deck.pages[i].notes })) })) : { ...none, assets: flat }
  }
  if (id === 'pdf') {
    const p = await (await import('@/services/pdf')).pdfFilePages(file, title, o.pages, (n, of) => { o.signal.throwIfAborted(); o.onStep(n / of, `Page ${n + 1} of ${of}`) })
    if (as === 'flat') return made(createDesign({ title, categoryId: 'custom', width: Math.round(p.width), height: Math.round(p.height), pages: p.pages }))
    const { patchAssets, useLibrary } = await import('@/stores/library'), ids = p.pages.map((x) => (x.background as { assetId: string }).assetId)
    await patchAssets(ids, { hidden: false })
    return { ...none, assets: useLibrary.getState().assets.filter((a) => ids.includes(a.id)) }
  }
  const a = await keep(file), w = a.width || 1200, h = a.height || 1200, k = Math.min(1, MAX_SIZE / Math.max(w, h)), width = clamp(Math.round(w * k), MIN_SIZE, MAX_SIZE), height = clamp(Math.round(h * k), MIN_SIZE, MAX_SIZE)
  const page: PageDoc = as === 'background' ? { ...blankPage(), background: { type: 'image', assetId: a.id, opacity: 1 } } : { ...blankPage(), objects: [imageJson(a, { x: 0, y: 0, w: width, h: height }, 'contain')] }
  return made(createDesign({ title, categoryId: 'custom', width, height, pages: [page] }), { assets: [a] })
}
