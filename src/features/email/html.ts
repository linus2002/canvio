import type { EmailBlock, EmailBox, EmailButton, EmailDoc, EmailLook, EmailPic, EmailStyle, RichNode, SocialKind } from '@/types'
import { readableOn } from '@/utils/color'
import { SOCIALS } from './model'
import { asWritten, fill, fillLink, type Tagger } from './merge'

/* Writes the email itself. Email programs differ a lot: classic Outlook draws with Word, and some drop the styles in the
   head. So the layout is tables, every look is written on its own element, and the styles in the head only improve on it.
   The editor, the previews and every download all use this one writer. */

/** A picture the email shows. The caller says where it can be found. */
export type PicUse = { kind: 'file'; assetId: string; width: number; w: number; h: number; play?: string } | { kind: 'icon'; icon: SocialKind; size: number; color: string; shape: 'circle' | 'square' | 'plain' }
export const picKey = (u: PicUse): string => (u.kind === 'file' ? `${u.assetId}${u.play ? `+${u.play}` : ''}` : `icon:${u.icon}:${u.shape}:${u.color}:${u.size}`)

export interface Options {
  /** Null leaves the picture out. */
  picture: (u: PicUse) => string | null
  tag?: Tagger
  /** Adds the marks the editor needs. Nothing of it is in a download. */
  edit?: { /** The text being typed in right now; its words are drawn by the text editor. */ typing?: string | null }
}

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
export const esc = (v: string): string => v.replace(/[&<>"]/g, (c) => ENTITY[c])
/** Fonts almost every computer and phone has, and what stands in for the others. */
export const SAFE: Record<string, string> = {
  Arial: "Arial, Helvetica, sans-serif", Helvetica: 'Helvetica, Arial, sans-serif', Verdana: 'Verdana, Geneva, sans-serif', Tahoma: 'Tahoma, Geneva, sans-serif', 'Trebuchet MS': "'Trebuchet MS', Tahoma, sans-serif",
  Georgia: "Georgia, 'Times New Roman', serif", 'Times New Roman': "'Times New Roman', Times, serif", 'Courier New': "'Courier New', Courier, monospace",
}
const SERIF = /serif(?! sans)|playfair|lora|slab|garamond|merriweather|baskerville|fatface/i, SANS = /sans/i
export const stack = (f: string): string => SAFE[f] ?? `'${f.replace(/[^\w .-]/g, '')}', ${SERIF.test(f) && !SANS.test(f) ? SAFE.Georgia : SAFE.Arial}`

const css = (o: Record<string, string | number | undefined | null | false>): string => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '').map(([k, v]) => `${k}:${v}`).join(';')
const attrs = (o: Record<string, string | number | undefined | null | false>): string => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => ` ${k}="${typeof v === 'string' ? v.replace(/"/g, '&quot;') : v}"`).join('')
const table = (inner: string, a: Record<string, string | number | undefined | false> = {}): string => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${attrs({ width: '100%', ...a })}>${inner}</table>`
const px = (n: number): string => (n ? `${Math.round(n * 100) / 100}px` : '0')

interface Ctx { doc: EmailDoc; s: EmailStyle; o: Options; tag: Tagger; /** Colour behind the block. */ bg: string }
export interface Type { font: string; size: number; weight: number; color: string; line: number; spacing: number; align: string }
const HEADS = { 1: 1.9, 2: 1.45, 3: 1.15 } as const
export const typeOf = (s: EmailStyle, l: EmailLook, level?: 1 | 2 | 3): Type => ({
  font: l.fontFamily ?? (level ? s.headingFont : s.fontFamily), size: l.size ?? (level ? Math.round(s.size * HEADS[level]) : s.size), weight: l.weight ?? (level ? s.headingWeight : 400), color: l.color ?? (level ? s.heading : s.text),
  line: l.line ?? (level ? 1.25 : s.line), spacing: l.spacing ?? 0, align: l.align ?? 'left',
})
const typeCss = (t: Type): Record<string, string | number | undefined> => ({ 'font-family': stack(t.font), 'font-size': px(t.size), 'font-weight': t.weight, 'line-height': t.line, color: t.color, 'letter-spacing': t.spacing ? px(t.spacing) : undefined, 'text-align': t.align, 'mso-line-height-rule': 'exactly' })
/** Room between paragraphs. */
export const gapOf = (t: Type): number => Math.round(t.size * 0.8)

const words = (c: Ctx, text: string): string => {
  const out = fill(c.doc, text, c.tag, 'text', esc)
  return c.o.edit ? out.replace(/\{\{[^{}]+\}\}/g, (m) => `<span class="mail-tag">${m}</span>`) : out
}
const link = (c: Ctx, href: string, inner: string, style: Record<string, string | number | undefined>, title?: string): string => {
  const to = href && fillLink(c.doc, href, c.tag)
  // In the editor a link must not open, and without an address it is only text.
  if (!to) return c.o.edit ? `<span style="${css(style)}"${attrs({ 'data-nolink': '' })}>${inner}</span>` : `<span style="${css(style)}">${inner}</span>`
  return `<a${attrs({ href: to.replace(/&(?!amp;)/g, '&amp;'), target: '_blank', style: css(style), title })}>${inner}</a>`
}

function richHtml(c: Ctx, n: RichNode, t: Type, last = true): string {
  const kids = (x: RichNode = n, tt = t) => (x.content ?? []).map((k, i, a) => richHtml(c, k, tt, i === a.length - 1)).join('')
  const gap = last ? '0' : px(gapOf(t))
  switch (n.type) {
    case 'text': {
      let out = words(c, n.text ?? '')
      const marks = n.marks ?? [], href = marks.find((m) => m.type === 'link')?.attrs?.href, look = marks.find((m) => m.type === 'textStyle')?.attrs ?? {}
      for (const m of marks) { if (m.type === 'bold') out = `<strong>${out}</strong>`; else if (m.type === 'italic') out = `<em>${out}</em>`; else if (m.type === 'underline') out = `<u>${out}</u>`; else if (m.type === 'strike') out = `<s>${out}</s>` }
      const style = css({ color: look.color as string, 'background-color': look.backgroundColor as string, 'font-size': look.fontSize ? px(Number(look.fontSize)) : undefined, 'font-family': look.fontFamily ? stack(String(look.fontFamily)) : undefined })
      if (typeof href === 'string') return link(c, href, style ? `<span style="${style}">${out}</span>` : out, { color: (look.color as string) ?? c.s.link, 'text-decoration': 'underline' })
      return style ? `<span style="${attrSafe(style)}">${out}</span>` : out
    }
    case 'hardBreak': return '<br>'
    // An empty line keeps its height.
    case 'paragraph': return `<p style="margin:0 0 ${gap};padding:0">${kids() || '&nbsp;'}</p>`
    case 'heading': { const k = Number(n.attrs?.level) === 3 ? 3 : 2, h = typeOf(c.s, {}, k); return `<h${k} style="${css({ margin: `0 0 ${last ? '0' : px(Math.round(gapOf(t) * 0.6))}`, padding: 0, 'font-family': stack(h.font), 'font-size': px(h.size), 'font-weight': h.weight, 'line-height': h.line, color: h.color })}">${kids()}</h${k}>` }
    case 'bulletList': case 'orderedList': { const tag = n.type === 'bulletList' ? 'ul' : 'ol'; return `<${tag} style="margin:0 0 ${gap};padding:0 0 0 ${px(Math.round(t.size * 1.5))};list-style-type:${tag === 'ul' ? 'disc' : 'decimal'};text-align:left">${kids()}</${tag}>` }
    case 'listItem': return `<li style="margin:0 0 ${last ? '0' : px(Math.round(t.size * 0.35))};padding:0">${kids()}</li>`
    case 'blockquote': return `<blockquote style="margin:0 0 ${gap};padding:2px 0 2px 16px;border-left:3px solid ${c.s.link}">${kids()}</blockquote>`
    default: return kids()
  }
}
const attrSafe = (v: string): string => v.replace(/"/g, '&quot;')

const ALIGNED: Record<string, string> = { left: '0 auto 0 0', center: '0 auto', right: '0 0 0 auto' }
/** Shown in the editor where a picture is still missing. */
const HOLE = (w: number, h: number) => `<div data-empty="" style="box-sizing:border-box;width:100%;max-width:${px(w)};height:${px(h)};margin:0 auto;border:1.5px dashed #b9a6d3;border-radius:8px;background:#faf7fd;color:#6b6178;font:13px/${px(h - 3)} Poppins,Arial,sans-serif;text-align:center;overflow:hidden">Add a picture</div>`

function picture(c: Ctx, pic: EmailPic | null, room: number, percent: number, align: string, href: string, radius = 0, play?: string, holeHeight = 150): string {
  const width = Math.max(1, Math.round((room * percent) / 100))
  if (!pic) return c.o.edit ? HOLE(width, Math.min(holeHeight, Math.max(44, width * 0.5))) : ''
  const use: PicUse = { kind: 'file', assetId: pic.assetId, width, w: pic.w, h: pic.h, ...(play ? { play } : {}) }, src = c.o.picture(use)
  if (!src) return ''
  const img = `<img${attrs({ class: percent === 100 && !play ? 'fill' : undefined, src, width, alt: pic.decor ? '' : fill(c.doc, pic.alt, c.tag, 'text', esc), style: css({ display: 'block', width: '100%', 'max-width': px(width), height: 'auto', border: 0, margin: ALIGNED[align], 'border-radius': radius ? px(radius) : undefined, 'font-family': stack(c.s.fontFamily), 'font-size': '14px', color: c.s.text }) })}>`
  return href ? link(c, href, img, { 'text-decoration': 'none', display: 'block' }) : img
}

function buttonHtml(c: Ctx, b: EmailButton, l: EmailLook): string {
  const bg = b.bg ?? c.s.button, color = b.color ?? (b.bg ? readableOn(b.bg) : c.s.buttonText), size = b.size ?? l.size ?? c.s.size, x = b.padX ?? 26, y = b.padY ?? 13, align = l.align ?? 'left', radius = b.radius ?? c.s.buttonRadius, edge = b.border ? `${b.border.width}px solid ${b.border.color}` : undefined
  const a = link(c, b.href, words(c, b.label || ' '), { display: b.full ? 'block' : 'inline-block', padding: `${px(y)} ${px(x)}`, 'font-family': stack(l.fontFamily ?? c.s.fontFamily), 'font-size': px(size), 'font-weight': l.weight ?? 600, 'line-height': 1.25, color, 'text-decoration': 'none', 'text-align': 'center', 'border-radius': px(radius), 'mso-padding-alt': '0' })
  // Outlook only sees the room around the words when it is on the cell.
  return table(`<tr><td${attrs({ align: 'center', bgcolor: bg, style: css({ 'background-color': bg, 'border-radius': px(radius), border: edge, 'mso-padding-alt': `${px(y)} ${px(x)}` }) })}>${a}</td></tr>`, { width: b.full ? '100%' : undefined, align, style: css({ 'border-collapse': 'separate', margin: b.full ? undefined : ALIGNED[align] }) })
}

const BRAND: Record<SocialKind, string> = { facebook: '#1877f2', instagram: '#d62976', x: '#111111', linkedin: '#0a66c2', youtube: '#e60000', tiktok: '#111111', pinterest: '#bd081c', whatsapp: '#128c4b', website: '#5b4b75', email: '#5b4b75' }

function content(c: Ctx, b: EmailBlock, room: number): string {
  const { s, o } = c, typing = o.edit && o.edit.typing === b.id
  switch (b.type) {
    case 'heading': { const t = typeOf(s, b.look, b.level); return `<h${b.level} style="${css({ margin: 0, padding: 0, ...typeCss(t) })}"${o.edit ? ' data-text=""' : ''}>${typing ? '' : (b.text.content ?? []).map((p) => (p.content ?? []).map((k) => richHtml(c, k, t)).join('')).join('<br>') || '&nbsp;'}</h${b.level}>` }
    case 'text': { const t = typeOf(s, b.look); return `<div style="${css(typeCss(t))}"${o.edit ? ' data-text=""' : ''}>${typing ? '' : richHtml(c, b.text, t)}</div>` }
    case 'image': case 'logo': return picture(c, b.pic, room, b.width, b.align, b.href, b.radius, undefined, b.type === 'logo' ? 56 : 180)
    case 'video': return picture(c, b.pic, room, 100, 'center', b.href, b.radius, b.play, 220)
    case 'button': return buttonHtml(c, b.button, b.look)
    case 'divider': return table(`<tr><td style="${css({ 'border-top': `${px(b.thick)} ${b.style} ${b.color}`, 'font-size': '1px', 'line-height': '1px', height: '1px' })}">&nbsp;</td></tr>`, { width: `${b.width}%`, align: 'center', style: 'margin:0 auto' })
    case 'spacer': return `<div style="${css({ height: px(b.height), 'line-height': px(b.height), 'font-size': '1px', 'mso-line-height-rule': 'exactly' })}">&nbsp;</div>`
    case 'social': {
      const cells = b.links.filter((l) => l.href || o.edit).map((l, i) => {
        const src = o.picture({ kind: 'icon', icon: l.kind, size: b.size, color: b.color ?? BRAND[l.kind], shape: b.shape }), name = SOCIALS[l.kind].name
        return src ? `<td style="padding:0 0 0 ${i ? px(b.gap) : '0'}">${link(c, l.href, `<img${attrs({ src, width: b.size, height: b.size, alt: name, style: css({ display: 'block', width: px(b.size), height: px(b.size), border: 0 }) })}>`, { display: 'block', 'text-decoration': 'none', opacity: o.edit && !l.href ? 0.45 : undefined })}</td>` : ''
      }).join('')
      return cells && table(`<tr>${cells}</tr>`, { width: undefined, align: b.align, style: css({ margin: ALIGNED[b.align] }) })
    }
    case 'product': {
      const t = typeOf(s, b.look), side = b.layout === 'side', h = typeOf(s, { align: t.align as 'left' }, 3)
      const info = `${b.name ? `<h3 style="${css({ margin: '0 0 6px', padding: 0, ...typeCss(h) })}">${words(c, b.name)}</h3>` : ''}${b.text ? `<p style="${css({ margin: '0 0 8px', padding: 0, ...typeCss({ ...t, size: t.size - 1 }) })}">${words(c, b.text).replace(/\n/g, '<br>')}</p>` : ''}${b.price || b.was ? `<p style="${css({ margin: '0 0 14px', padding: 0, ...typeCss({ ...t, weight: 700, color: h.color }) })}">${b.was ? `<s style="font-weight:400;color:${t.color}">${words(c, b.was)}</s>&nbsp; ` : ''}${words(c, b.price)}</p>` : ''}${b.button.label ? buttonHtml(c, { padY: 10, padX: 20, size: 14, ...b.button }, { align: t.align as 'left' }) : ''}`
      if (!side) return `${picture(c, b.pic, room, 100, t.align, b.button.href, s.radius)}<div style="height:14px;line-height:14px;font-size:1px">&nbsp;</div>${info}`
      return parts([{ width: 42, html: (r) => picture(c, b.pic, r, 100, t.align, b.button.href, s.radius) }, { width: 58, html: () => info }], room, 20, true, 'middle')
    }
    case 'gallery': {
      if (!b.pics.length) return o.edit ? HOLE(room, 120).replace('Add a picture', 'Add pictures') : ''
      const w = (room - b.gap * (b.columns - 1)) / b.columns, rows: string[] = []
      for (let i = 0; i < b.pics.length; i += b.columns) rows.push(`<tr>${Array.from({ length: b.columns }, (_, k) => { const p = b.pics[i + k]; return `<td${attrs({ width: `${Math.round(10000 / b.columns) / 100}%`, valign: 'top', style: css({ padding: `${i ? px(b.gap) : '0'} ${px(Math.round(b.gap * (1 - (k + 1) / b.columns)))} 0 ${px(Math.round((b.gap * k) / b.columns))}` }) })}>${p ? picture(c, p, w, 100, 'center', p.href ?? '', b.radius) : '&nbsp;'}</td>` }).join('')}</tr>`)
      return table(rows.join(''), { style: 'table-layout:fixed' })
    }
    case 'nav': { const t = typeOf(s, b.look); return `<div style="${css(typeCss(t))}">${b.links.filter((l) => l.label).map((l, i) => `${i ? `<span style="font-size:1px;padding:0 0 0 ${px(b.gap)}"> </span>` : ''}${link(c, l.href, words(c, l.label), { color: b.look.color ?? s.link, 'text-decoration': 'none', 'white-space': 'nowrap', 'font-weight': b.look.weight ?? 600 })}`).join(' ')}</div>` }
    case 'contact': {
      const t = typeOf(s, b.look), to = (href: string, label: string) => link(c, href, words(c, label), { color: t.color, 'text-decoration': 'underline' })
      const site = b.site.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
      const lines = [b.company && `<strong>${words(c, b.company)}</strong>`, b.address && words(c, b.address).replace(/\n/g, '<br>'), [b.phone && to(`tel:${b.phone.replace(/[^\d+]/g, '')}`, b.phone), b.email && to(`mailto:${b.email}`, b.email), b.site && to(/^https?:/i.test(b.site) ? b.site : `https://${b.site}`, site)].filter(Boolean).join(' &nbsp; ')].filter(Boolean)
      return `<div style="${css(typeCss(t))}">${lines.join('<br>') || (o.edit ? 'Add your address and contact details' : '')}</div>`
    }
    case 'unsubscribe': {
      const t = typeOf(s, b.look), l = (href: string, label: string) => (label && (o.edit || fillLink(c.doc, href, c.tag)) ? link(c, href, words(c, label), { color: t.color, 'text-decoration': 'underline' }) : '')
      const links = [l(b.href, b.label), l('{{preferences_link}}', b.prefs), l('{{view_online_link}}', b.online)].filter(Boolean).join(' &nbsp; ')
      return `<div style="${css(typeCss(t))}">${[b.note && words(c, b.note).replace(/\n/g, '<br>'), links].filter(Boolean).join('<br>')}</div>`
    }
    case 'columns': return parts(b.cols.map((col, i) => ({ width: b.widths[i], html: (r: number) => col.map((x) => blockHtml(c, x, r)).join('') || (o.edit ? '<div class="mail-drop">Drop a block here</div>' : '&nbsp;'), mark: o.edit ? `${b.id}:${i}` : undefined })), room, b.gap, b.stack, b.valign)
  }
}

