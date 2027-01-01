import type { EmailBlock, EmailDoc, EmailLink, EmailPic } from '@/types'
import { contrast } from '@/utils/color'
import { renderEmail, roomIn, typeOf } from './html'
import { SOCIALS, each, find, isSection, nameOf } from './model'
import { brokenTags, cleanHref, isSystem, tagsIn } from './merge'
import { eachText, linksIn, plain } from './rich'

/* What may go wrong once the email is in someone's inbox. Everything here is read from the email itself, nothing is sent. */

export type Level = 'error' | 'warning' | 'tip'
export interface Issue { level: Level; rule: string; text: string; /** What to do about it. */ fix?: string; block?: string }
/** What the caller knows and the email does not say. */
export interface Facts { has: (assetId: string) => boolean; /** Columns of the spreadsheet with recipients, when there is one. */ columns?: string[] | null; web?: (font: string) => boolean }

export interface FoundLink extends EmailLink { block?: string; where: string; /** Empty when the address is fine. */ wrong: string }
/** Why an address cannot be right, as far as its spelling tells. */
export function wrongLink(href: string): string {
  const t = href.trim()
  if (!t || t === '#') return 'has no address'
  const whole = /^\{\{\s*([a-z][a-z0-9_]*)\s*\}\}$/i.exec(t)
  if (whole) return ''
  if (!cleanHref(t)) return 'has an address that does not work'
  if (/^mailto:/i.test(t)) return /^mailto:[^\s@]+@[^\s@]+\.[a-z]{2,}(\?.*)?$/i.test(t) || t.includes('{{') ? '' : 'has an email address that is not complete'
  if (/^tel:/i.test(t)) return /\d{3}/.test(t) ? '' : 'has a phone number that is not complete'
  let u: URL
  try { u = new URL(t.replace(/\{\{[^{}]*\}\}/g, 'x')) } catch { return 'has an address that does not work' }
  if (/^(localhost|127\.|10\.|192\.168\.|\[)/i.test(u.hostname) || !u.hostname.includes('.')) return 'leads to an address only you can open'
  if (/(^|\.)(example\.(com|org|net)|yourwebsite\.com)$/i.test(u.hostname)) return 'still has the example address'
  return ''
}

export function linksOf(doc: EmailDoc): FoundLink[] {
  const out: FoundLink[] = [], add = (b: EmailBlock, where: string, label: string, href: string) => out.push({ block: b.id, where, label: label.trim() || where, href, wrong: wrongLink(href) })
  for (const b of each(doc.blocks)) {
    if (b.type === 'heading' || b.type === 'text') linksIn(b.text).forEach((l) => add(b, 'Link in a text', l.label, l.href))
    else if (b.type === 'button') add(b, 'Button', b.button.label, b.button.href)
    else if (b.type === 'product') { if (b.button.label) add(b, 'Product button', `${b.button.label} (${b.name})`, b.button.href) }
    else if (b.type === 'nav') b.links.forEach((l) => add(b, 'Navigation link', l.label, l.href))
    else if (b.type === 'social') b.links.forEach((l) => add(b, 'Social link', SOCIALS[l.kind].name, l.href))
    else if (b.type === 'video') add(b, 'Video', 'Video', b.href)
    else if ((b.type === 'image' || b.type === 'logo') && b.href) add(b, nameOf(b), b.pic?.alt || nameOf(b), b.href)
    else if (b.type === 'gallery') b.pics.forEach((p) => { if (p.href) add(b, 'Gallery picture', p.alt || 'Picture', p.href) })
    else if (b.type === 'unsubscribe' && b.label) add(b, 'Unsubscribe link', b.label, b.href)
    else if (b.type === 'contact') { if (b.site) add(b, 'Website', b.site, /^https?:/i.test(b.site) ? b.site : `https://${b.site}`); if (b.email) add(b, 'Email address', b.email, `mailto:${b.email}`) }
  }
  return out
}

/** All words of a block that may hold a field. */
export function textsOf(b: EmailBlock): string[] {
  switch (b.type) {
    case 'heading': case 'text': return [plain(b.text), ...linksIn(b.text).map((l) => l.href)]
    case 'button': return [b.button.label, b.button.href]
    case 'product': return [b.name, b.text, b.price, b.was, b.button.label, b.button.href]
    case 'nav': return b.links.flatMap((l) => [l.label, l.href])
    case 'image': case 'logo': case 'video': return [b.pic?.alt ?? '', b.href]
    case 'social': return b.links.map((l) => l.href)
    case 'contact': return [b.company, b.address, b.phone, b.email, b.site]
    case 'unsubscribe': return [b.note, b.label, b.href, b.prefs, b.online]
    case 'gallery': return b.pics.flatMap((p) => [p.alt, p.href ?? ''])
    default: return []
  }
}
export const fieldsUsed = (doc: EmailDoc): string[] => [...new Set([doc.subject, doc.preview, ...[...each(doc.blocks)].flatMap(textsOf)].flatMap(tagsIn))]

const TAG_LIKE = /\{\{[^{}]*\}\}/g
const VOID = new Set(['br', 'img', 'meta', 'link', 'hr'])
const NEVER = /^(script|iframe|object|embed|form|input|select|textarea|video|audio|svg|canvas|base|style|link)$/
/** Looks through finished HTML for what email programs cannot handle. */
export function validateHtml(html: string): string[] {
  const out: string[] = [], open: string[] = [], body = html.indexOf('<body')
  // Parts only Outlook reads are checked on their own balance: they open and close in pieces.
  const seen = html.replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, (m) => ' '.repeat(m.length)).replace(/<!--\[if !mso\]><!-->|<!--<!\[endif\]-->/g, (m) => ' '.repeat(m.length))
  if (!/^<!doctype html>/i.test(html)) out.push('The HTML does not start with a doctype')
  for (const m of seen.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>|<(?=[a-z/])/gi)) {
    if (!m[2]) { out.push(`There is a broken tag near "${seen.slice(m.index, m.index + 30).replace(/\s+/g, ' ')}"`); continue }
    const t = m[2].toLowerCase()
    if (m[1]) { if (open.at(-1) === t) open.pop(); else out.push(`The tag </${t}> closes something that is not open`); continue }
    if (m.index > body && body >= 0 && NEVER.test(t)) out.push(`Email programs remove <${t}>`)
    const names = [...m[3].matchAll(/\s([\w:-]+)=/g)].map((x) => x[1].toLowerCase())
    if (new Set(names).size < names.length) out.push(`A <${t}> says the same thing twice`)
    if (names.some((n) => n.startsWith('on'))) out.push(`A <${t}> has a script on it`)
    if (/="\s*(javascript|data:text|vbscript):/i.test(m[3])) out.push(`A <${t}> opens a script`)
    if (t === 'img' && !names.includes('alt')) out.push('A picture has no alt attribute')
    if (/style="[^"]*(position\s*:|float\s*:|display\s*:\s*(flex|grid)|url\()/i.test(m[3])) out.push(`A <${t}> uses a layout that Outlook ignores`)
    if (!VOID.has(t) && !/\/>$/.test(m[0])) open.push(t)
  }
  if (open.length) out.push(`The tag <${open.at(-1)}> is never closed`)
  return [...new Set(out)].slice(0, 12)
}
/** Gmail shows the start of a longer email and a link to the rest. */
export const GMAIL_LIMIT = 102 * 1024

