import type { PageDoc, SerializedObject } from '@/types'
import { animated, art, box, chart, circle, page, rule, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

const t = (p: PageDoc, notes: string, transition: PageDoc['transition'] = 'fade') => ({ ...p, notes, transition })
const graph = (kind: string, rows: [string, number][], colors: string[], textColor: string, width: number, height: number) =>
  ({ kind, rows: rows.map(([label, value]) => ({ label, value })), colors, textColor, showValues: true, width, height })

const studio = (): PageDoc[] => {
  const G = '#0B7A5B', K = '#16211D', Y = '#FFD84D', M = '#E2F3EC'
  const foot = (n: number, c = K): SerializedObject[] => [text('Northlight Studio', 120, 980, 600, 24, { c, o: 0.7 }), text(String(n), 1700, 980, 100, 24, { c, a: 'right', o: 0.7 })]
  return [
    t(animated(page('Cover', G, [
      art('rings', 1180, 120, 860, [Y], { opacity: 0.9 }), circle(1610, 550, 190, Y),
      text('A brand for\nevery day', 120, 300, 1100, 150, { wt: 700, c: '#fff', lh: 1.02, ls: -20 }),
      text('Identity proposal for Marlow Coffee', 124, 680, 900, 38, { c: '#fff' }), ...foot(1, '#ffffff'),
    ])), 'Welcome everyone and introduce the team. Keep this to one minute.'),
    t(page('Agenda', '#ffffff', [
      text('What we will cover', 120, 120, 900, 72, { wt: 600 }),
      ...['Where the brand stands today', 'What customers told us', 'The new direction', 'Rollout and budget'].flatMap((s, i) => [
        rule(120, 330 + i * 150, 1680, '#D5E4DC', 2), text(String(i + 1), 120, 364 + i * 150, 100, 52, { wt: 600, c: G }), text(s, 300, 368 + i * 150, 1300, 46, { wt: 500 }),
      ]), ...foot(2),
    ]), 'Four parts, about five minutes each.'),
    t(page('Finding', Y, [
      text('People love the coffee. They cannot remember the name.', 120, 250, 1300, 104, { wt: 700, lh: 1.08, ls: -10 }),
      text('Sample finding. Replace it with your own research.', 124, 760, 900, 34), art('coffee', 1430, 540, 380, [G, '#ffffff', K, '#F2B705']), ...foot(3),
    ]), 'Pause here. Let the line land before moving on.', 'push'),
    t(page('Numbers', '#ffffff', [
      text('Recognition grew each quarter', 120, 120, 1100, 64, { wt: 600 }), text('Sample data. Double-click the chart to edit it.', 122, 220, 900, 30, { c: '#55635D' }),
      chart(120, 330, graph('column', [['Q1', 24], ['Q2', 31], ['Q3', 45], ['Q4', 62]], [G], K, 1080, 580)),
      box(1310, 330, 490, 580, M, 28), text('62%', 1360, 400, 400, 150, { wt: 700, c: G, ls: -30 }), text('of regulars could name the brand by the end of the year', 1366, 640, 380, 36, { lh: 1.35 }), ...foot(4),
    ]), 'Point out the third-quarter jump, when the new cups arrived.'),
    t(page('Direction', M, [
      art('plant', 200, 210, 480), text('Warm, plain,\na little green', 860, 210, 940, 88, { wt: 700, lh: 1.08 }),
      text('One confident colour, generous space, and words you would use at the counter. The system is small enough for every shop to use well.', 864, 480, 860, 38, { lh: 1.5 }), ...foot(5),
    ]), 'Show the cup sample now.'),
    t(animated(page('Close', K, [
      text('Shall we begin?', 120, 390, 1500, 160, { wt: 700, c: '#fff', ls: -20 }), text('hello@northlight.example', 126, 640, 900, 42, { c: Y }), art('squiggle', 126, 760, 420, [Y]), ...foot(6, '#ffffff'),
    ])), 'Leave the slide up for questions.', 'zoom'),
  ]
}

const quarter = (): PageDoc[] => {
  const N = '#1F3A5F', S = '#F3F6FA', O = '#FF8A3D', K = '#14202E'
  const head = (s: string) => [box(0, 0, 28, 1080, O), text(s, 130, 90, 1500, 60, { wt: 600, c: K, f: 'Montserrat' })]
  return [
    t(page('Title', N, [
      art('city', 1000, 330, 1000, ['#1F3A5F', '#14202E', '#2F5D8C', '#FF8A3D', '#FFD9A8']), box(0, 0, 28, 1080, O),
      text('Quarterly review', 130, 250, 1300, 132, { f: 'Montserrat', wt: 800, c: '#fff', ls: -20 }), text('Results, lessons and the plan ahead', 136, 440, 900, 42, { f: 'Montserrat', c: '#D6E3F2' }),
      text('Company name  |  Third quarter', 136, 950, 800, 30, { f: 'Montserrat', c: '#D6E3F2' }),
    ]), 'State the period and the main message up front.', 'none'),
    t(page('Highlights', S, [
      ...head('Three results that matter'),
      ...([['18%', 'Revenue growth', 'Led by repeat orders in the south region'], ['4.6', 'Customer rating', 'Up from 4.2 after the support redesign'], ['11 days', 'Delivery time', 'Three days faster than last quarter']] as const).flatMap(([a, b, c], i) => [
        box(130 + i * 570, 270, 530, 560, '#ffffff', 14), box(130 + i * 570, 270, 530, 12, i === 0 ? O : N), text(a, 180 + i * 570, 350, 440, 110, { f: 'Montserrat', wt: 800, c: N, ls: -20 }),
        text(b, 184 + i * 570, 520, 420, 38, { f: 'Montserrat', wt: 600, c: K }), text(c, 184 + i * 570, 590, 420, 32, { f: 'Montserrat', c: '#4A5868', lh: 1.4 }),
      ]), text('Sample figures. Replace with your own.', 130, 900, 800, 28, { f: 'Montserrat', c: '#4A5868' }),
    ]), 'Spend most of the time on delivery; it is what the board asked about.', 'slide'),
    t(page('Trend', S, [
      ...head('Orders by month'), box(130, 240, 1660, 740, '#ffffff', 14),
      chart(190, 300, graph('area', [['Apr', 120], ['May', 142], ['Jun', 138], ['Jul', 171], ['Aug', 189], ['Sep', 214]], [N], K, 1540, 620)),
    ]), 'June dipped because of the warehouse move.', 'slide'),
    t(page('Mix', S, [
      ...head('Where revenue came from'), chart(150, 270, graph('donut', [['Online store', 46], ['Retail partners', 31], ['Wholesale', 23]], [N, O, '#8FB3D9'], K, 1100, 640)),
      text('Online became the largest channel for the first time.', 1290, 420, 500, 44, { f: 'Montserrat', wt: 600, c: K, lh: 1.35 }),
    ]), 'Connect this to the hiring plan on the next slide.', 'slide'),
    t(page('Plan', N, [
      text('Next quarter', 130, 100, 1200, 76, { f: 'Montserrat', wt: 700, c: '#fff' }),
      ...([['October', 'Open the second packing line'], ['November', 'Launch same-day delivery in two cities'], ['December', 'Move support to seven days a week']] as const).flatMap(([a, b], i) => [
        circle(165, 362 + i * 210, 22, O), ...(i < 2 ? [box(162, 384 + i * 210, 6, 166, O)] : []), text(a, 260, 325 + i * 210, 500, 34, { f: 'Montserrat', c: '#B9CDE4' }), text(b, 260, 375 + i * 210, 1400, 48, { f: 'Montserrat', wt: 600, c: '#fff' }),
      ]),
    ]), 'Each item has a named owner in the appendix.', 'slide'),
  ]
}

const lesson = (): PageDoc[] => {
  const P = '#CDBBFF', K = '#2A1F4A', L = '#FFD84D', T = '#FF8A3D', W = '#FFF9F0'
  const f = 'Nunito'
  return [
    t(animated(page('Title', P, [
      art('half-rays', 960, 560, 1040, [K, L]), text('How do\nplants eat?', 120, 170, 1200, 190, { f, wt: 800, c: K, lh: 1 }), text('Science  |  Lesson 4', 126, 640, 600, 44, { f, wt: 700, c: K }), art('plant', 1300, 230, 400),
    ]), 'pop'), 'Ask for guesses before showing the next slide.', 'push'),
    t(page('Words', W, [
      text('Three words to know', 120, 100, 1200, 84, { f, wt: 800, c: K }),
      ...([['Chlorophyll', 'The green colour in leaves that catches light', P], ['Glucose', 'The sugar a plant makes for energy', L], ['Stomata', 'Tiny holes that let air in and out', '#B5E3C8']] as const).flatMap(([a, b, c], i) => [
        box(120 + i * 570, 300, 530, 580, c, 40), text(a, 170 + i * 570, 370, 430, 58, { f, wt: 800, c: K }), text(b, 170 + i * 570, 480, 420, 44, { f, wt: 600, c: K, lh: 1.35 }),
      ]),
    ]), 'Have the class repeat each word aloud.', 'push'),
    t(page('Steps', L, [
      text('Light in, sugar out', 120, 100, 1200, 84, { f, wt: 800, c: K }),
      ...['Roots drink water', 'Leaves take in air', 'Light does the cooking'].flatMap((s, i) => [
        shape('chevron', 120 + i * 565, 330, 560, 420, [T, '#FFF9F0', P][i]), text(s, 372 + i * 565, 442, 220, 46, { f, wt: 800, c: K, lh: 1.15 }),
      ]), text('What would happen in the dark?', 120, 850, 1400, 60, { f, wt: 700, c: K }),
    ]), 'Pair discussion for two minutes.', 'push'),
    t(page('Task', '#B5E3C8', [
      text('Your turn', 120, 100, 900, 120, { f, wt: 800, c: K }), box(120, 310, 1060, 560, '#ffffff', 40),
      text('Draw a leaf\nLabel three parts\nExplain it to a partner', 190, 390, 900, 64, { f, wt: 700, c: K, lh: 1.7 }), art('palette', 1300, 380, 480),
    ]), 'Hand out the coloured pencils. Ten minutes.', 'push'),
  ]
}

export const PRESENTATIONS: TemplateSource[] = [
  { id: 'deck-studio', name: 'Studio proposal', categoryId: 'presentation', style: 'Bold', tier: 'free', tags: 'pitch brand agency proposal business coffee', colors: ['#0B7A5B', '#FFD84D', '#FFFFFF'], build: studio },
  { id: 'deck-quarter', name: 'Quarterly review', categoryId: 'presentation', style: 'Corporate', tier: 'free', tags: 'business report finance results data company', colors: ['#1F3A5F', '#FF8A3D', '#F3F6FA'], build: quarter },
  { id: 'deck-lesson', name: 'Classroom lesson', categoryId: 'presentation', style: 'Playful', tier: 'free', tags: 'education school teacher science kids', colors: ['#CDBBFF', '#FFD84D', '#2A1F4A'], build: lesson },
]
