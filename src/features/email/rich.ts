import type { RichNode } from '@/types'
import { cleanHref } from './merge'

/* The text of a block. It is kept as a small tree, never as HTML, so nothing but these few things can get in an email. */

const COLOR = /^#[0-9a-f]{6}$/i
const FONT = /^[\w][\w .-]{0,60}$/
const BLOCKS = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote'])
const MARKS = new Set(['bold', 'italic', 'underline', 'strike'])

export const para = (...content: (RichNode | string)[]): RichNode => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)).filter((c) => c.type !== 'text' || c.text) })
/** A few words of markup for templates: **bold**, *italic*, [label](address), "- " for a list, "## " for a heading and "> " for a quote. */
export function rich(source: string): RichNode {
  const inline = (s: string): RichNode[] => {
    const out: RichNode[] = []
    let from = 0
    for (const m of s.matchAll(/\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)|\n/g)) {
      if (m.index > from) out.push({ type: 'text', text: s.slice(from, m.index) })
      if (m[0] === '\n') out.push({ type: 'hardBreak' })
      else out.push({ type: 'text', text: m[1] ?? m[2] ?? m[3], marks: [m[1] ? { type: 'bold' } : m[2] ? { type: 'italic' } : { type: 'link', attrs: { href: m[4] } }] })
      from = m.index + m[0].length
    }
    if (from < s.length) out.push({ type: 'text', text: s.slice(from) })
    return out
  }
  return { type: 'doc', content: source.split(/\n{2,}/).map((b): RichNode => {
    const lines = b.split('\n'), item = (l: string): RichNode => ({ type: 'listItem', content: [{ type: 'paragraph', content: inline(l.replace(/^(- |\d+\. )/, '')) }] })
    if (lines.every((l) => l.startsWith('- '))) return { type: 'bulletList', content: lines.map(item) }
    if (lines.every((l) => /^\d+\. /.test(l))) return { type: 'orderedList', content: lines.map(item) }
    if (b.startsWith('## ')) return { type: 'heading', attrs: { level: 2 }, content: inline(b.slice(3)) }
    if (b.startsWith('> ')) return { type: 'blockquote', content: [{ type: 'paragraph', content: inline(b.slice(2)) }] }
    return { type: 'paragraph', content: inline(b) }
  }) }
}

function cleanMarks(list: unknown): RichNode['marks'] {
  if (!Array.isArray(list)) return undefined
  const out: NonNullable<RichNode['marks']> = []
  for (const m of list.slice(0, 12) as { type?: unknown; attrs?: Record<string, unknown> }[]) {
    if (typeof m?.type !== 'string') continue
    if (MARKS.has(m.type)) out.push({ type: m.type })
    else if (m.type === 'link') { const href = cleanHref(m.attrs?.href); if (href) out.push({ type: 'link', attrs: { href } }) }
    else if (m.type === 'textStyle') {
      const a = m.attrs ?? {}, attrs: Record<string, unknown> = {}
      if (typeof a.color === 'string' && COLOR.test(a.color)) attrs.color = a.color
      if (typeof a.backgroundColor === 'string' && COLOR.test(a.backgroundColor)) attrs.backgroundColor = a.backgroundColor
      if (typeof a.fontFamily === 'string' && FONT.test(a.fontFamily.replace(/["']/g, ''))) attrs.fontFamily = a.fontFamily.replace(/["']/g, '')
      const size = Number(a.fontSize)
      if (size >= 8 && size <= 96) attrs.fontSize = Math.round(size)
      if (Object.keys(attrs).length) out.push({ type: 'textStyle', attrs })
    }
  }
  return out.length ? out : undefined
}
function cleanNode(n: unknown, depth: number): RichNode | null {
  const o = n as RichNode | null
  if (!o || typeof o !== 'object' || depth > 8) return null
  if (o.type === 'text') { if (typeof o.text !== 'string' || !o.text) return null; const marks = cleanMarks(o.marks); return { type: 'text', text: o.text.slice(0, 20_000), ...(marks ? { marks } : {}) } }
  if (o.type === 'hardBreak') return { type: 'hardBreak' }
  if (!BLOCKS.has(o.type) && o.type !== 'listItem' && o.type !== 'doc') return null
  const content = (Array.isArray(o.content) ? o.content.slice(0, 2000) : []).map((c) => cleanNode(c, depth + 1)).filter((c): c is RichNode => !!c)
  return { type: o.type, ...(o.type === 'heading' ? { attrs: { level: Number(o.attrs?.level) === 3 ? 3 : 2 } } : {}), ...(content.length ? { content } : {}) }
}
/** Whatever came from a file or another person, with only the known parts kept. */
export function cleanRich(v: unknown): RichNode {
  const d = cleanNode(v, 0)
  const content = d?.type === 'doc' ? (d.content ?? []).filter((c) => BLOCKS.has(c.type)) : []
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

/** The words alone, a line for each block. */
export function plain(n: RichNode, depth = 0): string {
  if (n.type === 'text') return n.text ?? ''
  if (n.type === 'hardBreak') return '\n'
  const kids = n.content ?? []
  if (n.type === 'bulletList' || n.type === 'orderedList') return kids.map((k, i) => `${'  '.repeat(depth)}${n.type === 'bulletList' ? '-' : `${i + 1}.`} ${plain(k, depth + 1).trim()}`).join('\n')
  if (n.type === 'doc' || n.type === 'listItem' || n.type === 'blockquote') return kids.map((k) => plain(k, depth)).join(n.type === 'doc' ? '\n\n' : '\n')
  return kids.map((k) => plain(k, depth)).join('')
}
export function eachText(n: RichNode, fn: (t: RichNode) => void): void { if (n.type === 'text') fn(n); n.content?.forEach((c) => eachText(c, fn)) }
export const linksIn = (n: RichNode): { href: string; label: string }[] => {
  const out: { href: string; label: string }[] = []
  eachText(n, (t) => { const href = t.marks?.find((m) => m.type === 'link')?.attrs?.href; if (typeof href === 'string') { const last = out.at(-1); if (last?.href === href) last.label += t.text; else out.push({ href, label: t.text ?? '' }) } })
  return out
}
