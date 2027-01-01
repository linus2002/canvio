const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Bold, italic, code, links and line breaks. Works on escaped text, so nothing in the file can turn into markup. */
export function inline(source: string): string {
  const kept: string[] = []
  const keep = (html: string) => `\u0001${kept.push(html) - 1}\u0002`
  let t = source.replace(/[\u0001\u0002]/g, '')
  t = t.replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, c: string) => keep(esc(c)))
  t = t.replace(/(`+)(.+?)\1/g, (_, _t, code: string) => keep(`<code>${esc(code.trim())}</code>`))
  t = t.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, alt: string, src: string) => keep(/^data:image\//i.test(src) ? `<img src="${esc(src)}" alt="${esc(alt)}">` : `<img data-web alt="${esc(alt)}">`))
  t = t.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, label: string, href: string) => `${keep(`<a href="${esc(href)}">`)}${label}${keep('</a>')}`)
  t = t.replace(/<((?:https?:\/\/|mailto:)[^\s>]+)>/g, (_, href: string) => keep(`<a href="${esc(href)}">${esc(href.replace(/^mailto:/, ''))}</a>`))
  t = esc(t)
  t = t.replace(/\*\*\*(?=\S)([^]+?)(?<=\S)\*\*\*/g, '<strong><em>$1</em></strong>')
  t = t.replace(/(\*\*|__)(?=\S)([^]+?)(?<=\S)\1/g, '<strong>$2</strong>')
  t = t.replace(/(?<![\w*])\*(?=[^\s*])([^]*?[^\s*]|[^\s*])\*(?!\*)/g, '<em>$1</em>').replace(/(?<!\w)_(?=[^\s_])([^]*?[^\s_]|[^\s_])_(?!\w)/g, '<em>$1</em>')
  t = t.replace(/~~(?=\S)([^]+?)(?<=\S)~~/g, '<s>$1</s>')
  t = t.replace(/(?: {2,}|\\)\n/g, '<br>').replace(/\n/g, ' ')
  // A code span or link can hold other kept parts, such as an escaped bracket.
  for (let i = 0; i < 3 && t.includes('\u0001'); i++) t = t.replace(/\u0001(\d+)\u0002/g, (_, n: string) => kept[Number(n)] ?? '')
  return t
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
const isDivider = (l: string | undefined) => !!l && l.includes('-') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l)

/** The parts of Markdown people use in documents: headings, emphasis, lists, quotes, tables, code, links and rules. */
export function markdownToHtml(source: string): string {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^---\n[^]*?\n---\n/, '').replace(/\t/g, '    ').split('\n')
  return blocks(lines, 0)
}

function blocks(lines: string[], depth: number): string {
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (!l.trim()) { i++; continue }
    const fence = FENCE.exec(l)
    if (fence) {
      const code: string[] = []
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) code.push(lines[i])
      i++
      if (code.length) out.push(`<p>${code.map((c) => `<code>${esc(c) || ' '}</code>`).join('<br>')}</p>`)
      continue
    }
    const head = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l)
    if (head) { const n = Math.min(4, head[1].length); out.push(`<h${n}>${inline(head[2])}</h${n}>`); i++; continue }
    if (RULE.test(l)) { out.push('<hr>'); i++; continue }
    if (/^ {0,3}>/.test(l) && depth < 8) {
      const inner: string[] = []
      while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || inner.length)) inner.push(lines[i++].replace(/^ {0,3}> ?/, ''))
      out.push(`<blockquote>${blocks(inner, depth + 1)}</blockquote>`)
      continue
    }
    if (l.includes('|') && isDivider(lines[i + 1])) {
      const header = cells(l), sides = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''))
      const cell = (tag: string, c: string, n: number) => `<${tag}><p${sides[n] ? ` style="text-align:${sides[n]}"` : ''}>${inline(c)}</p></${tag}>`
      let html = `<table><tbody><tr>${header.map((c, n) => cell('th', c, n)).join('')}</tr>`
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) { const row = cells(lines[i]); html += `<tr>${header.map((_, n) => cell('td', row[n] ?? '', n)).join('')}</tr>` }
      out.push(`${html}</tbody></table>`)
      continue
    }
    const item = ITEM.exec(l)
    if (item && depth < 8) {
      const base = item[1].length, ordered = /\d/.test(item[2])
      const items: string[][] = []
      let blank = false
      while (i < lines.length) {
        const m = ITEM.exec(lines[i])
        const lead = /^\s*/.exec(lines[i])![0].length
        if (!lines[i].trim()) { blank = true; i++; if (i < lines.length && lines[i].trim() && !ITEM.test(lines[i]) && /^\s*/.exec(lines[i])![0].length <= base) break; items.at(-1)?.push(''); continue }
        if (m && lead <= base + 1) { if (/\d/.test(m[2]) !== ordered || lead < base) break; items.push([m[3]]) }
        else if (!m && blank && lead <= base) break
        else items.at(-1)!.push(lines[i].slice(Math.min(lead, base + (m ? 2 : m === null ? item[2].length + 1 : 0))))
        blank = false
        i++
      }
      const tag = ordered ? 'ol' : 'ul', start = ordered ? parseInt(item[2], 10) : 1
      out.push(`<${tag}${start !== 1 ? ` start="${start}"` : ''}>${items.map((it) => {
        const task = /^\[([ xX])\]\s+/.exec(it[0])
        if (task) it[0] = `${task[1] === ' ' ? '☐' : '☑'} ${it[0].slice(task[0].length)}`
        // The first lines are the item itself, up to a blank line or something that starts a new block.
        let n = 1
        while (n < it.length && it[n].trim() && !ITEM.test(it[n]) && !FENCE.test(it[n])) n++
        return `<li><p>${inline(it.slice(0, n).join('\n'))}</p>${blocks(it.slice(n), depth + 1)}</li>`
      }).join('')}</${tag}>`)
      continue
    }
    const text: string[] = []
    while (i < lines.length && lines[i].trim() && !(text.length && (FENCE.test(lines[i]) || /^ {0,3}#{1,6}\s/.test(lines[i]) || /^ {0,3}>/.test(lines[i]) || ITEM.test(lines[i])))) {
      const under = text.length && /^ {0,3}(=+|-+)\s*$/.exec(lines[i])
      if (under) { out.push(`<h${under[1][0] === '=' ? 1 : 2}>${inline(text.join('\n').trim())}</h${under[1][0] === '=' ? 1 : 2}>`); text.length = 0; i++; break }
      if (text.length && RULE.test(lines[i])) break
      text.push(lines[i++])
    }
    if (text.length) out.push(`<p>${inline(text.join('\n').trim())}</p>`)
  }
  return out.join('')
}

/** Plain text: a blank line starts a new paragraph, single line breaks stay where they are. */
export const textToHtml = (source: string): string =>
  source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/).map((p) => p.replace(/^\n+|\n+$/g, '')).filter((p) => p.trim()).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') || '<p></p>'
