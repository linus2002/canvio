import type { CardSpec, LineCap, ConnectorRoute, SerializedObject } from '@/types'
import { uid } from '@/utils'

export const NOTE_COLORS = ['#FFE88A', '#FFC9EC', '#DCC8FF', '#BFE3FF', '#C4F0D3', '#FFD2AE']

interface CardLook { shape?: string; fill?: string; stroke?: string; strokeWidth?: number; color?: string; size?: number; weight?: number; width?: number; height?: number; pad?: number; corner?: number; name?: string }

/** Words on a shape. The shape grows with them. */
export function card(id: string, words: string, x: number, y: number, k: CardLook = {}): SerializedObject {
  const { shape = 'rounded', fill = '#F2E6FF', stroke, strokeWidth, color = '#1B1226', size = 22, weight = 500, width = 220, height = 80, pad = 18, corner, name } = k
  const spec: CardSpec = { shape, fill, ...(stroke ? { stroke, strokeWidth: strokeWidth ?? 2 } : {}), pad, height, ...(corner ? { corner } : {}) }
  return { type: 'Textbox', kind: 'text', id, left: x, top: y, width, originX: 'left', originY: 'top', text: words, fontSize: size, fontFamily: 'Poppins', fontWeight: weight, fontStyle: 'normal', fill: color, textAlign: 'center', lineHeight: 1.2, charSpacing: 0, strokeWidth: 0, styles: [], card: spec, ...(name ? { name } : {}) }
}

export const link = (from: string, to: string, look: { route?: ConnectorRoute; start?: LineCap; end?: LineCap; stroke?: string; strokeWidth?: number } = {}): SerializedObject => ({ type: 'Link', id: uid(), from, to, look })

export type CardKind = 'note' | 'topic' | 'start' | 'step' | 'decision' | 'data'
export const CARDS: { id: CardKind; name: string; look: CardLook; words: string }[] = [
  { id: 'note', name: 'Sticky note', words: '', look: { shape: 'square', fill: NOTE_COLORS[0], width: 200, height: 200, pad: 20, size: 24, weight: 400 } },
  { id: 'topic', name: 'Main topic', words: 'Main topic', look: { shape: 'pill', fill: '#7100D6', color: '#FFFFFF', width: 260, height: 90, size: 28, weight: 600, pad: 26 } },
  { id: 'start', name: 'Start or end', words: 'Start', look: { shape: 'pill', fill: '#FFD0EF', stroke: '#D000D9', width: 200, height: 72 } },
  { id: 'step', name: 'Step', words: 'Step', look: { shape: 'rounded', fill: '#F2E6FF', stroke: '#7100D6', width: 220, height: 84 } },
  { id: 'decision', name: 'Decision', words: 'Yes or no?', look: { shape: 'diamond', fill: '#FFF3C4', stroke: '#C98A00', width: 230, height: 160, pad: 44, size: 20 } },
  { id: 'data', name: 'Input or output', words: 'Data', look: { shape: 'parallelogram', fill: '#DDF0FF', stroke: '#2F7FB8', width: 230, height: 84, pad: 34 } },
]
export const makeCard = (kind: CardKind, fill?: string): SerializedObject => {
  const c = CARDS.find((x) => x.id === kind)!
  return card(uid(), c.words, 0, 0, { ...c.look, name: c.name, ...(fill ? { fill } : {}) })
}

const label = (words: string, x: number, y: number, width: number, size = 30, extra: Record<string, unknown> = {}): SerializedObject => ({ type: 'Textbox', kind: 'text', id: uid(), left: x, top: y, width, originX: 'left', originY: 'top', text: words, fontSize: size, fontFamily: 'Poppins', fontWeight: 600, fontStyle: 'normal', fill: '#1B1226', textAlign: 'left', lineHeight: 1.2, charSpacing: 0, strokeWidth: 0, styles: [], ...extra })
const panel = (x: number, y: number, width: number, height: number, fill: string, name: string): SerializedObject => ({ type: 'Rect', kind: 'shape', id: uid(), name, left: x, top: y, width, height, originX: 'left', originY: 'top', fill, rx: 18, ry: 18, strokeWidth: 0 })
const note = (words: string, x: number, y: number, fill: string) => card(uid(), words, x, y, { ...CARDS[0].look, fill, size: 20, width: 180, height: 150, name: 'Sticky note' })

