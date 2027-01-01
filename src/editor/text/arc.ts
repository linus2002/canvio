/** Pure geometry for text on a curve. Everything is relative to the middle of the finished box. */

export interface ArcChar { x: number; y: number; angle: number }
interface Line { widths: number[]; total: number; /** Distance of the baseline below the first one. */ base: number; ascent: number; descent: number }

/**
 * Bends lines of text. `curve` runs from -100 to 100; the widest line covers that share of a circle.
 * Positive values arch upwards, negative ones hang like a smile.
 */
export function layoutArc(lines: Line[], curve: number, align: string): { chars: ArcChar[][]; width: number; height: number } {
  const up = curve > 0
  const sweep = (Math.min(100, Math.abs(curve)) / 100) * Math.PI * 2 * 0.97
  const widest = Math.max(1, ...lines.map((l) => l.total))
  const smallest = Math.max(1, ...lines.map((l) => l.ascent)) * 0.4
  const depth = Math.max(0, ...lines.map((l) => l.base))
  // Lower lines sit nearer the centre of an upward arc, and must not pass through it.
  const radius = Math.max(widest / sweep, up ? depth + smallest : smallest)
  const chars: ArcChar[][] = []
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  for (const line of lines) {
    const R = up ? radius - line.base : radius + line.base
    const spread = widest / radius / 2, own = line.total / R / 2
    let at = align === 'right' ? spread - own * 2 : align === 'center' ? -own : -spread
    chars.push(line.widths.map((w) => {
      const a = at + w / R / 2
      at += w / R
      const c = up ? { x: R * Math.sin(a), y: -R * Math.cos(a), angle: a } : { x: R * Math.sin(a), y: R * Math.cos(a), angle: -a }
      const cos = Math.cos(c.angle), sin = Math.sin(c.angle)
      for (const [px, py] of [[-w / 2, -line.ascent], [w / 2, -line.ascent], [w / 2, line.descent], [-w / 2, line.descent]]) {
        const x = c.x + px * cos - py * sin, y = c.y + px * sin + py * cos
        l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y)
      }
      return c
    }))
  }
  if (l === Infinity) return { chars, width: 1, height: 1 }
  const cx = (l + r) / 2, cy = (t + b) / 2
  for (const line of chars) for (const c of line) { c.x -= cx; c.y -= cy }
  return { chars, width: r - l, height: b - t }
}
