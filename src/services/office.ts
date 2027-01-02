import { unzip } from './fileInfo'

/* Reads Word and PowerPoint files. Text, pictures and simple formatting come across; the rest of a file is left as it is. */

const text = (b: Uint8Array) => new TextDecoder().decode(b)
export const xml = (b: Uint8Array | undefined) => (b ? new DOMParser().parseFromString(text(b), 'application/xml') : null)
/** Office names its elements with changing prefixes, so only the last part counts. */
export const all = (n: Element | Document | null | undefined, name: string): Element[] => (n ? [...n.getElementsByTagNameNS('*', name)] : [])
export const child = (n: Element | null | undefined, name: string): Element | undefined => n ? [...n.children].find((c) => c.localName === name) : undefined
export const at = (n: Element | null | undefined, name: string): string | undefined => n ? [...n.attributes].find((a) => a.localName === name)?.value : undefined
export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }
export const kindOf = (name: string): string | undefined => TYPES[name.split('.').pop()?.toLowerCase() ?? '']

/** Follows "../media/image1.png" from the file that mentions it. */
export function resolvePath(from: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const out = from.split('/').slice(0, -1)
  for (const p of target.split('/')) { if (p === '..') out.pop(); else if (p !== '.') out.push(p) }
  return out.join('/')
}
function links(files: Record<string, Uint8Array>, part: string): Map<string, { target: string; type: string; outside: boolean }> {
  const cut = part.lastIndexOf('/'), rels = xml(files[`${part.slice(0, cut)}/_rels/${part.slice(cut + 1)}.rels`])
  return new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id') ?? '', { target: r.getAttribute('TargetMode') === 'External' ? r.getAttribute('Target') ?? '' : resolvePath(part, r.getAttribute('Target') ?? ''), type: (r.getAttribute('Type') ?? '').split('/').pop() ?? '', outside: r.getAttribute('TargetMode') === 'External' }]))
}
export const dataUrl = async (b: Uint8Array, type: string): Promise<string> => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return `data:${type};base64,${btoa(s)}`
}

/* Word */

