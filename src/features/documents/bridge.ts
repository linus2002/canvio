import { assetUrl, loadImageElement } from '@/services/assets'
import { emptyDocument, loadContent, saveContent, settleDraft, useLibrary } from '@/stores/library'
import type { Asset } from '@/types'
import { canvasToBlob } from '@/utils'
import { isPicture, pictureBlock, type Block } from './importDocument'

/** A stand-in cover for a document that was never opened: a page with the first picture on it. */
async function coverWith(a: Asset, width: number, height: number): Promise<Blob | undefined> {
  const url = await assetUrl(a.id)
  if (!url) return undefined
  const img = await loadImageElement(url), k = 480 / Math.max(width, height), c = document.createElement('canvas')
  c.width = Math.round(width * k)
  c.height = Math.round(height * k)
  const g = c.getContext('2d')!, edge = c.width * 0.1, fit = Math.min((c.width - edge * 2) / img.naturalWidth, (c.height - edge * 2) / img.naturalHeight)
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, (c.width - img.naturalWidth * fit) / 2, edge, img.naturalWidth * fit, img.naturalHeight * fit)
  return canvasToBlob(c, 'image/webp', 0.86)
}

export async function appendImagesToDocument(designId: string, assets: Asset[]): Promise<void> {
  const pictures = assets.filter(isPicture)
  if (!pictures.length) throw new Error('Only pictures can go in a document')
  await appendToDocument(designId, pictures.map(pictureBlock), pictures[0])
}

/** Adds blocks to the end of a saved document. The document must not be open, because its editor would save over this. */
export async function appendToDocument(designId: string, blocks: Block[], face?: Asset): Promise<void> {
  await settleDraft(designId)
  const stored = await loadContent(designId)
  if (!stored) throw new Error('This document could not be opened')
  const doc = stored.document ?? emptyDocument()
  const json = (typeof doc.content === 'string' ? (await import('./schema')).htmlToJson(doc.content) : doc.content) as unknown as Block
  const before = [...(json.content ?? [])]
  // The empty line at the end moves below what is new.
  const last = before.at(-1)
  const tail: Block = last?.type === 'paragraph' && !last.content?.length ? before.pop()! : { type: 'paragraph' }
  const content = { ...json, type: 'doc', content: [...before, ...blocks, tail] }
  const meta = useLibrary.getState().designs.find((d) => d.id === designId)
  const thumbnail = meta && !meta.thumbnail && face ? await coverWith(face, meta.width, meta.height).catch(() => undefined) : undefined
  await saveContent(designId, { pages: [], document: { ...doc, content: content as unknown as Record<string, unknown> } }, thumbnail ? { thumbnail } : {})
}
