/**
 * Finds where pages end. It reads the laid out document once, without any gaps in it, and walks down the blocks adding up
 * how far each break pushes the rest. The editor and every export use the same result, so page breaks match everywhere.
 */
export interface Break {
  /** The gap goes right before this element, or before a character inside a paragraph. */
  at: Element | { node: Text; offset: number }
  height: number
  kind: 'block' | 'row' | 'text'
  columns?: number
  /** Lines shorter than the gap need it inline, so the line above keeps its justification. */
  inline?: boolean
}
export interface Paged { breaks: Break[]; pages: number }

interface Flow {
  page: number
  shift: number
  /** Page breaks asked for and not yet made. Two in a row leave a page empty. */
  force: number
  /** Headings at the end of the page so far. They move along with the text they introduce. */
  held: { at: Element; top: number; kind: Break['kind']; columns?: number } | null
}
interface Anchor { el: Element; kind: Break['kind']; columns?: number }

const LEAF = /^(P|H[1-6]|PRE)$/
const EPS = 0.75
const skip = (el: Element): boolean =>
  el.classList.contains('doc-gap') || el.classList.contains('ProseMirror-widget') || el.classList.contains('ProseMirror-gapcursor') || el.tagName === 'COLGROUP' || el.tagName === 'BR'
const blocks = (el: Element): Element[] => [...el.children].filter((c) => !skip(c))

export function paginate(root: HTMLElement, pageHeight: number, stride: number, scale = 1): Paged {
  const breaks: Break[] = []
  const base = root.getBoundingClientRect().top
  const y = (v: number) => (v - base) / scale
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: y(r.top), bottom: y(r.bottom) } }
  const pad = (el: Element) => parseFloat(getComputedStyle(el).paddingBottom) || 0

  const limit = (f: Flow) => f.page * stride + pageHeight + EPS
  const fresh = (f: Flow, top: number) => top + f.shift <= f.page * stride + EPS
  const push = (f: Flow, at: Break['at'], top: number, extra: Pick<Break, 'kind' | 'columns' | 'inline'>, pages = 1) => {
    f.page += pages
    const height = f.page * stride - (top + f.shift)
    f.shift += height
    f.held = null
    breaks.push({ at, height, kind: extra.kind, columns: extra.columns, inline: extra.inline })
  }

  /** Moves on to the next page when `bottom` does not fit. Returns false when the block is already at the top of one. */
  const settle = (f: Flow, a: Anchor, top: number, bottom: number): boolean => {
    if (f.force) { const n = f.force; f.force = 0; push(f, a.el, top, a, n) }
    if (bottom + f.shift <= limit(f)) return true
    if (f.held && !fresh(f, f.held.top)) {
      const h = f.held
      push(f, h.at, h.top, h)
      if (bottom + f.shift <= limit(f)) return true
    }
    if (fresh(f, top)) return false
    push(f, a.el, top, a)
    return bottom + f.shift <= limit(f)
  }

  const text = (el: Element, a: Anchor, f: Flow) => {
    const { top, bottom } = box(el)
    const end = bottom - pad(el)
    if (!f.force && end + f.shift <= limit(f)) return
    const lines = lineTops(el, y)
    let first = 0
    for (;;) {
      const left = lines.length - first
      if (first === 0) {
        // Two lines have to fit on each side of a break, or the paragraph moves as a whole.
        const least = left <= 3 ? end : (lines[2] ?? end)
        if (settle(f, a, top, least) && end + f.shift <= limit(f)) return
      } else if (end + f.shift <= limit(f)) return
      let fit = 0
      while (fit < left && (lines[first + fit + 1] ?? end) + f.shift <= limit(f)) fit++
      if (fit >= left) return
      if (left - fit < 2 && fit > 2) fit = left - 2
      fit = Math.max(1, fit)
      if (first + fit >= lines.length) return
      first += fit
      const at = charAt(el, lines[first], y)
      if (!at) return
      const line = parseFloat(getComputedStyle(el).lineHeight) || 0
      const gap = (f.page + 1) * stride - (lines[first] + f.shift)
      push(f, at, lines[first], { kind: 'text', inline: gap >= line })
    }
  }

  const rows = (table: HTMLTableElement, anchor: Anchor, f: Flow) => {
    const columns = Math.max(1, ...[...table.rows].map((r) => [...r.cells].reduce((n, c) => n + (r.classList.contains('doc-gap') ? 0 : c.colSpan), 0)))
    const list = [...table.rows].filter((r) => !skip(r))
    for (let i = 0; i < list.length; i++) {
      const start = i
      // Rows tied together by a tall cell stay together.
      let last = i
      for (let j = i; j <= last && j < list.length; j++) for (const c of list[j].cells) last = Math.max(last, Math.min(list.length - 1, j + c.rowSpan - 1))
      i = last
      const a: Anchor = start === 0 ? anchor : { el: list[start], kind: 'row', columns }
      const top = box(start === 0 ? table : list[start]).top, bottom = box(list[last]).bottom
      const held = f.held, page0 = f.page
      if (bottom - top <= pageHeight + EPS || last > start) {
        settle(f, a, top, bottom)
        if (bottom + f.shift > limit(f)) f.page = Math.floor((bottom + f.shift) / stride)
        // A heading row is no use alone at the foot of a page.
        const heading = start === 0 && [...list[start].cells].every((c) => c.tagName === 'TH')
        f.held = !heading ? null : held && f.page === page0 ? held : { at: a.el, top, kind: a.kind, columns: a.columns }
        continue
      }
      // Taller than a page: every cell runs on by itself, and the row ends where the longest one does.
      const cells = [...list[start].cells]
      settle(f, a, top, top + Math.min(pageHeight * 0.2, bottom - top))
      f.held = null
      let page = f.page, end = 0
      for (const c of cells) {
        const own: Flow = { ...f, held: null }
        flow(c, own)
        const inner = blocks(c).at(-1)
        const stop = (inner ? box(inner).bottom : box(c).top) + own.shift + pad(c)
        if (stop > end) end = stop
        page = Math.max(page, own.page)
      }
      f.page = page
      f.shift = Math.max(f.shift, end - bottom)
    }
  }

  /** `outer` is the list or quote this is the first part of: a gap has to go before all of it. */
  const flow = (parent: Element, f: Flow, outer?: Anchor) => {
    blocks(parent).forEach((el, i) => {
      const a: Anchor = i === 0 && outer ? outer : { el, kind: 'block' }
      const table = el.tagName === 'TABLE' ? el : el.classList.contains('tableWrapper') ? el.querySelector('table') : null
      if (table) { rows(table as HTMLTableElement, a, f); return }
      if (el.classList.contains('doc-break')) { f.force++; f.held = null; return }
      if (LEAF.test(el.tagName)) {
        const heading = el.tagName[0] === 'H'
        const wasHeld = f.held, page = f.page
        text(el, a, f)
        const { top } = box(el)
        f.held = heading ? (wasHeld && f.page === page ? wasHeld : { at: a.el, top, kind: a.kind, columns: a.columns }) : null
        return
      }
      if (el.tagName === 'FIGURE' || el.tagName === 'HR' || !blocks(el).length) {
        const { top, bottom } = box(el)
        settle(f, a, top, bottom - pad(el))
        f.held = null
        return
      }
      flow(el, f, a)
    })
  }

  const f: Flow = { page: 0, shift: 0, force: 0, held: null }
  flow(root, f)
  f.page += f.force
  return { breaks, pages: f.page + 1 }
}

