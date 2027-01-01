import type { PageDoc, SerializedObject } from '@/types'
import { animated, art, box, chart, circle, frame, gradient, page, rule, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

const K = '#1B1226', S = '#5F5570'
const slide = (p: PageDoc, notes: string, transition: PageDoc['transition'] = 'fade'): PageDoc => ({ ...p, notes, transition })
const graph = (kind: string, rows: [string, number, number?][], colors: string[], width: number, height: number, textColor = K, series?: [string, string]) =>
  ({ kind, rows: rows.map(([label, value, other]) => ({ label, value, ...(other === undefined ? {} : { other }) })), colors, textColor, showValues: true, width, height, ...(series ? { series } : {}) })
const points = (list: [string, string][], x: number, y: number, w: number, color: string, gap = 170, c = K): SerializedObject[] =>
  list.flatMap(([a, b], i) => [box(x, y + i * gap + 6, 10, gap - 50, color, 5), text(a, x + 40, y + i * gap, w, 38, { wt: 600, c }), text(b, x + 40, y + 54 + i * gap, w, 28, { c, o: 0.75, lh: 1.4 })])
const figures = (list: [string, string][], x: number, y: number, w: number, color: string, c = K): SerializedObject[] =>
  list.flatMap(([v, l], i) => [text(v, x + i * w, y, w - 40, 112, { wt: 700, c: color, ls: -20 }), text(l, x + 4 + i * w, y + 146, w - 80, 30, { c, o: 0.8, lh: 1.4 })])

const marketing = (): PageDoc[] => {
  const P = '#C2185B', Y = '#FFC93C', B = '#FFF3E6'
  const head = (t: string) => [box(120, 116, 64, 12, P, 6), text(t, 120, 150, 1300, 68, { wt: 700, c: K })]
  return [
    slide(animated(page('Cover', P, [shape('burst', 1180, 180, 640, 640, Y), art('megaphone', 1310, 330, 390), text('Spring\ncampaign plan', 120, 330, 1050, 124, { wt: 700, c: '#fff', lh: 1.04, ls: -20 }), text('Marketing team, sample deck', 126, 680, 900, 36, { c: '#fff' })])), 'Say what the campaign is for in one line.'),
    slide(page('Audience', B, [...head('Who we want to reach'), ...points([['Busy parents', 'Shop on a phone, after eight in the evening.'], ['First-time buyers', 'Read reviews before they look at the price.'], ['Regulars', 'Come back when we remind them kindly.']], 120, 330, 800, P, 190), frame('circle', 1220, 300, 520, 520, '#FFD9B0')]), 'Swap in a photo of a real customer.'),
    slide(page('Channels', '#ffffff', [...head('Where the budget goes'), chart(120, 300, graph('donut', [['Social', 40], ['Email', 25], ['Search', 20], ['Print', 15]], [P, '#FF7043', Y, '#6A4C93'], 1000, 600)), text('Sample split. Double-click the chart to change it.', 1240, 480, 520, 34, { c: S, lh: 1.45 })]), 'Explain why social gets the largest share.', 'slide'),
    slide(page('Calendar', B, [...head('Twelve weeks at a glance'), ...['Weeks 1 to 3', 'Weeks 4 to 8', 'Weeks 9 to 12'].flatMap((w, i) => [box(120 + i * 570, 340, 540, 480, '#ffffff', 28), box(120 + i * 570, 340, 540, 14, [P, '#FF7043', '#6A4C93'][i], 7), text(w, 164 + i * 570, 396, 440, 30, { c: S }), text(['Tease', 'Launch', 'Remind'][i], 164 + i * 570, 446, 440, 56, { wt: 700 }), text(['Short clips and a waiting list.', 'Main film, email and shop windows.', 'Reviews, offers and a thank you.'][i], 164 + i * 570, 550, 440, 32, { c: S, lh: 1.45 })])]), 'Name the owner of each block.'),
    slide(page('Targets', K, [text('What good looks like', 120, 150, 1200, 68, { wt: 700, c: '#fff' }), ...figures([['+20%', 'new customers'], ['4.5%', 'email click rate'], ['1.8x', 'return on spend']], 120, 400, 570, Y, '#fff'), text('Sample targets. Replace them with your own.', 124, 800, 900, 28, { c: '#fff', o: 0.7 })]), 'Agree on these before anything is booked.', 'push'),
  ]
}

const pitch = (): PageDoc[] => {
  const D = '#4B00A8', P = '#7100D6', PK = '#FF4FCB', dark = '#160A26'
  return [
    slide(animated(page('Title', gradient(45, D, P, '#A000E8', PK), [text('Fieldnote', 120, 340, 1300, 190, { wt: 700, c: '#fff', ls: -30 }), text('Repairs booked in a minute, not a week', 130, 590, 1200, 46, { c: '#fff' }), text('Seed round, sample deck', 130, 900, 800, 28, { c: '#fff', o: 0.85 })]), 'fade'), 'Ten seconds: name, promise, round.'),
    slide(page('Problem', dark, [text('Small landlords lose a day to every broken boiler', 120, 200, 1500, 100, { wt: 700, c: '#fff', lh: 1.12, ls: -10 }), ...figures([['6', 'calls to find someone free'], ['4 days', 'until the visit'], ['1 in 3', 'jobs needs a second visit']], 120, 620, 570, PK, '#fff')]), 'Tell one true story here.'),
    slide(page('Solution', '#ffffff', [text('One request. Three quotes. Booked.', 120, 130, 1500, 72, { wt: 700 }), ...['Describe it', 'Compare', 'Book'].flatMap((t, i) => [box(120 + i * 570, 330, 540, 520, '#F6EEFF', 32), circle(200 + i * 570, 420, 44, P), text(String(i + 1), 156 + i * 570, 394, 88, 42, { wt: 700, c: '#fff', a: 'center' }), text(t, 160 + i * 570, 510, 460, 46, { wt: 600 }), text(['A photo and one line are enough.', 'Clear prices from checked trades.', 'A time slot, with updates by text.'][i], 160 + i * 570, 590, 440, 32, { c: S, lh: 1.45 })])]), 'Show the product after this slide.', 'slide'),
    slide(page('Traction', '#ffffff', [text('Bookings by month', 120, 130, 1200, 72, { wt: 700 }), chart(120, 280, graph('area', [['Jan', 120], ['Feb', 180], ['Mar', 260], ['Apr', 390], ['May', 540], ['Jun', 720]], [P], 1140, 640)), text('6x', 1380, 360, 400, 190, { wt: 700, c: P, ls: -30 }), text('growth in half a year.\nSample data.', 1390, 600, 400, 36, { c: S, lh: 1.4 })]), 'Point at the steepest part and say why.'),
    slide(page('Market', '#F6EEFF', [text('Room to grow', 120, 130, 800, 72, { wt: 700 }), circle(1260, 560, 380, '#E3CCFF'), circle(1260, 660, 270, '#B980F0'), circle(1260, 770, 150, P), text('All home repairs', 1060, 220, 400, 32, { wt: 600, a: 'center' }), text('Rented homes', 1060, 450, 400, 32, { wt: 600, a: 'center' }), text('First three cities', 1130, 735, 260, 30, { wt: 600, c: '#fff', a: 'center' }), text('Start where landlords already talk to each other, then follow the trades to the next city.', 124, 300, 620, 38, { c: S, lh: 1.5 })]), 'Have the sources ready for questions.'),
    slide(animated(page('Ask', dark, [text('We are raising $600k', 120, 260, 1600, 130, { wt: 700, c: '#fff', ls: -20 }), text('Eighteen months to reach three cities and break even on every booking.', 126, 460, 1100, 42, { c: '#fff', o: 0.85, lh: 1.45 }), box(120, 700, 620, 100, PK, 50), text('founders@fieldnote.example', 120, 730, 620, 34, { wt: 600, c: dark, a: 'center' })])), 'Stop talking after the number.', 'zoom'),
  ]
}

const portfolio = (): PageDoc[] => {
  const C = '#F4EFE8', T = '#B5532F', F = 'Playfair Display'
  const work = (n: string, title: string, about: string, flip: boolean) => slide(page(title, C, [frame('square', flip ? 860 : 0, 0, 1060, 1080, '#DDCFBE'), text(n, flip ? 120 : 1180, 180, 200, 34, { c: T, wt: 600 }), text(title, flip ? 120 : 1180, 250, 640, 84, { f: F, wt: 700, lh: 1.1 }), text(about, flip ? 124 : 1184, 500, 580, 32, { c: S, lh: 1.55 })]), 'One sentence on the brief, one on the result.', 'slide')
  return [
    slide(animated(page('Cover', C, [frame('arch', 1140, 130, 600, 820, '#DDCFBE'), text('Ilse\nVermaak', 120, 270, 980, 190, { f: F, wt: 700, lh: 1, ls: -10 }), text('Interiors and small spaces', 130, 710, 800, 38, { c: T })]), 'fade'), 'Let the photo do the talking.'),
    slide(page('About', T, [text('I make small rooms feel generous.', 120, 250, 1400, 120, { f: F, wt: 700, c: '#fff', lh: 1.12 }), text('Twelve years of flats, cafes and one very narrow bookshop.', 126, 660, 900, 38, { c: '#fff', lh: 1.45 })]), 'Keep it personal.'),
    work('01', 'The narrow bookshop', 'Three metres wide. Shelves became the walls, and the till moved to the window.', false),
    work('02', 'Kitchen for five', 'A long table, two sinks, and somewhere for everyone to put their bag.', true),
    slide(page('Grid', '#ffffff', [text('Selected details', 120, 100, 900, 64, { f: F, wt: 700 }), ...[0, 1, 2, 3].map((i) => frame('square', 120 + i * 425, 240, 405, 720, ['#DDCFBE', '#C9B8A4', '#E9DFD3', '#D2B49C'][i]))]), 'Pick four pictures that belong together.'),
    slide(page('Contact', K, [text('Let us talk about your room', 120, 330, 1500, 110, { f: F, wt: 700, c: C }), text('ilse@vermaak.example', 126, 620, 900, 42, { c: '#E9A27F' })]), 'Leave this up during questions.', 'fade'),
  ]
}

const company = (): PageDoc[] => {
  const N = '#12355B', A = '#2E86AB', L = '#E8F1F5'
  const foot = (n: number, c = N): SerializedObject[] => [rule(120, 980, 1680, c === '#ffffff' ? '#ffffff55' : '#C5D6E0', 2), text('Harrow & Pike', 120, 1002, 600, 24, { c, o: 0.8 }), text(String(n), 1700, 1002, 100, 24, { c, a: 'right', o: 0.8 })]
  return [
    slide(page('Cover', N, [frame('square', 1060, 0, 860, 1080, '#2A5580'), text('Company\nprofile', 120, 300, 900, 160, { wt: 700, c: '#fff', lh: 1.02, ls: -20 }), text('Harrow & Pike, engineers for water', 126, 700, 800, 36, { c: '#fff' })]), 'Two minutes on who we are.'),
    slide(page('About', '#ffffff', [text('Clean water for towns of every size', 120, 130, 1300, 72, { wt: 700, c: N }), text('We plan, build and look after treatment works. Most of our clients have been with us for more than ten years.', 124, 300, 800, 36, { c: S, lh: 1.55 }), ...figures([['1998', 'founded'], ['140', 'people'], ['62', 'towns served']], 120, 660, 420, A), frame('rounded', 1360, 280, 440, 620, '#C5D6E0'), ...foot(2)]), 'Sample figures. Use your own.'),
    slide(page('Services', L, [text('What we do', 120, 130, 900, 72, { wt: 700, c: N }), ...['Plan', 'Build', 'Run', 'Train'].flatMap((t, i) => [box(120 + (i % 2) * 850, 300 + Math.floor(i / 2) * 320, 830, 290, '#ffffff', 24), text(t, 170 + (i % 2) * 850, 346 + Math.floor(i / 2) * 320, 600, 48, { wt: 700, c: A }), text(['Surveys, permits and honest budgets.', 'Works that open on time.', 'Daily care, day and night.', 'Courses for local teams.'][i], 170 + (i % 2) * 850, 424 + Math.floor(i / 2) * 320, 700, 32, { c: S })]), ...foot(3)]), 'Ask which of these matters most today.', 'push'),
    slide(page('Team', '#ffffff', [text('The people you will meet', 120, 130, 1200, 72, { wt: 700, c: N }), ...['Noor Haddad', 'Emil Strand', 'Joy Mbeki'].flatMap((n, i) => [frame('circle', 250 + i * 540, 310, 340, 340, '#C5D6E0'), text(n, 170 + i * 540, 700, 500, 38, { wt: 600, a: 'center', c: N }), text(['Director', 'Head of works', 'Client lead'][i], 170 + i * 540, 756, 500, 30, { a: 'center', c: S })]), ...foot(4)]), 'Introduce whoever is in the room.'),
    slide(page('Contact', A, [text('Visit a works near you', 120, 340, 1400, 120, { wt: 700, c: '#fff', ls: -10 }), text('office@harrowpike.example\n555 0148', 126, 560, 900, 40, { c: '#fff', lh: 1.6 }), ...foot(5, '#ffffff')]), 'Offer two dates.'),
  ]
}

const report = (): PageDoc[] => {
  const G = '#1D3F35', O = '#E76F51', B = '#F7F4EC'
  const top = (t: string, n: string): SerializedObject[] => [text(n, 120, 110, 200, 30, { wt: 600, c: O }), text(t, 120, 158, 1500, 66, { wt: 700, c: G })]
  return [
    slide(page('Cover', B, [box(0, 0, 720, 1080, G), text('2025', 100, 120, 560, 190, { wt: 700, c: '#fff', ls: -30 }), text('Annual\nreport', 820, 300, 980, 170, { wt: 700, c: G, lh: 1, ls: -20 }), text('Lakeside Food Bank, sample report', 830, 720, 900, 36, { c: S }), art('hills', 100, 640, 520)]), 'Thank the volunteers first.'),
    slide(page('Summary', B, [...top('The year in three numbers', '1'), ...figures([['48k', 'meals shared'], ['310', 'volunteers'], ['92%', 'of money spent on food']], 120, 420, 570, O), text('Sample figures for this template.', 124, 800, 800, 28, { c: S })]), 'Read the numbers out, then pause.'),
    slide(page('Compare', '#ffffff', [...top('More meals in every season', '2'), chart(120, 290, graph('compare', [['Winter', 14, 11], ['Spring', 11, 9], ['Summer', 9, 8], ['Autumn', 14, 10]], [G, '#F4A58A'], 1680, 660, K, ['2025', '2024']))]), 'Winter is when most help is needed.'),
    slide(page('Money', B, [...top('Where the money went', '3'), chart(120, 300, graph('bar', [['Food', 62], ['Transport', 18], ['Building', 12], ['Other', 8]], [O], 1060, 580)), text('Transport rose because a second van started in March.', 1300, 420, 480, 38, { c: G, lh: 1.45, wt: 500 })]), 'Be open about the rise.', 'slide'),
    slide(page('Next year', G, [text('What comes next', 120, 150, 1200, 72, { wt: 700, c: '#fff' }), ...points([['A third pick-up point', 'Opens in April, next to the station.'], ['Fresh food twice a week', 'With four local growers.'], ['A warm room', 'For anyone, no questions asked.']], 120, 340, 1200, O, 190, '#ffffff')]), 'Finish with how people can help.'),
  ]
}

const minimal = (): PageDoc[] => {
  const line = (t: string, notes: string, more: SerializedObject[] = []) => slide(page(t.split(/[.,\n]/)[0].slice(0, 24), '#ffffff', [text(t, 200, 380, 1500, 100, { wt: 500, c: '#111111', lh: 1.2, ls: -10 }), ...more]), notes)
  return [
    slide(page('Title', '#ffffff', [text('Less, on purpose', 200, 420, 1500, 130, { wt: 600, c: '#111111', ls: -20 }), rule(204, 620, 120, '#111111', 4), text('Your name', 204, 660, 800, 32, { c: '#777777' })]), 'Breathe, then begin.', 'fade'),
    line('One idea per slide.', 'If it needs two lines, make two slides.'),
    slide(page('Figure', '#ffffff', [text('73%', 200, 300, 1500, 380, { wt: 600, c: '#111111', ls: -50 }), text('Say what it means here. Sample figure.', 220, 760, 1200, 38, { c: '#777777' })]), 'Give people time to read the number.'),
    slide(page('Picture', '#ffffff', [frame('square', 0, 0, 1920, 860, '#E9E9E9'), text('A short caption', 200, 920, 1200, 36, { c: '#111111' })]), 'Use one strong picture.'),
    line('Questions?', 'Leave this up.', [text('name@mail.example', 204, 560, 900, 36, { c: '#777777' })]),
  ]
}

const creative = (): PageDoc[] => {
  const C = ['#FF5D5D', '#FFC93C', '#3DB2FF', '#7100D6'], F = 'Archivo Black'
  return [
    slide(animated(page('Cover', C[1], [shape('blob-a', 1080, 90, 800, 860, C[0]), shape('sparkle', 960, 110, 200, 200, C[3]), art('st-sun', 1290, 330, 360), text('Make a\nbit of a\nmess', 120, 160, 1000, 210, { f: F, lh: 0.98, c: K })]), 'pop'), 'Start with energy.'),
    slide(page('Rules', C[3], ['Say yes first', 'Draw badly', 'Steal time', 'Show it early'].flatMap((t, i) => [circle(210, 235 + i * 210, 70, C[i % 3]), text(String(i + 1), 140, 192 + i * 210, 140, 74, { f: F, a: 'center', c: K }), text(t, 330, 186 + i * 210, 1400, 88, { f: F, c: '#fff' })])), 'Ask which rule is hardest.', 'push'),
    slide(page('Before and after', '#ffffff', [box(0, 0, 960, 1080, C[2]), frame('blob-b', 200, 220, 560, 560, '#ffffff'), frame('star', 1160, 220, 560, 560, C[1]), text('Before', 200, 850, 560, 70, { f: F, a: 'center', c: '#fff' }), text('After', 1160, 850, 560, 70, { f: F, a: 'center', c: K })]), 'Drop two photos on the shapes.', 'slide'),
    slide(page('Workshop', C[0], [text('Ten minutes.\nOne sheet.\nGo.', 120, 270, 1260, 150, { f: F, lh: 1.05, c: '#fff' }), art('st-bolt', 1380, 300, 340)]), 'Start a timer. The presenter view has one.'),
    slide(animated(page('End', K, [text('Now you', 120, 340, 1600, 300, { f: F, c: C[1], ls: -20 }), art('squiggle', 130, 760, 560, [C[0]]), shape('burst', 1440, 620, 340, 340, C[2])]), 'pop'), 'Hand out the pens.', 'zoom'),
  ]
}

export const DECKS: TemplateSource[] = [
  { id: 'deck-campaign', name: 'Campaign plan', categoryId: 'presentation', style: 'Bold', tier: 'free', tags: 'marketing campaign plan budget business', colors: ['#C2185B', '#FFC93C'], build: marketing },
  { id: 'deck-pitch', name: 'Startup pitch', categoryId: 'presentation', style: 'Bold', tier: 'free', tags: 'pitch deck startup investor business', colors: ['#4B00A8', '#FF4FCB'], build: pitch },
  { id: 'deck-portfolio', name: 'Quiet portfolio', categoryId: 'presentation', style: 'Elegant', tier: 'free', tags: 'portfolio photos work design interior', colors: ['#F4EFE8', '#B5532F'], build: portfolio },
  { id: 'deck-company', name: 'Company profile', categoryId: 'presentation', style: 'Corporate', tier: 'free', tags: 'company profile business team services', colors: ['#12355B', '#2E86AB'], build: company },
  { id: 'deck-report', name: 'Annual report', categoryId: 'presentation', style: 'Corporate', tier: 'free', tags: 'report annual figures charity business', colors: ['#1D3F35', '#E76F51'], build: report },
  { id: 'deck-minimal', name: 'Plain words', categoryId: 'presentation', style: 'Minimal', tier: 'free', tags: 'minimalist minimal simple white talk', colors: ['#FFFFFF', '#111111'], build: minimal },
  { id: 'deck-creative', name: 'Creative workshop', categoryId: 'presentation', style: 'Playful', tier: 'free', tags: 'creative workshop fun colourful class', colors: ['#FFC93C', '#7100D6'], build: creative },
]
