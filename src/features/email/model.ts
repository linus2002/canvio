import type { EmailBlock, EmailBlockType, EmailBox, EmailButton, EmailDoc, EmailField, EmailLook, EmailPic, EmailStyle, SocialKind } from '@/types'
import { uid } from '@/utils'
import { normalizeHex } from '@/utils/color'
import { BASIC, cleanHref, fieldKey, isSystem } from './merge'
import { cleanRich, rich } from './rich'

export const STYLE: EmailStyle = {
  width: 600, page: '#f4f1f8', body: '#ffffff', text: '#3b3347', heading: '#1b1226', link: '#7100d6', fontFamily: 'Arial', headingFont: 'Arial', size: 16, line: 1.55, headingWeight: 700,
  button: '#7100d6', buttonText: '#ffffff', buttonRadius: 8, radius: 0,
}
export const box = (top = 12, side = 32, bottom = top, more: Partial<EmailBox> = {}): EmailBox => ({ top, right: side, bottom, left: side, ...more })
const button = (label: string, href = '', more: Partial<EmailButton> = {}): EmailButton => ({ label, href, ...more })
export const SOCIALS: Record<SocialKind, { name: string; hint: string }> = {
  facebook: { name: 'Facebook', hint: 'https://facebook.com/yourpage' }, instagram: { name: 'Instagram', hint: 'https://instagram.com/yourname' }, x: { name: 'X', hint: 'https://x.com/yourname' }, linkedin: { name: 'LinkedIn', hint: 'https://linkedin.com/company/yours' },
  youtube: { name: 'YouTube', hint: 'https://youtube.com/@yourname' }, tiktok: { name: 'TikTok', hint: 'https://tiktok.com/@yourname' }, pinterest: { name: 'Pinterest', hint: 'https://pinterest.com/yourname' }, whatsapp: { name: 'WhatsApp', hint: 'https://wa.me/…' },
  website: { name: 'Website', hint: 'https://yourwebsite.com' }, email: { name: 'Email', hint: 'you@yourcompany.com' },
}

type Make<T extends EmailBlockType> = Omit<Extract<EmailBlock, { type: T }>, 'id' | 'type' | 'box'> & { box?: EmailBox }
/** A block with its own id. */
export const block = <T extends EmailBlockType>(type: T, rest: Make<T>): EmailBlock => ({ id: uid(), type, box: box(), ...rest }) as unknown as EmailBlock
export const heading = (text: string, level: 1 | 2 | 3 = 2, look: EmailLook = {}, b = box(16, 32, 4)) => block('heading', { text: rich(text), level, look, box: b })
export const words = (text: string, look: EmailLook = {}, b = box(8)) => block('text', { text: rich(text), look, box: b })
export const cta = (label: string, href = '', more: Partial<EmailButton> = {}, align: 'left' | 'center' | 'right' = 'left', b = box(12)) => block('button', { button: button(label, href, more), look: { align }, box: b })
export const section = (name: string, cols: EmailBlock[][], more: Partial<Make<'columns'>> = {}) => block('columns', { name, cols, widths: cols.map(() => Math.round(10000 / cols.length) / 100), gap: 24, stack: true, valign: 'top', box: box(16, 32), ...more })
const inner = (b = 6) => box(b, 0)

