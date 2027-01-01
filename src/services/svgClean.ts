/*
 * A drawing can hold more than a drawing: programs, forms, links and pictures from other sites. Only what
 * draws is kept. Everything here works on a document that was read as text, so nothing in it has run.
 */
const OUT = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'handler', 'listener', 'link', 'meta', 'base'])
const LOCAL = /^\s*(#|data:image\/(png|jpe?g|gif|webp);)/i
/** `url(…)` that leaves the drawing. */
const AWAY = /url\(\s*(['"]?)(?!\s*['"]?\s*(#|data:(image\/(png|jpe?g|gif|webp)|font\/|application\/(x-)?font))).*?\1\s*\)/gi
const css = (s: string) => s.replace(/\\[0-9a-f]{1,6}\s?|\\/gi, '').replace(/@import[^;]*;?/gi, '').replace(AWAY, 'none').replace(/expression\s*\(|javascript:|-moz-binding|behavior\s*:/gi, '')

/** Takes out what does not belong, and says how many things that were. */
export function cleanSvg(doc: Document): number {
  let gone = 0
  for (const n of [...doc.childNodes]) if (n.nodeType !== 1 && n.nodeType !== 8) { if (n.nodeType === 7) gone++; n.remove() }
  for (const el of [...doc.querySelectorAll('*')]) {
    if (OUT.has(el.localName.toLowerCase())) { el.remove(); gone++; continue }
    const moves = /^(animate|set)/i.test(el.localName) && /^(xlink:)?href$|^on/i.test(el.getAttribute('attributeName')?.trim() ?? '')
    if (moves) { el.remove(); gone++; continue }
    if (el.localName.toLowerCase() === 'style') { const was = el.textContent ?? '', now = css(was); if (now !== was) { el.textContent = now; if (/@import|url\(|javascript|expression/i.test(was)) gone++ } }
    for (const a of [...el.attributes]) {
      const name = a.localName.toLowerCase(), bad = name.startsWith('on') || ((name === 'href' || name === 'src') && !LOCAL.test(a.value)) || /^\s*(javascript|vbscript)\s*:/i.test(a.value)
      if (bad) { el.removeAttributeNode(a); gone++; continue }
      if (name === 'style' || /url\(/i.test(a.value)) { const now = css(a.value); if (now !== a.value) { a.value = now; gone++ } }
    }
  }
  return gone
}
