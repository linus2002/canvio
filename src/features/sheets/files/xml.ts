/* A small reader for the XML inside office files. It knows no document types and no entities of its own, so a file
   cannot make it load or blow up anything. Prefixes such as `x:` are dropped. */

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export const plain = (t: string): string => (t.includes('&') ? t.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, k: string) => {
  if (k[0] !== '#') return NAMED[k] ?? all
  const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : Number(k.slice(1))
  return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : ''
}) : t)
/** Characters XML has no place for would make the file unreadable. */
// eslint-disable-next-line no-control-regex
export const safe = (t: string): string => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"\r]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;' })[c]!)

const bare = (n: string) => { const i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1) }
export function attrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of raw.matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].startsWith('xmlns') ? m[1] : bare(m[1])] = plain(m[2] ?? m[3])
  return out
}
export interface Ear { open?: (name: string, raw: string, empty: boolean) => void; text?: (t: string) => void; close?: (name: string) => void }
/** Goes through the tags one by one, without building anything. */
export function each(xml: string, ear: Ear): void {
  let i = 0
  while (i < xml.length) {
    const a = xml.indexOf('<', i)
    if (a < 0) { ear.text?.(plain(xml.slice(i))); break }
    if (a > i) ear.text?.(plain(xml.slice(i, a)))
    if (xml.startsWith('<!--', a)) { const z = xml.indexOf('-->', a + 4); i = z < 0 ? xml.length : z + 3; continue }
    if (xml.startsWith('<![CDATA[', a)) { const z = xml.indexOf(']]>', a + 9); ear.text?.(xml.slice(a + 9, z < 0 ? undefined : z)); i = z < 0 ? xml.length : z + 3; continue }
    let z = xml.indexOf('>', a)
    if (z < 0) break
    const next = xml.charCodeAt(a + 1)
    if (next === 47) { ear.close?.(bare(xml.slice(a + 2, z).trim())); i = z + 1; continue }
    if (next === 33 || next === 63) { i = z + 1; continue }
    // A > may stand inside quotes.
    for (let q = xml.slice(a, z); (q.split('"').length & 1) === 0; q = xml.slice(a, z)) { const n = xml.indexOf('>', z + 1); if (n < 0) break; z = n }
    const empty = xml.charCodeAt(z - 1) === 47, tag = xml.slice(a + 1, empty ? z - 1 : z), cut = tag.search(/\s/), name = bare(cut < 0 ? tag : tag.slice(0, cut))
    ear.open?.(name, cut < 0 ? '' : tag.slice(cut), empty)
    if (empty) ear.close?.(name)
    i = z + 1
  }
}

export interface El { name: string; at: Record<string, string>; kids: El[]; text: string }
export function tree(xml: string): El {
  const root: El = { name: '', at: {}, kids: [], text: '' }, stack = [root]
  each(xml, {
    open(name, raw) { const e: El = { name, at: raw ? attrs(raw) : {}, kids: [], text: '' }; stack[stack.length - 1].kids.push(e); if (stack.length > 200) throw new Error('This file is built in a way CANVIO cannot read.'); stack.push(e) },
    text(t) { const e = stack[stack.length - 1]; if (e !== root) e.text += t },
    close() { if (stack.length > 1) stack.pop() },
  })
  return root.kids[0] ?? root
}
export const kid = (e: El | undefined, ...path: string[]): El | undefined => { let x = e; for (const p of path) x = x?.kids.find((k) => k.name === p); return x }
export const kids = (e: El | undefined, name: string): El[] => e?.kids.filter((k) => k.name === name) ?? []
/** Everything with this name, at any depth. */
export function all(e: El | undefined, name: string, out: El[] = []): El[] { for (const k of e?.kids ?? []) { if (k.name === name) out.push(k); all(k, name, out) } return out }
export const words = (e: El | undefined): string => (e ? e.text + e.kids.map(words).join('') : '')
