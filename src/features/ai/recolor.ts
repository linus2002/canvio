import type { Background, PageDoc, SerializedObject } from '@/types'
import { parseColor, toHex } from '@/utils/color'

const PAINT_KEYS = new Set(['fill', 'stroke', 'color', 'textColor', 'textBackgroundColor', 'backgroundColor', 'colors'])

/** Visits every colour in a document value and returns a copy with the replacements. */
function walkColors(value: unknown, fn: (c: string) => string, paint = false): unknown {
  if (typeof value === 'string') return paint && parseColor(value) ? fn(value) : value
  if (Array.isArray(value)) return value.map((v) => walkColors(v, fn, paint))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walkColors(v, fn, PAINT_KEYS.has(k))]))
  return value
}

const opaque = (c: string) => { const p = parseColor(c); return p && p.a > 0 ? toHex(p) : null }

export function pageColors(page: Pick<PageDoc, 'objects' | 'background'>): string[] {
  const found = new Map<string, number>()
  const note = (c: string) => { const h = opaque(c); if (h) found.set(h, (found.get(h) ?? 0) + 1); return c }
  walkColors(page.background, note)
  walkColors(page.objects, note)
  return [...found].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

/** Swaps colours by exact match and keeps each colour's own transparency. */
export function recolorPage(page: PageDoc, map: Map<string, string>): PageDoc {
  const swap = (c: string) => {
    const p = parseColor(c)
    const to = p && p.a > 0 ? map.get(toHex(p)) : undefined
    if (!to || !p) return c
    if (p.a >= 1) return to
    const t = parseColor(to)!
    return `rgba(${t.r},${t.g},${t.b},${p.a})`
  }
  return { ...page, background: walkColors(page.background, swap) as Background, objects: walkColors(page.objects, swap) as SerializedObject[] }
}
