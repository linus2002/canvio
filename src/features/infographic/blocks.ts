import { art, box, chart, circle, rule, shape, text } from '@/features/templates/dsl'
import { defaultChart } from '@/editor/elements/chartSvg'
import type { SerializedObject } from '@/types'

const P = '#7100D6', D = '#4B00A8', K = '#1B1226', S = '#5F5570', PK = '#FF4FCB', T = '#F2E6FF'
const COLORS = [D, P, '#D000D9', PK]
/** The same steps for words on a light page, and the ink that reads best on each colour. */
const INKS = [D, P, '#B800C0', '#A3007E']
const on = (i: number) => (COLORS[i] === PK ? K : '#FFFFFF')

export type BlockGroup = 'Timelines' | 'Processes' | 'Comparisons' | 'Statistics' | 'Titles'
export interface Block { id: string; name: string; group: BlockGroup; width: number; height: number; build: () => SerializedObject[] }

/** Blocks are drawn 900 wide, then scaled to the page. Each one is made of ordinary elements. */
export const BLOCKS: Block[] = [
  { id: 'time-down', name: 'Timeline, top to bottom', group: 'Timelines', width: 900, height: 620, build: () => [
    box(98, 20, 6, 580, '#D9C2F7', 3), ...['2021', '2022', '2023', '2024'].flatMap((y, i) => [circle(101, 45 + i * 160, 21, COLORS[i]), text(y, 160, 14 + i * 160, 200, 40, { wt: 700, c: INKS[i] }), text('What happened', 360, 16 + i * 160, 520, 28, { wt: 600, c: K }), text('One or two lines about why this year mattered.', 360, 58 + i * 160, 520, 22, { c: S, lh: 1.4 })]),
  ] },
  { id: 'time-across', name: 'Timeline, left to right', group: 'Timelines', width: 900, height: 260, build: () => [
    box(20, 76, 860, 6, '#D9C2F7', 3), ...['Jan', 'Apr', 'Jul', 'Oct'].flatMap((m, i) => [text(m, 10 + i * 225, 0, 205, 32, { wt: 700, c: INKS[i], a: 'center' }), circle(112 + i * 225, 79, 17, COLORS[i]), text('Milestone', 10 + i * 225, 120, 205, 25, { wt: 600, a: 'center', c: K }), text('A short note about it', 20 + i * 225, 158, 185, 20, { a: 'center', c: S, lh: 1.35 })]),
  ] },
  { id: 'steps-numbered', name: 'Numbered steps', group: 'Processes', width: 900, height: 480, build: () => ['Start here', 'Then this', 'Finish'].flatMap((s, i) => [
    box(0, i * 165, 900, 145, T, 24), circle(80, 72 + i * 165, 44, COLORS[i]), text(String(i + 1), 36, 45 + i * 165, 88, 44, { wt: 700, c: '#FFFFFF', a: 'center' }), text(s, 160, 28 + i * 165, 700, 34, { wt: 600, c: K }), text('Say what to do in one plain sentence.', 160, 78 + i * 165, 700, 24, { c: S }),
  ]) },
  { id: 'steps-arrows', name: 'Arrow process', group: 'Processes', width: 900, height: 240, build: () => ['Plan', 'Make', 'Check', 'Share'].flatMap((s, i) => [
    shape(i ? 'chevron' : 'arrow-tag', i * 218, 0, 246, 120, COLORS[i]), text(s, i * 218 + (i ? 58 : 14), 40, 170, 32, { wt: 600, c: on(i), a: 'center' }), text('One line on this step', i * 218 + 22, 146, 190, 21, { c: S, a: 'center', lh: 1.35 }),
  ]) },
  { id: 'cycle', name: 'Cycle', group: 'Processes', width: 900, height: 640, build: () => [
    shape('ring', 240, 110, 420, 420, '#E3CCFF'), text('The cycle', 330, 290, 240, 40, { wt: 700, a: 'center', c: K }),
    ...([[450, 90, 'Learn'], [680, 320, 'Plan'], [450, 550, 'Try'], [220, 320, 'Review']] as const).flatMap(([x, y, n], i) => [circle(x, y, 86, COLORS[i]), text(n, x - 80, y - 20, 160, 30, { wt: 600, c: on(i), a: 'center' })]),
  ] },
  { id: 'versus', name: 'Two sides', group: 'Comparisons', width: 900, height: 560, build: () => [
    box(0, 0, 440, 560, T, 28), box(460, 0, 440, 560, '#FFE1F5', 28), circle(450, 316, 46, K), text('or', 410, 296, 80, 32, { wt: 700, a: 'center', c: '#FFFFFF' }),
    ...([[0, 'Option one', D], [460, 'Option two', '#A3007E']] as const).flatMap(([x, n, c]) => [text(n, x + 40, 50, 330, 40, { wt: 700, c }), ...['First point', 'Second point', 'Third point', 'Fourth point'].flatMap((q, i) => [circle(x + 56, 178 + i * 92, 14, c), text(q, x + 92, 158 + i * 92, 310, 28, { wt: 500, c: K })])]),
  ] },
  { id: 'table', name: 'Comparison table', group: 'Comparisons', width: 900, height: 470, build: () => [
    box(0, 0, 900, 90, D, 16), ...['Feature', 'Basic', 'Plus'].map((h, i) => text(h, [32, 400, 660][i], 26, 240, 30, { wt: 600, c: '#FFFFFF', a: i ? 'center' : 'left' })),
    ...[['Price', '$9', '$19'], ['Projects', '5', '50'], ['Support', 'Email', 'Phone'], ['Storage', '10 GB', '100 GB']].flatMap((r, i) => [...(i % 2 ? [] : [box(0, 98 + i * 92, 900, 90, T, 12)]), ...r.map((c, j) => text(c, [32, 400, 660][j], 126 + i * 92, 240, 27, { wt: j ? 600 : 400, c: K, a: j ? 'center' : 'left' }))]),
  ] },
  { id: 'table-week', name: 'Weekly schedule table', group: 'Comparisons', width: 900, height: 520, build: () => [
    ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].flatMap((d, i) => [box(130 + i * 154, 0, 146, 64, P, 12), text(d, 130 + i * 154, 18, 146, 25, { wt: 600, c: '#FFFFFF', a: 'center' })]),
    ...['9:00', '11:00', '13:00', '15:00'].flatMap((h, r) => [text(h, 0, 112 + r * 112, 110, 24, { wt: 600, c: D }), ...[0, 1, 2, 3, 4].flatMap((i) => [box(130 + i * 154, 76 + r * 112, 146, 100, (r + i) % 2 ? '#FBF8FF' : T, 12), text((r + i) % 3 === 0 ? 'Lesson' : 'Free', 130 + i * 154, 112 + r * 112, 146, 21, { c: K, a: 'center' })])]),
  ] },
  { id: 'table-price', name: 'Price table', group: 'Comparisons', width: 900, height: 430, build: () => [
    ...[['Item', 'Number', 'Price', 'Total'], ['First item', '2', '$15', '$30'], ['Second item', '1', '$40', '$40'], ['Third item', '3', '$10', '$30']].flatMap((r, i) => [...r.map((c, j) => text(c, [10, 420, 580, 740][j], 20 + i * 80, [390, 140, 140, 150][j], i ? 27 : 23, { wt: i ? 400 : 600, c: i ? K : D, a: j ? 'right' : 'left' })), rule(0, 72 + i * 80, 900, i ? '#D9C2F7' : D, i ? 2 : 4)]),
    text('Total', 420, 354, 300, 32, { wt: 700, c: K, a: 'right' }), text('$100', 740, 354, 150, 32, { wt: 700, c: P, a: 'right' }),
  ] },
  { id: 'compare-chart', name: 'Comparison chart', group: 'Comparisons', width: 900, height: 600, build: () => [text('This year against last year', 0, 0, 900, 36, { wt: 600, c: K }), chart(0, 80, { ...defaultChart('compare'), width: 900, height: 510 })] },
  { id: 'stat-row', name: 'Three figures', group: 'Statistics', width: 900, height: 210, build: () => [['72%', 'would recommend it'], ['3.4x', 'faster than before'], ['12k', 'people reached']].flatMap(([v, l], i) => [text(v, i * 305, 0, 290, 88, { wt: 700, c: INKS[i], a: 'center' }), text(l, i * 305 + 20, 120, 250, 25, { c: S, a: 'center', lh: 1.35 })]) },
  { id: 'stat-big', name: 'One big figure', group: 'Statistics', width: 900, height: 340, build: () => [box(0, 0, 900, 340, D, 32), text('8 in 10', 50, 60, 480, 128, { wt: 700, c: '#FFFFFF', ls: -20 }), text('Write what the figure means, and where it comes from.', 54, 226, 460, 27, { c: '#E3CCFF', lh: 1.4 }), art('bulb', 640, 50, 170)] },
  { id: 'people', name: 'People out of ten', group: 'Statistics', width: 900, height: 260, build: () => [...Array.from({ length: 10 }, (_, i) => i).flatMap((i) => [circle(45 + i * 90, 34, 26, i < 7 ? P : '#DDD2EA'), shape('arch', 14 + i * 90, 68, 62, 86, i < 7 ? P : '#DDD2EA')]), text('7 out of 10 people agree', 0, 190, 900, 36, { wt: 600, c: K, a: 'center' })] },
  { id: 'progress-set', name: 'Progress bars', group: 'Statistics', width: 900, height: 420, build: () => [['Research', 90], ['Design', 65], ['Build', 40]].map(([l, v], i) => chart(0, i * 145, { ...defaultChart('progress'), rows: [{ label: String(l), value: Number(v) }], colors: [COLORS[i], ...COLORS], width: 900, height: 120 })) },
  { id: 'share', name: 'Share of a whole', group: 'Statistics', width: 900, height: 480, build: () => [text('Where the time goes', 0, 0, 900, 36, { wt: 600, c: K }), chart(0, 70, { ...defaultChart('donut'), rows: [{ label: 'Meetings', value: 30 }, { label: 'Making', value: 45 }, { label: 'Email', value: 15 }, { label: 'Breaks', value: 10 }], width: 760, height: 400 })] },
  { id: 'title', name: 'Title block', group: 'Titles', width: 900, height: 270, build: () => [box(0, 0, 90, 12, PK, 6), text('A clear title for\nyour facts', 0, 40, 900, 76, { wt: 700, c: K, lh: 1.08, ls: -10 }), text('One sentence that says what people will learn.', 0, 236, 860, 28, { c: S })] },
  { id: 'section', name: 'Section heading', group: 'Titles', width: 900, height: 80, build: () => [circle(36, 38, 36, P), text('1', 0, 14, 72, 38, { wt: 700, c: '#FFFFFF', a: 'center' }), text('Section heading', 100, 12, 600, 42, { wt: 600, c: K }), rule(100, 74, 800, '#D9C2F7', 3)] },
  { id: 'source', name: 'Source line', group: 'Titles', width: 900, height: 50, build: () => [rule(0, 0, 900, '#D0C6DE', 2), text('Source: name the study or site, and the year.', 0, 18, 900, 21, { c: S })] },
]
export const block = (id: string): Block | undefined => BLOCKS.find((b) => b.id === id)
