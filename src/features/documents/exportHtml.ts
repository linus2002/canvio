import { embeddedFontCss } from '@/services/fonts'
import type { DocumentDoc, DocumentSettings } from '@/types'
import { paperSize, safeMargins, sheetOf, type Slot } from './geometry'
import { pictureUrl } from './pictures'
import { firstFamily, withRendered } from './render'
import { contentHtml } from './schema'
import { DOC_CSS } from './styles'

const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Inside a CSS string, with every special character written as a code so the text cannot end it. */
const cssText = (t: string) => `"${t.replace(/[^\p{L}\p{N} .,·-]/gu, (c) => `\\${c.codePointAt(0)!.toString(16)} `)}"`

/** Page boxes for printing: the same paper, margins, header and footer. */
export function pageCss(s: DocumentSettings): string {
  const { w, h } = paperSize(s), m = safeMargins(s)
  const font = 'font:9pt Poppins,sans-serif;color:#5f5570'
  const boxes: string[] = [], names: string[] = []
  const put = (edge: 'top' | 'bottom', slot: Slot, content: string) => { names.push(`@${edge}-${slot}`); boxes.push(`@${edge}-${slot}{content:${content};${font}}`) }
  if (s.header) put('top', s.headerAlign, cssText(s.header))
  if (s.footer && s.numbers === s.footerAlign) put('bottom', s.footerAlign, `${cssText(`${s.footer}  ·  `)} counter(page)`)
  else { if (s.footer) put('bottom', s.footerAlign, cssText(s.footer)); if (s.numbers !== 'none') put('bottom', s.numbers, 'counter(page)') }
  return `@page{size:${w}mm ${h}mm;margin:${m.top.toFixed(1)}mm ${m.right.toFixed(1)}mm ${m.bottom.toFixed(1)}mm ${m.left.toFixed(1)}mm;${boxes.join('')}}`
    + (s.cleanFirst ? `@page :first{${names.map((n) => `${n}{content:none}`).join('')}}` : '')
    + (s.numbers !== 'none' && s.numberStart !== 1 ? `html{counter-reset:page ${s.numberStart - 1}}` : '')
}

export async function documentHtml(doc: DocumentDoc, title: string, options: { signal: AbortSignal; onProgress: (f: number, label: string) => void }): Promise<Blob> {
  const { signal, onProgress } = options
  onProgress(0.05, 'Reading the document')
  const s = doc.settings, sheet = sheetOf(s)
  // The laid out copy tells which fonts are used and how large each picture is shown.
  const seen = await withRendered(doc, async ({ root }) => {
    const uses = new Map<string, { family: string; weight: string; style: string; text: string }>()
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const c = getComputedStyle(n.parentElement!)
      const u = { family: firstFamily(c.fontFamily), weight: c.fontWeight, style: c.fontStyle }
      const key = JSON.stringify(u)
      uses.set(key, { ...u, text: (uses.get(key)?.text ?? '') + n.textContent })
    }
    uses.set('edge', { family: 'Poppins', weight: '400', style: 'normal', text: `${s.header}${s.footer}` })
    return { uses: [...uses.values()].map((u) => ({ ...u, text: [...new Set(u.text)].join('') })), sizes: [...root.querySelectorAll('img')].map((i) => [i.offsetWidth, i.offsetHeight]) }
  }, signal)
  signal.throwIfAborted()
  onProgress(0.4, 'Adding fonts')
  const fonts = [...new Set((await embeddedFontCss(seen.uses)).split('\n'))].join('\n')
  const body = new DOMParser().parseFromString(contentHtml(doc), 'text/html').body
  const pictures = [...body.querySelectorAll('img')]
  for (let i = 0; i < pictures.length; i++) {
    signal.throwIfAborted()
    onProgress(0.5 + (0.45 * i) / pictures.length, `Picture ${i + 1} of ${pictures.length}`)
    const img = pictures[i]
    const [w, h] = seen.sizes[i] ?? [600, 400]
    const url = await pictureUrl(img.dataset.asset!, w || 600, h || 400)
    if (url) { img.src = url; for (const k of ['asset', 'width', 'ratio']) delete img.dataset[k] } else img.closest('figure')?.remove()
  }
  const edge = (name: 'header' | 'footer', text: string, align: string) => (text ? `<${name} style="text-align:${align}">${escape(text)}</${name}>` : '')
  const css = `${fonts}
${DOC_CSS}
${pageCss(s)}
body{margin:0;background:#f8f5fc}
.paper{box-sizing:border-box;max-width:${Math.round(sheet.width)}px;margin:32px auto;padding:clamp(24px,6vw,${Math.round(Math.max(24, sheet.left))}px);background:#fff;box-shadow:0 1px 3px rgb(43 14 74/.16)}
.doc{--doc-text:${Math.round(sheet.textHeight)}px}
.paper>header,.paper>footer{font:9pt/1.4 Poppins,sans-serif;color:#5f5570;padding-bottom:20px}.paper>footer{padding:20px 0 0}
.doc h1,.doc h2,.doc h3,.doc h4{break-after:avoid}.doc figure,.doc tr{break-inside:avoid}.doc p{orphans:2;widows:2}
.doc-break{break-after:page}
@media screen{.doc .doc-break{border-top:1px dashed #d0c6de;margin:28px 0}}
@media print{body{background:none}.paper{max-width:none;margin:0;padding:0;box-shadow:none}.paper>header,.paper>footer{display:none}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`
  const html = `<!doctype html>
<html lang="${escape(navigator.language || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="CANVIO">
<title>${escape(title)}</title>
<style>${css.replace(/<\/style/gi, '')}</style>
</head>
<body>
<div class="paper">${edge('header', s.header, s.headerAlign)}<main class="doc">${body.innerHTML}</main>${edge('footer', s.footer, s.footerAlign)}</div>
</body>
</html>
`
  onProgress(1, 'Writing the file')
  return new Blob([html], { type: 'text/html' })
}