export interface Piece { id: string; name: string; group: 'Text' | 'Pictures' | 'Links' | 'Layout' | 'Ready-made'; hint: string; make: () => EmailBlock }
/** Everything that can be added. Ready-made parts are ordinary blocks inside a section. */
export const PIECES: Piece[] = [
  { id: 'heading', name: 'Heading', group: 'Text', hint: 'A title', make: () => heading('Write a clear heading') },
  { id: 'paragraph', name: 'Paragraph', group: 'Text', hint: 'Plain text', make: () => words('Write a few sentences about one idea. Short paragraphs are easier to read on a phone.') },
  { id: 'rich', name: 'Rich text', group: 'Text', hint: 'Headings, lists and quotes', make: () => words('## What is inside\n\nStart with why it matters to the reader.\n\n- The first point\n- The second point\n- The third point') },
  { id: 'image', name: 'Image', group: 'Pictures', hint: 'A photo or graphic', make: () => block('image', { pic: null, width: 100, align: 'center', href: '', box: box(12) }) },
  { id: 'logo', name: 'Logo', group: 'Pictures', hint: 'Your logo, small', make: () => block('logo', { pic: null, width: 26, align: 'left', href: '', box: box(20) }) },
  { id: 'video', name: 'Video', group: 'Pictures', hint: 'A picture that opens a video', make: () => block('video', { pic: null, href: '', play: '#7100d6', box: box(12) }) },
  { id: 'gallery', name: 'Image gallery', group: 'Pictures', hint: 'Two to four in a row', make: () => block('gallery', { pics: [], columns: 3, gap: 10, box: box(12) }) },
  { id: 'product', name: 'Product card', group: 'Pictures', hint: 'Picture, price and button', make: () => block('product', { pic: null, name: 'Product name', text: 'One sentence on why people like it.', price: '$24', was: '', button: button('Shop now'), layout: 'top', look: {}, box: box(12) }) },
  { id: 'button', name: 'Button', group: 'Links', hint: 'One clear action', make: () => cta('Read more') },
  { id: 'nav', name: 'Navigation links', group: 'Links', hint: 'A row of links', make: () => block('nav', { links: [{ label: 'Shop', href: '' }, { label: 'Journal', href: '' }, { label: 'Contact', href: '' }], gap: 22, look: { align: 'center', size: 14 }, box: box(12) }) },
  { id: 'social', name: 'Social links', group: 'Links', hint: 'Icons for your pages', make: () => block('social', { links: [{ kind: 'facebook', href: '' }, { kind: 'instagram', href: '' }, { kind: 'linkedin', href: '' }], size: 32, gap: 10, align: 'center', shape: 'circle', box: box(14) }) },
  { id: 'columns2', name: 'Two columns', group: 'Layout', hint: 'Side by side, stacked on phones', make: () => section('Two columns', [[words('The left column.', {}, inner())], [words('The right column.', {}, inner())]]) },
  { id: 'columns3', name: 'Three columns', group: 'Layout', hint: 'Three equal parts', make: () => section('Three columns', [1, 2, 3].map((n) => [words(`Column ${n}.`, {}, inner())]), { gap: 18 }) },
  { id: 'divider', name: 'Divider', group: 'Layout', hint: 'A thin line', make: () => block('divider', { color: '#e3dcec', thick: 1, width: 100, style: 'solid', box: box(14) }) },
  { id: 'spacer', name: 'Spacer', group: 'Layout', hint: 'Empty room', make: () => block('spacer', { height: 24, box: box(0, 0) }) },
  { id: 'header', name: 'Header', group: 'Ready-made', hint: 'Logo and links', make: () => section('Header', [[block('logo', { pic: null, width: 70, align: 'left', href: '', box: inner(0) })], [block('nav', { links: [{ label: 'Shop', href: '' }, { label: 'About', href: '' }, { label: 'Contact', href: '' }], gap: 18, look: { align: 'right', size: 14 }, box: inner(0) })]], { widths: [40, 60], stack: false, valign: 'middle', box: box(20) }) },
  { id: 'cta', name: 'Call to action', group: 'Ready-made', hint: 'Heading, line and button', make: () => section('Call to action', [[heading('Ready when you are', 2, { align: 'center' }, inner(4)), words('Say in one line what happens next.', { align: 'center' }, inner(4)), cta('Get started', '', {}, 'center', inner(10))]], { box: box(32, 32, 32, { bg: '#f3eaff' }) }) },
  { id: 'contact', name: 'Contact information', group: 'Ready-made', hint: 'Address, phone and email', make: () => contact() },
  { id: 'unsubscribe', name: 'Unsubscribe', group: 'Ready-made', hint: 'The link marketing mail needs', make: () => unsubscribe() },
  { id: 'footer', name: 'Footer', group: 'Ready-made', hint: 'Social links, contact and unsubscribe', make: () => footer() },
]
export const contact = (b = box(10), align: 'left' | 'center' = 'center', color = '#6b6178') => block('contact', { company: 'Your company', address: '', phone: '', email: '', site: '', look: { size: 13, align, color }, box: b })
export const unsubscribe = (b = box(10), align: 'left' | 'center' = 'center', color = '#6b6178') => block('unsubscribe', { note: 'You get this email because you signed up for our news.', label: 'Unsubscribe', href: '{{unsubscribe_link}}', prefs: 'Change what you get', online: '', look: { size: 13, align, color }, box: b })
export const footer = (bg = '#f4f1f8', color = '#6b6178') => section('Footer', [[block('social', { links: [{ kind: 'facebook', href: '' }, { kind: 'instagram', href: '' }, { kind: 'website', href: '' }], size: 30, gap: 10, align: 'center', shape: 'circle', box: inner(8) }), contact(inner(6), 'center', color), unsubscribe(inner(6), 'center', color)]], { box: box(24, 32, 28, { bg }) })
export const piece = (id: string): Piece | undefined => PIECES.find((p) => p.id === id)

