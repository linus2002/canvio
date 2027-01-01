import { Circle, FabricImage, Path, Rect, Textbox, type FabricObject } from 'fabric'
import { canGrade, gapText } from '@shared/player.mjs'
import type { BlockSpec, QuestionBlock } from '@/types'

/* The drawings of the blocks made of words. They follow the measures in the player's own style, in which every length
   is a share of the letter size, so a page looks the same here as when it is played. */

type Worded = Exclude<BlockSpec, { kind: 'video' } | { kind: 'audio' }>
interface Say { size?: number; weight?: number; lh?: number; x?: number; width?: number; fill?: string; align?: 'left' | 'center' | 'right'; opacity?: number }

export function drawSheet(b: Worded, pictures: Map<string, HTMLImageElement>): { list: FabricObject[]; h: number } {
  const e = b.size, list: FabricObject[] = [], W = b.w - 2 * e
  let y = e
  /** Writes words with the middle of their first line where a browser would put it. Gives back the height they take. */
  const say = (text: string, top: number, o: Say = {}): number => {
    const fs = e * (o.size ?? 1), lh = o.lh ?? 1.35, t = new Textbox(text || ' ', { left: e + (o.x ?? 0), top: top + ((lh - 1.13) / 2) * fs, width: Math.max(fs, o.width ?? W), fontSize: fs, fontFamily: 'Poppins', fontWeight: o.weight ?? 400, lineHeight: lh / 1.13, fill: o.fill ?? b.ink, textAlign: o.align ?? 'left', opacity: o.opacity ?? 1, splitByGrapheme: false })
    list.push(t)
    return t.textLines.length * fs * lh
  }
  const frame = (x: number, top: number, w: number, h: number, r: number, o: Record<string, unknown> = {}) => list.push(new Rect({ left: e + x, top, width: w, height: h, rx: r, ry: r, fill: 'transparent', stroke: b.ink, strokeWidth: 0.07 * e, opacity: 0.45, ...o }))
  const tint = (x: number, top: number, w: number, h: number, r: number, k: number, fill = b.color) => list.push(new Rect({ left: e + x, top, width: w, height: h, rx: r, ry: r, fill, opacity: k, strokeWidth: 0 }))
  const line = (d: string, cx: number, cy: number, s: number, stroke = b.ink) => list.push(new Path(d, { left: cx, top: cy, originX: 'center', originY: 'center', scaleX: s / 24, scaleY: s / 24, fill: '', stroke, strokeWidth: 2, strokeLineCap: 'round', strokeLineJoin: 'round' }))
  const DOWN = 'M6 9l6 6 6-6', UP = 'M6 15l6-6 6 6'
  /** A button as wide as its words. */
  const press = (text: string, x: number, top: number, solid: boolean): number => {
    const t = new Textbox(text, { width: 9999, fontSize: e, fontFamily: 'Poppins', fontWeight: solid ? 600 : 500 }), w = t.calcTextWidth() + e * (solid ? 2.4 : 2)
    if (solid) tint(x, top, w, 2.5 * e, 0.55 * e, 1); else frame(x, top, w, 2.5 * e, 0.55 * e, { opacity: 1 })
    say(text, top + 0.575 * e, { x, width: w, weight: solid ? 600 : 500, align: 'center', fill: solid ? onColor(b.color) : b.ink })
    return w
  }
  const title = () => { if (b.title) y += say(b.title, y, { size: 1.12, weight: 600, lh: 1.28 }) }
  const field = (x: number, top: number, w: number, h: number, text = '', pick = false) => { frame(x, top, w, h, 0.5 * e, { fill: '#ffffff', stroke: '#8a8094', opacity: 1 }); if (text) say(text, top + 0.6 * e, { x: x + 0.7 * e, width: w - 2 * e, fill: '#5f5570' }); if (pick) line(DOWN, e + x + w - 1.1 * e, top + 1.3 * e, e, '#1b1226') }

  if (b.kind === 'question') question(b)
  else if (b.kind === 'finish') {
    title()
    y += 0.25 * e + say('How many questions have been answered', y + 0.25 * e, { size: 0.82, opacity: 0.85 })
    press(b.button || 'Finish', 0, y + 0.75 * e, true)
    y += 3.25 * e
  } else if (b.kind === 'flash') {
    title()
    const top = y + 0.7 * e, end = Math.max(top + 6.5 * e, b.h - e - 6.4 * e), h = end - top, first = b.cards[0], t = new Textbox(first?.front || 'No cards yet', { width: W - 2 * e, fontSize: 1.15 * e, fontFamily: 'Poppins', fontWeight: 500 }), th = t.textLines.length * 1.15 * 1.35 * e
    tint(0, top, W, h, 0.8 * e, 0.09); frame(0, top, W, h, 0.8 * e, { opacity: 0.35 })
    say(first?.front || 'No cards yet', top + (h - th - 0.96 * e) / 2, { x: e, width: W - 2 * e, size: 1.15, weight: 500, align: 'center' })
    say('Press to turn it over', top + (h + th - 0.96 * e) / 2, { x: e, width: W - 2 * e, size: 0.71, align: 'center', opacity: 0.85 })
    y = end + 0.7 * e
    tint(0, y, 2 * e, 2 * e, 0.4 * e, 0.12); line('M15 18l-6-6 6-6', 2 * e, y + e, e); tint(W - 2 * e, y, 2 * e, 2 * e, 0.4 * e, 0.12); line('M9 18l6-6-6-6', e + W - e, y + e, e)
    say(`Card 1 of ${b.cards.length}`, y + 0.43 * e, { x: 2 * e, width: W - 4 * e, size: 0.85, align: 'center' })
    y += 2.7 * e
    const w = press('Still learning', 0, y, false); press('I know it', w + 0.5 * e, y, true)
    y += 2.5 * e
  } else if (b.kind === 'fold') {
    if (b.title) { title(); y += 0.6 * e }
    b.items.forEach((x, i) => {
      if (i) y += 0.5 * e
      const at = list.length, h = say(x.title, y + 0.65 * e, { x: 1.9 * e, width: W - 2.8 * e, weight: 600 }) + 1.3 * e
      list.splice(at, 0, new Rect({ left: e, top: y, width: W, height: h, rx: 0.6 * e, ry: 0.6 * e, fill: 'transparent', stroke: b.ink, strokeWidth: 0.07 * e, opacity: 0.4 }))
      line('M9 18l6-6-6-6', 2.2 * e, y + 1.32 * e, e, b.color)
      y += h
    })
  } else if (b.kind === 'stat') {
    const n = numberWords(b, b.value), fs = 3.4 * e, h = 3.4 * 1.05 * e + 1.35 * e, top = Math.max(e, (b.h - h) / 2)
    say(n, top, { size: fs / e, weight: 600, lh: 1.05, fill: b.color, align: 'center' })
    y = top + 3.57 * e + say(b.title, top + 3.57 * e, { align: 'center' })
  } else if (b.kind === 'chart') {
    title()
    if (b.rows.some((r) => r.note)) y += 0.25 * e + say('Point at a bar, or tap it, to read more.', y + 0.25 * e, { size: 0.82, opacity: 0.85 })
    y += 0.8 * e
    const most = Math.max(1e-9, ...b.rows.map((r) => r.value)), n = Math.max(1, b.rows.length), H = Math.max(b.shape === 'bar' ? n * 1.7 * e : 8 * e, b.h - e - y)
    b.rows.forEach((r, i) => {
      const words = `${r.value.toLocaleString()}${b.unit}`
      if (b.shape === 'bar') {
        const slot = H / n, top = y + i * slot + slot / 2, x = W * 0.3 + 0.6 * e, room = W - x, w = Math.max(0.1 * e, (r.value / most) * 0.78 * room)
        say(r.label, top - 0.53 * e, { size: 0.78, width: W * 0.3 }); frame(x, top - 0.9 * e, 0.07 * e, 1.8 * e, 0, { fill: b.ink, strokeWidth: 0, opacity: 0.4 })
        tint(x, top - 0.575 * e, w, 1.15 * e, 0.2 * e, 1); say(words, top - 0.54 * e, { x: x + w + 0.4 * e, width: room - w, size: 0.8, weight: 600 })
      } else {
        const gap = W * 0.03, cw = (W - gap * (n - 1)) / n, x = i * (cw + gap), base = y + H - 1.1 * e, tall = Math.max(0.1 * e, (r.value / most) * 0.86 * (H - 2.3 * e)), w = Math.min(3.2 * e, cw * 0.7)
        tint(x + (cw - w) / 2, base - tall, w, tall, 0.2 * e, 1); say(words, base - tall - 1.1 * e, { x, width: cw, size: 0.8, weight: 600, align: 'center' })
        frame(x, base, cw, 0.07 * e, 0, { fill: b.ink, strokeWidth: 0, opacity: 0.4 }); say(r.label, base + 0.05 * e, { x, width: cw, size: 0.78, align: 'center' })
      }
    })
    y += H
  } else {
    title()
    y += 0.25 * e + say(b.by === 'page' ? 'Your pages are listed here' : 'Your sections are listed here', y + 0.25 * e, { size: 0.82, opacity: 0.85 })
    tint(0, y + 0.6 * e, W, 0.5 * e, 0.25 * e, 0.18, b.ink); tint(0, y + 0.6 * e, W / 3, 0.5 * e, 0.25 * e, 1)
    y += 2 * e
    for (let i = 0; i < 3; i++) {
      tint(0, y, W, 2.5 * e, 0.5 * e, 0.08)
      list.push(new Circle({ left: 1.8 * e, top: y + 0.5 * e, radius: 0.72 * e, fill: i ? 'transparent' : '#14683c', stroke: i ? b.ink : '#14683c', strokeWidth: 0.1 * e }))
      if (!i) line('M5 12l5 5L20 7', 2.55 * e, y + 1.25 * e, 0.9 * e, '#ffffff')
      say(`${b.by === 'page' ? 'Page' : 'Section'} ${i + 1}`, y + 0.575 * e, { x: 3 * e, width: W - 3.8 * e })
      y += 2.9 * e
    }
    y -= 0.4 * e
  }
  // Nothing may stick out, or the whole drawing would grow to hold it.
  return { list, h: Math.ceil(b.kind === 'question' ? y + e : Math.max(b.h, y + e)) }

  function question(q: QuestionBlock): void {
    y += say(q.title + (q.required ? ' *' : ''), y, { size: 1.12, weight: 600, lh: 1.28 })
    if (q.hint) y += 0.25 * e + say(q.hint, y + 0.25 * e, { size: 0.82, opacity: 0.85 })
    y += 0.75 * e
    const options = q.options ?? []
    if (q.type === 'one' || q.type === 'many') {
      const withPictures = options.some((o) => o.assetId), cw = (W - 0.5 * e) / 2
      const mark = (x: number, top: number) => list.push(q.type === 'one' ? new Circle({ left: e + x, top, radius: 0.5 * e, fill: '#ffffff', stroke: '#6d6478', strokeWidth: 0.08 * e }) : new Rect({ left: e + x, top, width: e, height: e, rx: 0.15 * e, ry: 0.15 * e, fill: '#ffffff', stroke: '#6d6478', strokeWidth: 0.08 * e }))
      if (!withPictures) options.forEach((o, i) => {
        if (i) y += 0.5 * e
        const at = list.length, h = Math.max(2.6 * e, say(o.text, y + 0.625 * e, { x: 2.55 * e, width: W - 3.4 * e }) + 1.14 * e)
        frame(0, y, W, h, 0.55 * e); list.splice(at, 0, list.pop()!); mark(0.8 * e, y + h / 2 - 0.54 * e)
        y += h
      })
      else for (let i = 0; i < options.length; i += 2) {
        if (i) y += 0.5 * e
        const pair = options.slice(i, i + 2), pw = cw - e, ph = pw * 0.75, hs = pair.map((o, j) => {
          const x = j * (cw + 0.5 * e), img = o.assetId ? pictures.get(o.assetId) : undefined
          if (img) { const k = Math.max(pw / img.naturalWidth, ph / img.naturalHeight), iw = pw / k, ih = ph / k; list.push(new FabricImage(img, { left: 1.5 * e + x, top: y + 0.5 * e, width: iw, height: ih, cropX: (img.naturalWidth - iw) / 2, cropY: (img.naturalHeight - ih) / 2, scaleX: k, scaleY: k, strokeWidth: 0 })) } else if (o.assetId) tint(x + 0.5 * e, y + 0.5 * e, pw, ph, 0.35 * e, 0.15)
          const top = y + 0.5 * e + (o.assetId ? ph + 0.65 * e : 0.15 * e)
          mark(x + 0.5 * e, top + 0.13 * e)
          return top - y + say(o.text, top, { x: x + 2.25 * e, width: cw - 2.75 * e }) + 0.5 * e
        }), h = Math.max(...hs)
        pair.forEach((_, j) => frame(j * (cw + 0.5 * e), y, cw, h, 0.55 * e))
        y += h
      }
    } else if (q.type === 'blanks') {
      const { parts, gaps } = gapText(q.text), text = parts.map((p, i) => p + (i < gaps.length ? '\u00a0________\u00a0' : '')).join('')
      y += say(text, y, { lh: 2.5 })
    } else if (q.type === 'match') {
      for (const [i, p] of (q.pairs ?? []).entries()) { if (i) y += 0.5 * e; const lw = (W - 0.6 * e) / 2.1, at = y; const h = say(p.left, y + 0.6 * e, { width: lw }); field(lw + 0.6 * e, at, W - lw - 0.6 * e, 2.6 * e, 'Choose', true); y += Math.max(2.6 * e, h + 0.6 * e) }
    } else if (q.type === 'order') {
      options.forEach((o, i) => {
        if (i) y += 0.5 * e
        const h = Math.max(2.6 * e, say(o.text, y + 0.625 * e, { x: 0.8 * e, width: W - 6 * e }) + 1.25 * e)
        frame(0, y, W, h, 0.55 * e)
        for (const [d, x] of [[UP, W - 4.8 * e], [DOWN, W - 2.3 * e]] as const) { tint(x, y + h / 2 - e, 2 * e, 2 * e, 0.4 * e, 0.12); line(d, e + x + e, y + h / 2, e) }
        y += h
      })
    } else if (q.type === 'file') { field(0, y, W, 2.6 * e, 'Choose files'); y += 2.6 * e } else { const h = q.type === 'long' ? 5.6 * e : 2.6 * e; field(0, y, W, h, q.type === 'list' ? 'Choose' : q.type === 'email' ? 'name@example.com' : q.type === 'date' ? 'Day, month, year' : '', q.type === 'list'); y += h }
    if (canGrade(q)) {
      // What is said about the answer comes where the button was, so there is room for the longest of it.
      const words = [q.yes || 'That is right.', q.no || 'Partly right: 0.5 of 1 points.'].map((s) => `${s} ${q.why ?? ''}`).sort((a, c) => c.length - a.length)[0], t = new Textbox(words, { width: W - 1.6 * e, fontSize: 0.88 * e, fontFamily: 'Poppins' })
      if (q.tell) { press('Check', 0, y + 0.75 * e, true); y += 0.75 * e + Math.max(2.5 * e, t.textLines.length * 0.88 * 1.35 * e + 1.2 * e) }
    }
  }
}

export const numberWords = (b: { before: string; after: string; decimals: number }, v: number): string => `${b.before}${v.toLocaleString(undefined, { minimumFractionDigits: b.decimals, maximumFractionDigits: b.decimals })}${b.after}`
/** Black or white, whichever reads better on a colour. */
export function onColor(c: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c)
  if (!m) return '#ffffff'
  const [r, g, b] = m.slice(1).map((h) => { const v = parseInt(h, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#1b1226' : '#ffffff'
}
