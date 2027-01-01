/**
 * How a spreadsheet lives in a shared document. The browser and the server both use this file.
 *
 *   meta    title, width, height
 *   sheets  sheet id -> { z, name, rows, cols, ..., cells, styles, rowInfo, colInfo, merges, rules, checks, locks, charts }
 *
 * Rows and columns have ids that never change. The first ones are "1", "2", "3"; one that was inserted after
 * row 5 is "5-V3a", so the id itself says where it belongs. Cells, formats and formulas name rows and
 * columns by id. Inserting or deleting rows therefore never rewrites a cell, and never clashes with
 * somebody typing at the same time.
 */
import * as Y from 'yjs'
import { between, equal, readMeta, writeMeta } from './pages.mjs'

export const MAX_ROWS = 100_000, MAX_COLS = 702, MAX_SHEETS = 100, MAX_CELLS = 500_000, MAX_TEXT = 32_767, MAX_FORMULA = 8192
/** Parts of a sheet that hold many entries, each of its own. */
export const PARTS = ['cells', 'styles', 'rowInfo', 'colInfo', 'merges', 'rules', 'checks', 'locks', 'charts']

/* Ids of rows and columns */

const split = (id) => { const i = id.indexOf('-'); return i < 0 ? [Number(id), ''] : [Number(id.slice(0, i)), id.slice(i + 1)] }
export function compareIds(a, b) {
  if (a === b) return 0
  const [n, y] = split(a), [m, z] = split(b)
  return n !== m ? n - m : y < z ? -1 : y > z ? 1 : 0
}
export const isLineId = (v) => typeof v === 'string' && /^\d{1,7}(-[0-9A-Za-z]{1,400})?$/.test(v)
/** New ids for lines that go between two others. `null` stands for the edge. */
export function idsBetween(before, after, count) {
  const [n, lo] = before ? split(before) : [0, ''], next = after ? split(after) : null
  const hi = next && next[0] === n ? next[1] : null
  // Split in halves, so a large block gets short ids.
  const out = new Array(count)
  const fill = (a, b, from, to) => { if (from > to) return; const mid = (from + to) >> 1, z = between(a || null, b); out[mid] = z; fill(a, z, from, mid - 1); fill(z, b, mid + 1, to) }
  fill(lo, hi, 0, count - 1)
  return out.map((z) => `${n}-${z}`)
}

/** The lines that are there, in order. */
export function lineIds(count, info) {
  const added = [], gone = new Set()
  for (const k of Object.keys(info ?? {})) { if (k[0] === '+') added.push(k.slice(1)); else if (k[0] === '-') gone.add(k.slice(1)) }
  const live = added.filter((id) => isLineId(id) && !gone.has(id)).sort(compareIds), out = []
  let j = 0
  while (j < live.length && split(live[j])[0] === 0) out.push(live[j++])
  for (let i = 1; i <= count; i++) {
    const id = String(i)
    if (!gone.has(id)) out.push(id)
    while (j < live.length && split(live[j])[0] === i) out.push(live[j++])
  }
  while (j < live.length) out.push(live[j++])
  return out
}

/* Ranges, written as two corners such as `1_1:20_3`, with `*` for a side that stays open */

export function rangeIds(ref) {
  if (typeof ref !== 'string') return null
  const [a, b = a] = ref.split(':'), [r1, c1] = a.split('_'), [r2, c2] = b.split('_'), ok = (v) => v === '*' || isLineId(v)
  return [r1, c1, r2, c2].every(ok) ? { r1, c1, r2, c2 } : null
}
const from = (edge, id) => edge === '*' || compareIds(edge, id) <= 0, upTo = (edge, id) => edge === '*' || compareIds(id, edge) <= 0
/** Whether a cell is in a range. An empty row or column id stands for any. */
export const meets = (w, r, c) => (!r || (from(w.r1, r) && upTo(w.r2, r))) && (!c || (from(w.c1, c) && upTo(w.c2, c)))
/** Whether two ranges share a cell. */
export const spans = (a, b) => !!a && !!b && ['r', 'c'].every((x) => (a[`${x}1`] === '*' || b[`${x}2`] === '*' || compareIds(a[`${x}1`], b[`${x}2`]) <= 0) && (b[`${x}1`] === '*' || a[`${x}2`] === '*' || compareIds(b[`${x}1`], a[`${x}2`]) <= 0))

/* Checks. What arrives from a file or another browser is never taken on trust. */