/**
 * Parts side by side. When they may stack, each is a small block that moves to the next line once there is no room,
 * so phones get one column even in programs that ignore the styles in the head. Outlook for Windows gets a fixed table.
 */
function parts(list: { width: number; html: (room: number) => string; mark?: string }[], room: number, gap: number, stacks: boolean, valign: string): string {
  const free = room - gap * (list.length - 1), total = list.reduce((a, p) => a + p.width, 0), zone = (m?: string) => (m ? ` data-col="${m}"` : '')
  if (list.length === 1) return m1(list[0], room, zone)
  const widths = list.map((p) => Math.floor((free * p.width) / total))
  if (!stacks) return table(`<tr>${list.map((p, i) => `<td${attrs({ valign, width: `${Math.round((widths[i] + (i ? gap : 0)) / room * 10000) / 100}%`, style: css({ 'vertical-align': valign, padding: i ? `0 0 0 ${px(gap)}` : '0' }) })}${zone(p.mark)}>${p.html(widths[i])}</td>`).join('')}</tr>`)
  const half = gap / 2
  // Half the gap sits on both sides of every part, and the row is that much wider than the room there is.
  return `<div style="margin:0 ${px(-half)};font-size:0;line-height:0;text-align:left"><!--[if mso]>${'<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>'}<![endif]-->${list.map((p, i) => `<!--[if mso]><td width="${widths[i] + gap}" valign="${valign}"><![endif]--><div class="col" style="${css({ display: 'inline-block', width: '100%', 'max-width': px(widths[i] + gap), 'vertical-align': valign })}">${table(`<tr><td style="padding:0 ${px(half)}"${zone(p.mark)}>${p.html(widths[i])}</td></tr>`)}</div><!--[if mso]></td><![endif]-->`).join('')}<!--[if mso]></tr></table><![endif]--></div>`
}
const m1 = (p: { html: (room: number) => string; mark?: string }, room: number, zone: (m?: string) => string): string => (p.mark ? table(`<tr><td${zone(p.mark)}>${p.html(room)}</td></tr>`) : p.html(room))