export const emptyEmail = (more: Partial<EmailDoc> = {}): EmailDoc => ({ subject: '', preview: '', marketing: false, lang: 'en', style: { ...STYLE }, fields: BASIC.map((f) => ({ ...f })), blocks: [], ...more })

/* Finding and changing blocks. Parts that did not change stay the same objects, so only those that did are drawn again. */

export const isSection = (b: EmailBlock): b is Extract<EmailBlock, { type: 'columns' }> => b.type === 'columns'
export function* each(blocks: EmailBlock[]): Generator<EmailBlock> { for (const b of blocks) { yield b; if (isSection(b)) for (const c of b.cols) yield* each(c) } }
export const find = (blocks: EmailBlock[], id: string | null): EmailBlock | undefined => { if (id) for (const b of each(blocks)) if (b.id === id) return b; return undefined }
/** Where something is: in the email itself, or in a column of a section. */
export interface Spot { parent: string | null; col: number; index: number }
export function spotOf(blocks: EmailBlock[], id: string): Spot | null {
  const i = blocks.findIndex((b) => b.id === id)
  if (i >= 0) return { parent: null, col: 0, index: i }
  for (const b of blocks) if (isSection(b)) for (let c = 0; c < b.cols.length; c++) { const k = b.cols[c].findIndex((x) => x.id === id); if (k >= 0) return { parent: b.id, col: c, index: k } }
  return null
}
export const listAt = (blocks: EmailBlock[], s: Pick<Spot, 'parent' | 'col'>): EmailBlock[] => { if (!s.parent) return blocks; const p = find(blocks, s.parent); return p && isSection(p) ? p.cols[s.col] ?? [] : [] }
export function change(blocks: EmailBlock[], id: string, fn: (b: EmailBlock) => EmailBlock | null): EmailBlock[] {
  let hit = false
  const out = blocks.flatMap((b) => {
    if (b.id === id) { hit = true; return fn(b) ?? [] }
    if (!isSection(b)) return b
    const cols = b.cols.map((c) => change(c, id, fn))
    if (cols.every((c, i) => c === b.cols[i])) return b
    hit = true
    return { ...b, cols }
  })
  return hit ? out : blocks
}
/** Sections do not go inside sections: email programs cannot be trusted with that. */
export const mayGo = (b: EmailBlock, s: Pick<Spot, 'parent'>): boolean => !(s.parent && isSection(b))
export function insert(blocks: EmailBlock[], list: EmailBlock[], s: Spot): EmailBlock[] {
  const put = (a: EmailBlock[]) => [...a.slice(0, s.index), ...list, ...a.slice(s.index)]
  return s.parent ? change(blocks, s.parent, (b) => (isSection(b) ? { ...b, cols: b.cols.map((c, i) => (i === s.col ? put(c) : c)) } : b)) : put(blocks)
}
export function move(blocks: EmailBlock[], id: string, to: Spot): EmailBlock[] {
  const from = spotOf(blocks, id), b = find(blocks, id)
  if (!from || !b || !mayGo(b, to) || to.parent === id) return blocks
  const same = from.parent === to.parent && from.col === to.col, index = same && from.index < to.index ? to.index - 1 : to.index
  if (same && index === from.index) return blocks
  return insert(change(blocks, id, () => null), [b], { ...to, index })
}
export const fresh = (b: EmailBlock): EmailBlock => ({ ...b, id: uid(), ...(isSection(b) ? { cols: b.cols.map((c) => c.map(fresh)) } : {}) }) as EmailBlock

