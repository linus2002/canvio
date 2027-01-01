import type { LineSpec } from '@/types'

/** Every shape is drawn in a 100 x 100 box and used for elements, frames and image masks alike. */
const f = (n: number) => Math.round(n * 100) / 100

const polygon = (points: [number, number][]) => `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`

const regular = (n: number, rot = -90, r = 50) =>
  polygon(Array.from({ length: n }, (_, i) => {
    const a = ((rot + (360 / n) * i) * Math.PI) / 180
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
  }))

const star = (n: number, inner: number, rot = -90) =>
  polygon(Array.from({ length: n * 2 }, (_, i) => {
    const a = ((rot + (180 / n) * i) * Math.PI) / 180
    const r = i % 2 ? inner : 50
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
  }))

const scallop = (n: number) => {
  const p = Array.from({ length: n }, (_, i) => {
    const a = ((360 / n) * i * Math.PI) / 180
    return [50 + 43 * Math.cos(a), 50 + 43 * Math.sin(a)]
  })
  const r = f(43 * Math.sin(Math.PI / n) * 1.05)
  return `M${f(p[0][0])} ${f(p[0][1])}${[...p.slice(1), p[0]].map(([x, y]) => `A${r} ${r} 0 0 1 ${f(x)} ${f(y)}`).join('')}Z`
}

export type ShapeGroup = 'basic' | 'geometric' | 'arrow'
export interface ShapeDef { id: string; name: string; path: string; tags: string }

