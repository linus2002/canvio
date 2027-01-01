import type { ColorName } from './types'

/* Colours by the names people search for. */

export const COLORS: { id: ColorName; css: string }[] = [
  { id: 'red', css: '#e23b45' }, { id: 'orange', css: '#ff8a3d' }, { id: 'yellow', css: '#ffd23f' }, { id: 'green', css: '#2fa36b' }, { id: 'blue', css: '#3d8fd6' }, { id: 'purple', css: '#7100d6' },
  { id: 'pink', css: '#ff4fcb' }, { id: 'brown', css: '#8a5a33' }, { id: 'black', css: '#16121b' }, { id: 'gray', css: '#8f8a97' }, { id: 'white', css: '#ffffff' },
]

export function nameOf(r: number, g: number, b: number): ColorName {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, l = (max + min) / 2, d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (l < 0.13) return 'black'
  if (l > 0.93) return 'white'
  if (s < 0.14 || d < 0.07) return 'gray'
  const R = r / 255, G = g / 255, B = b / 255
  const h = 60 * (max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4)
  if (h < 16 || h >= 345) return l > 0.72 ? 'pink' : 'red'
  if (h < 45) return l < 0.42 && s < 0.75 ? 'brown' : 'orange'
  if (h < 68) return 'yellow'
  if (h < 172) return 'green'
  if (h < 252) return 'blue'
  if (h < 292) return 'purple'
  return 'pink'
}
export function hexName(hex: string): ColorName | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})\b/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return nameOf(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16))
}
export const namesOf = (hexes: string[]): ColorName[] => [...new Set(hexes.map(hexName).filter((c): c is ColorName => !!c))]
export const svgColors = (svg: string): ColorName[] => namesOf(svg.match(/#[0-9a-f]{3,6}\b/gi) ?? [])

const seen = new Map<string, Promise<ColorName[]>>()
/** The main colours of a small picture. A picture that cannot be read has none. */
export function pictureColors(url: string): Promise<ColorName[]> {
  let p = seen.get(url)
  if (!p) seen.set(url, (p = look(url).catch(() => [])))
  return p
}
async function look(url: string): Promise<ColorName[]> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  await img.decode()
  const c = document.createElement('canvas'), k = 24
  c.width = c.height = k
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0, k, k)
  const d = x.getImageData(0, 0, k, k).data, n = new Map<ColorName, number>()
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { const name = nameOf(d[i], d[i + 1], d[i + 2]); n.set(name, (n.get(name) ?? 0) + 1) }
  return [...n].filter(([, v]) => v > k * k * 0.16).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name)
}
