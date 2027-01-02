import { unzip } from './fileInfo'
import { all, at, child, dataUrl, escape, kindOf, xml } from './office'

/* Reads OpenDocument text, as LibreOffice and Google Docs write it, into plain HTML in which everything from the file is escaped. */

interface Look { b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; size?: number; align?: string; parent?: string; breaks?: boolean }

export async function odtToHtml(blob: Blob): Promise<string> {
  const { files } = await unzip(blob, (n) => /^(content|styles)\.xml$|^Pictures\//.test(n))
  const content = xml(files['content.xml']), body = all(content, 'text').find((e) => e.parentElement?.localName === 'body')
  if (!body) throw new Error('This document could not be read')
  const looks = new Map<string, Look>(), numbered = new Map<string, boolean[]>()
  for (const d of [xml(files['styles.xml']), content]) {
    for (const s of all(d, 'style')) {
      const t = child(s, 'text-properties'), p = child(s, 'paragraph-properties'), look: Look = { parent: at(s, 'parent-style-name') }, weight = at(t, 'font-weight'), slant = at(t, 'font-style'), under = at(t, 'text-underline-style'), through = at(t, 'text-line-through-style')
      if (weight) look.b = weight === 'bold' || Number(weight) >= 600
      if (slant) look.i = slant !== 'normal'
      if (under) look.u = under !== 'none'
      if (through) look.s = through !== 'none'
      const color = at(t, 'color'), size = /^([\d.]+)pt$/.exec(at(t, 'font-size') ?? '')?.[1], align = at(p, 'text-align')
      if (/^#[0-9a-f]{6}$/i.test(color ?? '')) look.color = color!.toLowerCase()
      if (size) look.size = Number(size)
      if (align) look.align = ({ center: 'center', end: 'right', right: 'right', justify: 'justify' } as Record<string, string>)[align]
      if (at(p, 'break-before') === 'page') look.breaks = true
      looks.set(at(s, 'name') ?? '', look)
    }
    for (const l of all(d, 'list-style')) numbered.set(at(l, 'name') ?? '', [...l.children].map((x) => x.localName === 'list-level-style-number'))
  }
  /** A style takes what it does not say from the one it is based on. Base styles only count for what differs from ordinary text. */
  const lookOf = (name: string | undefined): Look => {
    let out: Look = {}
    for (let n = name, i = 0; n && i < 12; i++) { const l = looks.get(n); if (!l) break; out = { ...l, ...out }; n = l.parent }
    return out
  }
  const dress = (h: string, l: Look, base: Look): string => {
    if (!h) return ''
    const css = [l.color && l.color !== '#000000' && l.color !== base.color ? `color:${l.color}` : '', l.size && l.size !== (base.size ?? 12) && l.size !== 11 && l.size !== 12 ? `font-size:${l.size}pt` : ''].filter(Boolean).join(';')
    if (css) h = `<span style="${css}">${h}</span>`
    if (l.b && !base.b) h = `<strong>${h}</strong>`
    if (l.i && !base.i) h = `<em>${h}</em>`
    if (l.u) h = `<u>${h}</u>`
    return l.s ? `<s>${h}</s>` : h
  }
  const inline = async (n: Element, base: Look): Promise<string> => {
    let out = ''
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out += escape((c.textContent ?? '').replace(/\s+/g, ' ')); continue }
      if (!(c instanceof Element)) continue
      const href = at(c, 'href') ?? ''
      switch (c.localName) {
        case 'span': out += dress(await inline(c, base), lookOf(at(c, 'style-name')), base); break
        case 's': out += '\u00a0'.repeat(Math.min(50, Number(at(c, 'c')) || 1)); break
        case 'tab': out += ' '; break
        case 'line-break': out += '<br>'; break
        case 'a': { const h = await inline(c, base); out += /^(https?:|mailto:)/i.test(href) ? `<a href="${escape(href)}">${h}</a>` : h; break }
        case 'frame': { const pic = child(c, 'image'), ref = at(pic, 'href') ?? '', data = files[ref], type = kindOf(ref); if (data && type) out += `<img alt="${escape(child(c, 'desc')?.textContent ?? child(c, 'title')?.textContent ?? '')}" src="${await dataUrl(data, type)}">`; break }
        case 'note': case 'annotation': case 'annotation-end': case 'tracked-changes': break
        default: out += await inline(c, base)
      }
    }
    return out
  }
  const blocks = async (box: Element, style?: string, level = 0): Promise<string> => {
    let out = ''
    for (const c of box.children) {
      if (c.localName === 'p' || c.localName === 'h') {
        const name = at(c, 'style-name'), l = lookOf(name), head = c.localName === 'h', title = name === 'Title' || l.parent === 'Title'
        // What a heading looks like comes from CANVIO's own styles.
        const base: Look = head || title ? { b: true, i: l.i, size: l.size, color: l.color } : {}, tag = head ? `h${Math.min(4, Math.max(1, Number(at(c, 'outline-level')) || 1))}` : title ? 'h1' : 'p'
        out += `${l.breaks && out ? '<div data-page-break></div>' : ''}<${tag}${l.align ? ` style="text-align:${l.align}"` : ''}>${dress(await inline(c, base), head || title ? {} : l, {})}</${tag}>`
      } else if (c.localName === 'list') {
        const own = at(c, 'style-name') ?? style, tag = own && numbered.get(own)?.[level] ? 'ol' : 'ul'
        out += `<${tag}>`
        for (const item of c.children) if (item.localName === 'list-item') out += `<li>${await blocks(item, own, level + 1) || '<p></p>'}</li>`
        out += `</${tag}>`
      } else if (c.localName === 'table') {
        out += '<table>'
        for (const row of all(c, 'table-row')) {
          out += '<tr>'
          for (const cell of row.children) if (cell.localName === 'table-cell') { const span = Number(at(cell, 'number-columns-spanned')) || 1; out += `<td${span > 1 ? ` colspan="${span}"` : ''}>${await blocks(cell) || '<p></p>'}</td>` }
          out += '</tr>'
        }
        out += '</table>'
      } else if (['section', 'index-body', 'table-of-content'].includes(c.localName)) out += await blocks(c, style, level)
    }
    return out
  }
  return blocks(body)
}