function mindMap(): SerializedObject[] {
  const root = uid(), side = [['Ideas', 'First thought', 'Second thought'], ['People', 'Who helps', 'Who decides'], ['Timing', 'This month', 'Next month'], ['Risks', 'What could slip', 'Plan B']]
  const out: SerializedObject[] = [], wires: SerializedObject[] = []
  side.forEach(([name, ...kids], i) => {
    const right = i % 2 === 0, row = Math.floor(i / 2), id = uid(), y = row * 260 - 170
    out.push(card(id, name, right ? 330 : -290, y, { width: 220, height: 70, fill: ['#FFD0EF', '#DCC8FF', '#BFE3FF', '#FFE88A'][i], size: 24, weight: 600 }))
    wires.push(link(root, id, { route: 'curved', end: 'none', stroke: '#7100D6', strokeWidth: 4 }))
    kids.forEach((k, j) => {
      const kid = uid()
      out.push(card(kid, k, right ? 640 : -600, y - 50 + j * 100, { width: 220, height: 62, fill: '#FFFFFF', stroke: '#D0C6DE', size: 20, weight: 400 }))
      wires.push(link(id, kid, { route: 'curved', end: 'none', stroke: '#A000E8', strokeWidth: 3 }))
    })
  })
  return [...wires, card(root, 'Main topic', -10, -50, { ...CARDS[1].look }), ...out]
}

function flowchart(): SerializedObject[] {
  const [a, b, c, d, e, f] = Array.from({ length: 6 }, uid), look = (k: CardKind) => CARDS.find((x) => x.id === k)!.look
  return [
    link(a, b), link(b, c), link(c, d), link(c, e), link(e, b), link(d, f),
    card(a, 'Request arrives', 10, 0, { ...look('start'), width: 220 }), card(b, 'Check the details', 10, 150, look('step')), card(c, 'Is anything missing?', 5, 310, look('decision')),
    card(d, 'Approve and file', 10, 560, look('step')), card(e, 'Ask for the rest', 370, 348, look('step')), card(f, 'Done', 20, 720, look('start')),
    label('Yes', 260, 352, 60, 20, { fill: '#5F5570' }), label('No', 134, 500, 60, 20, { fill: '#5F5570' }),
  ]
}

const columns = (names: [string, string, string[]][]): SerializedObject[] => names.flatMap(([name, fill, notes], i) => [
  panel(i * 260, 0, 240, 620, '#F8F5FC', name), label(name, i * 260 + 22, 22, 200, 26), ...notes.map((n, j) => note(n, i * 260 + 30, 80 + j * 172, fill)),
])

const timeline = (): SerializedObject[] => {
  const ids = Array.from({ length: 4 }, uid), names = ['Plan', 'Build', 'Test', 'Launch'], fills = ['#DCC8FF', '#FFC9EC', '#BFE3FF', '#FFE88A']
  return [
    ...ids.slice(1).map((id, i) => link(ids[i], id, { route: 'straight', stroke: '#7100D6' })),
    ...ids.flatMap((id, i) => [card(id, names[i], i * 290, 0, { shape: 'pill', fill: fills[i], width: 210, height: 72, size: 24, weight: 600 }), label('What happens here, and who does it.', i * 290 + 8, 92, 200, 18, { fontWeight: 400, fill: '#5F5570', lineHeight: 1.35 })]),
  ]
}

