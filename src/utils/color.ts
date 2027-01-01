import type { Background } from '@/types'

export interface Rgb { r: number; g: number; b: number; a: number }

export function parseColor(input: string): Rgb | null {
  const s = input.trim().toLowerCase()
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s)?.[1]
  if (hex) {
    const h = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 }
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(s)
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    if (p.length >= 3 && p.every((v) => !Number.isNaN(v))) return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }
  }
  return null
}

const h2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')

export const toHex = ({ r, g, b }: Pick<Rgb, 'r' | 'g' | 'b'>): string => `#${h2(r)}${h2(g)}${h2(b)}`

export const normalizeHex = (input: string): string | null => {
  const c = parseColor(input)
  return c ? toHex(c) : null
}

export const withAlpha = (color: string, a: number): string => {
  const c = parseColor(color)
  return c ? `rgba(${c.r},${c.g},${c.b},${a})` : color
}

export function luminance(color: string): number {
  const c = parseColor(color)
  if (!c) return 0
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

export const readableOn = (bg: string): string => (contrast(bg, '#16211d') >= contrast(bg, '#ffffff') ? '#16211d' : '#ffffff')

export function mix(a: string, b: string, t: number): string {
  const x = parseColor(a)
  const y = parseColor(b)
  if (!x || !y) return a
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t })
}

export function toHsl(color: string): [number, number, number] {
  const c = parseColor(color) ?? { r: 0, g: 0, b: 0 }
  const r = c.r / 255, g = c.g / 255, b = c.b / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

export function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
  }
  return toHex({ r: f(0), g: f(8), b: f(4) })
}

const paper = (color: string, opacity = 1): string => (opacity >= 1 ? color : mix('#ffffff', color, opacity))

/** The single colour that best stands in for a background, for contrast checks. */
export const backgroundColor = (bg: Background): string | null => {
  switch (bg.type) {
    case 'color': return paper(bg.color, bg.opacity)
    case 'gradient': return paper(mix(bg.stops[0].color, bg.stops[bg.stops.length - 1].color, 0.5), bg.opacity)
    case 'pattern': return paper(bg.colors[0], bg.opacity)
    case 'image': return null
  }
}

export const backgroundCss = (bg: Background): string =>
  bg.type === 'gradient'
    ? `linear-gradient(${bg.angle + 90}deg, ${bg.stops.map((s) => `${paper(s.color, bg.opacity)} ${s.offset * 100}%`).join(', ')})`
    : backgroundColor(bg) ?? '#e4e9e6'