/** The room left inside a block for what it holds. */
export const roomIn = (b: EmailBox, room: number): number => Math.max(20, room - b.left - b.right - (b.border?.width ?? 0) * 2 - (b.outer?.side ?? 0) * 2)

export function blockHtml(c: Ctx, b: EmailBlock, room: number): string {
  const x = b.box, bg = x.bg ?? c.bg, inner = content({ ...c, bg }, b, roomIn(x, room)), edit = c.o.edit
  // Something without content would leave an empty strip.
  if (!inner && !edit) return ''
  const round = x.radius ? px(x.radius) : undefined, edge = x.border ? `${x.border.width}px ${x.border.style} ${x.border.color}` : undefined, hide = b.hide === 'phone' ? 'no-phone' : b.hide === 'computer' ? 'no-desk' : undefined
  const cell = `<td${attrs({ bgcolor: x.bg, style: css({ padding: `${px(x.top)} ${px(x.right)} ${px(x.bottom)} ${px(x.left)}`, 'background-color': x.bg, border: edge, 'border-radius': round }) })}>${inner}</td>`
  const mark = edit ? { 'data-block': b.id } : {}
  const o = x.outer && (x.outer.top || x.outer.side || x.outer.bottom) ? x.outer : null
  const core = table(`<tr>${cell}</tr>`, { class: o ? undefined : hide, style: css({ 'border-collapse': round ? 'separate' : undefined }) || undefined, ...(o ? {} : mark) })
  return o ? table(`<tr><td style="padding:${px(o.top)} ${px(o.side)} ${px(o.bottom)}">${core}</td></tr>`, { class: hide, ...mark }) : core
}
const context = (doc: EmailDoc, o: Options): Ctx => ({ doc, s: doc.style, o, tag: o.tag ?? asWritten, bg: doc.style.body })
/** One block as the editor shows it. */
export const renderBlock = (doc: EmailDoc, b: EmailBlock, o: Options): string => blockHtml(context(doc, o), b, doc.style.width)

