import { CHART_KINDS, chartSvg, defaultChart } from '@/editor/elements/chartSvg'
import { ART, artUrl, type ArtDef } from '@/editor/elements/art'
import { FRAME_GRIDS } from '@/features/collage/layouts'
import { BLOCKS } from '@/features/infographic/blocks'
import { BOARD_BLOCKS } from '@/editor/board/cards'
import { MOCKUPS } from '@/editor/elements/mockups'
import { FRAME_SHAPES, LINE_PRESETS, SHAPES, linePath, shapeGroup, shapePath } from '@/editor/elements/shapes'
import { GRADIENTS } from '@/components/ui/gradients'
import { PATTERNS, patternSvg } from '@/editor/background/patterns'
import { namesOf } from '../color'
import { SOUNDS } from '../sounds'
import type { Background } from '@/types'
import type { Found, FoundType, Licence, Look, Provider } from '../types'
import { answer } from './answer'

/* What CANVIO brings along itself. It works without a connection. */

const OWN: Licence = { name: 'CANVIO original, free to use', credit: false }
const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`
const draw = (body: string, box = '-2 -2 104 104') => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`)
const make = (type: FoundType, group: string, id: string, name: string, tags: string, thumb: string, insert: Found['insert'], more: Partial<Found> = {}): Found =>
  ({ id: `canvio:${id}`, name, type, group, tags, provider: 'canvio', thumb, licence: OWN, format: 'svg', look: 'flat', insert, ...more })

const ART_PLACE: Record<ArtDef['group'], [FoundType, string, string, Look]> = {
  illustration: ['illustration', 'illustration', 'illustration drawing vector', 'flat'], sticker: ['sticker', 'static', 'sticker', 'sticker'], decor: ['graphic', 'decorative', 'decorative decoration ornament', 'flat'],
  pattern: ['graphic', 'pattern', 'pattern background seamless', 'flat'], solid: ['shape', '3d', '3d shape solid geometric', '3d'], organic: ['shape', 'organic', 'organic abstract shape', 'flat'],
  border: ['shape', 'border', 'border frame edge', 'outline'], divider: ['shape', 'divider', 'divider separator line', 'flat'], texture: ['graphic', 'texture', 'texture background', 'flat'],
  emoji: ['sticker', 'emoji', 'emoji sticker', 'sticker'], character: ['illustration', 'character', 'character cartoon people illustration', 'flat'], abstract: ['graphic', 'abstract', 'abstract geometric graphic', 'flat'],
  badge: ['graphic', 'badge', 'badge graphic', 'flat'], ribbon: ['graphic', 'ribbon', 'ribbon graphic', 'flat'], banner: ['graphic', 'banner', 'banner graphic', 'flat'], label: ['graphic', 'label', 'label graphic', 'flat'], bubble: ['graphic', 'bubble', 'speech bubble graphic', 'flat'],
  callout: ['graphic', 'callout', 'callout graphic', 'flat'], overlay: ['graphic', 'overlay', 'overlay effect', 'flat'], lineart: ['graphic', 'lineart', 'line art drawing', 'outline'], doodle: ['graphic', 'doodle', 'doodle hand drawn', 'hand'], season: ['sticker', 'season', 'seasonal sticker', 'sticker'],
}
/** Stickers that move. They are the same drawings with a movement that repeats, which the video and GIF exports keep. */
const LIVELY: [string, 'pulse' | 'bounce' | 'float' | 'sway' | 'swing' | 'spin' | 'blink'][] = [['e-laugh', 'bounce'], ['e-love', 'pulse'], ['e-wink', 'swing'], ['e-party', 'bounce'], ['e-cool', 'sway'], ['e-cry', 'float'], ['e-angry', 'sway'], ['e-sleep', 'float'], ['e-smile', 'bounce'], ['e-wow', 'pulse'], ['a-rays', 'spin'], ['s-gem', 'float'],
  ['st-heart', 'pulse'], ['st-sun', 'spin'], ['st-bolt', 'blink'], ['st-new', 'swing'], ['st-flame', 'sway'], ['st-chat', 'bounce'], ['st-cloud', 'float'], ['st-flower', 'spin'], ['st-gift', 'bounce'], ['st-pin', 'bounce'], ['st-smile', 'swing'], ['st-check', 'pulse'],
  ['x-snowflake', 'spin'], ['x-snowman', 'sway'], ['x-autumn', 'swing'], ['x-spring', 'spin'], ['x-pumpkin', 'bounce'], ['x-tree', 'pulse'], ['x-lantern', 'swing'], ['x-fireworks', 'pulse'], ['x-trophy', 'bounce'], ['x-burst', 'spin'], ['x-bow', 'pulse'], ['x-shout', 'pulse'], ['x-pennants', 'float']]

