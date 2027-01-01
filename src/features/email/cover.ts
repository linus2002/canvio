import { loadImageElement } from '@/services/assets'
import type { EmailDoc } from '@/types'
import { canvasToBlob } from '@/utils'
import { picKey, renderEmail, type PicUse } from './html'
import { forPerson, samplePerson } from './merge'
import { showAll } from './pictures'

/* The picture on project cards: the top of the email, drawn small. */

const WIDTH = 480
/** Small copies of the pictures, written into the drawing itself because a drawing may not load files. */
const small = new Map<string, string>()
async function shrink(u: PicUse, url: string): Promise<string> {
  const key = picKey(u), hit = small.get(key)
  if (hit) return hit
  if (url.startsWith('data:')) return url
  const img = await loadImageElement(url), k = Math.min(1, 560 / img.naturalWidth), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const out = c.toDataURL('image/webp', 0.8)
  if (small.size > 120) small.clear()
  small.set(key, out)
  return out
}

export async function emailCover(doc: EmailDoc): Promise<Blob> {
  const at = await showAll(doc), uses = new Map<string, PicUse>()
  renderEmail(doc, { picture: (u) => { uses.set(picKey(u), u); return 'x' } })
  const ready = new Map(await Promise.all([...uses].map(async ([k, u]) => [k, await shrink(u, at(u)).catch(() => at(u))] as const)))
  const html = renderEmail(doc, { picture: (u) => ready.get(picKey(u)) ?? null, tag: forPerson(samplePerson(doc)) })
  const page = new DOMParser().parseFromString(html, 'text/html'), w = doc.style.width + 40, h = Math.round(w * 1.25)
  const css = [...page.querySelectorAll('style')].map((s) => s.textContent).join('\n')
  const root = document.createElementNS('http://www.w3.org/1999/xhtml', 'div')
  root.setAttribute('style', `width:${w}px;height:${h}px;overflow:hidden;background:${doc.style.page}`)
  const style = document.createElementNS('http://www.w3.org/1999/xhtml', 'style')
  style.textContent = css
  root.append(style, ...[...page.body.childNodes].filter((n) => n.nodeType !== Node.COMMENT_NODE).map((n) => document.importNode(n, true)))
  const body = new XMLSerializer().serializeToString(root).replace(/<!--[\s\S]*?-->/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${body}</foreignObject></svg>`
  const img = await loadImageElement(`data:image/svg+xml,${encodeURIComponent(svg)}`), c = document.createElement('canvas')
  c.width = WIDTH; c.height = Math.round((WIDTH * h) / w)
  const g = c.getContext('2d')!
  g.fillStyle = doc.style.page; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  return canvasToBlob(c, 'image/webp', 0.86)
}
