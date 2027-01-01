/** Seamless tiles for page backgrounds. Every tile is drawn in a 100 x 100 box and meets itself at the edges. */
export interface PatternDef { id: string; name: string; colors: string[]; draw: (ink: string[]) => string }

const line = (d: string, color: string, width: number, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`

export const PATTERNS: PatternDef[] = [
  { id: 'dots', name: 'Dots', colors: ['#FFF1DC', '#FF8A3D'], draw: ([a]) => `<circle cx="25" cy="25" r="9" fill="${a}"/><circle cx="75" cy="75" r="9" fill="${a}"/>` },
  { id: 'stripes', name: 'Stripes', colors: ['#E2F3EC', '#B5E3C8'], draw: ([a]) => `<path d="M0 0H25L0 25ZM75 0H100V25L25 100H0V75ZM100 75V100H75Z" fill="${a}"/>` },
  { id: 'pinstripe', name: 'Pinstripe', colors: ['#16211D', '#33423C'], draw: ([a]) => line('M25 0V100M75 0V100', a, 5) },
  { id: 'check', name: 'Checks', colors: ['#FFFFFF', '#FFD84D'], draw: ([a]) => `<path d="M0 0H50V50H0ZM50 50H100V100H50Z" fill="${a}"/>` },
  { id: 'gingham', name: 'Gingham', colors: ['#FFFFFF', '#E9546B'], draw: ([a]) => `<path d="M0 0H50V100H0Z" fill="${a}" opacity=".45"/><path d="M0 0H100V50H0Z" fill="${a}" opacity=".45"/>` },
  { id: 'grid', name: 'Graph paper', colors: ['#FFFFFF', '#A9D8FF'], draw: ([a]) => line('M0 0H100M0 0V100M100 0V100M0 100H100', a, 3) + line('M50 0V100M0 50H100', a, 1) },
  { id: 'waves', name: 'Waves', colors: ['#A9D8FF', '#2F6F9F'], draw: ([a]) => line('M-50 25Q-25 0 0 25T50 25T100 25T150 25M-50 75Q-25 50 0 75T50 75T100 75T150 75', a, 6) },
  { id: 'zigzag', name: 'Zigzag', colors: ['#CDBBFF', '#2A1F4A'], draw: ([a]) => line('M-25 50L0 25L25 50L50 25L75 50L100 25L125 50M-25 100L0 75L25 100L50 75L75 100L100 75L125 100', a, 7) },
  { id: 'scales', name: 'Scallops', colors: ['#B5E3C8', '#0B7A5B'], draw: ([a]) => line('M0 50A50 50 0 0 1 100 50M-50 100A50 50 0 0 1 50 100A50 50 0 0 1 150 100M-50 0A50 50 0 0 1 50 0A50 50 0 0 1 150 0', a, 6) },
  { id: 'plus', name: 'Plus signs', colors: ['#FFFFFF', '#0B7A5B'], draw: ([a]) => line('M25 14V36M14 25H36M75 64V86M64 75H86', a, 6, 'stroke-linecap="round"') },
  { id: 'triangles', name: 'Triangles', colors: ['#FFB9C6', '#E9546B', '#FFF1DC'], draw: ([a, b]) => `<path d="M0 50L25 0L50 50ZM50 100L75 50L100 100Z" fill="${a}"/><path d="M50 50L75 0L100 50ZM0 100L25 50L50 100Z" fill="${b ?? a}"/>` },
  { id: 'terrazzo', name: 'Terrazzo', colors: ['#FFFFFF', '#FF8A3D', '#0B7A5B', '#CDBBFF'], draw: ([a, b, c]) => `<path d="M12 18L28 12L32 26L18 32Z M66 78L80 72L88 84L74 92Z" fill="${a}"/><path d="M58 14L74 20L66 34L54 28Z M16 66L26 58L34 72L20 80Z" fill="${b ?? a}"/><path d="M40 44L54 48L50 60L38 56Z M78 44L90 40L92 54L82 56Z M44 86L54 84L52 94Z" fill="${c ?? a}"/>` },
]

const byId = new Map(PATTERNS.map((p) => [p.id, p]))
export const getPattern = (id: string): PatternDef => byId.get(id) ?? PATTERNS[0]

/** A whole page of one pattern as SVG, so it stays sharp at any export size. */
export function patternSvg(id: string, colors: string[], size: number, w: number, h: number): string {
  const p = getPattern(id)
  const c = p.colors.map((d, i) => colors[i] ?? d)
  const tile = (Math.min(w, h) * size) / 100
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><pattern id="p" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse" viewBox="0 0 100 100">${p.draw(c.slice(1))}</pattern></defs><rect width="${w}" height="${h}" fill="${c[0]}"/><rect width="${w}" height="${h}" fill="url(#p)"/></svg>`
}

export const patternUrl = (...a: Parameters<typeof patternSvg>): string => `data:image/svg+xml,${encodeURIComponent(patternSvg(...a))}`
