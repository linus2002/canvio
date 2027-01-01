import type { EmailBlock, EmailDoc, RichNode } from '@/types'
import { SOCIALS, isSection } from './model'
import { asWritten, fill, fillLink, type Tagger } from './merge'
import { plain } from './rich'

/** The same email without looks, for people and programs that only read text. */
export function renderText(doc: EmailDoc, tag: Tagger = asWritten): string {
  const say = (t: string) => fill(doc, t, tag, 'text'), at = (label: string, href: string) => { const to = href && fillLink(doc, href, tag); return to ? `${say(label)}: ${to.replace(/^mailto:/, '')}` : say(label) }
  // Links are written out after their words.
  const spelled = (n: RichNode): RichNode => { const href = n.marks?.find((m) => m.type === 'link')?.attrs?.href; return typeof href === 'string' && n.text !== href ? { type: 'text', text: `${n.text} (${href})` } : n.content ? { ...n, content: n.content.map(spelled) } : n }
  const one = (b: EmailBlock): string => {
    if (isSection(b)) return b.cols.flat().map(one).filter(Boolean).join('\n\n')
    switch (b.type) {
      case 'heading': { const t = say(plain(spelled(b.text)).replace(/\n+/g, ' ')); return b.level < 3 && t ? `${t}\n${(b.level === 1 ? '=' : '-').repeat(Math.min(60, t.length))}` : t }
      case 'text': return say(plain(spelled(b.text)))
      case 'button': return at(b.button.label, b.button.href)
      case 'image': case 'logo': return b.pic && !b.pic.decor && b.pic.alt ? (b.href ? at(b.pic.alt, b.href) : `[${say(b.pic.alt)}]`) : ''
      case 'video': return b.href ? at(b.pic?.alt || 'Watch the video', b.href) : ''
      case 'product': return [b.name, b.text, b.was && b.price ? `${b.price} (was ${b.was})` : b.price].filter(Boolean).map(say).concat(b.button.label ? at(b.button.label, b.button.href) : []).join('\n')
      case 'gallery': return b.pics.filter((p) => p.alt && !p.decor).map((p) => `[${say(p.alt)}]`).join('\n')
      case 'nav': return b.links.filter((l) => l.label && l.href).map((l) => at(l.label, l.href)).join('\n')
      case 'social': return b.links.filter((l) => l.href).map((l) => at(SOCIALS[l.kind].name, l.href)).join('\n')
      case 'contact': return [b.company, b.address, b.phone, b.email, b.site].filter(Boolean).map(say).join('\n')
      case 'unsubscribe': return [say(b.note), b.label && at(b.label, b.href), b.prefs && at(b.prefs, '{{preferences_link}}'), b.online && at(b.online, '{{view_online_link}}')].filter(Boolean).join('\n')
      case 'divider': return '----------'
      default: return ''
    }
  }
  return `${doc.blocks.map(one).filter(Boolean).join('\n\n')}\n`
}