let index: Found[] | null = null
/** Fills for a whole page. A click puts one behind everything on it. */
const SOLIDS: [string, string, string][] = [['White', '#ffffff', 'minimal'], ['Paper', '#faf6ef', 'minimal'], ['Mist', '#f1f0f5', 'minimal'], ['Lilac', '#efe6fa', 'minimal'], ['Mint', '#e2f3ec', 'minimal'], ['Sky', '#e3f0fb', 'minimal'], ['Blush', '#fdeaf3', 'minimal'], ['Sand', '#f3e6d2', 'minimal'], ['Ink', '#1b1226', 'professional'], ['Navy', '#14233f', 'professional'], ['Slate', '#3b4252', 'professional'], ['Forest', '#0f3d2e', 'professional'], ['Wine', '#5a1230', 'professional'], ['Purple', '#7100d6', 'solid'], ['Pink', '#ff4fcb', 'solid'], ['Red', '#e23b45', 'solid'], ['Orange', '#ff8a3d', 'solid'], ['Yellow', '#ffd23f', 'solid'], ['Green', '#2fa36b', 'solid'], ['Blue', '#3d8fd6', 'solid'], ['Brown', '#8a5a33', 'solid'], ['Grey', '#8f8a97', 'solid'], ['Black', '#16121b', 'solid']]
const CALM: [string, [string, string], string][] = [['Evening blue', ['#14233f', '#3d6ea5'], 'professional'], ['Graphite', ['#2b2f3a', '#5b6475'], 'professional'], ['Royal', ['#2a1452', '#7100d6'], 'professional'], ['Deep green', ['#0b3528', '#2fa36b'], 'professional'], ['First light', ['#fff7ee', '#ffe3ef'], 'minimal'], ['Soft lilac', ['#ffffff', '#e9ddfb'], 'minimal'], ['Clear sky', ['#ffffff', '#d5e9fb'], 'minimal'], ['Pale mint', ['#ffffff', '#d5f0e3'], 'minimal']]
const capital = (s: string) => s.replace(/^./, (x) => x.toUpperCase())
const fill = (id: string, group: string, name: string, tags: string, thumb: string, background: Background, colors: string[]) => make('background', group, id, name, `${tags} background`, thumb, { type: 'backdrop', background }, { width: 100, height: 100, colors: namesOf(colors) })
const blend = (c: [string, string]): Background => ({ type: 'gradient', angle: 45, stops: [{ offset: 0, color: c[0] }, { offset: 1, color: c[1] }] })
const blendUrl = (c: [string, string]) => draw(`<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>`, '0 0 100 100')

