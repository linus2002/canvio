import type { DocumentSettings } from '@/types'
import { MM, pageLines, sheetOf, type Slot } from './geometry'

const box = (css: Partial<CSSStyleDeclaration>, className = ''): HTMLDivElement => {
  const el = document.createElement('div')
  el.className = className
  Object.assign(el.style, { position: 'absolute' }, css)
  return el
}
const px = (n: number) => `${n}px`

/** White paper behind the text. */
export function sheets(s: DocumentSettings, pages: number): HTMLElement {
  const p = sheetOf(s)
  const layer = box({ inset: '0' })
  layer.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < pages; i++) {
    const sheet = box({ left: '0', top: px(i * p.stride), width: px(p.width), height: px(p.height), background: '#fff', boxShadow: '0 1px 3px rgb(43 14 74 / .16), 0 6px 20px -10px rgb(43 14 74 / .25)' })
    sheet.dataset.sheet = String(i)
    layer.append(sheet)
  }
  return layer
}

/** Headers, footers and page numbers. Also covers anything that would show between two pages, such as the edge of a long quote. */
export function strips(s: DocumentSettings, pages: number, between: string): HTMLElement {
  const p = sheetOf(s)
  const layer = box({ inset: '0', pointerEvents: 'none' })
  layer.dataset.strips = ''
  for (let i = 0; i < pages; i++) {
    const top = i * p.stride
    const { header, footer } = pageLines(s, i)
    const line = (parts: [Slot, string][], y: number, h: number, edge: 'top' | 'bottom', name: 'header' | 'footer') => {
      const strip = box({ left: '0', top: px(y), width: px(p.width), height: px(h), background: '#fff' })
      strip.dataset.part = name
      for (const [slot, text] of parts) {
        const t = box({
          left: px(p.left), width: px(p.textWidth), whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis', color: '#5f5570',
          font: '400 9pt/1.4 Poppins, sans-serif', fontKerning: 'none', fontVariantLigatures: 'none', textAlign: slot, [edge === 'top' ? 'top' : 'bottom']: px(Math.max(4, Math.min(h / 2 - 8, 14 * MM))),
        })
        t.textContent = text
        strip.append(t)
      }
      layer.append(strip)
    }
    line(header, top, p.top, 'top', 'header')
    line(footer, top + p.height - p.bottom, p.bottom, 'bottom', 'footer')
    if (i < pages - 1) layer.append(box({ left: px(-40), top: px(top + p.height), width: px(p.width + 80), height: px(p.stride - p.height), background: between }))
  }
  return layer
}