/** Top of every line. Text that sits higher or lower on a line, or is larger, still counts as one line. */
function lineTops(el: Element, y: (v: number) => number): number[] {
  const range = document.createRange()
  range.selectNodeContents(el)
  const lines: { top: number; bottom: number }[] = []
  for (const r of range.getClientRects()) {
    if (!r.height) continue
    const top = y(r.top), bottom = y(r.bottom), mid = (top + bottom) / 2
    const last = lines.at(-1)
    if (last && mid < last.bottom && mid > last.top) { last.top = Math.min(last.top, top); last.bottom = Math.max(last.bottom, bottom) } else if (!last || top > last.top) lines.push({ top, bottom })
  }
  const start = y(el.getBoundingClientRect().top) + (parseFloat(getComputedStyle(el).paddingTop) || 0)
  return lines.map((l, i) => (i ? (lines[i - 1].bottom + l.top) / 2 : start))
}

/** The first character on the line that starts at `top`. */
function charAt(el: Element, top: number, y: (v: number) => number): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('.doc-gap') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) })
  const range = document.createRange()
  const below = (node: Text, i: number): boolean => {
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    const all = range.getClientRects()
    const r = all[all.length - 1]
    return !!r && (y(r.top) + y(r.bottom)) / 2 > top
  }
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!n.length || !below(n, n.length - 1)) continue
    let lo = 0, hi = n.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (below(n, mid)) hi = mid; else lo = mid + 1 }
    return { node: n, offset: lo }
  }
  return null
}

export function gapElement(b: Pick<Break, 'kind' | 'height' | 'columns' | 'inline'>): HTMLElement {
  const h = `${Math.max(0, b.height)}px`
  if (b.kind === 'row') {
    const tr = document.createElement('tr')
    tr.className = 'doc-gap'
    const td = tr.appendChild(document.createElement('td'))
    td.colSpan = b.columns ?? 1
    td.style.height = h
    tr.contentEditable = 'false'
    return tr
  }
  const el = document.createElement(b.kind === 'text' ? 'span' : 'div')
  el.className = 'doc-gap'
  el.style.height = h
  if (b.kind === 'text' && !b.inline) el.dataset.block = ''
  el.contentEditable = 'false'
  return el
}

/** For views that nobody edits. */
export function insertGaps(breaks: Break[]): void {
  // Last first, so that splitting a text node leaves the earlier positions alone.
  for (const b of [...breaks].reverse()) {
    const gap = gapElement(b)
    if (b.at instanceof Element) b.at.before(gap)
    else if (b.at.offset === 0) b.at.node.before(gap)
    else b.at.node.splitText(b.at.offset).before(gap)
  }
}