/** A Word file as plain HTML: headings, paragraphs, lists, tables, links and pictures. Everything in it is escaped, so it is safe to show. */
export async function docxToHtml(blob: Blob): Promise<string> {
  const { files } = await unzip(blob, (n) => /^word\/(document|styles|numbering)\.xml$|^word\/_rels\/document\.xml\.rels$|^word\/media\//.test(n))
  const body = all(xml(files['word/document.xml']), 'body')[0]
  if (!body) throw new Error('This Word file could not be read')
  const rel = links(files, 'word/document.xml')
  // Style ids are translated in other languages, their names are not.
  const styles = new Map(all(xml(files['word/styles.xml']), 'style').map((s) => [at(s, 'styleId') ?? '', { name: (at(child(s, 'name'), 'val') ?? '').toLowerCase(), numbered: all(s, 'numPr').length > 0 }]))
  const numbers = xml(files['word/numbering.xml'])
  const kinds = new Map(all(numbers, 'abstractNum').map((a) => [at(a, 'abstractNumId'), all(a, 'lvl').map((l) => at(child(l, 'numFmt'), 'val') !== 'bullet')]))
  const lists = new Map(all(numbers, 'num').map((n) => [at(n, 'numId'), kinds.get(at(child(n, 'abstractNumId'), 'val'))]))
  const on = (p: Element | undefined, name: string) => { const e = child(p, name); return !!e && !['0', 'false', 'none'].includes(at(e, 'val') ?? '1') }

  const run = async (r: Element): Promise<string> => {
    let out = ''
    for (const c of r.children) {
      if (c.localName === 't') out += escape(c.textContent ?? '')
      else if (c.localName === 'tab') out += ' '
      else if (c.localName === 'br' && at(c, 'type') !== 'page') out += '<br>'
      else if (c.localName === 'drawing' || c.localName === 'pict') {
        const link = rel.get(at(all(c, 'blip')[0] ?? all(c, 'imagedata')[0], 'embed') ?? at(all(c, 'imagedata')[0], 'id') ?? ''), type = link && kindOf(link.target), data = link && files[link.target]
        if (type && data) out += `<img alt="${escape(at(all(c, 'docPr')[0], 'descr') ?? '')}" src="${await dataUrl(data, type)}">`
      }
    }
    if (!out) return ''
    const p = child(r, 'rPr'), color = at(child(p, 'color'), 'val'), size = Number(at(child(p, 'sz'), 'val')) / 2
    const css = [/^[0-9a-f]{6}$/i.test(color ?? '') && color !== '000000' ? `color:#${color}` : '', size && size !== 11 && size !== 12 ? `font-size:${size}pt` : ''].filter(Boolean).join(';')
    if (css) out = `<span style="${css}">${out}</span>`
    if (on(p, 'b')) out = `<strong>${out}</strong>`
    if (on(p, 'i')) out = `<em>${out}</em>`
    if (on(p, 'u')) out = `<u>${out}</u>`
    if (on(p, 'strike')) out = `<s>${out}</s>`
    return out
  }
  const inline = async (p: Element): Promise<string> => {
    let out = ''
    for (const c of p.children) {
      if (c.localName === 'r') out += await run(c)
      else if (c.localName === 'hyperlink') {
        const href = rel.get(at(c, 'id') ?? '')?.target ?? '', inside = await inline(c)
        out += /^(https?:|mailto:)/i.test(href) ? `<a href="${escape(href)}">${inside}</a>` : inside
      } else if (['ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) out += await inline(c)
    }
    return out
  }
  const blocks = async (box: Element): Promise<string> => {
    let out = '', open: string[] = []
    const close = (to: number) => { while (open.length > to) out += `</li></${open.pop()}>` }
    for (const c of box.children) {
      if (c.localName === 'sdt') { close(0); const inner = child(c, 'sdtContent'); if (inner) out += await blocks(inner); continue }
      if (c.localName === 'tbl') {
        close(0)
        out += '<table>'
        for (const row of [...c.children].filter((x) => x.localName === 'tr')) {
          out += '<tr>'
          for (const cell of [...row.children].filter((x) => x.localName === 'tc')) { const span = Number(at(child(child(cell, 'tcPr'), 'gridSpan'), 'val')) || 1; out += `<td${span > 1 ? ` colspan="${span}"` : ''}>${await blocks(cell) || '<p></p>'}</td>` }
          out += '</tr>'
        }
        out += '</table>'
        continue
      }
      if (c.localName !== 'p') continue
      const props = child(c, 'pPr'), style = styles.get(at(child(props, 'pStyle'), 'val') ?? ''), html = await inline(c)
      const num = child(props, 'numPr'), list = num && lists.get(at(child(num, 'numId'), 'val')), level = Math.min(4, Number(at(child(num, 'ilvl'), 'val') ?? 0))
      if (num && at(child(num, 'numId'), 'val') !== '0') {
        const tag = list?.[level] ? 'ol' : 'ul'
        if (open.length > level + 1) close(level + 1)
        if (open.length === level + 1) { if (open[level] === tag) out += '</li><li>'; else { close(level); out += `<${tag}><li>`; open.push(tag) } }
        while (open.length < level + 1) { out += `<${tag}><li>`; open.push(tag) }
        out += `<p>${html}</p>`
        continue
      }
      close(0)
      // A break inside a paragraph, or a paragraph that asks to start on a new page.
      if (out && (on(props, 'pageBreakBefore') || all(c, 'br').some((b) => at(b, 'type') === 'page'))) out += '<div data-page-break></div>'
      if (!html && all(c, 'br').some((b) => at(b, 'type') === 'page')) continue
      const heading = /^heading (\d)/.exec(style?.name ?? '')?.[1], tag = heading ? `h${Math.min(4, Number(heading))}` : style?.name === 'title' ? 'h1' : 'p'
      const align = { center: 'center', right: 'right', end: 'right', both: 'justify' }[at(child(props, 'jc'), 'val') ?? '']
      out += `<${tag}${align ? ` style="text-align:${align}"` : ''}>${html}</${tag}>`
    }
    close(0)
    return out
  }
  return blocks(body)
}

/* PowerPoint */

export interface SlideText { x: number; y: number; w: number; h: number; text: string; size: number; bold: boolean; italic: boolean; color: string; align: 'left' | 'center' | 'right'; font?: string; middle: boolean }
export interface SlideShape { x: number; y: number; w: number; h: number; color: string; round: boolean; oval: boolean }
export interface SlidePicture { x: number; y: number; w: number; h: number; data: Uint8Array; type: string; name: string }
export type SlidePart = ({ kind: 'text' } & SlideText) | ({ kind: 'shape' } & SlideShape) | ({ kind: 'picture' } & SlidePicture)
export interface Slide { background: string; parts: SlidePart[]; notes: string }

const EMU = 9525
type Box = { x: number; y: number; w: number; h: number }

export async function readSlides(blob: Blob): Promise<{ width: number; height: number; slides: Slide[] }> {
  const { files } = await unzip(blob, (n) => /^ppt\/(presentation\.xml|_rels\/|slides\/|slideLayouts\/|slideMasters\/|notesSlides\/|theme\/|media\/)/.test(n))
  const deck = xml(files['ppt/presentation.xml']), size = all(deck, 'sldSz')[0]
  if (!deck || !size) throw new Error('This PowerPoint file could not be read')
  const width = Math.round(Number(at(size, 'cx')) / EMU), height = Math.round(Number(at(size, 'cy')) / EMU)
  const order = links(files, 'ppt/presentation.xml')
  const slides: Slide[] = []
  for (const s of all(all(deck, 'sldIdLst')[0], 'sldId')) {
    // The slide's own number is also called "id"; the link has a prefix.
    const part = order.get([...s.attributes].find((a) => a.localName === 'id' && a.prefix)?.value ?? '')?.target
    const page = part && xml(files[part])
    if (!page) continue
    const rel = links(files, part)
    const layoutPath = [...rel.values()].find((r) => r.type === 'slideLayout')?.target, layout = layoutPath ? xml(files[layoutPath]) : null
    const masterPath = layoutPath && [...links(files, layoutPath).values()].find((r) => r.type === 'slideMaster')?.target, master = masterPath ? xml(files[masterPath]) : null
    const themePath = masterPath && [...links(files, masterPath).values()].find((r) => r.type === 'theme')?.target, theme = themePath ? xml(files[themePath]) : null
    const scheme = new Map([...(all(theme, 'clrScheme')[0]?.children ?? [])].map((c) => [c.localName, at(c.firstElementChild, 'lastClr') ?? at(c.firstElementChild, 'val') ?? '000000']))
    const names: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }
    const paint = (n: Element | undefined): string | undefined => {
      const fill = n && (n.localName === 'solidFill' ? n : child(n, 'solidFill') ?? child(n, 'gradFill'))
      const c = all(fill, 'srgbClr')[0], t = all(fill, 'schemeClr')[0]
      const hex = c ? at(c, 'val') : t ? scheme.get(names[at(t, 'val') ?? ''] ?? at(t, 'val') ?? '') : undefined
      return hex && /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : undefined
    }
    const boxOf = (n: Element | undefined): Box | undefined => {
      const f = child(n, 'xfrm'), off = child(f, 'off'), ext = child(f, 'ext')
      return off && ext ? { x: Number(at(off, 'x')) / EMU, y: Number(at(off, 'y')) / EMU, w: Number(at(ext, 'cx')) / EMU, h: Number(at(ext, 'cy')) / EMU } : undefined
    }
    /** Placeholders take their place and text size from the layout, and the layout from the master. */
    const holder = (sp: Element) => {
      const ph = all(child(sp, 'nvSpPr'), 'ph')[0]
      if (!ph) return []
      const type = at(ph, 'type') ?? 'body', idx = at(ph, 'idx'), kin = (t: string) => ({ ctrTitle: 'title', subTitle: 'body' })[t] ?? t
      return [layout, master].flatMap((d) => { const l = all(d, 'sp').filter((x) => all(child(x, 'nvSpPr'), 'ph').length); return l.find((x) => idx && at(all(x, 'ph')[0], 'idx') === idx) ?? l.find((x) => kin(at(all(x, 'ph')[0], 'type') ?? 'body') === kin(type)) ?? [] })
    }
    const parts: SlidePart[] = []
    const walk = (box: Element, map: (b: Box) => Box) => {
      for (const n of box.children) {
        if (n.localName === 'grpSp') {
          const f = child(child(n, 'grpSpPr'), 'xfrm'), out = boxOf(child(n, 'grpSpPr')), o = child(f, 'chOff'), e = child(f, 'chExt')
          const inn = o && e && { x: Number(at(o, 'x')) / EMU, y: Number(at(o, 'y')) / EMU, w: Number(at(e, 'cx')) / EMU || 1, h: Number(at(e, 'cy')) / EMU || 1 }
          walk(n, out && inn ? (b) => map({ x: out.x + ((b.x - inn.x) * out.w) / inn.w, y: out.y + ((b.y - inn.y) * out.h) / inn.h, w: (b.w * out.w) / inn.w, h: (b.h * out.h) / inn.h }) : map)
        } else if (n.localName === 'pic') {
          const own = boxOf(child(n, 'spPr')), target = rel.get(at(all(n, 'blip')[0], 'embed') ?? '')?.target, type = target && kindOf(target)
          if (own && target && type && files[target]) parts.push({ kind: 'picture', ...map(own), data: files[target], type, name: at(all(n, 'cNvPr')[0], 'name') || 'Picture' })
        } else if (n.localName === 'sp') {
          const from = holder(n), props = child(n, 'spPr'), own = boxOf(props) ?? from.map((f) => boxOf(child(f, 'spPr'))).find(Boolean)
          if (!own) continue
          const place = map(own), shape = at(child(props, 'prstGeom'), 'prst') ?? 'rect', fill = child(props, 'noFill') ? undefined : paint(props)
          if (fill) parts.push({ kind: 'shape', ...place, color: fill, round: shape === 'roundRect', oval: shape === 'ellipse' })
          const body = child(n, 'txBody'), lines = [...(body?.children ?? [])].filter((c) => c.localName === 'p')
          const words = lines.map((p) => [...p.children].map((r) => (r.localName === 'r' || r.localName === 'fld' ? child(r, 't')?.textContent ?? '' : r.localName === 'br' ? '\n' : '')).join('')).join('\n')
          if (!words.trim()) continue
          const run = all(body, 'rPr')[0], bases = from.flatMap((f) => all(f, 'lvl1pPr')), kind = at(all(child(n, 'nvSpPr'), 'ph')[0], 'type') ?? '', title = /title/i.test(kind)
          const base = title ? all(all(master, 'titleStyle')[0], 'lvl1pPr')[0] : kind || from.length ? all(all(master, 'bodyStyle')[0], 'lvl1pPr')[0] : undefined
          const levels = [...bases, ...(base ? [base] : [])], pick = (name: string) => at(run, name) ?? levels.map((l) => at(child(l, 'defRPr'), name)).find(Boolean)
          const algn = at(child(lines[0], 'pPr'), 'algn') ?? levels.map((l) => at(l, 'algn')).find(Boolean)
          const pr = child(body, 'bodyPr'), anchor = at(pr, 'anchor') ?? from.map((f) => at(child(child(f, 'txBody'), 'bodyPr'), 'anchor')).find(Boolean)
          const face = at(child(run, 'latin'), 'typeface')
          parts.push({
            kind: 'text', ...place, text: words, size: ((Number(pick('sz')) || 1800) / 100) * (96 / 72), bold: pick('b') === '1', italic: pick('i') === '1', middle: anchor === 'ctr',
            color: paint(run) ?? levels.map((l) => paint(child(l, 'defRPr'))).find(Boolean) ?? `#${scheme.get('dk1') ?? '000000'}`.toLowerCase(), align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left', font: face && !face.startsWith('+') ? face : undefined,
          })
        }
      }
    }
    const tree = all(page, 'spTree')[0]
    if (tree) walk(tree, (b) => b)
    const bg = [page, layout, master].map((d) => paint(child(all(d, 'bg')[0], 'bgPr'))).find(Boolean)
    const notePath = [...rel.values()].find((r) => r.type === 'notesSlide')?.target, note = notePath ? xml(files[notePath]) : null
    const notes = all(note, 'sp').filter((x) => at(all(x, 'ph')[0], 'type') === 'body').flatMap((x) => all(x, 'p').map((p) => all(p, 't').map((t) => t.textContent).join(''))).join('\n').trim()
    slides.push({ background: bg ?? '#ffffff', parts, notes })
  }
  if (!slides.length) throw new Error('This PowerPoint file has no slides')
  return { width, height, slides }
}
