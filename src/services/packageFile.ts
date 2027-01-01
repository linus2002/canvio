import { cleanPlay } from '@shared/play.mjs'
import { cleanPrint } from '@shared/print.mjs'
import { getAsset, saveAsset } from './assets'
import { fontFamily, registerFontAsset } from './fonts'
import { addAssets, createDesign, loadContent, settleDraft, useLibrary } from '@/stores/library'
import { displayName } from '@/stores/profile'
import type { Asset, DesignContent, DesignMeta, SheetDoc } from '@/types'
import { downloadBlob, safeFileName } from '@/utils'

/**
 * A .canvio file is a zip with the design as JSON plus the media it uses. It is how work moves
 * between people and computers until cloud sync is connected.
 */
interface Manifest {
  app: 'canvio'
  version: 1
  sharedBy: string
  room?: string
  design: Pick<DesignMeta, 'title' | 'kind' | 'categoryId' | 'width' | 'height'>
  content: Omit<DesignContent, 'id'>
  assets: Asset[]
}

export async function downloadPackage(meta: DesignMeta): Promise<void> {
  const { zipSync, strToU8 } = await import('fflate')
  await settleDraft(meta.id)
  const content = await loadContent(meta.id)
  if (!content) throw new Error('This design could not be read')
  const json = JSON.stringify(content)
  // Media is referred to by id, uploaded fonts by family name.
  const used = useLibrary.getState().assets.filter((a) => (a.type === 'font' ? json.includes(JSON.stringify(fontFamily(a))) : json.includes(a.id)))
  const { title, kind, categoryId, width, height } = meta
  const manifest: Manifest = {
    app: 'canvio', version: 1, sharedBy: displayName(), room: meta.room ?? meta.id, design: { title, kind, categoryId, width, height },
    content: { pages: content.pages, video: content.video, document: content.document, sheet: content.sheet, email: content.email, print: content.print, play: content.play }, // Folders, tags and storage references belong to this library, so they stay here.
    assets: used.map((a): Asset => ({ id: a.id, name: a.name, type: a.type, mime: a.mime, size: a.size, width: a.width, height: a.height, duration: a.duration, pages: a.pages, alpha: a.alpha, role: a.role, family: a.type === 'font' ? fontFamily(a) : undefined, font: a.font, origin: a.origin, hidden: a.hidden, createdAt: a.createdAt })),
  }
  const files: Record<string, Uint8Array> = { 'design.json': strToU8(JSON.stringify(manifest)) }
  for (const { id, name } of used) {
    const a = await getAsset(id)
    if (!a) throw new Error(`${name} is missing, so the file would be incomplete`)
    files[`media/${a.id}`] = new Uint8Array(await a.blob.arrayBuffer())
    if (a.poster) files[`poster/${a.id}`] = new Uint8Array(await a.poster.arrayBuffer())
  }
  downloadBlob(new Blob([zipSync(files, { level: 1 })], { type: 'application/zip' }), `${safeFileName(title)}.canvio`)
}

export async function openPackage(file: File): Promise<DesignMeta | undefined> {
  const { unzipSync, strFromU8 } = await import('fflate')
  let files: Record<string, Uint8Array>
  let m: Manifest
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    m = JSON.parse(strFromU8(files['design.json']))
  } catch {
    throw new Error(`${file.name} is not a CANVIO file`)
  }
  if (m.app !== 'canvio' || !Array.isArray(m.content?.pages) || !(m.design?.width > 0) || !(m.design?.height > 0)) throw new Error(`${file.name} is not a CANVIO file`)
  // A spreadsheet from a file is checked cell by cell.
  const sheet = m.design.kind === 'sheet' ? { sheets: (await import('@shared/sheets.mjs')).cleanSheets(m.content.sheet?.sheets) as SheetDoc[] } : undefined
  const email = m.design.kind === 'email' ? (await import('@/features/email/model')).cleanEmail(m.content.email) : undefined
  if (m.version !== 1) throw new Error(`${file.name} was made with a newer version of CANVIO`)
  // Media never changes once stored, so its id can be kept: a second copy is not needed and
  // copies on two computers still mean the same photo when they are edited together.
  const have = new Set(useLibrary.getState().assets.map((a) => a.id))
  const assets: Asset[] = []
  for (const a of m.assets) {
    const data = files[`media/${a.id}`]
    if (!data || have.has(a.id)) continue
    const poster = files[`poster/${a.id}`]
    assets.push(await saveAsset({ ...a, fileRef: undefined, thumbRef: undefined, source: 'shared', createdAt: Date.now(), blob: new Blob([data as BlobPart], { type: a.mime }), ...(poster ? { poster: new Blob([poster as BlobPart], { type: 'image/jpeg' }) } : {}) }))
  }
  addAssets(assets)
  await Promise.all(assets.filter((a) => a.type === 'font').map((a) => registerFontAsset(a).catch(() => undefined)))
  return createDesign({ ...m.design, pages: m.content.pages, video: m.content.video, document: m.content.document, sheet, email, print: cleanPrint(m.content.print) ?? undefined, play: cleanPlay(m.content.play) ?? undefined, extra: { origin: 'shared', room: typeof m.room === 'string' ? m.room : undefined, sharedBy: String(m.sharedBy || 'Someone'), owner: String(m.sharedBy || 'Someone') } })
}

