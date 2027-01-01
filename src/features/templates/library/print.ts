import type { SerializedObject } from '@/types'
import { art, box, circle, outline, page, rule, shape, text } from '../dsl'
import type { TemplateSource } from '../types'

const K = '#16211D', G = '#0B7A5B', L = '#FFD84D', T = '#FF8A3D', RED = '#E9546B', BLUE = '#1F4E79', CREAM = '#FBF5EA'

/** Tri-fold: one third of the sheet per panel. */
const panel = (i: number, list: (x: number) => SerializedObject[]) => list(i * 584.667)

export const PRINT: TemplateSource[] = [
  { id: 'poster-jazz', name: 'Jazz evening', categoryId: 'poster', style: 'Retro', tier: 'free', tags: 'music concert event vinyl night', colors: ['#F2D3AC', K, RED], build: () => [page('Poster', '#F2D3AC', [
    art('record', 253, 890, 1080, [K, RED, L, '#33423C']), text('Late\njazz', 130, 70, 1360, 380, { f: 'Abril Fatface', c: K, lh: 0.82 }), text('Four bands, one small room', 110, 2010, 900, 52, { f: 'Lora', i: true }), text('Friday 9 June', 1000, 2010, 480, 52, { f: 'Lora', wt: 700, a: 'right' }),
  ])] },
  { id: 'poster-type', name: 'Design week', categoryId: 'poster', style: 'Bold', tier: 'free', tags: 'design festival typography exhibition geometric', colors: [G, L, T], build: () => [page('Poster', '#ffffff', [
    art('bauhaus', 0, 0, 1587), text('Design\nweek', 90, 1630, 1000, 240, { wt: 700, lh: 0.9, ls: -50 }), text('Talks, tours and open studios across the city', 1060, 1680, 440, 46, { wt: 500, lh: 1.35 }), text('3 to 9 October', 1060, 1990, 440, 46, { wt: 700, c: G }),
  ])] },
  { id: 'poster-beach', name: 'Clean coast day', categoryId: 'poster', style: 'Minimal', tier: 'free', tags: 'community volunteer beach environment sea', colors: ['#FFD9C2', BLUE, '#FF6F59'], build: () => [page('Poster', '#FFD9C2', [
    art('sea', -340, 780, 2270), box(0, 2100, 1587, 145, BLUE), text('Bring gloves.\nLeave the beach\nbetter.', 110, 130, 1380, 178, { wt: 700, c: BLUE, lh: 1, ls: -30 }), text('Community clean-up, Saturday 8 am, North Pier', 116, 2125, 1360, 50, { wt: 500, c: '#fff' }),
  ])] },
  { id: 'poster-film', name: 'Open air cinema', categoryId: 'poster', style: 'Elegant', tier: 'premium', tags: 'film cinema movie summer night city', colors: ['#14202E', L, '#A9D8FF'], build: () => [page('Poster', '#14202E', [
    circle(1130, 560, 300, L), circle(1010, 500, 270, '#14202E'), art('city', -200, 1100, 1990, ['#14202E', '#0C1520', '#24405F', '#33567F', L]), box(0, 2230, 1587, 15, '#24405F'), text('Rooftop\ncinema', 110, 130, 1300, 230, { f: 'Playfair Display', wt: 700, c: '#fff', lh: 0.95 }), text('Every Friday in July. Blankets provided.', 118, 720, 620, 56, { f: 'Lora', c: '#A9D8FF', lh: 1.35 }),
  ])] },

  { id: 'flyer-ramen', name: 'Noodle bar opening', categoryId: 'flyer', style: 'Bold', tier: 'free', tags: 'restaurant food opening menu ramen', colors: [RED, L, CREAM], build: () => [page('Flyer', L, [
    circle(620, 1010, 540, RED), art('noodles', 210, 660, 830, ['#ffffff', L, CREAM, G, K]), text('Now\nserving', 80, 60, 1080, 240, { f: 'Archivo Black', lh: 0.88, ls: -40 }), box(0, 1530, 1240, 224, K), text('Opening weekend: second bowl free', 80, 1580, 1080, 48, { wt: 600, c: '#fff' }), text('12 Canal Street, noon till late', 80, 1656, 1080, 38, { c: L }),
  ])] },
  { id: 'flyer-fitness', name: 'Morning run club', categoryId: 'flyer', style: 'Bold', tier: 'free', tags: 'sport fitness running club gym', colors: ['#2F3BD0', '#C8F560', '#FFFFFF'], build: () => [page('Flyer', '#2F3BD0', [
    text('RUN\nCLUB', 70, 50, 1100, 520, { f: 'Bebas Neue', c: '#C8F560', lh: 0.8 }), art('runner', 170, 940, 960, ['#ffffff', '#2F3BD0', K, '#C8F560'], { angle: -12 }), text('Every Tuesday, 6:30 am\nAll paces, no sign-up', 80, 1500, 1000, 58, { wt: 600, c: '#fff', lh: 1.35 }),
  ])] },
  { id: 'flyer-class', name: 'Art class flyer', categoryId: 'flyer', style: 'Playful', tier: 'free', tags: 'art class workshop kids school', colors: ['#CDBBFF', '#2A1F4A', L], build: () => [page('Flyer', '#CDBBFF', [
    art('palette', 280, 610, 680), text('Paint with us', 80, 170, 1080, 150, { f: 'Nunito', wt: 800, c: '#2A1F4A', a: 'center', lh: 0.95 }), text('Beginner classes on Wednesday evenings', 80, 390, 1080, 48, { f: 'Nunito', wt: 700, c: '#2A1F4A', a: 'center' }), box(80, 1260, 1080, 400, '#ffffff', 40), text('Six weeks, starting 4 March\nMaterials included\nBook at the front desk', 160, 1320, 920, 54, { f: 'Nunito', wt: 700, c: '#2A1F4A', lh: 1.6, a: 'center' }),
  ])] },

  { id: 'brochure-garden', name: 'Garden services', categoryId: 'brochure', style: 'Minimal', tier: 'free', tags: 'trifold garden services business nature', colors: [CREAM, G, '#B5E3C8'], build: () => [
    page('Outside', CREAM, [
      ...panel(0, (x) => [box(x, 0, 585, 1240, '#E2F3EC'), text('What clients ask first', x + 60, 90, 460, 44, { wt: 600, c: '#075F46' }), text('Do you take away the cuttings?\nYes, always, and we compost them.\n\nCan you work around pets?\nTell us their names and we will.\n\nHow soon can you start?\nUsually within two weeks.', x + 60, 260, 460, 27, { lh: 1.5 })]),
      ...panel(1, (x) => [art('wreath', x + 142, 200, 300), text('Greenway Gardens', x + 60, 600, 465, 38, { wt: 600, a: 'center', c: '#075F46' }), text('14 Orchard Road\nhello@greenway.example\n555 0142', x + 60, 680, 465, 27, { a: 'center', lh: 1.6 })]),
      ...panel(2, (x) => [box(x, 0, 586, 1240, G), text('Gardens that look after themselves', x + 60, 100, 470, 66, { wt: 700, c: '#fff', lh: 1.08 }), art('plant', x + 110, 560, 370, ['#ffffff', '#B5E3C8', L, T])]),
    ]),
    page('Inside', '#ffffff', ([['Plan', 'We walk the space with you, note the light and soil, and sketch a planting plan you can change.', 'bulb'], ['Plant', 'Hardy, local species go in first. They settle quickly and need less water by the second summer.', 'branch'], ['Care', 'A visit each season keeps things in shape. You get a short note after every one.', 'bloom']] as const).flatMap(([a, b, c], i) =>
      panel(i, (x) => [art(c, x + 192, 110, c === 'branch' ? 130 : 200), text(a, x + 60, 460, 465, 66, { wt: 700, c: G }), text(b, x + 60, 570, 465, 30, { lh: 1.55 }), ...(i ? [rule(x, 110, 2, '#D5E4DC', 1020)] : [])]))),
  ] },
  { id: 'brochure-travel', name: 'Island guide', categoryId: 'brochure', style: 'Playful', tier: 'premium', tags: 'trifold travel tourism island guide', colors: [BLUE, '#FFD9C2', L], build: () => [
    page('Outside', '#FFD9C2', [
      ...panel(0, (x) => [text('Getting here', x + 60, 90, 460, 52, { f: 'DM Serif Display', c: BLUE }), text('Two ferries leave the mainland each morning. The crossing takes about fifty minutes, and bikes ride free.', x + 60, 200, 460, 29, { lh: 1.55, c: BLUE }), art('st-pin', x + 200, 640, 180)]),
      ...panel(1, (x) => [box(x, 0, 585, 1240, L), text('Visitor desk\nHarbour Square\nOpen daily, 9 to 5', x + 60, 880, 465, 32, { a: 'center', lh: 1.6, c: BLUE, wt: 500 }), art('st-sun', x + 172, 460, 240)]),
      ...panel(2, (x) => [box(x, 0, 586, 1240, BLUE), text('Island in a day', x + 60, 110, 470, 104, { f: 'DM Serif Display', c: '#fff', lh: 1 }), art('sea', x, 800, 586)]),
    ]),
    page('Inside', '#ffffff', ([['Morning', 'Walk the harbour while the boats unload, then find breakfast on Rope Lane.', L], ['Afternoon', 'Take the cliff path west. The old lighthouse opens at one.', '#FFD9C2'], ['Evening', 'Watch the sun drop from Long Beach. Bring a jacket.', '#A9D8FF']] as const).flatMap(([a, b, c], i) =>
      panel(i, (x) => [box(x, 0, 586, 420, c), circle(x + 292, 260, 100, i === 2 ? '#FF6F59' : T), text(a, x + 60, 490, 465, 64, { f: 'DM Serif Display', c: BLUE }), text(b, x + 60, 610, 465, 32, { lh: 1.55 })]))),
  ] },

  { id: 'card-block', name: 'Block colour card', categoryId: 'business-card', style: 'Bold', tier: 'free', tags: 'business card studio designer', colors: [G, L, '#FFFFFF'], build: () => [
    page('Front', G, [art('steps', 650, 0, 600, ['#075F46', L, T]), text('Ines Marlowe', 70, 390, 600, 58, { wt: 600, c: '#fff' }), text('Interior designer', 72, 470, 500, 30, { c: '#fff' })]),
    page('Back', '#ffffff', [box(0, 0, 40, 600, L), text('ines@marlowe.example\n555 0117\nmarlowe.example', 110, 330, 700, 32, { lh: 1.6 }), text('Marlowe Interiors', 110, 90, 700, 44, { wt: 600, c: G })]),
  ] },
  { id: 'card-serif', name: 'Quiet serif card', categoryId: 'business-card', style: 'Elegant', tier: 'free', tags: 'business card lawyer consultant classic', colors: [CREAM, '#2E3A34', '#B08D57'], build: () => [
    page('Front', '#2E3A34', [outline(36, 36, 978, 528, '#B08D57', 2), text('Hale & Orr', 100, 210, 850, 92, { f: 'Playfair Display', wt: 600, c: CREAM, a: 'center' }), text('Family law', 100, 340, 850, 32, { f: 'Lora', i: true, c: '#D8C29B', a: 'center' })]),
    page('Back', CREAM, [text('Tobias Hale', 90, 110, 700, 56, { f: 'Playfair Display', wt: 600, c: '#2E3A34' }), rule(92, 210, 90, '#B08D57', 3), text('Partner\ntobias@haleorr.example\n555 0163', 92, 330, 700, 32, { f: 'Lora', lh: 1.55, c: '#2E3A34' })]),
  ] },
  { id: 'card-pop', name: 'Bakery card', categoryId: 'business-card', style: 'Playful', tier: 'free', tags: 'business card bakery cake food', colors: ['#FFB9C6', RED, '#FFFFFF'], build: () => [
    page('Front', '#FFB9C6', [art('cake', 660, 120, 330), text('Butter\n& Crumb', 70, 150, 620, 120, { f: 'Pacifico', c: '#A32B43', lh: 1 })]),
    page('Back', '#ffffff', [art('p-scales', 700, 0, 760, ['#FFB9C6', '#ffffff']), text('Celebration cakes to order', 70, 110, 560, 46, { wt: 600, c: '#A32B43', lh: 1.2 }), text('5 Mill Lane\n555 0188', 72, 400, 500, 32, { lh: 1.5 })]),
  ] },

  { id: 'invite-birthday', name: 'Balloon birthday', categoryId: 'invitation', style: 'Playful', tier: 'free', tags: 'birthday party kids celebration', colors: ['#A9D8FF', T, L], build: () => [page('Invitation', '#DCEFFF', [
    art('confetti', 0, -440, 1400, [G, T, L, '#CDBBFF']), art('balloons', 400, 110, 600), text('Milo is six!', 100, 1010, 1200, 180, { f: 'Nunito', wt: 800, a: 'center', c: BLUE }), text('Come for cake and pass-the-parcel', 160, 1260, 1080, 52, { f: 'Nunito', wt: 700, a: 'center', c: BLUE }), box(260, 1420, 880, 330, '#ffffff', 40), text('Saturday 20 April, 2 pm\n18 Willow Street\nReply to Dana by Monday', 280, 1472, 840, 48, { f: 'Nunito', wt: 700, a: 'center', lh: 1.45 }),
  ])] },
  { id: 'invite-wedding', name: 'Garden wedding', categoryId: 'invitation', style: 'Elegant', tier: 'free', tags: 'wedding marriage botanical floral', colors: [CREAM, '#2E3A34', G], build: () => [page('Invitation', CREAM, [
    art('wreath', 120, 90, 1160, ['#4F6F5F', '#A9C2B3']), text('Clara\n& Jonas', 300, 440, 800, 170, { f: 'Playfair Display', i: true, wt: 400, a: 'center', c: '#2E3A34', lh: 1.02 }), text('invite you to their wedding', 200, 1350, 1000, 50, { f: 'Lora', i: true, a: 'center', c: '#2E3A34' }), text('Saturday 14 September, 4 pm', 200, 1480, 1000, 54, { f: 'Lora', wt: 600, a: 'center', c: '#2E3A34' }), text('The Walled Garden, Ashby\nDinner and dancing to follow', 200, 1590, 1000, 44, { f: 'Lora', a: 'center', c: '#2E3A34', lh: 1.5 }),
  ])] },
  { id: 'invite-dinner', name: 'Supper club', categoryId: 'invitation', style: 'Retro', tier: 'premium', tags: 'dinner party food evening friends', colors: ['#7A1F2B', '#F2D3AC', T], build: () => [page('Invitation', '#7A1F2B', [
    art('half-rays', 150, 1090, 1100, ['#A33A3F', '#F2D3AC']), box(0, 1640, 1400, 320, '#F2D3AC'), text('Supper\nat ours', 120, 150, 1160, 290, { f: 'Abril Fatface', c: '#F2D3AC', a: 'center', lh: 0.95 }), text('Seven courses, no phones', 200, 880, 1000, 54, { f: 'Lora', i: true, c: '#F2D3AC', a: 'center' }), text('Thursday 6 March at 7\nFlat 3, Garnet Street', 200, 1710, 1000, 54, { f: 'Lora', wt: 600, c: '#7A1F2B', a: 'center', lh: 1.4 }),
  ])] },

  { id: 'logo-bolt', name: 'Bolt mark', categoryId: 'logo', style: 'Bold', tier: 'free', tags: 'logo energy electric sport', colors: [L, K], build: () => [page('Logo', '#ffffff', [shape('hexagon', 310, 170, 380, 400, K), art('st-bolt', 402, 240, 196, [L, L]), text('Voltway', 100, 650, 800, 130, { f: 'Space Grotesk', wt: 700, a: 'center', ls: -30 })])] },
  { id: 'logo-leaf', name: 'Leaf mark', categoryId: 'logo', style: 'Minimal', tier: 'free', tags: 'logo nature organic wellness plant', colors: [G, '#B5E3C8'], build: () => [page('Logo', '#ffffff', [shape('leaf', 500, 250, 180, 180, G), shape('leaf', 320, 250, 170, 180, '#7CC7A3', { flipX: true }), box(488, 420, 14, 130, G, 7), text('Verdant', 100, 640, 800, 120, { wt: 600, a: 'center', c: '#075F46', ls: -20 }), text('Plant kitchen', 100, 790, 800, 40, { a: 'center', c: '#075F46' })])] },
  { id: 'logo-seal', name: 'Coffee seal', categoryId: 'logo', style: 'Retro', tier: 'free', tags: 'logo badge coffee cafe round', colors: ['#7A3B12', '#F2D3AC'], build: () => [page('Logo', '#ffffff', [shape('seal', 130, 130, 740, 740, '#7A3B12'), circle(500, 500, 268, 'rgba(0,0,0,0)', { stroke: '#F2D3AC', strokeWidth: 7 }), art('coffee', 395, 300, 210, ['#F2D3AC', '#7A3B12', '#F2D3AC', '#7A3B12']), text('Old Pier', 260, 520, 480, 88, { f: 'DM Serif Display', c: '#F2D3AC', a: 'center' }), text('Coffee roasters', 300, 640, 400, 32, { f: 'Lora', i: true, c: '#F2D3AC', a: 'center' })])] },
  { id: 'logo-tiles', name: 'Tile monogram', categoryId: 'logo', style: 'Minimal', tier: 'free', tags: 'logo geometric studio monogram abstract', colors: [T, L, BLUE], build: () => [page('Logo', '#ffffff', [shape('quarter', 300, 190, 195, 195, T), circle(602, 288, 97, L), box(300, 395, 195, 195, L), shape('quarter', 505, 395, 195, 195, BLUE, { flipX: true }), text('Tessel', 100, 660, 800, 130, { wt: 700, a: 'center', c: BLUE, ls: -30 })])] },
]
