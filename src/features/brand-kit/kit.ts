import type { Asset, BrandFonts, BrandKit, BrandSlot, ColorRole, FontRole } from '@/types'
import { normalizeHex, parseColor, toHsl } from '@/utils/color'

export const COLOR_ROLES: { id: ColorRole; name: string; hint: string }[] = [
  { id: 'primary', name: 'Primary', hint: 'The colour people know you by' },
  { id: 'secondary', name: 'Secondary', hint: 'Supports the primary colour' },
  { id: 'accent', name: 'Accent', hint: 'Buttons, highlights and details' },
  { id: 'background', name: 'Background', hint: 'Behind everything else' },
  { id: 'text', name: 'Text', hint: 'Headings and reading text' },
]
export const FONT_ROLES: { id: FontRole; name: string; sample: string; size: number; weight: number }[] = [
  { id: 'heading', name: 'Heading', sample: 'Say it with confidence', size: 30, weight: 700 },
  { id: 'subheading', name: 'Subheading', sample: 'Then add a little detail', size: 21, weight: 600 },
  { id: 'body', name: 'Body', sample: 'And keep the rest easy to read.', size: 15, weight: 400 },
  { id: 'accent', name: 'Accent', sample: 'A line that stands out', size: 21, weight: 500 },
]
export const SLOTS: { id: BrandSlot; name: string; hint: string; group: 'identity' | 'assets'; single?: boolean }[] = [
  { id: 'logo', name: 'Main logo', hint: 'The one to use first', group: 'identity', single: true },
  { id: 'altLogos', name: 'Alternative logos', hint: 'Other colours, stacked or wide versions', group: 'identity' },
  { id: 'symbols', name: 'Symbols', hint: 'The mark on its own, badges, app icons', group: 'identity' },
  { id: 'images', name: 'Brand images', hint: 'Pictures that always go with the brand', group: 'identity' },
  { id: 'illustrations', name: 'Illustrations', hint: 'Drawings in your style', group: 'assets' },
  { id: 'photography', name: 'Photography', hint: 'Product, team and place photos', group: 'assets' },
  { id: 'icons', name: 'Icons', hint: 'Small signs for lists and buttons', group: 'assets' },
  { id: 'elements', name: 'Graphic elements', hint: 'Patterns, shapes and textures', group: 'assets' },
]

type Draft = Partial<BrandKit> & Pick<BrandKit, 'id' | 'name' | 'createdAt'>

/** Fills in whatever an older or partly made kit lacks. Kits used to hold one row of colours and no roles. */
export function fullKit(k: Draft, assets: Asset[] = []): BrandKit {
  const old = k.colors ?? []
  const roles = k.roles ?? { primary: old.slice(0, 1), secondary: old.slice(1, 3), accent: old.slice(3), background: [], text: [] }
  const legacy = k.files ? [] : assets.filter((a) => (a as Asset & { brandKitId?: string }).brandKitId === k.id).map((a) => a.id)
  const fonts = { heading: 'Poppins', subheading: 'Poppins', body: 'Poppins', ...k.fonts } as BrandFonts
  return {
    id: k.id, name: k.name, createdAt: k.createdAt, updatedAt: k.updatedAt ?? k.createdAt, description: k.description ?? '',
    roles, colors: [...new Set(COLOR_ROLES.flatMap((r) => roles[r.id]))], palettes: k.palettes ?? [],
    fonts: { ...fonts, accent: fonts.accent ?? fonts.subheading },
    weights: { heading: 700, subheading: 600, body: 400, accent: 500, ...k.weights },
    files: { logo: [], altLogos: legacy, symbols: [], images: [], illustrations: [], photography: [], icons: [], elements: [], ...k.files },
    styles: k.styles ?? [],
  }
}

export const kitFiles = (k: BrandKit): string[] => [...new Set(SLOTS.flatMap((s) => k.files[s.id]))]

/* Colour values as people write them */

const share = (v: number) => Math.round(v * 100)
export function colorAs(hex: string, form: 'hex' | 'rgb' | 'hsl'): string {
  const c = parseColor(hex)
  if (!c) return hex
  if (form === 'hex') return hex.toUpperCase()
  if (form === 'rgb') return `rgb(${c.r}, ${c.g}, ${c.b})`
  const [h, s, l] = toHsl(hex)
  return `hsl(${Math.round(h)}, ${share(s)}%, ${share(l)}%)`
}
/** Reads HEX, RGB or HSL, with or without the brackets, and gives back a hex value. */
export function readColor(text: string): string | null {
  const t = text.trim().toLowerCase()
  const n = [...t.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
  if (/^hsl/.test(t) || (n.length === 3 && t.includes('%'))) {
    if (n.length < 3 || n[1] < 0 || n[1] > 100 || n[2] < 0 || n[2] > 100) return null
    const h = ((n[0] % 360) + 360) % 360, s = n[1] / 100, l = n[2] / 100, a = s * Math.min(l, 1 - l)
    const f = (k: number) => { const q = (k + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)))) }
    return normalizeHex(`rgb(${f(0)}, ${f(8)}, ${f(4)})`)
  }
  if (/^rgb/.test(t) || /^\d+[\s,]+\d+[\s,]+\d+$/.test(t)) return n.length >= 3 && n.slice(0, 3).every((v) => v >= 0 && v <= 255) ? normalizeHex(`rgb(${n[0]}, ${n[1]}, ${n[2]})`) : null
  return normalizeHex(t)
}
