import { imageJson } from '@/editor/images/imageJson'
import { box, circle, page, text } from '@/features/templates/dsl'
import { getAsset, createImageAsset } from '@/services/assets'
import { fontInfo } from '@/services/fonts'
import { readSlides } from '@/services/office'
import { addAssets } from '@/stores/library'
import type { Asset, PageDoc } from '@/types'

/** Slides become normal pages: text boxes, plain shapes and pictures that can all be edited. */
export async function slidesToPages(a: Asset): Promise<Deck> {
  const file = await getAsset(a.id)
  if (!file) throw new Error(`${a.name} is missing`)
  return deckPages(file.blob, a.name)
}
export interface Deck { pages: PageDoc[]; width: number; height: number }
/** `only` names the slides to take, counted from 1. `fonts` says what to use for a font that is not here. */
export async function deckPages(blob: Blob, name: string, o: { only?: number[]; fonts?: Record<string, string> } = {}): Promise<Deck> {
  const deck = await readSlides(blob), face = (f?: string) => (f && fontInfo(f) ? f : (f && o.fonts?.[f]) || 'Poppins')
  // Slides are 1280 wide in PowerPoint's own measure. CANVIO's are 1920.
  const k = 1920 / Math.max(deck.width, 1), width = 1920, height = Math.round(deck.height * k)
  const made = new Map<Uint8Array, Asset | null>(), pages: PageDoc[] = []
  for (const [i, s] of deck.slides.entries()) {
    if (o.only && !o.only.includes(i + 1)) continue
    const objects = []
    for (const p of s.parts) {
      const x = p.x * k, y = p.y * k, w = Math.max(1, p.w * k), h = Math.max(1, p.h * k)
      if (p.kind === 'shape') objects.push(p.oval && Math.abs(w - h) < 2 ? circle(x + w / 2, y + h / 2, w / 2, p.color) : box(x, y, w, h, p.color, p.round ? Math.min(w, h) * 0.16 : p.oval ? Math.min(w, h) / 2 : 0))
      else if (p.kind === 'text') {
        const size = Math.max(8, Math.round(p.size * k)), lines = p.text.split('\n').length, tall = lines * size * 1.2
        objects.push(text(p.text, x + 10, p.middle ? y + Math.max(0, (h - tall) / 2) : y + 6, Math.max(20, w - 20), size, { c: p.color, wt: p.bold ? 700 : 400, i: p.italic, a: p.align, f: face(p.font) }))
      } else {
        let pic = made.get(p.data)
        if (pic === undefined) {
          const blob = new Blob([p.data as BlobPart], { type: p.type }), bmp = await createImageBitmap(blob).catch(() => null)
          pic = bmp && await createImageAsset(blob, `${name.replace(/\.[^.]+$/, '')} ${p.name}`, bmp.width, bmp.height, { hidden: true, ...(p.type === 'image/svg+xml' ? { type: 'svg' } : {}) })
          bmp?.close()
          made.set(p.data, pic)
        }
        if (pic) objects.push(imageJson(pic, { x, y, w, h }))
      }
    }
    pages.push(page(`Page ${i + 1}`, s.background, objects, { notes: s.notes }))
  }
  addAssets([...made.values()].filter((x): x is Asset => !!x))
  return { pages, width, height }
}
