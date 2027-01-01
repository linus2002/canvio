import type { PageDoc, SerializedObject } from '@/types'
import { uid } from '@/utils'

/* Fills a design from rows: every {{Name}} in a text becomes that row's value. */

const SPOT = /\{\{\s*([^{}]{1,80}?)\s*\}\}/g
const parts = (o: SerializedObject): SerializedObject[] => (Array.isArray(o.objects) ? (o.objects as SerializedObject[]) : [])

/** The names between double braces, each once, in the order they are read. */
export function placeholders(pages: PageDoc[]): string[] {
  const found = new Map<string, string>()
  const look = (o: SerializedObject) => {
    if (typeof o.text === 'string') for (const m of String(o.plainText ?? o.text).matchAll(SPOT)) if (!found.has(m[1].toLowerCase())) found.set(m[1].toLowerCase(), m[1])
    parts(o).forEach(look)
  }
  for (const p of pages) p.objects.forEach(look)
  return [...found.values()]
}

interface Run { start: number; end: number; style: unknown }
/** Puts values in a text. The look of each part stays with it, so a bold name is still bold. */
export function fillText(text: string, value: (name: string) => string | undefined, runs: Run[] = []): { text: string; runs: Run[] } {
  let out = '', from = 0
  const moves: { a: number; b: number; na: number; nb: number }[] = []
  for (const m of text.matchAll(SPOT)) {
    const v = value(m[1])
    if (v === undefined) continue
    out += text.slice(from, m.index)
    moves.push({ a: m.index, b: m.index + m[0].length, na: out.length, nb: out.length + v.length })
    out += v; from = m.index + m[0].length
  }
  out += text.slice(from)
  if (!moves.length) return { text, runs }
  // Looks are counted in characters, without the ends of lines.
  const place = (t: string) => { const at = [0]; let n = 0; for (const ch of t) { if (ch !== '\n') n++; for (let k = 0; k < ch.length; k++) at.push(n) } return at }
  const before = place(text), after = place(out)
  const back = (n: number, end: boolean) => (end ? before.indexOf(n) : before.lastIndexOf(n))
  const moved = (i: number, end: boolean) => { let by = 0; for (const m of moves) { if (i >= m.b) by = m.nb - m.b; else if (i > m.a) return end ? m.nb : m.na } return i + by }
  return { text: out, runs: runs.map((r) => ({ ...r, start: after[moved(back(r.start, false), false)] ?? 0, end: after[moved(back(r.end, true), true)] ?? after.at(-1)! })).filter((r) => r.end > r.start) }
}

function fillObject(o: SerializedObject, value: (name: string) => string | undefined): SerializedObject {
  const inner = parts(o)
  let next = o
  if (typeof o.text === 'string') {
    const f = fillText(o.text, value, Array.isArray(o.styles) ? (o.styles as Run[]) : [])
    if (f.text !== o.text) next = { ...next, text: f.text, ...(Array.isArray(o.styles) ? { styles: f.runs } : {}), ...(typeof o.plainText === 'string' ? { plainText: fillText(o.plainText, value).text } : {}) }
  }
  return inner.length ? { ...next, objects: inner.map((x) => fillObject(x, value)) } : next
}

/** The pages once more for every row, with that row's values. Connectors stay tied to the copies of what they joined. */
export function fillPages(pages: PageDoc[], rows: Record<string, string>[], name?: (row: Record<string, string>, i: number) => string): PageDoc[] {
  return rows.flatMap((row, i) => {
    const value = (n: string) => row[n.toLowerCase()]
    return pages.map((p) => {
      const ids = new Map(p.objects.map((o) => [o.id, uid()])), end = (e: { id?: string }) => (e.id && ids.has(e.id) ? { ...e, id: ids.get(e.id) } : e)
      return { ...p, id: uid(), locked: undefined, name: name?.(row, i).slice(0, 60) || p.name, objects: p.objects.map((o) => { const c = o.connector as { from: { id?: string }; to: { id?: string } } | undefined; return { ...fillObject(o, value), id: ids.get(o.id)!, ...(c ? { connector: { ...c, from: end(c.from), to: end(c.to) } } : {}) } }) }
    })
  })
}
