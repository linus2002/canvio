/**
 * How the pages of a project live in a shared document. The browser and the server both use this file.
 *
 *   meta   title, width, height, print (settings for a printed piece, as text)
 *   pages  page id -> { z, name, background, ..., objects: element id -> { z, left, top, fill, ... } }
 *
 * Every property is its own entry, so two people changing different things on one element both keep
 * their change. `z` holds the order as a sortable string, so moving one thing never rewrites the rest.
 */
import { cleanPlay } from './play.mjs'
import { cleanPrint } from './print.mjs'
import * as Y from 'yjs'

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** A string that sorts between two others. The random tail keeps two people from making the same one. */
export function between(a, b) {
  let out = ''
  for (let i = 0; ; i++) {
    const lo = a && i < a.length ? DIGITS.indexOf(a[i]) : 0
    const hi = b && i < b.length ? DIGITS.indexOf(b[i]) : 62
    if (hi - lo > 1) { out += DIGITS[lo + Math.max(1, Math.min(hi - lo - 1, Math.floor((hi - lo) / 2)))]; break }
    out += DIGITS[lo]
    // Once below the upper bound, only the lower one still matters.
    if (hi > lo) b = null
  }
  // The last digit is never 0, so there is always room underneath.
  return out + DIGITS[1 + Math.floor(Math.random() * 61)] + DIGITS[1 + Math.floor(Math.random() * 61)]
}

/** Which of these keys can stay. The rest need new ones to give the wanted order. */
export function keepers(keys) {
  const tails = [], prev = new Array(keys.length).fill(-1)
  keys.forEach((k, i) => {
    if (k === undefined) return
    let lo = 0, hi = tails.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (keys[tails[mid]] < k) lo = mid + 1; else hi = mid }
    prev[i] = lo ? tails[lo - 1] : -1
    tails[lo] = i
  })
  const keep = new Set()
  for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]) keep.add(i)
  return keep
}

