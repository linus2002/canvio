import { BOARD_BLOCKS } from '@/editor/board/cards'
import { COLLAGE_DEFAULTS, TINTS, cellRect, collageLayout } from '@/features/collage/layouts'
import { block } from '@/features/infographic/blocks'
import type { Background, CollageSpec, ElementAnimation, Keyframe, LoopAnimation, PageDoc, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { art, box, circle, gradient, page, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

const K = '#1B1226', D = '#4B00A8', P = '#7100D6', PK = '#FF4FCB'

/* Animations */

type Moves = { animation?: ElementAnimation; exit?: ElementAnimation; loop?: LoopAnimation; keys?: Keyframe[] }
const move = (o: SerializedObject, m: Moves): SerializedObject => ({ ...o, ...m })
const enter = (effect: ElementAnimation['effect'], delay: number, duration = 0.6): Moves => ({ animation: { effect, delay, duration } })
const key = (at: number, k: Partial<Keyframe> = {}): Keyframe => ({ at, dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1, ease: 'smooth', ...k })
const clip = (name: string, bg: string | Background, duration: number, objects: SerializedObject[]): PageDoc => page(name, bg, objects, { duration })

const ANIMATIONS: TemplateSource[] = [
  { id: 'anim-reveal', name: 'Logo reveal', categoryId: 'animation', style: 'Bold', tier: 'free', tags: 'logo intro reveal brand opener', colors: [D, PK], build: () => [clip('Reveal', gradient(45, D, P, '#D000D9'), 4, [
    move(circle(540, 440, 210, '#ffffff'), { keys: [key(0, { scale: 0.01 }), key(0.7, { scale: 1.12 }), key(1, { scale: 1 })] }),
    move(shape('sparkle', 410, 310, 260, 260, P), { keys: [key(0.5, { scale: 0.01, angle: -180 }), key(1.4, { fill: P }), key(2.6, { angle: 90, fill: PK })] }),
    move(text('Your name', 90, 730, 900, 110, { wt: 700, c: '#fff', a: 'center', ls: -10 }), enter('rise', 1.2)), move(text('What you do, in five words', 90, 870, 900, 38, { c: '#fff', a: 'center' }), enter('fade', 1.7)),
  ])] },
  { id: 'anim-sale', name: 'Moving sale post', categoryId: 'animation', style: 'Playful', tier: 'free', tags: 'sale offer shop social post', colors: ['#FFC93C', '#C2185B'], build: () => [clip('Sale', '#FFC93C', 5, [
    move(shape('burst', 140, 120, 800, 800, '#C2185B'), { loop: { effect: 'spin', period: 24, delay: 0 }, ...enter('zoom', 0) }),
    move(text('30%', 190, 340, 700, 260, { f: 'Archivo Black', c: '#fff', a: 'center', ls: -20 }), { ...enter('pop', 0.5), loop: { effect: 'pulse', period: 1.6, delay: 1.4 } }), move(text('off everything', 190, 630, 700, 58, { wt: 600, c: '#fff', a: 'center' }), enter('fade', 1)),
    move(box(290, 900, 500, 96, K, 48), enter('rise', 1.4)), move(text('Until Sunday', 290, 926, 500, 40, { wt: 600, c: '#FFC93C', a: 'center' }), enter('rise', 1.5)),
  ])] },
  { id: 'anim-quote', name: 'Words one by one', categoryId: 'animation', style: 'Minimal', tier: 'free', tags: 'quote text typography words', colors: ['#F2E6FF', D], build: () => [clip('Words', '#F2E6FF', 6, [
    ...['Start', 'before', 'you', 'are', 'ready.'].map((w, i) => move(text(w, 110, 150 + i * 150, 860, 130, { wt: 700, c: i === 4 ? P : D, ls: -10 }), { ...enter('slide', 0.2 + i * 0.45, 0.5), exit: { effect: 'fade', delay: 5.2 + i * 0.08, duration: 0.4 } })),
  ])] },
  { id: 'anim-steps', name: 'Moving steps', categoryId: 'animation', style: 'Corporate', tier: 'free', tags: 'steps explainer how to process', colors: ['#ffffff', P], build: () => [clip('Steps', '#ffffff', 8, [
    move(text('How it works', 90, 90, 900, 84, { wt: 700, c: K }), enter('rise', 0)),
    ...['Tell us what you need', 'We send three prices', 'Pick one and relax'].flatMap((t, i) => [move(box(90, 270 + i * 240, 900, 200, '#F2E6FF', 32), enter('rise', 0.7 + i * 1.4)), move(circle(200, 370 + i * 240, 58, [D, P, '#D000D9'][i]), enter('pop', 1 + i * 1.4)), move(text(String(i + 1), 142, 338 + i * 240, 116, 56, { wt: 700, c: '#fff', a: 'center' }), enter('pop', 1.1 + i * 1.4)), move(text(t, 300, 346 + i * 240, 660, 42, { wt: 600, c: K }), enter('fade', 1.3 + i * 1.4))]),
  ])] },
  { id: 'anim-float', name: 'Floating shapes', categoryId: 'animation', style: 'Playful', tier: 'free', tags: 'loop background shapes calm', colors: [P, PK], build: () => [clip('Loop', gradient(70, '#1B0A3C', D), 6, [
    move(circle(260, 300, 130, PK), { loop: { effect: 'float', period: 6, delay: 0 } }), move(shape('hexagon', 640, 160, 260, 260, '#A000E8'), { loop: { effect: 'swing', period: 6, delay: 0 } }), move(shape('star-4', 180, 640, 240, 240, '#FFC93C'), { loop: { effect: 'spin', period: 6, delay: 0 } }), move(shape('blob-a', 600, 600, 340, 340, '#D000D9'), { loop: { effect: 'sway', period: 3, delay: 0 } }), move(art('st-heart', 440, 440, 190), { loop: { effect: 'pulse', period: 2, delay: 0 } }),
  ])] },
]

/* Whiteboards */

const boardOf = (id: string, dx: number, dy: number) => () => [page('Board', '#ffffff', BOARD_BLOCKS.find((b) => b.id === id)!.build().map((o) => (o.type === 'Link' ? o : { ...o, left: Number(o.left) + dx, top: Number(o.top) + dy })))]
const BOARDS: TemplateSource[] = [
  { id: 'board-mind', name: 'Mind map', categoryId: 'whiteboard', style: 'Playful', tier: 'free', tags: 'mind map ideas topics branches', colors: [P, '#FFD0EF'], build: boardOf('mind-map', 670, 440) },
  { id: 'board-flow', name: 'Flowchart', categoryId: 'whiteboard', style: 'Corporate', tier: 'free', tags: 'flowchart process decision diagram', colors: ['#F2E6FF', '#FFF3C4'], build: boardOf('flowchart', 500, 90) },
  { id: 'board-brainstorm', name: 'Brainstorm wall', categoryId: 'whiteboard', style: 'Playful', tier: 'free', tags: 'brainstorm sticky notes ideas workshop', colors: ['#FFE88A', '#DCC8FF'], build: boardOf('brainstorm', 420, 180) },
  { id: 'board-tasks', name: 'Task board', categoryId: 'whiteboard', style: 'Minimal', tier: 'free', tags: 'tasks kanban to do planning', colors: ['#FFE88A', '#BFE3FF'], build: boardOf('kanban', 420, 180) },
  { id: 'board-plan', name: 'Project steps', categoryId: 'whiteboard', style: 'Corporate', tier: 'free', tags: 'project plan timeline stages roadmap', colors: ['#DCC8FF', '#FFC9EC'], build: boardOf('timeline', 260, 400) },
  { id: 'board-matrix', name: 'Priority matrix', categoryId: 'whiteboard', style: 'Corporate', tier: 'free', tags: 'priority urgent important matrix planning', colors: ['#FFD0EF', '#BFE3FF'], build: boardOf('matrix', 430, 220) },
]

/* Collages that the Collage panel can lay out again */

const grid = (layout: string, look: Partial<CollageSpec>, bg: string | Background) => (): PageDoc[] => {
  const spec: CollageSpec = { ...COLLAGE_DEFAULTS, ...look, layout }
  return [page('Collage', bg, collageLayout(layout)!.cells.map((cell, i): SerializedObject => {
    const r = cellRect(cell, spec, 1200, 1200)
    return { type: 'Slot', shape: 'square', id: uid(), left: r.x, top: r.y, width: r.w, height: r.h, tint: TINTS[i % TINTS.length], radius: spec.radius, cell }
  }), { collage: spec })]
}
const COLLAGES: TemplateSource[] = [
  { id: 'collage-even', name: 'Even four', categoryId: 'collage', style: 'Minimal', tier: 'free', tags: 'photo grid four simple square', colors: ['#FFFFFF', '#E3D6F5'], build: grid('four', {}, '#ffffff') },
  { id: 'collage-mosaic', name: 'Photo mosaic', categoryId: 'collage', style: 'Elegant', tier: 'free', tags: 'photo mosaic five album', colors: [K, '#E3D6F5'], build: grid('mosaic', { gap: 10, margin: 10 }, K) },
  { id: 'collage-round', name: 'Soft nine', categoryId: 'collage', style: 'Playful', tier: 'free', tags: 'photo grid nine rounded family', colors: ['#FFD3F1', PK], build: grid('nine', { gap: 26, margin: 60, radius: 48 }, gradient(45, '#F2E6FF', '#FFD3F1')) },
  { id: 'collage-feature', name: 'One big, three small', categoryId: 'collage', style: 'Minimal', tier: 'free', tags: 'photo travel feature story', colors: ['#F8F5FC', D], build: grid('side-three', { gap: 20, margin: 48, radius: 16 }, '#F8F5FC') },
]

/* Infographics, put together from the blocks of the Blocks panel */

const stack = (list: [string, number][], bg: string | Background) => (): PageDoc[] => [page('Infographic', bg, list.flatMap(([id, y]) => block(id)!.build().map((o) => ({ ...o, left: Number(o.left) + 50, top: Number(o.top) + y }))))]
const INFOGRAPHICS: TemplateSource[] = [
  { id: 'info-history', name: 'A short history', categoryId: 'infographic', style: 'Minimal', tier: 'free', tags: 'timeline history years company', colors: ['#FFFFFF', P], build: stack([['title', 90], ['time-down', 450], ['stat-big', 1170], ['people', 1610], ['progress-set', 1960], ['source', 2420]], '#ffffff') },
  { id: 'info-versus', name: 'This or that', categoryId: 'infographic', style: 'Bold', tier: 'free', tags: 'comparison versus options table chart', colors: ['#F2E6FF', '#FFE1F5'], build: stack([['title', 90], ['versus', 440], ['compare-chart', 1090], ['table', 1790], ['source', 2380]], '#ffffff') },
  { id: 'info-process', name: 'Process explained', categoryId: 'infographic', style: 'Corporate', tier: 'free', tags: 'process steps cycle how to', colors: [D, '#F8F5FC'], build: stack([['title', 90], ['steps-arrows', 460], ['cycle', 760], ['steps-numbered', 1470], ['stat-row', 2070], ['source', 2400]], '#FCFAFF') },
]

export const STUDIO_TEMPLATES: TemplateSource[] = [...ANIMATIONS, ...BOARDS, ...COLLAGES, ...INFOGRAPHICS]
