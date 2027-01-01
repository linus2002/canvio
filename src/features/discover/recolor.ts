import { plainId, editable } from './place'
import type { Found } from './types'

/* Other colours for a drawing before it is added. Only for drawings made of plain colours, since nothing else could follow. */

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi
export const longHex = (h: string): string => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h).toLowerCase()
/** The colours in it, most used first. None for a photo, or for a drawing that is kept as one picture. */
export function colorsIn(f: Found): string[] {
  if (!f.svg || !editable(f.svg)) return []
  const n = new Map<string, number>()
  for (const h of f.svg.match(HEX) ?? []) n.set(longHex(h), (n.get(longHex(h)) ?? 0) + 1)
  if (/currentColor/i.test(f.svg)) n.set('currentcolor', 1)
  // Without a colour of its own it is drawn in black.
  if (!n.size && !/\b(fill|stroke)=/.test(f.svg)) return []
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h]) => h)
}
export function recolored(f: Found, to: Record<string, string>): Found {
  const on = Object.entries(to).filter(([a, b]) => a !== b)
  if (!f.svg || !on.length) return f
  const map = new Map(on), svg = f.svg.replace(HEX, (h) => map.get(longHex(h)) ?? h).replace(/currentColor/gi, (c) => map.get('currentcolor') ?? c)
  return { ...f, id: `${plainId(f.id)}~${on.flat().map((h) => h.replace('#', '')).join('')}`.slice(0, 180), svg }
}
