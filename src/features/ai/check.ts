import { FabricImage, Textbox, type FabricObject } from 'fabric'
import { editor } from '@/editor/canvas/EditorController'
import { currentPage, useEditor } from '@/stores/editor'
import type { CustomProps } from '@/types'
import { backgroundColor, contrast, parseColor, readableOn } from '@/utils/color'

export interface Finding { id: string; objectId?: string; title: string; advice: string; fix?: { label: string; run: () => void } }

type Item = FabricObject & Partial<CustomProps>
const isText = (o: Item): o is Textbox & Partial<CustomProps> => o instanceof Textbox
const solid = (o: FabricObject) => (typeof o.fill === 'string' && o.opacity > 0.85 && (parseColor(o.fill)?.a ?? 0) > 0.85 ? o.fill : null)

/** Fixed checks on the open page: readable text, sizes, page edges, empty frames and font count. */
export function checkPage(): Finding[] {
  const { width, height } = useEditor.getState()
  const objects = (editor().canvas.getObjects() as Item[]).filter((o) => o.visible)
  const pageBg = backgroundColor(currentPage()!.background)
  const out: Finding[] = []
  const unit = Math.min(width, height)
  const fonts = new Set<string>()
  const choose = (o: Item, run: () => void) => () => { editor().select([o.id!]); run() }

  objects.forEach((o, i) => {
    const r = o.getBoundingRect()
    const name = isText(o) ? `"${(o.text ?? '').slice(0, 28).replace(/\n/g, ' ')}"` : (o.name ?? o.kind ?? 'Element')
    if (r.left > width || r.top > height || r.left + r.width < 0 || r.top + r.height < 0) {
      out.push({ id: `${o.id}-off`, objectId: o.id, title: `${name} is outside the page`, advice: 'It will not appear in downloads.', fix: { label: 'Bring back', run: choose(o, () => { editor().align('center'); editor().align('middle') }) } })
      return
    }
    if (o.kind === 'frame' && !o.assetId) out.push({ id: `${o.id}-frame`, objectId: o.id, title: 'A photo frame is empty', advice: 'Drop a photo in it, or delete it before you download.' })
    if (!isText(o)) return
    fonts.add(o.fontFamily)
    const cut = r.left < -2 || r.top < -2 || r.left + r.width > width + 2 || r.top + r.height > height + 2
    if (cut && !o.angle) out.push({ id: `${o.id}-cut`, objectId: o.id, title: `${name} runs past the page edge`, advice: 'Part of the text box is cut off. Make it narrower or move it in.' })
    const size = o.fontSize * o.scaleY
    if (size < unit * 0.0125) out.push({ id: `${o.id}-small`, objectId: o.id, title: `${name} is very small`, advice: 'It may be hard to read at normal size.', fix: { label: 'Make larger', run: choose(o, () => void editor().setText({ fontSize: Math.round(unit * 0.018) })) } })
    if (typeof o.fill !== 'string' || (o.textEffect && o.textEffect !== 'none')) return
    // What sits behind the middle of the text; a photo or gradient cannot be judged with one number.
    const c = r.left + r.width / 2, m = r.top + r.height / 2
    const under = objects.slice(0, i).reverse().find((u) => { const b = u.getBoundingRect(); return u.kind !== 'text' && u.kind !== 'line' && c >= b.left && c <= b.left + b.width && m >= b.top && m <= b.top + b.height })
    const bg = o.textBackgroundColor || (under ? (under instanceof FabricImage ? null : solid(under)) : pageBg)
    if (!bg) return
    const ratio = contrast(o.fill, bg)
    if (ratio < (size > unit * 0.035 ? 3 : 4.5)) out.push({ id: `${o.id}-contrast`, objectId: o.id, title: `${name} is hard to read`, advice: `The text and what is behind it are too similar (${ratio.toFixed(1)} to 1).`, fix: { label: 'Fix colour', run: choose(o, () => editor().setFill({ type: 'color', color: readableOn(bg) })) } })
  })
  if (fonts.size > 3) out.push({ id: 'fonts', title: `This page uses ${fonts.size} fonts`, advice: 'Two is usually enough: one for headings and one for the rest.' })
  if (!objects.length) out.push({ id: 'empty', title: 'This page is empty', advice: 'Start from a template in Design, or add text and elements.' })
  return out
}