export const SHAPES: ShapeDef[] = [
  { id: 'square', name: 'Square', path: 'M0 0H100V100H0Z', tags: 'rectangle box' },
  { id: 'rounded', name: 'Rounded square', path: 'M16 0H84A16 16 0 0 1 100 16V84A16 16 0 0 1 84 100H16A16 16 0 0 1 0 84V16A16 16 0 0 1 16 0Z', tags: 'rectangle card' },
  { id: 'circle', name: 'Circle', path: 'M50 0A50 50 0 0 1 50 100A50 50 0 0 1 50 0Z', tags: 'round oval ellipse' },
  { id: 'triangle', name: 'Triangle', path: 'M50 0L100 100H0Z', tags: '' },
  { id: 'right-triangle', name: 'Right triangle', path: 'M0 0L100 100H0Z', tags: 'corner' },
  { id: 'diamond', name: 'Diamond', path: 'M50 0L100 50L50 100L0 50Z', tags: 'rhombus' },
  { id: 'pentagon', name: 'Pentagon', path: regular(5), tags: 'polygon' },
  { id: 'hexagon', name: 'Hexagon', path: regular(6), tags: 'polygon honeycomb' },
  { id: 'octagon', name: 'Octagon', path: regular(8, -67.5), tags: 'polygon stop' },
  { id: 'star', name: 'Star', path: star(5, 21), tags: 'rating favorite' },
  { id: 'sparkle', name: 'Sparkle', path: 'M50 0C54 32 68 46 100 50C68 54 54 68 50 100C46 68 32 54 0 50C32 46 46 32 50 0Z', tags: 'star twinkle shine' },
  { id: 'burst', name: 'Burst', path: star(14, 39), tags: 'sale badge star price' },
  { id: 'seal', name: 'Seal', path: scallop(12), tags: 'badge scallop flower' },
  { id: 'flower', name: 'Flower', path: scallop(6), tags: 'petal cloud' },
  { id: 'heart', name: 'Heart', path: 'M50 94C18 70 0 52 0 29C0 13 12 4 26 4C37 4 45 10 50 19C55 10 63 4 74 4C88 4 100 13 100 29C100 52 82 70 50 94Z', tags: 'love valentine' },
  { id: 'drop', name: 'Drop', path: 'M50 0C62 22 86 42 86 65A36 35 0 0 1 14 65C14 42 38 22 50 0Z', tags: 'water leaf' },
  { id: 'leaf', name: 'Leaf', path: 'M0 100V50A50 50 0 0 1 50 0H100V50A50 50 0 0 1 50 100Z', tags: 'petal' },
  { id: 'semicircle', name: 'Half circle', path: 'M0 75A50 50 0 0 1 100 75Z', tags: 'dome' },
  { id: 'quarter', name: 'Quarter circle', path: 'M0 0A100 100 0 0 1 100 100H0Z', tags: 'corner pie' },
  { id: 'arch', name: 'Arch', path: 'M10 100V40A40 40 0 0 1 90 40V100Z', tags: 'window door' },
  { id: 'pill', name: 'Pill', path: 'M30 20H70A30 30 0 0 1 70 80H30A30 30 0 0 1 30 20Z', tags: 'button capsule' },
  { id: 'ring', name: 'Ring', path: 'M50 0A50 50 0 0 1 50 100A50 50 0 0 1 50 0ZM50 22A28 28 0 0 0 50 78A28 28 0 0 0 50 22Z', tags: 'donut circle' },
  { id: 'cross', name: 'Plus', path: 'M34 0H66V34H100V66H66V100H34V66H0V34H34Z', tags: 'cross health add' },
  { id: 'block-arrow', name: 'Block arrow', path: 'M0 30H56V6L100 50L56 94V70H0Z', tags: 'direction next' },
  { id: 'chevron', name: 'Chevron', path: 'M0 10H62L100 50L62 90H0L38 50Z', tags: 'arrow step process' },
  { id: 'parallelogram', name: 'Parallelogram', path: 'M24 18H100L76 82H0Z', tags: 'slant' },
  { id: 'trapezoid', name: 'Trapezoid', path: 'M22 18H78L100 82H0Z', tags: '' },
  { id: 'speech', name: 'Speech bubble', path: 'M14 4H86A14 14 0 0 1 100 18V60A14 14 0 0 1 86 74H46L22 98V74H14A14 14 0 0 1 0 60V18A14 14 0 0 1 14 4Z', tags: 'chat comment quote' },
  { id: 'cloud', name: 'Cloud', path: 'M24 82A22 22 0 0 1 20 39A28 28 0 0 1 73 32A25 25 0 0 1 77 82Z', tags: 'weather sky' },
  { id: 'shield', name: 'Shield', path: 'M50 0L92 14V48C92 74 74 91 50 100C26 91 8 74 8 48V14Z', tags: 'security safe' },
  { id: 'ticket', name: 'Ticket', path: 'M0 20H100V38A12 12 0 0 0 100 62V80H0V62A12 12 0 0 0 0 38Z', tags: 'coupon event' },
  { id: 'ribbon', name: 'Ribbon', path: 'M0 28H100L84 50L100 72H0L16 50Z', tags: 'banner label' },
  { id: 'blob-a', name: 'Pebble', path: 'M62 4C84 9 99 30 96 54C93 80 72 98 46 96C20 94 2 76 4 49C6 21 34 -3 62 4Z', tags: 'blob organic' },
  { id: 'blob-b', name: 'Puddle', path: 'M30 8C49 -4 63 10 78 17C98 27 102 48 92 65C83 81 73 77 60 90C44 105 17 98 7 77C-3 56 5 24 30 8Z', tags: 'blob organic' },
  { id: 'blob-c', name: 'Bean', path: 'M22 12C42 -4 58 14 72 20C93 28 104 52 92 74C81 95 58 88 45 94C24 103 2 88 2 62C2 42 6 25 22 12Z', tags: 'blob organic' },
  { id: 'heptagon', name: 'Heptagon', path: regular(7), tags: 'polygon seven' },
  { id: 'decagon', name: 'Decagon', path: regular(10), tags: 'polygon ten' },
  { id: 'star-4', name: 'Four point star', path: star(4, 20), tags: 'compass' },
  { id: 'star-6', name: 'Six point star', path: star(6, 29), tags: 'hexagram' },
  { id: 'star-8', name: 'Eight point star', path: star(8, 35), tags: 'badge' },
  { id: 'kite', name: 'Kite', path: 'M50 0L88 36L50 100L12 36Z', tags: 'diamond gem' },
  { id: 'hourglass', name: 'Hourglass', path: 'M8 0H92L56 50L92 100H8L44 50Z', tags: 'time triangles' },
  { id: 'cut-corners', name: 'Cut corners', path: 'M18 0H82L100 18V82L82 100H18L0 82V18Z', tags: 'octagon label plaque' },
  { id: 'corner', name: 'Corner', path: 'M0 0H100V30H30V100H0Z', tags: 'l shape bracket' },
  { id: 'steps', name: 'Steps', path: 'M0 100V66H33V33H66V0H100V100Z', tags: 'stairs growth' },
  { id: 'square-ring', name: 'Square outline', path: 'M0 0H100V100H0ZM16 16V84H84V16Z', tags: 'frame border hollow' },
  { id: 'half-ring', name: 'Half ring', path: 'M0 75A50 50 0 0 1 100 75H74A24 24 0 0 0 26 75Z', tags: 'rainbow arc' },
  { id: 'crescent', name: 'Crescent', path: 'M66 4A48 48 0 1 0 96 66A38 38 0 0 1 66 4Z', tags: 'moon night' },
  { id: 'oval', name: 'Oval', path: 'M50 14A50 36 0 0 1 50 86A50 36 0 0 1 50 14Z', tags: 'ellipse round egg' },
  { id: 'oval-tall', name: 'Tall oval', path: 'M50 0A36 50 0 0 1 50 100A36 50 0 0 1 50 0Z', tags: 'ellipse round portrait mirror' },
  { id: 'arrow-double', name: 'Two way arrow', path: 'M0 50L28 18V36H72V18L100 50L72 82V64H28V82Z', tags: 'both exchange' },
  { id: 'arrow-notched', name: 'Notched arrow', path: 'M0 28H58V6L100 50L58 94V72H0L16 50Z', tags: 'direction' },
  { id: 'arrow-tag', name: 'Tag arrow', path: 'M0 18H64L100 50L64 82H0Z', tags: 'label pointer step' },
  { id: 'arrow-turn', name: 'Turning arrow', path: 'M0 100V56A34 34 0 0 1 34 22H64V0L100 34L64 68V46H36A12 12 0 0 0 24 58V100Z', tags: 'curve bend corner' },
  { id: 'arrow-four', name: 'Four way arrow', path: 'M50 0L68 20H57V43H80V32L100 50L80 68V57H57V80H68L50 100L32 80H43V57H20V68L0 50L20 32V43H43V20H32Z', tags: 'move all directions' },
]

