import { Extension, Node, generateHTML, generateJSON, type Extensions, type JSONContent } from '@tiptap/core'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TextAlign } from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontFamily, TextStyle } from '@tiptap/extension-text-style'
import { StarterKit } from '@tiptap/starter-kit'
import type { DocumentDoc, DocumentSettings } from '@/types'

export type Variant = 'title' | 'subtitle' | 'lead' | 'caption'
export type TableLook = 'grid' | 'lines' | 'none'
const VARIANTS: Variant[] = ['title', 'subtitle', 'lead', 'caption']

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/a-z]+\)|[a-z]+)$/i
const safeColor = (v: unknown): string | null => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : null)
const number = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null
}

/** Font sizes are kept in points, whatever unit they were pasted in. */
export function toPoints(size: string): number | null {
  const m = /^([\d.]+)\s*(pt|px|em|rem|%)?$/i.exec(size.trim())
  if (!m) return null
  const n = parseFloat(m[1]), unit = (m[2] ?? 'px').toLowerCase()
  const pt = unit === 'pt' ? n : unit === 'px' ? n * 0.75 : unit === '%' ? n * 0.11 : n * 11
  return pt > 0 ? Math.min(300, Math.max(4, Math.round(pt * 2) / 2)) : null
}

const TextSize = Extension.create({
  name: 'textSize',
  addGlobalAttributes: () => [{
    types: ['textStyle'],
    attributes: {
      fontSize: {
        default: null,
        parseHTML: (el) => toPoints(el.style.fontSize || ''),
        renderHTML: (a) => { const n = number(a.fontSize, 4, 300); return n ? { style: `font-size: ${n}pt` } : {} },
      },
    },
  }],
})

const BlockSpacing = Extension.create({
  name: 'blockSpacing',
  addGlobalAttributes: () => [{
    types: ['paragraph', 'heading'],
    attributes: {
      lineHeight: {
        default: null,
        parseHTML: (el) => (/^[\d.]+$/.test(el.style.lineHeight) ? number(el.style.lineHeight, 0.8, 4) : null),
        renderHTML: (a) => { const n = number(a.lineHeight, 0.8, 4); return n ? { style: `line-height: ${n}` } : {} },
      },
      spaceAfter: {
        default: null,
        parseHTML: (el) => (el.dataset.after ? number(el.dataset.after, 0, 200) : null),
        renderHTML: (a) => { const n = number(a.spaceAfter, 0, 200); return n === null ? {} : { 'data-after': n, style: `padding-bottom: ${n}pt` } },
      },
      indent: {
        default: 0,
        parseHTML: (el) => number(el.dataset.indent, 0, 8) ?? 0,
        renderHTML: (a) => { const n = number(a.indent, 0, 8); return n ? { 'data-indent': n, style: `margin-left: ${n * 18}pt` } : {} },
      },
    },
  }],
})

const Doc = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block|pagebreak)+',
  addAttributes: () => ({ settings: { default: null, rendered: false } }),
})

const Text = Node.create({
  name: 'paragraph',
  priority: 1000,
  group: 'block',
  content: 'inline*',
  addAttributes: () => ({
    variant: {
      default: null,
      parseHTML: (el) => (VARIANTS.includes(el.dataset.variant as Variant) ? el.dataset.variant : null),
      renderHTML: (a) => (VARIANTS.includes(a.variant as Variant) ? { 'data-variant': a.variant } : {}),
    },
  }),
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: ({ HTMLAttributes }) => ['p', HTMLAttributes, 0],
})

const look = {
  default: 'grid',
  parseHTML: (el: HTMLElement) => (el.dataset.look === 'lines' || el.dataset.look === 'none' ? el.dataset.look : 'grid'),
  renderHTML: (a: Record<string, unknown>) => ({ 'data-look': a.look === 'lines' || a.look === 'none' ? a.look : 'grid' }),
}
const fill = {
  default: null,
  parseHTML: (el: HTMLElement) => safeColor(el.style.backgroundColor),
  renderHTML: (a: Record<string, unknown>) => { const c = safeColor(a.fill); return c ? { 'data-fill': '', style: `background-color: ${c}` } : {} },
}

export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'pagebreak',
  atom: true,
  selectable: true,
  parseHTML: () => [
    { tag: 'div[data-page-break]' },
    { tag: 'div', getAttrs: (el) => (/always|page/.test(el.style.breakAfter + el.style.pageBreakAfter + el.style.breakBefore + el.style.pageBreakBefore) && !el.textContent?.trim() ? {} : false) },
  ],
  renderHTML: () => ['div', { 'data-page-break': '', class: 'doc-break' }],
})