export function checkEmail(doc: EmailDoc, facts: Facts): Issue[] {
  const out: Issue[] = [], add = (level: Level, rule: string, text: string, fix?: string, block?: string) => out.push({ level, rule, text, fix, block })
  const all = [...each(doc.blocks)], s = doc.style
  if (!all.length) { add('error', 'empty', 'The email has no content yet', 'Add a block or start from a template.'); return out }

  if (!doc.subject.trim()) add('error', 'subject', 'The email has no subject', 'Write one above the email.')
  else if (doc.subject.length > 70) add('tip', 'subject', `The subject has ${doc.subject.length} characters`, 'Phones show about the first 40, so put the most important words first.')
  if (!doc.preview.trim()) add('tip', 'preview', 'There is no preview text', 'Inboxes show it after the subject. Without one they show the first words of the email.')

  for (const l of linksOf(doc)) if (l.wrong) add(l.where.toLowerCase().includes('button') || l.wrong !== 'has no address' ? 'error' : 'warning', 'link', `${l.where} "${l.label.slice(0, 50)}" ${l.wrong}`, 'Add where it should lead, or remove it.', l.block)
  for (const l of linksOf(doc)) if (/^http:\/\//i.test(l.href)) add('tip', 'link', `"${l.label.slice(0, 50)}" leads to an address without https`, 'Use the https address when the website has one.', l.block)

  const pictures = all.flatMap((b): { b: EmailBlock; p: EmailPic | null }[] => (b.type === 'image' || b.type === 'logo' || b.type === 'video' || b.type === 'product' ? [{ b, p: b.pic }] : b.type === 'gallery' ? (b.pics.length ? b.pics.map((p) => ({ b, p })) : [{ b, p: null }]) : []))
  for (const { b, p } of pictures) {
    if (!p) { add('warning', 'picture', `${nameOf(b)} has no picture yet`, 'Choose one or delete the block. Empty pictures are left out of the email.', b.id); continue }
    if (!facts.has(p.assetId)) add('error', 'asset', `The picture of "${nameOf(b)}" is missing`, 'The file was deleted from your library. Choose another one.', b.id)
    if (!p.decor && !p.alt.trim()) add('warning', 'alt', `${nameOf(b)} has no description`, 'Many people see the description first, because pictures are off. Mark it as decoration if it says nothing new.', b.id)
    else if (!p.decor && (/\.(png|jpe?g|gif|webp|svg)$/i.test(p.alt) || /^(img|dsc|image|screenshot)[-_ \d]*$/i.test(p.alt.trim()))) add('warning', 'alt', `"${p.alt.slice(0, 40)}" is a file name, not a description`, 'Say what the picture shows.', b.id)
  }

  const used = fieldsUsed(doc)
  for (const k of used) {
    const f = doc.fields.find((x) => x.key === k)
    if (isSystem(k)) continue
    if (!f) { add('error', 'field', `The field {{${k}}} does not exist`, 'Add it under Fields or correct the name.', all.find((b) => textsOf(b).some((t) => tagsIn(t).includes(k)))?.id); continue }
    const bare = [doc.subject, doc.preview, ...all.flatMap(textsOf)].some((t) => new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'i').test(t))
    if (!f.fallback.trim() && bare) add('warning', 'field', `"${f.label}" has nothing to show when it is empty`, 'Give it a fallback under Fields, so nobody reads "Hi ,".')
    if (facts.columns) { const c = doc.people?.match[k]; if (!c || !facts.columns.includes(c)) { const parts = k === 'full_name' ? ['first_name', 'last_name'] : k === 'first_name' || k === 'last_name' ? ['full_name'] : []; if (!parts.some((x) => doc.people?.match[x])) add('warning', 'field', `No column is chosen for "${f.label}"`, 'Everyone would get the fallback.') } }
  }
  for (const b of [null, ...all]) for (const t of b ? textsOf(b) : [doc.subject, doc.preview]) for (const x of brokenTags(t)) add('error', 'field', `"${x.slice(0, 40)}" is not a field`, 'A field looks like {{first_name}}, with small letters and no spaces.', b?.id)

  const stop = all.some((b) => (b.type === 'unsubscribe' && b.label.trim() && !wrongLink(b.href)) || textsOf(b).some((t) => /\{\{\s*unsubscribe_link\s*\}\}/i.test(t)))
  if (doc.marketing && !stop) add('error', 'unsubscribe', 'Marketing mail needs a link to unsubscribe', 'Add the Unsubscribe block.')
  if (doc.marketing && !all.some((b) => b.type === 'contact' && b.address.trim())) add('warning', 'address', 'Your postal address is missing', 'Many countries ask for it in marketing mail. Add it in Contact information.')
  if (all.some((b) => b.type === 'contact' && b.company === 'Your company')) add('warning', 'address', 'The contact details still say "Your company"', undefined, all.find((b) => b.type === 'contact')!.id)

  // Colours and sizes, with the background a reader really sees behind them.
  const squeezed = new Set<string>()
  const look = (b: EmailBlock, behind: string, room: number, phone: number, inSection?: string) => {
    // A word that does not fit breaks in the middle, or makes the whole email wider than the phone.
    if (inSection && !squeezed.has(inSection)) {
      const size = b.type === 'button' ? b.button.size ?? s.size : 'look' in b ? typeOf(s, b.look, b.type === 'heading' ? b.level : undefined).size : 0, said = b.type === 'heading' || b.type === 'text' ? plain(b.text) : b.type === 'button' ? b.button.label : ''
      const longest = Math.max(0, ...said.replace(TAG_LIKE, 'xxxxxx').split(/[\s-]+/).map((w) => w.length)) * size * 0.56 + (b.type === 'button' ? (b.button.padX ?? 26) * 2 : 0)
      if (longest > roomIn(b.box, phone)) { squeezed.add(inSection); add('warning', 'phone', `A column in "${nameOf(find(doc.blocks, inSection)!)}" gets very narrow on phones`, 'Turn on "Stack on phones".', inSection) }
    }
    const bg = b.box.bg ?? behind, name = nameOf(b), pale = (fg: string, back: string, size: number, heavy: boolean, what: string) => {
      const c = contrast(fg, back), need = size >= 24 || (size >= 18.5 && heavy) ? 3 : 4.5
      if (c < need) add(c < need * 0.66 ? 'error' : 'warning', 'contrast', `${what} is hard to read on its background`, `The contrast is ${c.toFixed(1)} to 1. It should be at least ${need} to 1.`, b.id)
    }
    if (isSection(b)) {
      const gaps = b.gap * (b.cols.length - 1), total = roomIn(b.box, room) - gaps, small = roomIn(b.box, phone), stacks = b.stack || b.cols.length === 1
      b.cols.forEach((col, i) => {
        const w = (total * b.widths[i]) / 100
        col.forEach((x) => look(x, bg, w, stacks ? small : ((small - gaps) * b.widths[i]) / 100, stacks ? undefined : b.id))
      })
      return
    }
    if (b.type === 'heading' || b.type === 'text') {
      const t = typeOf(s, b.look, b.type === 'heading' ? b.level : undefined), sizes = new Set<number>(), pairs = new Map<string, [string, string, number, boolean]>()
      if (!plain(b.text).trim()) { add('tip', 'blank', `${name} has no words`, 'Write something or delete it.', b.id); return }
      eachText(b.text, (n) => { const a = n.marks?.find((m) => m.type === 'textStyle')?.attrs ?? {}, link = n.marks?.some((m) => m.type === 'link'), size = Number(a.fontSize) || t.size, fg = (a.color as string) ?? (link ? s.link : t.color), back = (a.backgroundColor as string) ?? bg; sizes.add(size); pairs.set(`${fg}${back}`, [fg, back, size, t.weight >= 600 || !!n.marks?.some((m) => m.type === 'bold')]) })
      for (const [fg, back, size, heavy] of pairs.values()) pale(fg, back, size, heavy, `Text in "${name}"`)
      const small = Math.min(...sizes)
      if (small < 13) add('warning', 'size', `Some text is only ${small} pixels high`, 'Use at least 14 for text people should read.', b.id)
      if (b.type === 'text' && plain(b.text).split(/\n\n/).some((p) => p.split(/\s+/).length > 110)) add('tip', 'long', 'A paragraph is very long', 'Split it, so it does not fill a whole phone screen.', b.id)
      if (t.line < 1.2 && b.type === 'text') add('tip', 'size', 'The lines of a text are very close together', 'A line height of about 1.5 is easier to read.', b.id)
    } else if ('look' in b) { const t = typeOf(s, b.look); if (b.type !== 'button') { pale(b.type === 'nav' ? b.look.color ?? s.link : t.color, bg, t.size, false, `Text in "${name}"`); if (t.size < 11) add('warning', 'size', `The text in "${name}" is only ${t.size} pixels high`, undefined, b.id) } }
    if (b.type === 'button' || b.type === 'product') {
      const x = b.button, size = x.size ?? (b.type === 'product' ? 14 : s.size)
      if (b.type === 'button' && !x.label.trim()) add('error', 'link', 'A button has no words on it', undefined, b.id)
      if (x.label) pale(x.color ?? (x.bg ? (contrast(x.bg, '#16211d') >= contrast(x.bg, '#ffffff') ? '#16211d' : '#ffffff') : s.buttonText), x.bg ?? s.button, size, true, `The button "${x.label.slice(0, 30)}"`)
      if (size * 1.25 + (x.padY ?? (b.type === 'product' ? 10 : 13)) * 2 < 36) add('warning', 'phone', `The button "${x.label.slice(0, 30)}" is too low to tap easily`, 'Give it more height.', b.id)
    }
    if (b.type === 'gallery' && b.columns === 4) add('tip', 'phone', 'Four pictures in a row are very small on phones', 'Two or three in a row show more.', b.id)
    if (b.box.left + b.box.right > 120 && room > 300) add('tip', 'phone', `"${name}" keeps a lot of room at its sides`, 'On a phone that leaves little width for the content.', b.id)
  }
  doc.blocks.forEach((b) => look(b, s.body, s.width, 360))
  if (s.width > 680) add('warning', 'phone', `The email is ${s.width} pixels wide`, 'Most email programs have room for 600 to 680.')

  const own = facts.web ? [...new Set([s.fontFamily, s.headingFont])].filter((f) => facts.web!(f)) : []
  if (own.length) add('tip', 'font', `${own.join(' and ')} ${own.length > 1 ? 'are' : 'is'} not on most computers`, 'Apple Mail shows it. Gmail and Outlook show Arial or Georgia instead.')

  const html = renderEmail(doc, { picture: () => 'images/picture.jpg' }), size = new TextEncoder().encode(html).length
  if (size > GMAIL_LIMIT * 0.9) add(size > GMAIL_LIMIT ? 'error' : 'warning', 'weight', `The HTML is ${Math.round(size / 1024)} KB`, 'Gmail cuts off emails after about 102 KB. Make it shorter.')
  for (const t of validateHtml(html)) add('error', 'html', t)
  const wordsIn = all.map((b) => textsOf(b).join(' ')).join(' ').split(/\s+/).filter(Boolean).length
  if (pictures.filter((x) => x.p).length && wordsIn < 15) add('warning', 'words', 'The email is almost only pictures', 'People with pictures turned off would see nothing. Put the message in words too.')
  const rank = { error: 0, warning: 1, tip: 2 }
  // The same sentence about the same block once is enough.
  return out.filter((x, i) => out.findIndex((y) => y.text === x.text && y.block === x.block) === i).sort((a, b) => rank[a.level] - rank[b.level])
}
