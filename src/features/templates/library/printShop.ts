import { pixelsOf, product } from '@/features/print/products'
import type { SerializedObject } from '@/types'
import { art, box, circle, frame, outline, page, shape, text, type TextOptions } from '../dsl'
import type { PrintGroup, TemplateSource } from '../types'

/* Templates for paper. Everything is written in millimetres from the corner of the cut, and letters in points, like in a print shop. */

const K = '#16211D', G = '#0B7A5B', DG = '#075F46', L = '#FFD84D', T = '#FF8A3D', RED = '#E9546B', BLUE = '#1F4E79', CREAM = '#FBF5EA', NAVY = '#14202E', W = '#ffffff'
type Extra = Record<string, unknown>

/** The drawing tools for one product, at its first size. */
function on(id: string) {
  const p = product(id)!, s = p.sizes[0], m = pixelsOf(p, s).width / s.w
  return {
    W: s.w, H: s.h,
    t: (t: string, x: number, y: number, w: number, pt: number, o: TextOptions = {}) => text(t, x * m, y * m, w * m, (pt / 72) * 25.4 * m, o),
    b: (x: number, y: number, w: number, h: number, fill: string, r = 0, extra: Extra = {}) => box(x * m, y * m, w * m, h * m, fill, r * m, extra),
    line: (x: number, y: number, w: number, h: number, stroke: string, thick: number, r = 0) => outline(x * m, y * m, w * m, h * m, stroke, thick * m, r * m),
    c: (x: number, y: number, r: number, fill: string, extra: Extra = {}) => circle(x * m, y * m, r * m, fill, extra),
    a: (name: string, x: number, y: number, w: number, colors?: string[], extra: Extra = {}) => art(name, x * m, y * m, w * m, colors, extra),
    f: (name: string, x: number, y: number, w: number, h: number, tint?: string) => frame(name, x * m, y * m, w * m, h * m, tint),
    s: (name: string, x: number, y: number, w: number, h: number, fill: string, extra: Extra = {}) => shape(name, x * m, y * m, w * m, h * m, fill, extra),
  }
}
const make = (categoryId: string, group: PrintGroup[], t: Omit<TemplateSource, 'categoryId' | 'group' | 'build'>, build: (k: ReturnType<typeof on>) => ReturnType<TemplateSource['build']>): TemplateSource => ({ ...t, categoryId, group, build: () => build(on(categoryId)) })

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** In the second half of a year, people make the calendar of the next one. */
const calendarYear = (now = new Date()) => now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0)