const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const int = (v, least, most, or) => (Number.isFinite(v) ? Math.max(least, Math.min(most, Math.floor(v))) : or)
export const isCellKey = (k) => { const i = k.indexOf('_'); return i > 0 && isLineId(k.slice(0, i)) && isLineId(k.slice(i + 1)) }
const isStyleKey = (k) => { const i = k.indexOf('_'); return i >= 0 && k.length > 1 && (i === 0 || isLineId(k.slice(0, i))) && (i === k.length - 1 || isLineId(k.slice(i + 1))) }
/** The content of a cell: a number, text, true or false, or a formula. Anything else is nothing. */
export function cleanCell(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v === 'string') return v === '' ? undefined : v.slice(0, MAX_TEXT)
  if (typeof v === 'boolean') return v
  return obj(v) && typeof v.f === 'string' && v.f.length <= MAX_FORMULA ? { f: v.f } : undefined
}
const plainPart = (part, map, max) => {
  const out = {}
  let n = 0
  for (const [k, v] of Object.entries(obj(map) ? map : {})) {
    if (n >= max) break
    if (part === 'cells') { const c = isCellKey(k) ? cleanCell(v) : undefined; if (c === undefined) continue; out[k] = c }
    else if (part === 'styles') { if (!isStyleKey(k) || !obj(v)) continue; out[k] = v }
    else if (part === 'merges') { if (!isCellKey(k) || typeof v !== 'string' || !isCellKey(v)) continue; out[k] = v }
    else if (part === 'rowInfo' || part === 'colInfo') { if (!/^[+\-sh]/.test(k) || !isLineId(k.slice(1)) || typeof v !== 'number' || !Number.isFinite(v)) continue; out[k] = v }
    else { if (k.length > 60 || !obj(v)) continue; out[k] = v }
    n++
  }
  return out
}
export function cleanSheet(s, i = 0) {
  const o = obj(s) ? s : {}
  return {
    id: typeof o.id === 'string' && /^[A-Za-z0-9]{8,40}$/.test(o.id) ? o.id : `sheet${String(i).padStart(3, '0')}${Math.random().toString(36).slice(2, 10)}`,
    name: String(o.name ?? '').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 60) || `Sheet ${i + 1}`,
    rows: int(o.rows, 1, MAX_ROWS, 1000), cols: int(o.cols, 1, MAX_COLS, 26),
    ...(typeof o.color === 'string' ? { color: o.color.slice(0, 20) } : {}), ...(o.hidden ? { hidden: true } : {}), ...(o.noGrid ? { noGrid: true } : {}),
    ...(o.freezeRows ? { freezeRows: int(o.freezeRows, 0, 50, 0) } : {}), ...(o.freezeCols ? { freezeCols: int(o.freezeCols, 0, 20, 0) } : {}),
    ...(obj(o.filter) ? { filter: o.filter } : {}),
    ...Object.fromEntries(PARTS.map((p) => [p, plainPart(p, o[p], MAX_CELLS)])),
  }
}
/** Throws with a sentence people can read when something is too large. */
export function cleanSheets(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('The spreadsheet could not be read.')
  if (list.length > MAX_SHEETS) throw new Error(`A spreadsheet can have up to ${MAX_SHEETS} sheets.`)
  const ids = new Set(), names = new Set()
  const out = list.map((s, i) => {
    const c = cleanSheet(s, i)
    while (ids.has(c.id)) c.id += 'x'
    ids.add(c.id)
    for (let n = 2, base = c.name; names.has(c.name.toLowerCase()); n++) c.name = `${base.slice(0, 54)} (${n})`
    names.add(c.name.toLowerCase())
    return c
  })
  if (out.reduce((n, s) => n + Object.keys(s.cells).length, 0) > MAX_CELLS) throw new Error(`A spreadsheet can have up to ${MAX_CELLS.toLocaleString('en')} filled cells.`)
  return out
}

/* Between the shared document and plain data */

const PLAIN = new Set(['id', 'z', ...PARTS])
const fields = (s) => Object.entries(s).filter(([k, v]) => !PLAIN.has(k) && v !== undefined)

export function addSheet(doc, sheet, z) {
  const m = new Y.Map()
  for (const [k, v] of fields(sheet)) m.set(k, v)
  m.set('z', z)
  for (const p of PARTS) m.set(p, new Y.Map(Object.entries(sheet[p] ?? {})))
  doc.getMap('sheets').set(sheet.id, m)
  return m
}
export const sheetOrder = (doc) => [...doc.getMap('sheets').entries()].filter(([, m]) => m instanceof Y.Map).sort(([a, m], [b, n]) => { const x = String(m.get('z') ?? ''), y = String(n.get('z') ?? ''); return x < y ? -1 : x > y ? 1 : a < b ? -1 : 1 })

export function seedSheets({ title, width, height, sheets }) {
  const doc = new Y.Doc()
  doc.transact(() => {
    writeMeta(doc, { title, width, height })
    let z = null
    for (const s of sheets) { z = between(z, null); addSheet(doc, s, z) }
  })
  return doc
}
export function readSheet(id, m) {
  const out = { id }
  m.forEach((v, k) => { if (k !== 'z' && !(v instanceof Y.Map)) out[k] = v })
  for (const p of PARTS) { const part = m.get(p); out[p] = part instanceof Y.Map ? Object.fromEntries(part.entries()) : {} }
  return out
}
export const readSheets = (doc) => sheetOrder(doc).map(([id, m], i) => cleanSheet(readSheet(id, m), i))
export const isSheetDoc = (doc) => doc.getMap('sheets').size > 0

/** Brings the document to this state with as few changes as possible, such as when going back to a version. */
export function writeSheets(doc, next, origin) {
  doc.transact(() => {
    const all = doc.getMap('sheets'), keep = new Set(next.map((s) => s.id))
    for (const id of [...all.keys()]) if (!keep.has(id)) all.delete(id)
    let z = null
    for (const s of next) {
      z = between(z, null)
      const m = all.get(s.id)
      if (!(m instanceof Y.Map)) { addSheet(doc, s, z); continue }
      m.set('z', z)
      const now = Object.fromEntries(fields(s))
      for (const k of [...m.keys()]) if (!PLAIN.has(k) && !(k in now)) m.delete(k)
      for (const [k, v] of Object.entries(now)) if (!equal(m.get(k), v)) m.set(k, v)
      for (const p of PARTS) {
        let part = m.get(p)
        if (!(part instanceof Y.Map)) { part = new Y.Map(); m.set(p, part) }
        const want = s[p] ?? {}
        for (const k of [...part.keys()]) if (!(k in want)) part.delete(k)
        for (const [k, v] of Object.entries(want)) if (!equal(part.get(k), v)) part.set(k, v)
      }
    }
  }, origin)
}
export { readMeta, writeMeta }