const GEOMETRIC = new Set(['right-triangle', 'diamond', 'pentagon', 'hexagon', 'heptagon', 'octagon', 'decagon', 'parallelogram', 'trapezoid', 'star-4', 'star-6', 'star-8', 'burst', 'seal', 'quarter', 'kite', 'hourglass', 'cut-corners', 'corner', 'steps', 'square-ring', 'half-ring'])
export const shapeGroup = (id: string): ShapeGroup => (GEOMETRIC.has(id) ? 'geometric' : id === 'chevron' || id.includes('arrow') ? 'arrow' : 'basic')

export const shapePath = (id: string): string => (SHAPES.find((s) => s.id === id) ?? SHAPES[0]).path

export const FRAME_SHAPES = ['square', 'rounded', 'circle', 'arch', 'heart', 'star', 'hexagon', 'leaf', 'seal', 'flower', 'blob-a', 'blob-b', 'drop', 'diamond', 'pill', 'shield', 'semicircle', 'octagon', 'pentagon', 'blob-c', 'ticket', 'cut-corners', 'speech', 'cloud', 'oval', 'oval-tall', 'ring']

/** Lines are single stroked paths, so weight, dash and colour apply to the heads as well. */
export function linePath({ length, start, end }: LineSpec, weight: number): string {
  const h = Math.max(8, weight * 2.6)
  const head = (x: number, dir: 1 | -1, cap: LineSpec['start']) =>
    cap === 'arrow' ? `M${x - dir * h} ${-h * 0.8}L${x} 0L${x - dir * h} ${h * 0.8}`
      : cap === 'dot' ? `M${x} ${-h / 3}A${h / 3} ${h / 3} 0 1 1 ${x - 0.01} ${-h / 3}Z` : ''
  return `M0 0L${length} 0${head(0, -1, start)}${head(length, 1, end)}`
}

export const LINE_PRESETS: { name: string; line: Omit<LineSpec, 'length'>; dash?: number[]; weight: number; tags: string }[] = [
  { name: 'Line', line: { start: 'none', end: 'none' }, weight: 4, tags: 'line divider rule' },
  { name: 'Thick line', line: { start: 'none', end: 'none' }, weight: 12, tags: 'line divider bold' },
  { name: 'Dashed line', line: { start: 'none', end: 'none' }, weight: 4, dash: [18, 14], tags: 'line dashed' },
  { name: 'Dotted line', line: { start: 'none', end: 'none' }, weight: 6, dash: [0.1, 16], tags: 'line dotted' },
  { name: 'Arrow', line: { start: 'none', end: 'arrow' }, weight: 5, tags: 'arrow direction' },
  { name: 'Double arrow', line: { start: 'arrow', end: 'arrow' }, weight: 5, tags: 'arrow both' },
  { name: 'Dashed arrow', line: { start: 'none', end: 'arrow' }, weight: 5, dash: [18, 14], tags: 'arrow dashed' },
  { name: 'Connector', line: { start: 'dot', end: 'dot' }, weight: 4, tags: 'line dots connector' },
  { name: 'Pointer', line: { start: 'dot', end: 'arrow' }, weight: 4, tags: 'arrow pointer callout' },
  // New ones go last: the place in this list is part of what favourites remember.
  { name: 'Thin line', line: { start: 'none', end: 'none' }, weight: 1.5, tags: 'line thin fine hairline' },
  { name: 'Long dashes', line: { start: 'none', end: 'none' }, weight: 6, dash: [44, 24], tags: 'line dashed long' },
  { name: 'Dash and dot line', line: { start: 'none', end: 'none' }, weight: 5, dash: [26, 14, 0.1, 14], tags: 'line dashed dotted' },
  { name: 'Line with a dot', line: { start: 'dot', end: 'none' }, weight: 4, tags: 'line dot timeline' },
]
