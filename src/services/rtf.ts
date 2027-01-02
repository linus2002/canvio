/* Reads rich text files. The result is plain HTML in which everything from the file is escaped. */

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Parts that describe the file or stand outside its text. */
const SKIP = new Set(['info', 'generator', 'header', 'footer', 'headerl', 'headerr', 'headerf', 'footerl', 'footerr', 'footerf', 'footnote', 'annotation', 'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'object', 'nonshppict', 'bkmkstart', 'bkmkend', 'pgdsctbl', 'filetbl', 'mmathPr', 'sp'])
const SIGNS: Record<string, string> = { emdash: '\u2014', endash: '\u2013', lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d', bullet: '\u2022', tab: '\t', emspace: '\u2003', enspace: '\u2002', '~': '\u00a0', _: '\u2011' }

interface Look { b: boolean; i: boolean; u: boolean; s: boolean; size: number; color: number }
interface Group { skip: boolean; dest: string; look: Look; uc: number }
const PLAIN: Look = { b: false, i: false, u: false, s: false, size: 24, color: 0 }

export function rtfToHtml(src: string): string {
  const colors: string[] = [], styles = new Map<number, string>()
  let out = '', line = '', list: 'ul' | 'ol' | '' = '', align = '', style = 0, outline = -1, marker = '', inTable = false, cells: string[] = [], rows = '', link = '', rgb = [0, 0, 0], styleId = 0, skipChars = 0
  const pict = { open: false, type: '', hex: '' }
  let g: Group = { skip: false, dest: '', look: { ...PLAIN }, uc: 1 }
  const stack: Group[] = []
  const codepage = /\\ansicpg(\d+)/.exec(src.slice(0, 400))?.[1]
  let decoder: TextDecoder
  try { decoder = new TextDecoder(codepage ? `windows-${codepage}` : 'windows-1252') } catch { decoder = new TextDecoder('windows-1252') }

  const closeList = () => { if (list) { out += `</${list}>`; list = '' } }
  const closeTable = () => { if (rows) { out += `<table>${rows}</table>`; rows = '' } }
  const say = (t: string) => {
    if (g.skip || !t) return
    if (g.dest === 'marker') { marker += t; return }
    if (g.dest === 'colors') { for (const c of t) if (c === ';') { colors.push(`#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`); rgb = [0, 0, 0] } return }
    if (g.dest === 'styles') { styles.set(styleId, ((styles.get(styleId) ?? '') + t).replace(/;.*$/, '').trim().toLowerCase()); return }
    if (g.dest === 'fonts') return
    if (g.dest === 'instruction') { link += t; return }
    if (g.dest === 'pict') { pict.hex += t.replace(/[^0-9a-f]/gi, ''); return }
    let h = escape(t).replace(/\t/g, ' ')
    const l = g.look, css = [l.color && colors[l.color] && colors[l.color] !== '#000000' ? `color:${colors[l.color]}` : '', l.size !== 24 && l.size !== 22 ? `font-size:${l.size / 2}pt` : ''].filter(Boolean).join(';')
    if (css) h = `<span style="${css}">${h}</span>`
    if (l.b) h = `<strong>${h}</strong>`
    if (l.i) h = `<em>${h}</em>`
    if (l.u) h = `<u>${h}</u>`
    if (l.s) h = `<s>${h}</s>`
    const href = g.dest === 'result' ? /HYPERLINK\s+"([^"]+)"/i.exec(link)?.[1] : undefined
    line += href && /^(https?:|mailto:)/i.test(href) ? `<a href="${escape(href)}">${h}</a>` : h
  }
  const paragraph = (): string => {
    const level = outline >= 0 && outline < 9 ? outline + 1 : Number(/^heading (\d)/.exec(styles.get(style) ?? '')?.[1]) || (styles.get(style) === 'title' ? 1 : 0)
    const tag = level ? `h${Math.min(4, level)}` : 'p', h = `<${tag}${align ? ` style="text-align:${align}"` : ''}>${line}</${tag}>`
    line = ''
    return h
  }
  const endLine = () => {
    if (g.skip || ['colors', 'styles', 'fonts'].includes(g.dest)) return
    if (inTable) { line += '<br>'; return }
    closeTable()
    const m = marker.trim()
    marker = ''
    if (m) {
      const kind = /^[\da-z]{1,4}[.)]/i.test(m) ? 'ol' : 'ul'
      if (list !== kind) { closeList(); out += `<${kind}>`; list = kind }
      out += `<li>${paragraph()}</li>`
    } else { closeList(); out += paragraph() }
  }
  const word = (w: string, n: number | undefined) => {
    const on = n !== 0
    if (SIGNS[w]) return say(SIGNS[w])
    if (SKIP.has(w)) { g.skip = true; return }
    switch (w) {
      case 'b': g.look.b = on; break
      case 'i': g.look.i = on; break
      case 'ul': case 'uld': case 'uldb': case 'ulw': g.look.u = on; break
      case 'ulnone': g.look.u = false; break
      case 'strike': g.look.s = on; break
      case 'fs': if (n && n > 3 && n < 800) g.look.size = n; break
      case 'cf': g.look.color = n ?? 0; break
      case 'plain': g.look = { ...PLAIN }; break
      case 'pard': align = ''; style = 0; outline = -1; inTable = false; break
      case 'qc': align = 'center'; break
      case 'qr': align = 'right'; break
      case 'qj': align = 'justify'; break
      case 'ql': align = ''; break
      case 's': if (g.dest === 'styles') { styleId = n ?? 0; styles.set(styleId, '') } else style = n ?? 0; break
      case 'outlinelevel': if (g.dest !== 'styles') outline = n ?? -1; break
      case 'par': case 'sect': endLine(); break
      case 'line': if (!g.skip) line += '<br>'; break
      case 'page': if (!g.skip && !inTable) { if (line) endLine(); closeList(); closeTable(); out += '<div data-page-break></div>' } break
      case 'intbl': inTable = true; break
      case 'cell': if (!g.skip) { cells.push(`<td>${line ? paragraph() : '<p></p>'}</td>`); line = '' } break
      case 'row': if (!g.skip && cells.length) { closeList(); rows += `<tr>${cells.join('')}</tr>`; cells = [] } break
      case 'uc': g.uc = n ?? 1; break
      case 'u': if (n !== undefined) { say(String.fromCharCode(n < 0 ? n + 65536 : n)); skipChars = g.uc } break
      case 'red': rgb[0] = n ?? 0; break
      case 'green': rgb[1] = n ?? 0; break
      case 'blue': rgb[2] = n ?? 0; break
      case 'colortbl': g.dest = 'colors'; break
      case 'stylesheet': g.dest = 'styles'; break
      case 'fonttbl': g.dest = 'fonts'; break
      case 'listtext': case 'pntext': g.dest = 'marker'; break
      case 'fldinst': g.dest = 'instruction'; g.skip = false; link = ''; break
      case 'fldrslt': g.dest = 'result'; break
      case 'pict': if (!g.skip) { g.dest = 'pict'; Object.assign(pict, { open: true, type: '', hex: '' }) } break
      case 'pngblip': pict.type = 'image/png'; break
      case 'jpegblip': pict.type = 'image/jpeg'; break
    }
  }
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '{') { stack.push(g); g = { ...g, look: { ...g.look } }; skipChars = 0 }
    else if (c === '}') {
      if (g.dest === 'pict' && pict.open && stack.at(-1)?.dest !== 'pict') {
        if (pict.type && pict.hex.length > 20) { const b = pict.hex.match(/../g)!.map((x) => String.fromCharCode(parseInt(x, 16))).join(''); line += `<img alt="" src="data:${pict.type};base64,${btoa(b)}">` }
        pict.open = false
      }
      g = stack.pop() ?? g
      skipChars = 0
    } else if (c === '\\') {
      const next = src[i + 1]
      if (next === "'") {
        // Letters of other alphabets can take two codes in a row.
        const bytes = [parseInt(src.substr(i + 2, 2), 16)]
        i += 3
        while (!skipChars && src[i + 1] === '\\' && src[i + 2] === "'") { bytes.push(parseInt(src.substr(i + 3, 2), 16)); i += 4 }
        if (skipChars) skipChars--
        else say(decoder.decode(new Uint8Array(bytes.filter((x) => !Number.isNaN(x)))))
      } else if (next === '*') { i++; if (!/^\\(fldinst|shppict|listtext|pntext)/.test(src.slice(i + 1, i + 14))) g.skip = true }
      else if (/[a-z]/i.test(next ?? '')) {
        const m = /^([a-z]+)(-?\d+)? ?/i.exec(src.slice(i + 1, i + 50))!
        i += m[0].length
        if (m[1] === 'bin') { i += Number(m[2] ?? 0); continue }
        if (!g.skip || m[1] === 'fldinst') word(m[1], m[2] === undefined ? undefined : Number(m[2]))
      } else { i++; if (next === '\n' || next === '\r') endLine(); else if (next !== undefined) say(SIGNS[next] ?? (next === '-' ? '' : next)) }
    } else if (c !== '\r' && c !== '\n') {
      let end = i + 1
      while (end < src.length && !'\\{}\r\n'.includes(src[end])) end++
      const t = src.slice(i, end), cut = Math.min(skipChars, t.length)
      skipChars -= cut
      say(t.slice(cut))
      i = end - 1
    }
  }
  if (line) endLine()
  closeList()
  closeTable()
  return out
}