/** Fonts that can be fetched from the web by the programs that do so, such as Apple Mail. The others use the stand-in. */
export const webFonts = (doc: EmailDoc): string[] => { const found = new Set([doc.style.fontFamily, doc.style.headingFont]); JSON.stringify(doc.blocks, (k, v) => { if (k === 'fontFamily' && typeof v === 'string') found.add(v); return v as unknown }); return [...found].filter((f) => !SAFE[f]) }

/** The whole email. `google` names the fonts that Google Fonts has. */
export function renderEmail(doc: EmailDoc, o: Options & { google?: string[] }): string {
  const c = context(doc, o), s = doc.style, w = s.width
  const body = doc.blocks.map((b) => blockHtml(c, b, w)).join('\n'), preview = fill(doc, doc.preview, c.tag, 'text', esc), title = fill(doc, doc.subject, c.tag, 'subject', esc)
  const fonts = (o.google ?? []).map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;600;700`).join('&amp;')
  return `<!DOCTYPE html>
<html lang="${esc(doc.lang)}" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="color-scheme" content="light">
<title>${title}</title>
${fonts ? `<!--[if !mso]><!--><link href="https://fonts.googleapis.com/css2?${fonts}&amp;display=swap" rel="stylesheet"><!--<![endif]-->\n` : ''}<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>table{border-collapse:collapse}td,p,a,h1,h2,h3,li{font-family:Arial,sans-serif}</style><![endif]-->
<style>
body{margin:0;padding:0;width:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table,td{mso-table-lspace:0;mso-table-rspace:0}
img{-ms-interpolation-mode:bicubic}
.no-desk{display:none}
@media (max-width:${Math.min(w, 600) - 1}px){
.col{max-width:100%!important}
.col+.col{padding-top:16px!important}
.col .fill{max-width:100%!important}
.no-phone{display:none!important}
.no-desk{display:table!important}
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${s.page}">
${preview ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${s.page}">${preview}${'&#8199;&#847; '.repeat(40)}</div>\n` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${s.page}" style="background-color:${s.page}"><tr><td align="center" style="padding:24px 0">
<!--[if mso]><table role="presentation" width="${w}" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${s.body}" style="max-width:${w}px;margin:0 auto;background-color:${s.body}${s.radius ? `;border-radius:${s.radius}px;border-collapse:separate;overflow:hidden` : ''}"><tr><td>
${body}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>
`
}

/** Every picture the email shows, each once, at the largest size it is used. */
export function picturesIn(doc: EmailDoc): Map<string, PicUse> {
  const found = new Map<string, PicUse>()
  renderEmail(doc, { picture: (u) => { const k = picKey(u), was = found.get(k); if (!was || (was.kind === 'file' && u.kind === 'file' && u.width > was.width)) found.set(k, u); return 'x' } })
  return found
}