export const PRINT_SHOP: TemplateSource[] = [
  make('banner', ['Marketing', 'Retail'], { id: 'banner-sale', name: 'Season sale roll-up', style: 'Bold', tier: 'free', tags: 'sale shop promotion offer roll-up stand', colors: [RED, L, W] }, (k) => [page('Banner', RED, [
    k.a('rays', -175, 560, 1200, ['#F2788A']), k.t('SEASON\nSALE', 70, 90, 710, 790, { f: 'Bebas Neue', c: W, lh: 0.86 }), k.c(425, 1120, 300, L), k.t('up to', 200, 930, 450, 170, { wt: 600, a: 'center', c: K }), k.t('50%', 130, 980, 590, 620, { f: 'Archivo Black', a: 'center', c: K, lh: 1 }), k.t('off everything in store', 175, 1235, 500, 110, { wt: 600, a: 'center', c: K }),
    k.b(0, 1600, 850, 400, K), k.t('1 to 31 July', 70, 1665, 710, 210, { wt: 700, c: L }), k.t('12 Market Street, every day until 7 pm', 70, 1770, 710, 95, { c: W }),
  ])]),
  make('banner', ['Healthcare'], { id: 'banner-clinic', name: 'Health check banner', style: 'Minimal', tier: 'free', tags: 'clinic health doctor medical community', colors: ['#E2F3EC', G, W] }, (k) => [page('Banner', '#E2F3EC', [
    k.b(0, 0, 850, 260, G), k.t('Harbour Clinic', 70, 85, 710, 230, { wt: 700, c: W }), k.a('st-heart', 225, 340, 400, ['#FF6F59', '#FFD9C2']), k.t('Free health checks', 70, 840, 710, 340, { wt: 700, c: DG, lh: 1 }), k.t('Blood pressure\nBlood sugar\nTalk to a nurse', 70, 1180, 710, 165, { wt: 500, c: K, lh: 1.5 }),
    k.b(70, 1500, 710, 250, W, 40), k.t('Every Thursday, 9 am to noon', 110, 1550, 630, 108, { wt: 700, c: G }), k.t('No appointment needed', 110, 1655, 630, 105, { c: K }),
  ])]),

  make('certificate', ['Education'], { id: 'cert-course', name: 'Course certificate', style: 'Elegant', tier: 'free', tags: 'course diploma school training award', colors: [CREAM, BLUE, '#C9A24B'] }, (k) => [page('Certificate', CREAM, [
    k.line(12, 12, 273, 186, BLUE, 0.8), k.line(15, 15, 267, 180, '#C9A24B', 0.3), k.t('Certificate of completion', 30, 34, 237, 34, { f: 'Playfair Display', wt: 700, c: BLUE, a: 'center' }), k.t('This is to certify that', 30, 62, 237, 13, { f: 'Lora', i: true, a: 'center' }),
    k.t('Full name', 30, 76, 237, 44, { f: 'Playfair Display', i: true, c: K, a: 'center' }), k.b(88, 101, 121, 0.3, '#C9A24B'), k.t('has successfully completed the course\nIntroduction to Photography', 30, 108, 237, 15, { f: 'Lora', a: 'center', lh: 1.6 }),
    k.s('seal', 133, 140, 31, 31, '#C9A24B'), k.a('st-check', 139, 146, 19, ['#C9A24B', W]), k.b(38, 168, 66, 0.3, K), k.t('Date', 38, 170, 66, 10, { f: 'Lora', a: 'center' }), k.b(193, 168, 66, 0.3, K), k.t('Course leader', 193, 170, 66, 10, { f: 'Lora', a: 'center' }),
  ])]),
  make('certificate', ['Business'], { id: 'cert-team', name: 'Employee of the month', style: 'Bold', tier: 'free', tags: 'award employee team thanks recognition', colors: [NAVY, L, W] }, (k) => [page('Certificate', NAVY, [
    k.a('half-rays', 148, 90, 240, ['#1B2C40', '#24405F']), k.a('st-new', 200, 62, 62, [L, W]), k.t('Employee\nof the month', 22, 28, 200, 50, { f: 'Archivo Black', c: W, lh: 1 }), k.t('Awarded to', 22, 88, 150, 14, { c: '#A9D8FF' }), k.t('Full name', 22, 97, 170, 40, { wt: 700, c: L }),
    k.t('For steady work, good humour and always helping the next person in line.', 22, 124, 150, 14, { c: W, lh: 1.5 }), k.b(22, 176, 60, 0.4, L), k.t('Manager', 22, 179, 60, 10, { c: W }), k.b(96, 176, 60, 0.4, L), k.t('Month and year', 96, 179, 60, 10, { c: W }),
  ])]),

  make('menu', ['Restaurants'], { id: 'menu-bistro', name: 'Bistro menu', style: 'Elegant', tier: 'free', tags: 'restaurant food dinner bistro wine', colors: [CREAM, K, '#9C3D2E'] }, (k) => {
    const part = (title: string, x: number, y: number, list: [string, string, string][]) => [k.t(title, x, y, 82, 20, { f: 'DM Serif Display', c: '#9C3D2E' }), ...list.flatMap(([name, about, price], i) => [k.t(name, x, y + 12 + i * 17, 66, 12, { f: 'Lora', wt: 700 }), k.t(price, x + 66, y + 12 + i * 17, 16, 12, { f: 'Lora', wt: 700, a: 'right' }), k.t(about, x, y + 18 + i * 17, 70, 9.5, { f: 'Lora', i: true })])]
    return [page('Front', CREAM, [
      k.a('branch', 96, 14, 18, [DG, '#9DB8A4'], { angle: 0 }), k.t('Maison Claire', 15, 54, 180, 48, { f: 'DM Serif Display', a: 'center' }), k.t('Dinner, from six', 15, 75, 180, 14, { f: 'Lora', i: true, a: 'center' }), k.b(85, 88, 40, 0.4, '#9C3D2E'),
      ...part('To start', 15, 100, [['Onion soup', 'Gruyère, toasted rye', '9'], ['Beetroot salad', 'Goat cheese, walnuts', '11'], ['Smoked trout', 'Horseradish, apple', '13']]), ...part('Mains', 113, 100, [['Roast chicken', 'Lemon, thyme, potatoes', '19'], ['Mushroom pie', 'Chestnut, red wine', '17'], ['Sea bream', 'Fennel, white beans', '23']]),
      ...part('Sides', 15, 180, [['Green beans', 'Almond butter', '6'], ['Fries', 'Sea salt, aioli', '5']]), ...part('Desserts', 113, 180, [['Pear tart', 'Vanilla cream', '8'], ['Chocolate pot', 'Olive oil, salt', '8']]), k.t('Tell us about allergies. We are happy to adapt most dishes.', 15, 270, 180, 9.5, { f: 'Lora', i: true, a: 'center' }),
    ]), page('Back', '#9C3D2E', [k.t('Maison Claire', 15, 120, 180, 40, { f: 'DM Serif Display', a: 'center', c: CREAM }), k.t('28 Canal Street\nTuesday to Sunday, 6 pm to 11 pm\nmaisonclaire.example', 15, 145, 180, 13, { f: 'Lora', a: 'center', c: CREAM, lh: 1.7 })])]
  }),
  make('menu', ['Restaurants'], { id: 'menu-cafe', name: 'Café menu', style: 'Playful', tier: 'free', tags: 'coffee cafe breakfast bakery drinks', colors: ['#FFE9C9', T, K] }, (k) => [page('Front', '#FFE9C9', [
    k.b(0, 0, 210, 96, T), k.a('coffee', 132, 22, 64, [L, W, K, '#FFF1DC']), k.t('Good\nmorning', 15, 20, 120, 56, { f: 'Nunito', wt: 800, c: W, lh: 0.95 }),
    ...([['Coffee', 15, 'Espresso  2.8\nFlat white  3.6\nFilter  3.2\nIced latte  4.2'], ['Tea', 113, 'Breakfast  2.9\nFresh mint  3.2\nChai latte  3.9']] as [string, number, string][]).flatMap(([a, x, b]) => [k.t(a, x, 110, 82, 24, { f: 'Nunito', wt: 800, c: '#B4500F' }), k.t(b, x, 125, 82, 15, { f: 'Nunito', wt: 600, lh: 1.6 })]),
    k.b(15, 180, 180, 92, W, 8), k.t('From the oven', 25, 188, 120, 24, { f: 'Nunito', wt: 800, c: '#B4500F' }), k.t('Cinnamon bun  3.5\nCheese scone  3.2\nBanana bread  3.8\nCroissant, plain or almond  3.0', 25, 204, 150, 15, { f: 'Nunito', wt: 600, lh: 1.6 }), k.a('st-heart', 166, 192, 20, [RED, '#FFB9C6']),
  ]), page('Back', T, [k.a('sparkles', 75, 90, 60, [L]), k.t('Bring your own cup\nand save 50 cents', 15, 165, 180, 26, { f: 'Nunito', wt: 800, a: 'center', c: W })])]),

  make('label', ['Packaging', 'Retail'], { id: 'label-honey', name: 'Honey jar label', style: 'Retro', tier: 'free', tags: 'honey jar food farm product bottle', colors: ['#FFE08A', '#B4500F', K] }, (k) => [page('Label', '#FFE08A', [
    k.line(5, 5, 80, 110, '#B4500F', 0.6, 3), ...[[36, 19], [45, 24.2], [54, 19], [45, 13.8]].map(([x, y]) => k.s('hexagon', x - 5, y - 4.4, 10, 8.8, T)), k.t('Wildflower', 10, 31.5, 70, 15, { f: 'Lora', i: true, a: 'center', c: '#8A3A08' }), k.t('Honey', 8, 38, 74, 44, { f: 'Abril Fatface', a: 'center', c: '#8A3A08' }), k.b(33, 61, 24, 0.5, '#B4500F'),
    k.t('Raw and unfiltered, from the meadows around Alder Farm', 14, 66, 62, 9.5, { f: 'Lora', a: 'center', lh: 1.4 }), k.t('350 g', 10, 92, 70, 16, { f: 'Lora', wt: 700, a: 'center' }), k.t('Best before: see lid', 10, 102, 70, 7.5, { f: 'Lora', a: 'center' }),
  ])]),
  make('label', ['Healthcare', 'Packaging'], { id: 'label-balm', name: 'Skin care label', style: 'Minimal', tier: 'free', tags: 'cosmetics balm skin natural pharmacy', colors: ['#F4EFEA', '#5B6B5D', K] }, (k) => [page('Label', '#F4EFEA', [
    k.b(0, 84, 90, 36, '#5B6B5D'), k.a('branch', 37, 8, 16, ['#5B6B5D', '#A9B8A5']), k.t('calm', 8, 46, 74, 46, { f: 'Lora', a: 'center', c: '#3D4A3F' }), k.t('Hand balm with oat and lavender', 12, 68, 66, 9.5, { a: 'center', c: '#3D4A3F' }), k.t('75 ml', 8, 91, 74, 16, { wt: 600, a: 'center', c: W }), k.t('For external use. Keep away from eyes.', 8, 103, 74, 7, { a: 'center', c: W }),
  ])]),

  make('packaging', ['Packaging', 'Retail'], { id: 'pack-tea', name: 'Tea carton', style: 'Minimal', tier: 'free', tags: 'box tea product package carton', colors: ['#CFE6DA', DG, L] }, (k) => {
    // The front is 80 by 120 mm, the sides 40; the lid and the base sit above and below the front.
    const face = (x: number) => [k.c(x + 40, 92, 24, L), k.a('branch', x + 28, 62, 24, [DG, '#8FC3A8']), k.t('Morning mist', x + 6, 118, 68, 21, { f: 'DM Serif Display', c: DG, a: 'center' }), k.t('Green tea with mint', x + 6, 129, 68, 10, { a: 'center', c: DG }), k.t('20 bags, 40 g', x + 6, 145, 68, 8.5, { wt: 600, a: 'center', c: DG })]
    return [page('Box, laid flat', '#CFE6DA', [
      k.b(0, 40, 40, 120, DG), k.b(120, 40, 40, 120, DG), ...face(40), ...face(160), k.t('How to brew', 5, 50, 30, 11, { wt: 700, c: L }), k.t('One bag per cup.\n\nWater at 80 °C, just after it stops boiling.\n\nWait two minutes.\n\nSip slowly.', 5, 60, 30, 8.5, { c: W, lh: 1.4 }),
      k.t('Ingredients', 125, 50, 30, 11, { wt: 700, c: L }), k.t('Green tea 80%\nSpearmint 15%\nLemon peel 5%', 125, 60, 30, 8.5, { c: W, lh: 1.5 }), k.b(125, 130, 30, 22, W, 1), k.t('Place your barcode here', 127, 137, 26, 7, { a: 'center' }), k.t('Morning mist', 46, 14, 68, 18, { f: 'DM Serif Display', c: DG, a: 'center' }), k.t('Flatten and recycle', 46, 176, 68, 9, { c: DG, a: 'center' }),
    ])]
  }),

  make('sticker', ['Retail', 'Marketing'], { id: 'sticker-thanks', name: 'Thank you sticker', style: 'Playful', tier: 'free', tags: 'thanks shop small business package seal', colors: ['#FFB9C6', RED, W] }, (k) => [page('Sticker', RED, [
    k.c(37.5, 37.5, 31, '#FFB9C6'), k.a('st-heart', 29.5, 11, 16, [RED, W]), k.t('Thank\nyou', 8, 27, 59, 30, { f: 'Pacifico', a: 'center', c: '#8E1F38', lh: 1.05 }), k.t('for shopping small', 12, 54, 51, 8.5, { wt: 600, a: 'center', c: '#8E1F38' }),
  ])]),
  make('sticker', ['Healthcare', 'Education'], { id: 'sticker-brave', name: 'Brave patient sticker', style: 'Playful', tier: 'free', tags: 'kids doctor dentist reward brave', colors: ['#A9D8FF', L, BLUE] }, (k) => [page('Sticker', '#A9D8FF', [
    k.a('rays', -32.5, -32.5, 140, ['#BFE2FF']), k.a('st-smile', 20, 10, 35, [L, K]), k.t('I was brave today', 7, 48, 61, 17, { f: 'Nunito', wt: 800, a: 'center', c: BLUE, lh: 1 }),
  ])]),

  make('book-cover', ['Publishing'], { id: 'book-novel', name: 'Novel cover', style: 'Elegant', tier: 'free', tags: 'book novel fiction author cover spine', colors: [NAVY, '#FF6F59', '#FFD9C2'] }, (k) => {
    const S = product('book-cover')!.sizes[0].spine!, w = (k.W - S) / 2, f = w + S
    return [page('Cover', NAVY, [
      k.a('sea', f, 118, w + 12, ['#24405F', '#FF6F59', '#1B2C40', '#0F1926', '#FFD9C2']), k.b(f, 228, w, k.H - 228, '#0F1926'), k.t('The last\nferry home', f + 14, 24, w - 28, 42, { f: 'Playfair Display', wt: 700, c: '#FFD9C2', lh: 1.05 }), k.t('A novel', f + 14, 64, w - 28, 14, { f: 'Lora', i: true, c: W }), k.t('Author name', f + 14, 205, w - 28, 20, { f: 'Lora', wt: 700, c: W }),
      k.t('When the harbour closes for good, Ines has one night to find out who kept sending the letters.', 16, 30, w - 32, 15, { f: 'Lora', c: '#FFD9C2', lh: 1.5 }), k.t('Write a short summary of the story here. Two or three paragraphs are enough to tell a reader why they should open the book.', 16, 78, w - 32, 11, { f: 'Lora', c: W, lh: 1.6 }), k.b(w - 66, k.H - 48, 50, 30, W), k.t('Place your ISBN barcode here', w - 63, k.H - 38, 44, 8, { a: 'center' }),
      k.t('The last ferry home', w + S / 2 - 60, k.H / 2 - 8, 120, 16, { f: 'Playfair Display', wt: 700, c: '#FFD9C2', a: 'center' }),
    ].map((o, i, all) => (i === all.length - 1 ? { ...o, originX: 'center', originY: 'center', left: Number(o.left) + Number(o.width) / 2, top: (k.H / 2) * (Number(o.width) / 120), angle: 90 } as SerializedObject : o)))]
  }),

  make('booklet', ['Education', 'Publishing'], { id: 'booklet-guide', name: 'Course handbook', style: 'Minimal', tier: 'free', tags: 'school handbook guide course students', colors: ['#CDBBFF', '#2A1F4A', L] }, (k) => {
    const P = '#2A1F4A', inner = (name: string, n: number, title: string, body: string, extra: SerializedObject[] = []) => page(name, W, [k.b(0, 0, 148, 12, '#CDBBFF'), k.t(title, 14, 26, 120, 26, { f: 'Space Grotesk', wt: 700, c: P }), k.t(body, 14, 46, 118, 11, { lh: 1.6 }), ...extra, k.t(String(n), n % 2 ? 114 : 14, 194, 20, 9, { c: P, a: n % 2 ? 'right' : 'left' })])
    return [
      page('Cover', '#CDBBFF', [k.a('books', 30, 92, 92, [P, L, '#8B6FE0', P, W]), k.t('Student\nhandbook', 14, 22, 122, 42, { f: 'Space Grotesk', wt: 700, c: P, lh: 1 }), k.t('Evening courses, spring term', 14, 62, 120, 13, { c: P }), k.t('Riverside Adult School', 14, 188, 120, 12, { wt: 600, c: P })]),
      inner('Page 2', 2, 'Welcome', 'We are glad you are here. This booklet tells you where to go, who to ask and what to bring on your first evening.\n\nKeep it in your bag. Everything in it stays true until the end of term.'),
      inner('Page 3', 3, 'Your first evening', 'Come ten minutes early. The front desk gives you your card and shows you the room.\n\nClasses start at seven and end at nine, with a break in between.', [k.b(14, 118, 120, 42, '#F1ECFF', 4), k.t('Bring a notebook, a pen and the book list on page 6.', 22, 128, 104, 13, { wt: 600, c: P, lh: 1.4 })]),
      inner('Page 4', 4, 'Your teachers', 'Languages\nName, room 2\n\nDrawing and painting\nName, studio\n\nComputers\nName, room 5'), inner('Page 5', 5, 'Dates', 'First class: 8 March\nSpring break: 12 to 16 April\nLast class: 11 June\nOpen evening: 18 June'),
      inner('Page 6', 6, 'Books and tools', 'You can borrow most books from our library. Ask at the front desk which edition your teacher uses.'), inner('Page 7', 7, 'Notes', 'Use this page for your own notes.', Array.from({ length: 11 }, (_, i) => k.b(14, 64 + i * 11, 120, 0.25, '#B9AEDB'))),
      page('Back cover', P, [k.t('Riverside Adult School', 14, 88, 120, 18, { f: 'Space Grotesk', wt: 700, c: W, a: 'center' }), k.t('4 Mill Lane\nhello@riverside.example\n555 0178', 14, 102, 120, 11, { c: '#CDBBFF', a: 'center', lh: 1.7 })]),
    ]
  }),
  make('magazine', ['Publishing'], { id: 'mag-city', name: 'City magazine', style: 'Bold', tier: 'premium', tags: 'magazine editorial city culture issue', colors: [L, K, RED] }, (k) => [
    page('Cover', L, [k.a('city', -8, 128, 226, [L, K, RED, T, W]), k.t('BLOCK', 13, 12, 190, 134, { f: 'Archivo Black', c: K, lh: 1, ls: -30 }), k.t('Issue 12\nThe quiet hours', 14, 70, 80, 17, { wt: 700, c: K, lh: 1.3 }), k.t('Who keeps the city running at 4 am', 110, 70, 86, 22, { wt: 700, c: '#A3203A', lh: 1.15 })]),
    page('Contents', W, [k.t('In this issue', 14, 18, 180, 44, { f: 'Archivo Black' }), ...[['06', 'The bakers of Canal Street'], ['14', 'Night bus, line 9'], ['22', 'A garden on every roof'], ['30', 'Letters']].flatMap(([n, t], i) => [k.b(14, 58 + i * 34, 182, 0.4, K), k.t(n, 14, 64 + i * 34, 34, 36, { f: 'Archivo Black', c: RED }), k.t(t, 52, 67 + i * 34, 140, 20, { wt: 600 })])]),
    page('Story', W, [k.f('square', 0, 0, 210, 130, '#FFE9A6'), k.t('The bakers of Canal Street', 14, 142, 182, 36, { f: 'Archivo Black', lh: 1.02 }), ...[0, 1, 2].map((i) => k.t('Write your story here. The text is set in three columns, which makes the lines short and easy to read. Drop a photo in the frame above to open the story with a strong picture.', 14 + i * 62, 180, 58, 10, { f: 'Lora', lh: 1.5 }))]),
    page('Back cover', K, [k.a('sparkles', 75, 90, 60, [L]), k.t('Block comes out four times a year.\nblockmagazine.example', 14, 165, 182, 15, { c: W, a: 'center', lh: 1.6 })]),
  ]),
  make('catalog', ['Retail', 'Marketing'], { id: 'cat-home', name: 'Home goods catalog', style: 'Minimal', tier: 'free', tags: 'products catalog shop prices home', colors: ['#EFE6DC', '#B5654A', K] }, (k) => {
    const grid = (names: [string, string][]) => names.flatMap(([n, p], i) => { const x = 12 + (i % 2) * 96, y = 30 + Math.floor(i / 2) * 88; return [k.f('rounded', x, y, 90, 66, ['#EFE6DC', '#DCE5DD', '#F2D9CD', '#E2DCEB'][i]), k.t(n, x, y + 69, 62, 12, { wt: 600 }), k.t(p, x + 62, y + 69, 28, 12, { a: 'right', c: '#8C4630', wt: 600 })] })
    return [
      page('Cover', '#EFE6DC', [k.c(140, 128, 62, '#B5654A'), k.a('plant', 104, 62, 72, [W, DG, '#5D8A66', '#F2D9CD']), k.t('Things\nfor home', 14, 16, 150, 52, { f: 'DM Serif Display', lh: 0.98 }), k.t('Spring catalog', 14, 190, 100, 13, { wt: 600 })]),
      page('Products', W, [k.t('Kitchen and table', 12, 12, 186, 24, { f: 'DM Serif Display' }), ...grid([['Stoneware bowl', '24'], ['Linen cloth', '32'], ['Oak board', '38'], ['Glass jug', '29']])]), page('More products', W, [k.t('Living room', 12, 12, 186, 24, { f: 'DM Serif Display' }), ...grid([['Wool throw', '89'], ['Table lamp', '120'], ['Clay vase', '45'], ['Cushion', '35']])]),
      page('Back cover', '#B5654A', [k.t('Order by phone, online or in the shop', 20, 80, 170, 24, { f: 'DM Serif Display', c: W, a: 'center' }), k.t('555 0191\nthingsforhome.example\n6 Weaver Street', 20, 112, 170, 13, { c: W, a: 'center', lh: 1.7 })]),
    ]
  }),
  make('calendar', ['Personal use', 'Business'], { id: 'cal-year', name: 'Wall calendar with all months', style: 'Minimal', tier: 'free', tags: 'calendar year months planner family', colors: [CREAM, G, T] }, (k) => {
    const year = calendarYear(), tints = ['#CFE3F5', '#E3DBF7', '#CFE6DA', '#FFD3DB', '#DDEBC0', '#FFE9A6', '#FFD9C2', '#FFE0B0', '#F2D3AC', '#F6C9A6', '#DAD5CE', '#CFE6DA'], arts = ['st-cloud', 'st-heart', 'plant', 'bloom', 'branch', 'st-sun', 'sea', 'citrus', 'books', 'coffee', 'house', 'st-gift']
    const month = (m: number) => {
      const first = (new Date(year, m, 1).getDay() + 6) % 7, days = new Date(year, m + 1, 0).getDate(), cell = 26.4, top = 136
      return page(MONTHS[m], W, [k.b(0, 0, 210, 104, tints[m]), k.a(arts[m], 74, 16, arts[m] === 'branch' ? 34 : 62), k.t(MONTHS[m], 12, 108, 130, 34, { f: 'DM Serif Display' }), k.t(String(year), 148, 113, 50, 18, { a: 'right', c: DG }), ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => k.t(d, 12.6 + i * cell, 127, cell, 9.5, { wt: 600, c: i > 4 ? '#B4500F' : DG })),
        ...Array.from({ length: days }, (_, i) => { const at = first + i, x = at % 7, y = Math.floor(at / 7); return k.t(String(i + 1), 12.6 + x * cell, top + y * 24.5, cell - 4, 15, { wt: 500, c: x > 4 ? '#B4500F' : K }) }), ...Array.from({ length: Math.ceil((first + days) / 7) }, (_, y) => k.b(12, top - 1.5 + y * 24.5, 186, 0.25, '#B8C4BD'))])
    }
    return [page('Cover', CREAM, [k.a('wreath', 30, 62, 150), k.t(String(year), 30, 116, 150, 78, { f: 'DM Serif Display', a: 'center', c: DG, lh: 1 }), k.t('Our year', 15, 232, 180, 22, { f: 'Lora', i: true, a: 'center' })]), ...MONTHS.map((_, m) => month(m))]
  }),

  make('greeting-card', ['Personal use'], { id: 'greet-birthday', name: 'Birthday card', style: 'Playful', tier: 'free', tags: 'birthday card cake celebrate', colors: ['#FFB9C6', RED, L] }, (k) => [
    page('Outside', '#FFE3E8', [k.b(127, 0, 127, k.H, '#FFB9C6'), k.a('confetti', 127, 0, 127, [RED, L, W, '#8B6FE0']), k.a('cake', 156, 76, 69, [W, '#FFF1DC', RED, L, '#A9D8FF']), k.b(139, 17, 103, 50, W, 6), k.t('Happy\nbirthday', 139, 23, 103, 38, { f: 'Pacifico', a: 'center', c: '#8E1F38', lh: 1.25 }), k.t('Made with love', 30, 160, 67, 9, { a: 'center', c: '#8E1F38' })]),
    page('Inside', W, [k.t('Another year of being\nexactly who you are.', 137, 62, 107, 20, { f: 'Lora', i: true, a: 'center', lh: 1.4 }), k.t('Write your message here', 137, 92, 107, 18, { f: 'Caveat', a: 'center', c: '#8E1F38' }), k.a('st-heart', 54, 78, 19, [RED, '#FFB9C6'])]),
  ]),
  make('greeting-card', ['Personal use', 'Healthcare'], { id: 'greet-well', name: 'Get well soon card', style: 'Minimal', tier: 'free', tags: 'get well care flowers health friend', colors: ['#E2F3EC', G, RED] }, (k) => [
    page('Outside', '#E2F3EC', [k.a('bloom', 154, 34, 73), k.t('Get well soon', 134, 118, 113, 30, { f: 'DM Serif Display', a: 'center', c: DG }), k.t('Take all the time you need', 134, 134, 113, 12, { a: 'center', c: DG })]),
    page('Inside', W, [k.t('Thinking of you', 137, 70, 107, 22, { f: 'DM Serif Display', a: 'center', c: DG }), k.t('Write your message here', 137, 86, 107, 13, { f: 'Lora', i: true, a: 'center' })]),
  ]),

  make('letterhead', ['Business'], { id: 'letter-studio', name: 'Studio letterhead', style: 'Corporate', tier: 'free', tags: 'letter company paper office', colors: [BLUE, T, W] }, (k) => [page('Letterhead', W, [
    k.b(0, 0, 8, 297, BLUE), k.a('steps', 22, 16, 16, [BLUE, T, '#A9C9E6']), k.t('Northline Studio', 42, 19, 90, 16, { wt: 700, c: BLUE }), k.t('18 Foundry Road\nhello@northline.example\n555 0160', 140, 17, 50, 8.5, { a: 'right', lh: 1.5, c: BLUE }),
    k.t('Date\n\nName of the person\nTheir company\nStreet and city', 22, 58, 90, 10.5, { lh: 1.5 }), k.t('Dear Name,\n\nWrite your letter here. Leave the margins as they are, so the text stays clear of the edge of the paper.\n\nWith kind regards,\n\n\nYour name', 22, 100, 160, 10.5, { lh: 1.6 }), k.b(22, 276, 168, 0.3, '#A9C9E6'), k.t('northline.example', 22, 279, 168, 8.5, { c: BLUE }),
  ])]),
  make('letterhead', ['Healthcare'], { id: 'letter-clinic', name: 'Clinic letterhead', style: 'Minimal', tier: 'free', tags: 'doctor clinic medical letter prescription', colors: [G, '#E2F3EC', W] }, (k) => [page('Letterhead', W, [
    k.b(0, 0, 210, 34, '#E2F3EC'), k.s('cross', 22, 10, 14, 14, G), k.t('Harbour Clinic', 42, 9, 100, 18, { wt: 700, c: DG }), k.t('Family medicine', 42, 18.5, 100, 10, { c: DG }), k.t('2 Quay Street\n555 0133\nclinic.example', 138, 9, 52, 8.5, { a: 'right', c: DG, lh: 1.5 }),
    ...[['Patient', 22], ['Date of birth', 100], ['Date', 148]].flatMap(([t, x]) => [k.t(String(t), Number(x), 46, 60, 9, { wt: 600, c: DG }), k.b(Number(x), 58, x === 22 ? 70 : 42, 0.3, '#8FA79B')]), k.t('Write your notes here.', 22, 72, 166, 11, { lh: 1.6 }), k.b(128, 262, 62, 0.3, K), k.t('Signature', 128, 264, 62, 9, { a: 'center' }),
  ])]),
  make('envelope', ['Business'], { id: 'env-studio', name: 'Studio envelope', style: 'Corporate', tier: 'free', tags: 'envelope mail company letter', colors: [BLUE, T, W] }, (k) => [page('Front', W, [
    k.b(0, 0, 6, 110, BLUE), k.a('steps', 14, 11, 12, [BLUE, T, '#A9C9E6']), k.t('Northline Studio', 29, 11, 80, 11, { wt: 700, c: BLUE }), k.t('18 Foundry Road, 2040 Lakeview', 29, 17.5, 90, 8, { c: BLUE }), k.t('Name\nStreet and number\nPostcode and city', 118, 56, 86, 12, { lh: 1.5 }),
  ])]),

  make('id-card', ['Business'], { id: 'id-staff', name: 'Staff card', style: 'Corporate', tier: 'free', tags: 'employee badge staff office identity', colors: [G, W, L] }, (k) => [page('Front', W, [
    k.b(0, 0, 85.6, 15, G), k.a('steps', 5, 4, 7, [W, L, '#B5E3C8']), k.t('Fieldwork Co.', 14, 4.6, 60, 9.5, { wt: 700, c: W }), k.f('rounded', 5, 19, 24, 29, '#DCE9E2'), k.t('Full name', 33, 20, 48, 13, { wt: 700 }), k.t('Job title', 33, 26.5, 48, 8.5, { c: DG }), k.t('Staff number  00417', 33, 37, 48, 7.5), k.t('Valid until  12/2028', 33, 41.5, 48, 7.5),
  ]), page('Back', G, [k.t('If found, please return to\nFieldwork Co., 9 Mill Road\n555 0120', 6, 17, 73, 8.5, { c: W, a: 'center', lh: 1.6 })])]),
  make('id-card', ['Education'], { id: 'id-student', name: 'Student card', style: 'Bold', tier: 'free', tags: 'school student university library card', colors: ['#2F3BD0', '#C8F560', W] }, (k) => [page('Front', '#2F3BD0', [
    k.c(78, 50, 26, '#3D49E0'), k.f('circle', 5, 15, 27, 27, '#AEB5FF'), k.t('Lakeside College', 5, 4.5, 74, 9, { wt: 600, c: '#C8F560' }), k.t('Full name', 36, 17, 45, 14, { wt: 700, c: W }), k.t('Design, year 2', 36, 24, 45, 8.5, { c: W }), k.t('Student number\n2027 1184', 36, 32, 45, 7.5, { c: '#DDE0FF', lh: 1.4 }),
  ]), page('Back', W, [k.b(0, 6, 85.6, 11, K), k.t('This card stays property of Lakeside College. Show it in the library and at exams.', 6, 24, 73, 7.5, { lh: 1.5 })])]),
  make('ticket', ['Events'], { id: 'ticket-show', name: 'Concert ticket', style: 'Retro', tier: 'free', tags: 'concert music event admission entry', colors: [K, '#F2D3AC', RED] }, (k) => [page('Ticket', K, [
    k.b(110, 0, 40, 55, '#F2D3AC'), k.a('record', 62, 4, 47, ['#2A3A34', RED, L, '#33423C']), k.t('Late jazz', 7, 8, 66, 27, { f: 'Abril Fatface', c: '#F2D3AC' }), k.t('Friday 9 June, 8 pm', 7, 25, 62, 10.5, { wt: 600, c: W }), k.t('The Small Room, 40 Vine Street', 7, 31, 58, 8.5, { c: W }), k.t('Admits one', 7, 43, 50, 9, { wt: 600, c: L }),
    k.t('Row', 115, 8, 14, 8), k.t('C', 115, 11, 14, 22, { wt: 700 }), k.t('Seat', 131, 8, 14, 8), k.t('14', 131, 11, 15, 22, { wt: 700 }), k.t('Late jazz\n9 June, 8 pm', 115, 29, 31, 8.5, { wt: 600, lh: 1.4 }), k.t('No. 00214', 115, 43, 31, 8.5),
  ])]),
  make('postcard', ['Personal use', 'Events'], { id: 'post-sea', name: 'Seaside postcard', style: 'Retro', tier: 'free', tags: 'travel holiday greetings sea summer', colors: ['#FFD9C2', BLUE, '#FF6F59'] }, (k) => [page('Front', '#FFD9C2', [
    k.a('sea', -4, -5, 156), k.t('Greetings from the coast', 9, 85, 130, 24, { f: 'Pacifico', c: '#FFD9C2', a: 'center' }),
  ]), page('Back', W, [k.b(74, 12, 0.3, 81, '#9AAAB5'), k.line(121, 9, 18, 22, '#9AAAB5', 0.3), k.t('Stamp', 121, 18, 18, 8, { a: 'center', c: '#5A6B76' }), ...[0, 1, 2, 3].map((i) => k.b(81, 52 + i * 11, 58, 0.3, '#9AAAB5')), k.t('Write something nice here', 9, 14, 60, 12, { f: 'Caveat' })])]),
  make('postcard', ['Marketing', 'Healthcare'], { id: 'post-dentist', name: 'Check-up reminder', style: 'Minimal', tier: 'free', tags: 'dentist appointment reminder clinic mail', colors: ['#CFE3F5', BLUE, L] }, (k) => [page('Front', '#CFE3F5', [
    k.a('st-smile', 92, 24, 44, [L, K]), k.t('Time for\nyour check-up', 10, 22, 84, 27, { wt: 700, c: BLUE, lh: 1.05 }), k.t('Book in two minutes: 555 0133', 10, 56, 80, 11, { c: BLUE }), k.b(10, 74, 68, 15, BLUE, 7.5), k.t('smile-dental.example', 10, 79, 68, 10.5, { wt: 600, c: W, a: 'center' }),
  ]), page('Back', W, [k.t('Smile Dental\n5 Park Row', 9, 10, 60, 9.5, { lh: 1.5, c: BLUE }), k.t('Hello,\nit has been six months. Call us or book online, and we will find a time that suits you.', 9, 34, 60, 10, { lh: 1.5 }), k.b(74, 12, 0.3, 81, '#9AAAB5'), k.t('Name\nStreet and number\nPostcode and city', 81, 52, 58, 11, { lh: 1.6 })])]),

  make('signage', ['Retail', 'Business'], { id: 'sign-open', name: 'Opening hours sign', style: 'Minimal', tier: 'free', tags: 'shop open hours door window sign', colors: [DG, CREAM, L] }, (k) => [page('Sign', DG, [
    k.t('Come in,\nwe are open', 70, 110, 720, 350, { f: 'DM Serif Display', c: CREAM, lh: 1 }), k.b(70, 460, 200, 6, L), ...[['Monday to Friday', '8 to 6'], ['Saturday', '9 to 5'], ['Sunday', 'Closed']].flatMap(([a, b], i) => [k.t(a, 70, 540 + i * 115, 490, 130, { c: CREAM }), k.t(b, 560, 540 + i * 115, 211, 130, { c: L, wt: 600, a: 'right' })]), k.a('plant', 320, 890, 205, [CREAM, '#8FC3A8', L, T]),
  ])]),
  make('merch', ['Marketing', 'Personal use'], { id: 'merch-mug', name: 'Monday mug', style: 'Playful', tier: 'free', tags: 'mug coffee gift office', colors: [L, K, T] }, (k) => [page('Artwork', L, [
    k.a('coffee', 14, 20, 52, [T, W, K, W]), k.t('But first,\ncoffee', 76, 18, 70, 36, { f: 'Archivo Black', lh: 1 }), k.a('coffee', 150, 20, 52, [T, W, K, W]), k.a('squiggle', 76, 62, 48, [T]),
  ])]),
  make('tshirt', ['Events', 'Personal use'], { id: 'tee-run', name: 'Run club shirt', style: 'Bold', tier: 'free', tags: 'shirt team running club sport', colors: [RED, K, L] }, (k) => [page('Front print', W, [
    k.t('EASY PACE', 10, 30, 280, 190, { f: 'Bebas Neue', a: 'center', lh: 0.9 }), k.a('runner', 45, 115, 210, [RED, W, K, L], { angle: 0 }), k.t('GOOD COMPANY', 10, 265, 280, 142, { f: 'Bebas Neue', a: 'center', c: RED, lh: 0.9 }), k.t('Tuesday run club', 10, 330, 280, 34, { wt: 600, a: 'center' }),
  ])]),
]
