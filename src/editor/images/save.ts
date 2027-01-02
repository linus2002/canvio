import { editor } from '@/editor/canvas/EditorController'
import { renderPage } from '@/editor/canvas/render'
import { createImageAsset } from '@/services/assets'
import { addAssets, blankPage } from '@/stores/library'
import type { Asset } from '@/types'
import { canvasToBlob } from '@/utils'

/** As many pixels as the editor works with. */
const MOST = 4096

/** Some of a picture is clear. Looked at small, which is enough to see it. */
function clear(c: HTMLCanvasElement): boolean {
  const s = document.createElement('canvas'), k = Math.min(1, 512 / Math.max(c.width, c.height)), g = s.getContext('2d', { willReadFrequently: true })!
  s.width = Math.max(1, Math.round(c.width * k)); s.height = Math.max(1, Math.round(c.height * k))
  g.drawImage(c, 0, 0, s.width, s.height)
  const { data } = g.getImageData(0, 0, s.width, s.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true
  return false
}

/** The selected photo as it looks now, as a picture of its own in the library. The one it was made from stays. `square` leaves out its shape and round corners. */
export async function savePhoto(square = false): Promise<Asset | null> {
  const p = editor().photoAlone(square)
  if (!p) return null
  const w = Math.max(1, Math.round(p.width)), h = Math.max(1, Math.round(p.height))
  const c = await renderPage({ ...blankPage(), objects: p.objects }, w, h, Math.min(1, MOST / Math.max(w, h)), true)
  const type = clear(c) ? 'image/png' : 'image/jpeg'
  const a = await createImageAsset(await canvasToBlob(c, type, 0.95), `${p.name} edited.${type === 'image/png' ? 'png' : 'jpg'}`, c.width, c.height, p.source ? { origin: p.source } : {})
  addAssets([a])
  return a
}