export function localItems(): Found[] {
  if (index) return index
  const art = ART.map((a) => { const [type, group, tags, look] = ART_PLACE[a.group]; return make(type, group, `art-${a.id}`, a.name, `${a.tags} ${tags}`, artUrl(a.id), { type: 'art', id: a.id }, { width: a.w, height: a.h, colors: namesOf(a.colors), look }) })
  index = [
    ...SHAPES.map((s) => make('shape', shapeGroup(s.id), `shape-${s.id}`, s.name, `${s.tags} shape ${shapeGroup(s.id)}`, draw(`<path d="${shapePath(s.id)}" fill="#7100d6"/>`), { type: 'shape', id: s.id }, { width: 100, height: 100, colors: ['purple'] })),
    ...LINE_PRESETS.map((l, i) => {
      const arrow = l.line.start === 'arrow' || l.line.end === 'arrow'
      return make('shape', arrow ? 'arrow' : 'line', `line-${i}`, l.name, `${l.tags} ${arrow ? 'arrow' : ''}`, draw(`<path d="${linePath({ ...l.line, length: 80 }, l.weight * 0.6)}" fill="none" stroke="#16211d" stroke-width="${l.weight * 0.6}" stroke-linecap="round" stroke-linejoin="round"${l.dash ? ` stroke-dasharray="${l.dash.map((d) => d * 0.5).join(' ')}"` : ''}/>`, '-8 -14 96 28'), { type: 'line', index: i }, { width: 192, height: 56, colors: ['black'], look: 'outline' })
    }),
    ...art,
    ...LIVELY.map(([id, effect]) => { const a = ART.find((x) => x.id === id)!; return make('sticker', 'animated', `live-${id}`, `${a.name}, moving`, `${a.tags} animated moving sticker gif ${effect}`, artUrl(id), { type: 'art', id, loop: { effect, period: effect === 'spin' ? 8 : 1.4, delay: 0 } }, { width: a.w, height: a.h, colors: namesOf(a.colors), look: 'sticker', moving: true }) }),
    ...FRAME_SHAPES.map((f) => { const s = SHAPES.find((x) => x.id === f)!, kind = /^(circle|oval|oval-tall|ring|semicircle|seal)$/.test(f) ? 'circle' : /blob|leaf|flower|drop|heart/.test(f) ? 'organic' : 'geometric'; return make('frame', kind, `frame-${f}`, `${s.name} frame`, `${s.tags} photo picture frame ${kind} image`, draw(`<path d="${shapePath(f)}" fill="#d3bff0"/>`), { type: 'frame', id: f }, { width: 100, height: 100 }) }),
    make('frame', 'polaroid', 'polaroid', 'Instant photo frame', 'polaroid instant photo picture frame retro', draw('<rect width="84" height="100" x="8" fill="#ffffff" stroke="#d8d2e0"/><rect x="14" y="7" width="72" height="70" fill="#d3bff0"/>'), { type: 'polaroid', tilt: 0 }, { width: 84, height: 100 }),
    make('frame', 'polaroid', 'polaroid-tilt', 'Tilted instant photo frame', 'polaroid instant photo picture frame retro tilted', draw('<g transform="rotate(-7 50 50)"><rect width="80" height="94" x="10" y="3" fill="#ffffff" stroke="#d8d2e0"/><rect x="16" y="9" width="68" height="66" fill="#d3bff0"/></g>'), { type: 'polaroid', tilt: -7 }, { width: 90, height: 100 }),
    ...FRAME_GRIDS.map((g) => make('frame', g.cells.length > 3 ? 'collage' : 'grid', `grid-${g.id}`, `${g.name} grid`, `photo grid collage layout ${g.cells.length} pictures images`, draw(g.cells.map(([x, y, w, h], i) => `<rect x="${x * 10 + 2}" y="${y * 10 + 2}" width="${w * 10 - 4}" height="${h * 10 - 4}" rx="2" fill="${i % 2 ? '#e3d6f5' : '#d3bff0'}"/>`).join(''), '0 0 100 100'), { type: 'frameGrid', id: g.id }, { width: 100, height: 100 })),
    ...CHART_KINDS.map((c) => make('chart', 'chart', `chart-${c.value}`, `${c.label} chart`, 'chart graph data statistics infographic', svgUrl(chartSvg({ ...defaultChart(c.value), showValues: false })), { type: 'chart', kind: c.value }, { width: 300, height: 200 })),
    ...BLOCKS.map((b) => make('diagram', 'infographic', `block-${b.id}`, b.name, `${b.group} infographic diagram data`, `block:${b.id}`, { type: 'block', id: b.id }, { width: b.width, height: b.height })),
    ...BOARD_BLOCKS.map((b) => make('diagram', 'board', `board-${b.id}`, b.name, `${b.hint} diagram flowchart planning`, `board:${b.id}`, { type: 'board', id: b.id }, { width: 300, height: 200 })),
    ...MOCKUPS.map((m) => make('mockup', 'mockup', `mockup-${m.id}`, m.name, `mockup ${m.tags}`, `mockup:${m.id}`, { type: 'mockup', id: m.id }, { width: m.width, height: m.height })),
    ...GRADIENTS.map((c, i) => fill(`gradient-${i}`, 'gradient', capital(`${namesOf(c).join(' and ')} gradient`), 'gradient color blend abstract', blendUrl(c), blend(c), c)),
    ...CALM.map(([name, c, group]) => fill(`calm-${name.toLowerCase().replace(/ /g, '-')}`, group, name, `gradient ${group} calm simple`, blendUrl(c), blend(c), c)),
    ...SOLIDS.map(([name, c, group]) => fill(`solid-${name.toLowerCase()}`, group, name, `solid plain color ${group}`, draw(`<rect width="100" height="100" fill="${c}"/>`, '0 0 100 100'), { type: 'color', color: c }, [c])),
    ...PATTERNS.map((p) => fill(`pattern-${p.id}`, 'pattern', p.name, 'pattern seamless repeat geometric', svgUrl(patternSvg(p.id, p.colors, 26, 100, 100)), { type: 'pattern', pattern: p.id, colors: p.colors, size: 12 }, p.colors)),
    ...SOUNDS.map((s) => make('audio', s.group ?? 'effect', `sound-${s.id}`, s.name, `${s.tags} sound effect`, '', undefined, { file: `sound:${s.id}`, duration: s.seconds, format: 'wav', look: undefined })),
  ]
  return index
}

export const local: Provider = {
  id: 'canvio', name: 'CANVIO', about: 'Made for CANVIO. Colours stay editable.',
  types: () => ['graphic', 'illustration', 'shape', 'sticker', 'frame', 'background', 'chart', 'diagram', 'mockup', 'audio'], sorts: () => ['name'],
  search: async (ask, page) => answer(localItems(), ask, page),
}
