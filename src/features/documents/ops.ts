import { parseColor } from '@/utils/color'
import { safeLink } from './schema'
import type { Sheet } from './geometry'

/** Everything on a page as plain drawing steps, read from the laid out document. PDF pages and thumbnails both draw these. */
export interface TextFont { family: string; css: string; weight: number; italic: boolean; size: number }
export type Op =
  | { type: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { type: 'dot'; x: number; y: number; r: number; color: string; hollow: boolean }
  | { type: 'image'; x: number; y: number; w: number; h: number; img: HTMLImageElement }
  /** `y` is the baseline and `w` the width on screen. `space` is set when more text follows on the line. */
  | { type: 'text'; x: number; y: number; w: number; text: string; font: TextFont; color: string; space: boolean }
  | { type: 'link'; x: number; y: number; w: number; h: number; url: string }
  | { type: 'heading'; y: number; level: number; text: string }

const metrics = new Map<string, { up: number; down: number }>()
let pen: CanvasRenderingContext2D | undefined
/** Ascent and descent at 100 pixels, the way the browser lays out lines. */
export function fontMetrics(f: TextFont): { up: number; down: number } {
  const css = `${f.italic ? 'italic ' : ''}${f.weight} 100px ${f.css}`
  let m = metrics.get(css)
  if (!m) {
    pen ??= document.createElement('canvas').getContext('2d')!
    pen.font = css
    const t = pen.measureText('x')
    metrics.set(css, (m = { up: t.fontBoundingBoxAscent, down: t.fontBoundingBoxDescent }))
  }
  return m
}

const visible = (c: string): boolean => (parseColor(c)?.a ?? 0) > 0
const SKIP = '.doc-gap,.ProseMirror-widget,.ProseMirror-gapcursor,.ProseMirror-separator,.column-resize-handle,.grip,.lost'
const ROMAN: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
export function listLabel(n: number, style: string): string {
  if (style === 'lower-alpha') { let s = ''; for (let k = Math.max(1, n); k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(97 + ((k - 1) % 26)) + s; return `${s}.` }
  if (style === 'lower-roman') { let s = '', k = n; for (const [v, t] of ROMAN) while (k >= v) { s += t; k -= v } return `${s || n}.` }
  return `${n}.`
}

/** `frame` holds the sheets, the text and the strips with headers and footers. */
export function readPages(frame: HTMLElement, sheet: Sheet, pages: number, only?: number): Op[][] {
  const out: Op[][] = Array.from({ length: pages }, () => [])
  const b = frame.getBoundingClientRect()
  const k = b.width / sheet.width || 1
  const X = (v: number) => (v - b.left) / k
  const Y = (v: number) => (v - b.top) / k
  const pageOf = (y: number) => Math.min(pages - 1, Math.max(0, Math.floor(y / sheet.stride)))
  const wanted = (p: number) => only === undefined || p === only
  let inText = true

  const add = (y: number, make: (offset: number) => Op) => { const p = pageOf(y); if (wanted(p)) out[p].push(make(p * sheet.stride)) }
  /** Boxes can run over several pages, so each page gets its own part. */
  const rect = (x: number, y: number, w: number, h: number, color: string, target = out) => {
    if (w <= 0 || h <= 0 || !visible(color)) return
    for (let p = pageOf(y); p <= pageOf(y + h - 0.01); p++) {
      if (!wanted(p)) continue
      const from = p * sheet.stride + (inText ? sheet.top : 0), to = from + (inText ? sheet.textHeight : sheet.height)
      const a = Math.max(y, from - (inText ? 1 : 0)), z = Math.min(y + h, to + (inText ? 1 : 0))
      if (z > a) target[p].push({ type: 'rect', x, y: a - p * sheet.stride, w, h: z - a, color })
    }
  }

  const fontOf = (s: CSSStyleDeclaration): TextFont => ({ family: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), css: s.fontFamily, weight: Number(s.fontWeight) || 400, italic: s.fontStyle !== 'normal', size: parseFloat(s.fontSize) })
  const baseline = (font: TextFont, r: DOMRect) => {
    const m = fontMetrics(font)
    return Y(r.top) + (r.height / k) * (m.up / (m.up + m.down))
  }
  const range = document.createRange()

  const text = (node: Text, el: Element, s: CSSStyleDeclaration) => {
    const value = node.data
    if (!value.trim()) return
    const font = fontOf(s), color = s.color
    const under = el.closest('u,a'), strike = el.closest('s,del')
    if (under || strike) {
      range.selectNodeContents(node)
      for (const r of range.getClientRects()) {
        const y = baseline(font, r), t = Math.max(0.7, font.size / 16)
        const line = (at: number) => add(Y(r.top), (o) => ({ type: 'rect', x: X(r.left), y: at - o, w: r.width / k, h: t, color }))
        if (under) line(y + Math.max(2, font.size * 0.11))
        if (strike) line(y - font.size * 0.28)
      }
    }
    for (const m of value.matchAll(/\S+/g)) {
      const from = m.index, to = from + m[0].length
      range.setStart(node, from)
      range.setEnd(node, to)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0)
      const word = (t: string, r: DOMRect, width: number, space: boolean) =>
        add(Y(r.top) + r.height / k / 2, (o) => ({ type: 'text', x: X(r.left), y: baseline(font, r) - o, w: width / k, text: t, font, color, space }))
      if (rects.length <= 1) { if (rects[0]) word(m[0], rects[0], rects[0].width, /\s/.test(value[to] ?? '')); continue }
      // Mixed writing directions give one word several boxes on the same line.
      if (rects.every((r) => Math.abs(r.top - rects[0].top) < r.height / 2)) {
        const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right))
        word(m[0], new DOMRect(left, rects[0].top, right - left, rects[0].height), right - left, false)
        continue
      }
      // A long word that was broken over two lines.
      let run = '', start: DOMRect | null = null, end: DOMRect | null = null
      const flush = () => { if (run && start && end) word(run, start, end.right - start.left, false); run = '' }
      for (let i = from; i < to;) {
        const n = value.codePointAt(i)! > 0xffff ? 2 : 1
        range.setStart(node, i)
        range.setEnd(node, i + n)
        const r = [...range.getClientRects()].at(-1)
        if (r) {
          if (!run || !start || Math.abs(r.top - start.top) > r.height / 2) { flush(); start = r }
          run += value.slice(i, i + n)
          end = r
        }
        i += n
      }
      flush()
    }
  }

  const marker = (li: Element, s: CSSStyleDeclaration) => {
    const first = li.querySelector('p,h1,h2,h3,h4')
    if (!first) return
    const walker = document.createTreeWalker(first, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode() as Text | null
    while (node && (!node.length || node.parentElement?.closest(SKIP))) node = walker.nextNode() as Text | null
    const font = fontOf(s), left = X(li.getBoundingClientRect().left)
    let y: number
    if (node) {
      range.setStart(node, 0)
      range.setEnd(node, 1)
      const r = range.getClientRects()[0] ?? first.getBoundingClientRect()
      y = baseline(fontOf(getComputedStyle(node.parentElement!)), r)
    } else y = Y(first.getBoundingClientRect().top) + font.size * 1.15
    const style = s.listStyleType, color = s.color
    if (style === 'disc' || style === 'circle' || style === 'square') {
      const up = fontMetrics(font).up * font.size / 100, r = (up * 2 / 3 + 1) / 4
      const cx = left - 8 - r, cy = y - up * 0.32
      add(y, (o) => style === 'square' ? { type: 'rect', x: cx - r * 0.85, y: cy - r * 0.85 - o, w: r * 1.7, h: r * 1.7, color } : { type: 'dot', x: cx, y: cy - o, r, color, hollow: style === 'circle' })
      return
    }
    if (style === 'none') return
    const list = li.parentElement as HTMLOListElement
    const label = listLabel((list.start || 1) + [...list.children].filter((c) => c.tagName === 'LI').indexOf(li), style)
    pen ??= document.createElement('canvas').getContext('2d')!
    fontMetrics(font)
    pen.font = `${font.weight} ${font.size}px ${font.css}`
    const w = pen.measureText(label).width
    add(y, (o) => ({ type: 'text', x: left - w - pen!.measureText(' ').width, y: y - o, w, text: label, font, color, space: true }))
  }

  const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const
  const borders = (el: Element, s: CSSStyleDeclaration, target: Op[][], centred: boolean) => {
    const r = el.getBoundingClientRect()
    const x = X(r.left), y = Y(r.top), w = r.width / k, h = r.height / k
    for (const side of SIDES) {
      const t = parseFloat(s[`border${side}Width`]), c = s[`border${side}Color`]
      if (!t || s[`border${side}Style`] === 'none') continue
      const half = centred ? t / 2 : 0
      if (side === 'Left') rect(x - half, y - half, t, h + half * 2, c, target)
      else if (side === 'Right') rect(x + w - t + half, y - half, t, h + half * 2, c, target)
      else if (side === 'Top') rect(x - half, y - half, w + half * 2, t, c, target)
      else rect(x - half, y + h - t + half, w + half * 2, t, c, target)
    }
  }

  const visit = (el: Element, lines: Op[][]): void => {
    if (el.matches(SKIP) || el.tagName === 'STYLE') return
    const s = getComputedStyle(el), tag = el.tagName
    if (/^H[1-4]$/.test(tag) && el.textContent?.trim()) {
      const at = Y(el.getBoundingClientRect().top) + parseFloat(s.paddingTop)
      // A gap inside the block would report the page before.
      add(at + 1, (o) => ({ type: 'heading', y: at - o, level: Number(tag[1]), text: el.textContent!.trim() }))
    }
    if (tag === 'IMG') {
      const img = el as HTMLImageElement
      const r = img.getBoundingClientRect()
      if (img.naturalWidth && r.width) add(Y(r.top) + r.height / k / 2, (o) => ({ type: 'image', x: X(r.left), y: Y(r.top) - o, w: r.width / k, h: r.height / k, img }))
      return
    }
    if (tag === 'HR') { const r = el.getBoundingClientRect(); rect(X(r.left), Y(r.top) + 13.3, r.width / k, 1, '#d0c6de'); return }
    const cell = tag === 'TD' || tag === 'TH'
    if (cell || visible(s.backgroundColor)) {
      if (visible(s.backgroundColor) && !el.classList.contains('doc')) for (const r of cell ? [el.getBoundingClientRect()] : el.getClientRects()) rect(X(r.left), Y(r.top), r.width / k, r.height / k, s.backgroundColor)
    }
    if (cell) borders(el, s, lines, true)
    else if (tag === 'BLOCKQUOTE') borders(el, s, out, false)
    if (tag === 'LI') marker(el, s)
    if (tag === 'A') {
      const url = safeLink(el.getAttribute('href') ?? '')
      if (url) for (const r of el.getClientRects()) if (r.width) add(Y(r.top) + r.height / k / 2, (o) => ({ type: 'link', x: X(r.left), y: Y(r.top) - o, w: r.width / k, h: r.height / k, url }))
    }
    const own: Op[][] = tag === 'TABLE' ? out.map(() => []) : lines
    for (const child of el.childNodes) {
      if (child instanceof Text) text(child, el, s)
      else if (child instanceof Element) visit(child, own)
    }
    if (tag === 'TABLE') own.forEach((ops, i) => out[i].push(...ops))
  }

  const root = frame.querySelector('.doc')
  if (root) visit(root, out)
  inText = false
  // Strips are white paper on screen; only their text belongs in the file.
  for (const strip of frame.querySelectorAll('[data-strips] [data-part]')) for (const line of strip.children) visit(line, out)
  return out
}

/** Draws one page on a canvas, for the picture on project cards. */
export function paintPage(ops: Op[], sheet: Sheet, width: number): HTMLCanvasElement {
  const k = width / sheet.width
  const c = document.createElement('canvas')
  c.width = Math.round(width)
  c.height = Math.round(sheet.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.scale(k, k)
  g.fontKerning = 'none'
  for (const o of ops) {
    if (o.type === 'rect') { g.fillStyle = o.color; g.fillRect(o.x, o.y, o.w, o.h) }
    else if (o.type === 'dot') { g.beginPath(); g.arc(o.x, o.y, o.r, 0, 7); if (o.hollow) { g.strokeStyle = o.color; g.lineWidth = 1; g.stroke() } else { g.fillStyle = o.color; g.fill() } }
    else if (o.type === 'image') g.drawImage(o.img, o.x, o.y, o.w, o.h)
    else if (o.type === 'text') { g.fillStyle = o.color; g.font = `${o.font.italic ? 'italic ' : ''}${o.font.weight} ${o.font.size}px ${o.font.css}`; g.fillText(o.text, o.x, o.y) }
  }
  return c
}