function setOrder(ids, map) {
  const keys = ids.map((id) => map.get(id)?.get('z')), keep = keepers(keys)
  let before = null
  ids.forEach((id, i) => {
    if (!keep.has(i)) {
      let after = null
      for (let j = i + 1; j < ids.length; j++) if (keep.has(j)) { after = keys[j]; break }
      keys[i] = between(before, after)
      map.get(id).set('z', keys[i])
    }
    before = keys[i]
  })
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
const PLAIN = new Set(['objects', 'id'])

/** Writes `next` as an edit of `text`, given that whoever typed it was looking at `was`. Text that arrived meanwhile stays. */
export function editText(text, was, next) {
  if (was === next) return
  let a = 0
  while (a < was.length && a < next.length && was[a] === next[a]) a++
  let e = 0
  while (e < was.length - a && e < next.length - a && was[was.length - 1 - e] === next[next.length - 1 - e]) e++
  const now = text.toString()
  const cut = was.slice(a, was.length - e), add = next.slice(a, next.length - e)
  let at = a, len = cut.length
  if (now !== was) {
    let p = 0
    while (p < was.length && p < now.length && was[p] === now[p]) p++
    let s = 0
    while (s < was.length - p && s < now.length - p && was[was.length - 1 - s] === now[now.length - 1 - s]) s++
    // Places before the other change stay, places after it move along, places inside it go to its end.
    const move = (i) => (i <= p ? i : i >= was.length - s ? i + now.length - was.length : now.length - s)
    at = move(a)
    len = Math.max(0, move(a + cut.length) - at)
    if (now.slice(at, at + len) !== cut) len = 0
  }
  if (len) text.delete(at, len)
  if (add) text.insert(at, add)
}

function writeFields(map, was, next) {
  for (const k of new Set([...Object.keys(was ?? {}), ...Object.keys(next)])) {
    if (PLAIN.has(k) || k === 'z') continue
    const a = was?.[k], b = next[k]
    if (same(a, b)) continue
    if (k === 'text' && typeof b === 'string') {
      const t = map.get('text')
      if (t instanceof Y.Text) editText(t, typeof a === 'string' ? a : t.toString(), b)
      else map.set('text', new Y.Text(b))
    } else if (b === undefined) map.delete(k)
    else map.set(k, b)
  }
}

function newMap(value) {
  const m = new Y.Map()
  for (const [k, v] of Object.entries(value)) if (!PLAIN.has(k) && v !== undefined) m.set(k, k === 'text' && typeof v === 'string' ? new Y.Text(v) : v)
  return m
}

/** Things inside groups travel with the group, as one value. */
const inside = (o) => (o.objects ? { ...o, parts: o.objects } : o)

/**
 * Brings the shared pages from `was` to `next`. Only what differs between those two is written, so
 * changes other people made in the meantime are left alone.
 */
export function writePages(doc, was, next, origin) {
  doc.transact(() => {
    const pages = doc.getMap('pages')
    const old = new Map(was.map((p) => [p.id, p]))
    const kept = new Set(next.map((p) => p.id))
    for (const p of was) if (!kept.has(p.id)) pages.delete(p.id)
    let fresh = false
    for (const p of next) {
      const before = old.get(p.id)
      if (before === p) continue
      let m = pages.get(p.id)
      if (!m) {
        // Someone else deleted this page while it was being changed here. Their choice stands.
        if (before) continue
        m = newMap(p)
        m.set('objects', new Y.Map())
        pages.set(p.id, m)
        fresh = true
      } else writeFields(m, before, p)
      if (before?.objects !== p.objects) writeObjects(m.get('objects'), before?.objects ?? [], p.objects)
    }
    const ids = next.map((p) => p.id).filter((id) => pages.has(id))
    if (fresh || !same(was.map((p) => p.id).filter((id) => kept.has(id)), ids)) setOrder(ids, pages)
  }, origin)
}

function writeObjects(map, was, next) {
  const old = new Map(was.map((o) => [o.id, o])), kept = new Set(next.map((o) => o.id))
  for (const o of was) if (!kept.has(o.id)) map.delete(o.id)
  let fresh = false
  for (const o of next) {
    const before = old.get(o.id)
    if (before === o) continue
    const m = map.get(o.id)
    if (m) writeFields(m, before && inside(before), inside(o))
    else if (!before) { map.set(o.id, newMap(inside(o))); fresh = true }
  }
  const ids = next.map((o) => o.id).filter((id) => map.has(id))
  if (fresh || !same(was.map((o) => o.id).filter((id) => kept.has(id)), ids)) setOrder(ids, map)
}

const sorted = (map) => [...map.entries()].filter(([, m]) => m instanceof Y.Map).sort(([a, m], [b, n]) => {
  const x = String(m.get('z') ?? ''), y = String(n.get('z') ?? '')
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : 1
})
function plain(id, m) {
  const out = { id }
  m.forEach((v, k) => { if (k !== 'z' && k !== 'objects' && k !== 'parts') out[k] = v instanceof Y.Text ? v.toString() : v })
  const parts = m.get('parts')
  if (parts) out.objects = parts
  return out
}

const PAGE = { name: 'Page', background: { type: 'color', color: '#ffffff' }, notes: '', transition: 'none', duration: 5 }

/**
 * The shared pages as ordinary page data. Everything equal to `old` is returned as the very same
 * object, which is how the editor knows what it can leave on the canvas.
 */
export function readPages(doc, old = []) {
  const before = new Map(old.map((p) => [p.id, p]))
  const out = sorted(doc.getMap('pages')).map(([id, m]) => {
    const was = before.get(id), objs = m.get('objects')
    const had = new Map((was?.objects ?? []).map((o) => [o.id, o]))
    const list = objs instanceof Y.Map ? sorted(objs).map(([oid, om]) => { const o = plain(oid, om); const h = had.get(oid); return h && equal(h, o) ? h : o }).filter((o) => typeof o.type === 'string') : []
    const objects = was && was.objects.length === list.length && list.every((o, i) => o === was.objects[i]) ? was.objects : list
    const page = { ...PAGE, ...plain(id, m), objects }
    return was && was.objects === objects && equal({ ...was, objects: 0 }, { ...page, objects: 0 }) ? was : page
  })
  return out.length === old.length && out.every((p, i) => p === old[i]) ? old : out
}

/** Equal whatever order the properties are in. Missing and undefined count as the same. */
export function equal(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => equal(v, b[i]))
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!equal(a[k], b[k])) return false
  return true
}

export function readMeta(doc) {
  const m = doc.getMap('meta')
  const print = readSpec(m.get('print'), cleanPrint), play = readSpec(m.get('play'), cleanPlay)
  return { title: String(m.get('title') ?? 'Untitled'), width: Number(m.get('width')) || 1080, height: Number(m.get('height')) || 1080, ...(print ? { print } : {}), ...(play ? { play } : {}) }
}
/** Print and interactive settings are one value each, kept as text. What is not valid counts as none. */
const SPECS = { print: cleanPrint, play: cleanPlay }
function readSpec(text, clean) { try { return text ? clean(JSON.parse(text)) : null } catch { return null } }
export function writeMeta(doc, patch, origin) {
  doc.transact(() => { const m = doc.getMap('meta'); for (const [k, x] of Object.entries(patch)) { const clean = SPECS[k], v = clean && x !== undefined ? (x ? JSON.stringify(clean(x)) : '') : x; if (v !== undefined && (m.get(k) ?? (clean ? '' : undefined)) !== v) m.set(k, v) } }, origin)
}

/** A new shared document holding these pages. */
export function seed(content) {
  const doc = new Y.Doc()
  writeMeta(doc, { title: content.title, width: content.width, height: content.height, print: content.print, play: content.play })
  writePages(doc, [], content.pages)
  return doc
}
