import type { Background, PageDoc } from '@/types'
import { box, circle, page, rule, shape, text } from '@/features/templates/dsl'
import { fromHsl, mix, readableOn, toHsl } from '@/utils/color'

/* Helpers that run on this computer. They follow fixed rules; no model is involved. */

export interface Slide { title: string; points: string[] }

/** Lines without a mark are slide titles; lines that start with a dash, bullet or number are points. */
export function parseOutline(src: string): Slide[] {
  const slides: Slide[] = []
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const point = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line)
    if (point && slides.length) slides[slides.length - 1].points.push(point[1])
    else slides.push({ title: (point?.[1] ?? line).replace(/^#+\s*/, ''), points: [] })
  }
  return slides
}

export interface DeckTheme { name: string; bg: string; ink: string; accent: string; font: string }
export const DECK_THEMES: DeckTheme[] = [
  { name: 'Evergreen', bg: '#FFFFFF', ink: '#16211D', accent: '#0B7A5B', font: 'Poppins' },
  { name: 'Marigold', bg: '#FFF7DF', ink: '#2B2110', accent: '#D96A22', font: 'Space Grotesk' },
  { name: 'Harbor', bg: '#F1F6FB', ink: '#14202E', accent: '#1F4E79', font: 'Montserrat' },
  { name: 'Plum', bg: '#2A1F4A', ink: '#FFFFFF', accent: '#FFD84D', font: 'Nunito' },
]

export function buildDeck(slides: Slide[], th: DeckTheme): PageDoc[] {
  const f = th.font
  return slides.flatMap((s, i) => {
    if (i === 0) {
      const on = readableOn(th.accent)
      return [page('Cover', th.accent, [circle(1640, 860, 420, mix(th.accent, th.bg, 0.18)), text(s.title, 130, 330, 1400, s.title.length > 34 ? 110 : 146, { f, wt: 700, c: on, lh: 1.05 }), ...(s.points.length ? [text(s.points.join('  |  '), 136, 760, 1300, 40, { f, c: on })] : [])], { transition: 'fade' })]
    }
    if (!s.points.length) return [page(s.title.slice(0, 30), th.bg, [shape('quarter', 0, 700, 380, 380, th.accent, { flipX: true }), text(s.title, 260, 360, 1400, 100, { f, wt: 700, c: th.ink, a: 'center', lh: 1.12 })], { transition: 'fade' })]
    // Six points fit comfortably; longer lists continue on another slide.
    return Array.from({ length: Math.ceil(s.points.length / 6) }, (_, k) => {
      const pts = s.points.slice(k * 6, k * 6 + 6)
      const cards = pts.length <= 3 && pts.every((p) => p.length < 90)
      const w = (1660 - (pts.length - 1) * 40) / pts.length
      const body = cards
        ? pts.flatMap((p, j) => [box(130 + j * (w + 40), 400, w, 460, mix(th.accent, th.bg, 0.88), 24), box(130 + j * (w + 40), 400, 90, 12, th.accent), text(p, 175 + j * (w + 40), 460, w - 90, 42, { f, wt: 500, c: th.ink, lh: 1.35 })])
        : pts.flatMap((p, j) => [circle(150, 400 + j * 104, 10, th.accent), text(p, 200, 372 + j * 104, 1560, 38, { f, c: th.ink })])
      return page(s.title.slice(0, 30), th.bg, [text(k ? `${s.title} (continued)` : s.title, 130, 130, 1640, s.title.length > 50 ? 56 : 72, { f, wt: 700, c: th.ink, lh: 1.1 }), rule(134, 300, 120, th.accent, 8), ...body], { transition: 'fade' })
    })
  })
}

export interface Harmony { name: string; colors: string[] }

/** Classic colour-wheel relationships around one colour, dark to light. */
export function harmonies(seed: string): Harmony[] {
  const [h, s0] = toHsl(seed)
  const s = Math.max(0.35, s0)
  const set = (name: string, hues: [number, number, number][]): Harmony => ({ name, colors: hues.map(([dh, ks, l]) => fromHsl(h + dh, Math.min(1, s * ks), l)) })
  return [
    set('One hue', [[0, 0.8, 0.16], [0, 1, 0.32], [0, 1, 0.5], [0, 0.8, 0.72], [0, 0.6, 0.94]]),
    set('Neighbours', [[-30, 0.9, 0.18], [-15, 1, 0.38], [0, 1, 0.52], [25, 1, 0.68], [45, 0.8, 0.93]]),
    set('Opposites', [[0, 0.8, 0.16], [0, 1, 0.38], [180, 1, 0.55], [180, 0.9, 0.78], [0, 0.4, 0.95]]),
    set('Triad', [[0, 0.8, 0.17], [0, 1, 0.42], [120, 0.9, 0.55], [240, 0.9, 0.68], [0, 0.4, 0.95]]),
  ]
}

/** Maps every colour in a design onto a palette by lightness, so light stays light and dark stays dark. */
export function paletteMap(used: string[], palette: string[]): Map<string, string> {
  const light = (c: string) => toHsl(c)[2]
  const target = [...palette].sort((a, b) => light(a) - light(b))
  const from = [...new Set(used.map((c) => c.toLowerCase()))].sort((a, b) => light(a) - light(b))
  return new Map(from.map((c, i) => {
    if (light(c) > 0.985) return [c, c]
    return [c, target[Math.round((i / Math.max(1, from.length - 1)) * (target.length - 1))]]
  }))
}

export function randomBackground(seed: string): Background {
  const [h, s] = toHsl(seed)
  const j = () => (Math.random() - 0.5) * 90
  const l = 0.45 + Math.random() * 0.4
  return { type: 'gradient', angle: Math.round(Math.random() * 360 - 180), stops: [{ offset: 0, color: fromHsl(h + j(), Math.max(0.4, s), l) }, { offset: 1, color: fromHsl(h + j(), Math.max(0.4, s), Math.min(0.92, l + 0.18)) }] }
}

/** Dominant colours of an image, from a coarse histogram. */
export function dominantColors(data: Uint8ClampedArray, count = 5): string[] {
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 128) continue
    const key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5)
    const b = bins.get(key) ?? [0, 0, 0, 0]
    b[0] += data[i]; b[1] += data[i + 1]; b[2] += data[i + 2]; b[3]++
    bins.set(key, b)
  }
  const out: [number, number, number][] = []
  for (const [r, g, b, n] of [...bins.values()].sort((a, b) => b[3] - a[3])) {
    const c: [number, number, number] = [r / n, g / n, b / n]
    // Skip near-duplicates of a colour that is already in.
    if (out.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > 48)) out.push(c)
    if (out.length === count) break
  }
  return out.map((c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`)
}

/**
 * Clears a plain backdrop by flooding inwards from the edges. It only follows connected, similar
 * pixels, so the same colour inside the subject survives. Busy backgrounds need a provider.
 */
export function clearBackdrop(img: ImageData, tolerance: number): number {
  const { data, width: w, height: h } = img
  const limit = (tolerance * 4.4) ** 2 * 3
  const seen = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let head = 0, tail = 0
  // The backdrop colour is the average of the border.
  let r = 0, g = 0, b = 0, n = 0
  const edge = (i: number) => { r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2]; n++ }
  for (let x = 0; x < w; x++) { edge(x); edge((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { edge(y * w); edge(y * w + w - 1) }
  r /= n; g /= n; b /= n
  const dist = (i: number) => (data[i * 4] - r) ** 2 + (data[i * 4 + 1] - g) ** 2 + (data[i * 4 + 2] - b) ** 2
  const push = (i: number) => { if (!seen[i] && dist(i) <= limit) { seen[i] = 1; queue[tail++] = i } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (head < tail) {
    const i = queue[head++], x = i % w
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < w * (h - 1)) push(i + w)
  }
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) { data[i * 4 + 3] = 0; continue }
    // Pixels that touch the cleared area fade by how close they are to the backdrop.
    const x = i % w
    if ((x > 0 && seen[i - 1]) || (x < w - 1 && seen[i + 1]) || (i >= w && seen[i - w]) || (i < w * (h - 1) && seen[i + w])) data[i * 4 + 3] = Math.min(255, (255 * Math.sqrt(dist(i))) / (Math.sqrt(limit) * 2 + 1))
  }
  return tail / (w * h)
}
