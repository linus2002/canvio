import type { PageDoc } from '@/types'
import { parseColor, toHex } from '@/utils/color'

/** Where elements keep their colours. Pictures keep theirs in the picture itself. */
const KEYS = new Set(['fill', 'stroke', 'color', 'backgroundColor', 'textBackgroundColor'])

/** Every colour that is set somewhere on these pages, most used first. See-through ones count as the colour itself. */
export function colorsUsed(pages: PageDoc[]): { hex: string; count: number }[] {
  const found = new Map<string, number>()
  const add = (v: string) => { const c = parseColor(v); if (c && c.a > 0) { const hex = toHex(c).slice(0, 7).toLowerCase(); found.set(hex, (found.get(hex) ?? 0) + 1) } }
  const walk = (v: unknown, key = ''): void => {
    if (typeof v === 'string') { if (KEYS.has(key)) add(v) } else if (Array.isArray(v)) { if (key === 'colors') v.forEach((c) => typeof c === 'string' && add(c)); v.forEach((x) => walk(x)) } else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      if (o.visible === false) return
      for (const [k, x] of Object.entries(o)) {
        // An outline without a width is not drawn, and the effects kept with a photo are not colours on the page.
        if (k === 'stroke' && !o.strokeWidth) continue
        if (k !== 'animation' && k !== 'adjust') walk(x, k)
      }
    }
  }
  for (const p of pages) { walk(p.background); walk(p.objects) }
  return [...found].map(([hex, count]) => ({ hex, count })).sort((a, b) => b.count - a.count)
}