const matrix = (): SerializedObject[] => {
  const cells: [string, string, number, number][] = [['Do first', '#FFD0EF', 0, 0], ['Schedule', '#DCC8FF', 1, 0], ['Hand over', '#BFE3FF', 0, 1], ['Drop', '#ECE6F4', 1, 1]]
  return [...cells.flatMap(([n, fill, x, y]) => [panel(x * 380, y * 300, 364, 284, fill, n), label(n, x * 380 + 24, y * 300 + 20, 300, 26)]), label('Urgent', 130, -48, 120, 22, { fill: '#5F5570' }), label('Not urgent', 500, -48, 180, 22, { fill: '#5F5570' }), note('Drag notes into a square', 60, 90, '#FFFFFF')]
}

/** One thing at the top, and what hangs under it. */
function tree(): SerializedObject[] {
  const root = uid(), out: SerializedObject[] = [], wires: SerializedObject[] = []
  ;[['Design', 'Sketches', 'Colours'], ['Content', 'Texts', 'Photos'], ['Launch', 'Date', 'Guests']].forEach(([name, ...kids], i) => {
    const id = uid(), x = (i - 1) * 400
    out.push(card(id, name, x, 190, { width: 220, height: 76, fill: ['#FFD0EF', '#DCC8FF', '#BFE3FF'][i], size: 24, weight: 600 }))
    wires.push(link(root, id, { route: 'elbow', end: 'none', stroke: '#7100D6', strokeWidth: 4 }))
    kids.forEach((k, j) => { const kid = uid(); out.push(card(kid, k, x - 95 + j * 190, 370, { width: 170, height: 64, fill: '#FFFFFF', stroke: '#D0C6DE', size: 20, weight: 400 })); wires.push(link(id, kid, { route: 'elbow', end: 'none', stroke: '#A000E8', strokeWidth: 3 })) })
  })
  return [...wires, card(root, 'Main topic', -20, 0, { ...CARDS[1].look }), ...out]
}
/** Six thoughts around one. */
function star(): SerializedObject[] {
  const root = uid(), around = ['Who', 'What', 'When', 'Where', 'Why', 'How'].map((name, i) => ({ id: uid(), name, x: Math.round(Math.cos((i / 6) * 2 * Math.PI - Math.PI / 2) * 400), y: Math.round(Math.sin((i / 6) * 2 * Math.PI - Math.PI / 2) * 290), fill: ['#FFD0EF', '#DCC8FF', '#BFE3FF', '#FFE88A', '#C4F0D3', '#FFD9BF'][i] }))
  return [...around.map((a) => link(root, a.id, { route: 'straight', end: 'none', stroke: '#7100D6', strokeWidth: 4 })), card(root, 'Main topic', -10, 45, { ...CARDS[1].look }), ...around.map((a) => card(a.id, a.name, a.x + 20, a.y + 50, { width: 200, height: 80, fill: a.fill, size: 24, weight: 600 }))]
}

/** Ready-made diagrams. Every part can be moved and changed on its own. */
export const BOARD_BLOCKS: { id: string; name: string; hint: string; build: () => SerializedObject[] }[] = [
  { id: 'mind-map', name: 'Mind map', hint: 'A topic with branches', build: mindMap },
  { id: 'mind-tree', name: 'Mind map, top down', hint: 'A tree of topics', build: tree },
  { id: 'mind-star', name: 'Mind map, six questions', hint: 'Who, what, when, where, why and how', build: star },
  { id: 'flowchart', name: 'Flowchart', hint: 'Steps with a decision', build: flowchart },
  { id: 'brainstorm', name: 'Brainstorm', hint: 'Notes in three groups', build: () => columns([['Ideas', '#FFE88A', ['Write one idea per note', 'Keep it short']], ['Good', '#C4F0D3', ['Move the best ones here']], ['Next', '#DCC8FF', ['Pick one to try']]]) },
  { id: 'kanban', name: 'Task board', hint: 'To do, doing, done', build: () => columns([['To do', '#FFE88A', ['First task', 'Second task']], ['Doing', '#BFE3FF', ['Task in hand']], ['Done', '#C4F0D3', ['Finished task']]]) },
  { id: 'timeline', name: 'Project steps', hint: 'Four stages in a row', build: timeline },
  { id: 'matrix', name: 'Priority matrix', hint: 'Urgent against important', build: matrix },
]
