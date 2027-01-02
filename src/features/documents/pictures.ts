import { withoutCamera } from '@/editor/export/details'
import { getAsset, loadImageElement } from '@/services/assets'
import { blobToDataUrl, canvasToBlob } from '@/utils'

/** The file as it is when it is small enough and widely supported, otherwise a copy at print size. */
async function ready(id: string, width: number, height: number): Promise<{ blob: Blob; type: 'png' | 'jpg' } | null> {
  const a = await getAsset(id)
  if (!a) return null
  const plain = a.mime === 'image/png' ? 'png' : a.mime === 'image/jpeg' ? 'jpg' : null
  if (plain && a.size < 900_000) return { blob: await withoutCamera(a.blob), type: plain }
  const url = URL.createObjectURL(a.blob)
  try {
    const img = await loadImageElement(url)
    const c = document.createElement('canvas')
    const k = a.type === 'svg' ? 2.5 : Math.min(2.5, Math.max(1, (a.width ?? img.naturalWidth) / width))
    c.width = Math.max(1, Math.round(width * k))
    c.height = Math.max(1, Math.round(height * k))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const type = plain === 'jpg' ? 'jpg' : 'png'
    return { blob: await canvasToBlob(c, type === 'jpg' ? 'image/jpeg' : 'image/png', 0.9), type }
  } catch { return null } finally { URL.revokeObjectURL(url) }
}
export async function pictureBytes(id: string, width: number, height: number): Promise<{ data: Uint8Array; type: 'png' | 'jpg' } | null> {
  const r = await ready(id, width, height)
  return r && { data: new Uint8Array(await r.blob.arrayBuffer()), type: r.type }
}
export async function pictureUrl(id: string, width: number, height: number): Promise<string | null> {
  const a = await getAsset(id)
  // Web pages can show drawings as they are.
  if (a?.type === 'svg') return blobToDataUrl(new Blob([a.blob], { type: 'image/svg+xml' }))
  const r = await ready(id, width, height)
  return r && blobToDataUrl(r.blob)
}