const NAMES: Record<EmailBlockType, string> = { heading: 'Heading', text: 'Text', image: 'Image', logo: 'Logo', button: 'Button', divider: 'Divider', spacer: 'Spacer', social: 'Social links', video: 'Video', product: 'Product card', gallery: 'Image gallery', nav: 'Navigation links', contact: 'Contact information', unsubscribe: 'Unsubscribe', columns: 'Section' }
export const nameOf = (b: EmailBlock): string => (isSection(b) ? b.name || 'Section' : NAMES[b.type])

/* Whatever comes from a file, another person or an older version is read part by part. */

type Any = Record<string, unknown>
const obj = (v: unknown): Any => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Any) : {})
const str = (v: unknown, max = 300): string => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown, min: number, max: number, or: number): number => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or }
const opt = (v: unknown, min: number, max: number): number | undefined => (v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined : num(v, min, max, min))
const col = (v: unknown, or: string): string => (typeof v === 'string' && normalizeHex(v)) || or
const ocol = (v: unknown): string | undefined => (typeof v === 'string' && normalizeHex(v)) || undefined
const one = <T extends string | number>(v: unknown, list: readonly T[], or: T): T => (list.includes(v as T) ? (v as T) : or)
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
const bare = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
const ALIGN = ['left', 'center', 'right'] as const, LINE = ['solid', 'dashed', 'dotted'] as const
const font = (v: unknown): string | undefined => { const f = str(v, 60).replace(/["']/g, ''); return /^[\w][\w .-]*$/.test(f) ? f : undefined }
const cleanLook = (v: unknown): EmailLook => { const l = obj(v); return bare({ fontFamily: font(l.fontFamily), size: opt(l.size, 8, 96), weight: opt(l.weight, 100, 900), color: ocol(l.color), line: opt(l.line, 0.8, 3), spacing: opt(l.spacing, -3, 20), align: ALIGN.find((a) => a === l.align) }) }
const cleanBox = (v: unknown): EmailBox => {
  const b = obj(v), e = b.border ? obj(b.border) : null, o = b.outer ? obj(b.outer) : null
  return bare({ bg: ocol(b.bg), top: num(b.top, 0, 160, 12), right: num(b.right, 0, 160, 32), bottom: num(b.bottom, 0, 160, 12), left: num(b.left, 0, 160, 32), radius: opt(b.radius, 0, 60), border: e && num(e.width, 0, 20, 0) > 0 ? { width: num(e.width, 0, 20, 1), color: col(e.color, '#e3dcec'), style: one(e.style, LINE, 'solid') } : undefined, outer: o ? { top: num(o.top, 0, 160, 0), side: num(o.side, 0, 120, 0), bottom: num(o.bottom, 0, 160, 0) } : undefined })
}
const cleanPic = (v: unknown): EmailPic | null => { const p = obj(v), id = str(p.assetId, 120); return /^[\w:-]+$/.test(id) ? bare({ assetId: id, alt: str(p.alt, 400), w: num(p.w, 1, 20_000, 600), h: num(p.h, 1, 20_000, 400), decor: p.decor === true ? true : undefined }) : null }
const cleanButton = (v: unknown): EmailButton => { const b = obj(v), e = b.border ? obj(b.border) : null; return bare({ label: str(b.label, 80), href: cleanHref(b.href), bg: ocol(b.bg), color: ocol(b.color), radius: opt(b.radius, 0, 60), size: opt(b.size, 10, 40), padX: opt(b.padX, 0, 80), padY: opt(b.padY, 0, 40), full: b.full === true ? true : undefined, border: e && num(e.width, 0, 8, 0) > 0 ? { width: num(e.width, 1, 8, 1), color: col(e.color, '#7100d6') } : undefined }) }
const cleanLinks = (v: unknown) => list(v, 12).map((l) => ({ label: str(obj(l).label, 80), href: cleanHref(obj(l).href) }))

export function cleanBlock(v: unknown, top = true): EmailBlock | null {
  const o = obj(v), id = /^[\w-]{1,60}$/.test(str(o.id, 60)) ? str(o.id, 60) : uid()
  const base = { id, box: cleanBox(o.box), ...(o.hide === 'phone' || o.hide === 'computer' ? { hide: o.hide as 'phone' | 'computer' } : {}) }, look = cleanLook(o.look)
  switch (o.type) {
    case 'heading': return { ...base, type: 'heading', level: one(o.level, [1, 2, 3] as const, 2), text: cleanRich(o.text), look }
    case 'text': return { ...base, type: 'text', text: cleanRich(o.text), look }
    case 'image': case 'logo': return bare({ ...base, type: o.type, pic: cleanPic(o.pic), width: num(o.width, 5, 100, 100), align: one(o.align, ALIGN, 'center'), href: cleanHref(o.href), radius: opt(o.radius, 0, 300) })
    case 'button': return { ...base, type: 'button', button: cleanButton(o.button), look }
    case 'divider': return { ...base, type: 'divider', color: col(o.color, '#e3dcec'), thick: num(o.thick, 1, 20, 1), width: num(o.width, 5, 100, 100), style: one(o.style, LINE, 'solid') }
    case 'spacer': return { ...base, type: 'spacer', height: num(o.height, 1, 300, 24) }
    case 'social': return bare({ ...base, type: 'social', links: list(o.links, 12).filter((l) => str(obj(l).kind) in SOCIALS).map((l) => ({ kind: obj(l).kind as SocialKind, href: cleanHref(obj(l).href) })), size: num(o.size, 16, 64, 32), gap: num(o.gap, 0, 40, 10), align: one(o.align, ALIGN, 'center'), shape: one(o.shape, ['circle', 'square', 'plain'] as const, 'circle'), color: ocol(o.color) })
    case 'video': return bare({ ...base, type: 'video', pic: cleanPic(o.pic), href: cleanHref(o.href), play: col(o.play, '#7100d6'), radius: opt(o.radius, 0, 60) })
    case 'product': return { ...base, type: 'product', pic: cleanPic(o.pic), name: str(o.name, 160), text: str(o.text, 1000), price: str(o.price, 40), was: str(o.was, 40), button: cleanButton(o.button), layout: one(o.layout, ['top', 'side'] as const, 'top'), look }
    case 'gallery': return bare({ ...base, type: 'gallery', pics: list(o.pics, 24).flatMap((p) => { const c = cleanPic(p), href = cleanHref(obj(p).href); return c ? [{ ...c, ...(href ? { href } : {}) }] : [] }), columns: one(o.columns, [2, 3, 4] as const, 3), gap: num(o.gap, 0, 40, 10), radius: opt(o.radius, 0, 60) })
    case 'nav': return { ...base, type: 'nav', links: cleanLinks(o.links), gap: num(o.gap, 0, 60, 22), look }
    case 'contact': return { ...base, type: 'contact', company: str(o.company), address: str(o.address, 500), phone: str(o.phone, 60), email: str(o.email, 200), site: str(o.site), look }
    case 'unsubscribe': return { ...base, type: 'unsubscribe', note: str(o.note, 800), label: str(o.label, 80), href: cleanHref(o.href), prefs: str(o.prefs, 80), online: str(o.online, 80), look }
    case 'columns': {
      if (!top) return null
      const cols = list(o.cols, 3).map((c) => list(c, 60).map((x) => cleanBlock(x, false)).filter((x): x is EmailBlock => !!x))
      if (!cols.length) return null
      const given = cols.map((_, i) => num(list(o.widths, 3)[i], 10, 100, 100 / cols.length)), sum = given.reduce((a, b) => a + b, 0)
      return { ...base, type: 'columns', name: str(o.name, 60), cols, widths: given.map((w) => Math.round((w / sum) * 10000) / 100), gap: num(o.gap, 0, 80, 24), stack: o.stack !== false, valign: one(o.valign, ['top', 'middle', 'bottom'] as const, 'top') }
    }
    default: return null
  }
}
export function cleanEmail(v: unknown): EmailDoc {
  const o = obj(v), s = obj(o.style), ids = new Set<string>()
  const blocks = list(o.blocks, 300).map((b) => cleanBlock(b)).filter((b): b is EmailBlock => !!b)
  // Two blocks with one id would change together.
  for (const b of each(blocks)) { if (ids.has(b.id)) b.id = uid(); ids.add(b.id) }
  const own = list(o.fields, 60).flatMap((f): EmailField[] => { const x = obj(f), key = fieldKey(str(x.key, 60)); return key && !isSystem(key) ? [{ key, label: str(x.label, 60) || key, fallback: str(x.fallback, 80).replace(/[{}|]/g, ''), sample: str(x.sample, 200), ...(BASIC.some((b) => b.key === key) ? {} : { custom: true }) }] : [] })
  const fields = [...BASIC.map((b) => own.find((f) => f.key === b.key) ?? { ...b }), ...own.filter((f, i) => f.custom && own.findIndex((x) => x.key === f.key) === i)]
  const p = o.people ? obj(o.people) : null, web = str(o.pictures, 500).trim()
  return bare({
    subject: str(o.subject, 300), preview: str(o.preview, 300), marketing: o.marketing === true, lang: /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(str(o.lang, 12)) ? str(o.lang, 12) : 'en',
    style: {
      width: num(s.width, 320, 800, 600), page: col(s.page, STYLE.page), body: col(s.body, STYLE.body), text: col(s.text, STYLE.text), heading: col(s.heading, STYLE.heading), link: col(s.link, STYLE.link), fontFamily: font(s.fontFamily) ?? STYLE.fontFamily, headingFont: font(s.headingFont) ?? STYLE.headingFont,
      size: num(s.size, 10, 28, 16), line: num(s.line, 1, 2.4, 1.55), headingWeight: num(s.headingWeight, 300, 900, 700), button: col(s.button, STYLE.button), buttonText: col(s.buttonText, STYLE.buttonText), buttonRadius: num(s.buttonRadius, 0, 60, 8), radius: num(s.radius, 0, 40, 0),
    },
    blocks, fields, pictures: /^https:\/\/\S+$/i.test(web) ? web : undefined,
    people: p && /^[\w-]{1,80}$/.test(str(p.id, 80)) ? { id: str(p.id, 80), sheet: str(p.sheet, 80), match: Object.fromEntries(Object.entries(obj(p.match)).slice(0, 80).map(([k, x]) => [fieldKey(k), str(x, 200)])) } : undefined,
  })
}