/** Pictures always come from the library, so a document never loads anything from the web. */
export const Picture = Node.create({
  name: 'picture',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    assetId: { default: null },
    width: { default: 100 },
    ratio: { default: 1.5 },
    align: { default: 'center' },
    alt: { default: '' },
    /** A chart that follows a spreadsheet. */
    link: { default: null },
  }),
  parseHTML: () => [{ tag: 'figure', getAttrs: (el) => pictureAttrs(el.querySelector('img'), el) }, { tag: 'img[data-asset]', getAttrs: (el) => pictureAttrs(el as HTMLImageElement) }],
  renderHTML({ node }) {
    const a = cleanPicture(node.attrs)
    return ['figure', { 'data-align': a.align }, ['img', { 'data-asset': a.assetId, 'data-width': a.width, 'data-ratio': a.ratio, ...(a.link ? { 'data-link': JSON.stringify(a.link) } : {}), alt: a.alt, style: pictureStyle(a) }]]
  },
})
export interface PictureAttrs { assetId: string; width: number; ratio: number; align: 'left' | 'center' | 'right'; alt: string; link?: PictureLink | null }
/** `mark` tells whether the chart reads differently from when it was drawn. */
export interface PictureLink { id: string; sheet: string; chart: string; mark: string }
const cleanLink = (v: unknown): PictureLink | null => {
  let o = v as Partial<PictureLink> | null
  if (typeof v === 'string') try { o = JSON.parse(v) as Partial<PictureLink> } catch { return null }
  const word = (x: unknown) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)
  return o && word(o.id) && word(o.sheet) && word(o.chart) ? { id: o.id!, sheet: o.sheet!, chart: o.chart!, mark: word(o.mark) ? o.mark! : '' } : null
}
function pictureAttrs(img: HTMLImageElement | null, figure?: HTMLElement): PictureAttrs | false {
  if (!img?.dataset.asset) return false
  return cleanPicture({ assetId: img.dataset.asset, width: img.dataset.width, ratio: img.dataset.ratio, align: figure?.dataset.align, alt: img.alt, link: img.dataset.link })
}
export const cleanPicture = (a: Record<string, unknown>): PictureAttrs => ({
  assetId: String(a.assetId ?? '').replace(/[^\w-]/g, ''),
  width: number(a.width, 5, 100) ?? 100,
  ratio: number(a.ratio, 0.05, 40) ?? 1.5,
  align: a.align === 'left' || a.align === 'right' ? a.align : 'center',
  alt: String(a.alt ?? ''),
  link: cleanLink(a.link),
})
/** As wide as asked for, but never taller than the page. */
export const pictureStyle = (a: Pick<PictureAttrs, 'width' | 'ratio'>): string =>
  `width:min(${a.width}%, calc((var(--doc-text, 900px) - 18px) * ${a.ratio}));aspect-ratio:${a.ratio}`

const SAFE_LINK = /^(https?:|mailto:|tel:|#)/i
export const safeLink = (href: string): string | null => {
  const t = href.trim()
  if (SAFE_LINK.test(t)) return t
  if (/^[a-z][a-z\d+.-]*:/i.test(t) || !t) return null
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? `mailto:${t}` : /^[\w-]+(\.[\w-]+)+/.test(t) ? `https://${t}` : null
}

/** The document model. The editor adds its own views on top, and everything that is read from a file passes through it. */
export const extensions = (): Extensions => [
  Doc, Text,
  StarterKit.configure({
    document: false, paragraph: false, codeBlock: false,
    heading: { levels: [1, 2, 3, 4] },
    link: { openOnClick: false, autolink: true, defaultProtocol: 'https', isAllowedUri: (url) => safeLink(url) !== null, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
    dropcursor: { color: '#7100d6', width: 2 },
    undoRedo: { depth: 200, newGroupDelay: 600 },
  }),
  TextStyle, Color, BackgroundColor, FontFamily, TextSize, BlockSpacing,
  TextAlign.configure({ types: ['paragraph', 'heading'], alignments: ['left', 'center', 'right', 'justify'] }),
  Table.extend({ addAttributes() { return { ...this.parent?.(), look } } }).configure({ resizable: true, cellMinWidth: 36, handleWidth: 6 }),
  TableRow,
  TableCell.extend({ addAttributes() { return { ...this.parent?.(), fill } } }),
  TableHeader.extend({ addAttributes() { return { ...this.parent?.(), fill } } }),
  PageBreak, Picture,
]

let shared: Extensions | undefined
const model = (): Extensions => (shared ??= extensions())

export type Json = JSONContent
export const htmlToJson = (html: string): Json => generateJSON(html, model()) as Json

/** Content as JSON, whichever form it was stored in. */
export const contentJson = (d: DocumentDoc): Json => (typeof d.content === 'string' ? htmlToJson(d.content) : (d.content as Json))

/** Safe HTML for display: attributes and links that the model does not know are gone. */
export function contentHtml(d: DocumentDoc): string {
  const html = generateHTML(contentJson(d), model())
  // An empty line has no height on its own outside the editor.
  return html.replace(/<(p|h[1-4])((?:\s[^>]*)?)><\/\1>/g, '<$1$2><br></$1>')
}

/** The stored form: the page setup lives next to the content, not inside it. */
export function toDocument(json: Json, fallback: DocumentSettings): DocumentDoc {
  const { attrs, ...content } = json
  return { content: content as Record<string, unknown>, settings: (attrs?.settings as DocumentSettings | null) ?? fallback }
}

