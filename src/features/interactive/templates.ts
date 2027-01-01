import { getArt } from '@/editor/elements/art'
import { art, box, circle, page as sheet, text, type TextOptions } from '@/features/templates/dsl'
import type { BlockSpec, Interaction, PageDoc, PlaySpec, PopupSpec, QuestionBlock, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { newQuestion, newWorded, option, type Preset, type Worded } from './ask'
import { newAct } from './deeds'
import { blockAt } from './kits'
import { PIECES, POPUP, button } from './pieces'
import { STARTS, specOf } from './starts'

/* Whole projects to start from. Every button, question and popup in them works, and all of it is made of the same
   parts as your own. Names, prices and numbers in them are made up, except where something is taught. */

export const PLAY_GROUPS = ['Business presentations', 'Educational quizzes', 'Product demonstrations', 'Interactive infographics', 'Company profiles', 'Training materials', 'Online learning', 'Event presentations', 'Product catalogs', 'Interactive portfolios', 'Surveys', 'Assessments', 'Marketing experiences'] as const
export type PlayGroup = (typeof PLAY_GROUPS)[number]
export interface PlayTemplate { id: string; name: string; group: PlayGroup; about: string; words: string; width: number; height: number; play: PlaySpec; build: () => PageDoc[] }

const INK = '#1B1226', SOFT = '#5F5570', W = '#FFFFFF'
type Look = NonNullable<Parameters<typeof button>[5]>
type Extra = Partial<SerializedObject>
/** Places and widths are hundredths of the page, letters and circles hundredths of its shorter side. */
function on(w: number, h: number) {
  const u = Math.min(w, h) / 100, x = (v: number) => (v * w) / 100, y = (v: number) => (v * h) / 100, size = { width: w, height: h }
  return {
    size,
    t: (s: string, l: number, t: number, wide: number, big: number, o: TextOptions = {}) => text(s, x(l), y(t), x(wide), big * u, { c: INK, ...o }),
    b: (l: number, t: number, wide: number, high: number, fill: string, r = 0) => box(x(l), y(t), x(wide), y(high), fill, r * u),
    c: (cx: number, cy: number, r: number, fill: string) => circle(x(cx), y(cy), r * u, fill),
    a: (id: string, l: number, t: number, wide: number, colors?: string[], more: Extra = {}) => art(id, x(l), y(t), x(wide), colors, more),
    /** A drawing around a middle point, whatever its shape. */
    m: (id: string, cx: number, cy: number, wide: number, colors?: string[], more: Extra = {}) => { const d = getArt(id), high = d ? (x(wide) * d.h) / d.w : x(wide); return art(id, x(cx - wide / 2), y(cy) - high / 2, x(wide), colors, more) },
    go: (s: string, l: number, t: number, wide: number, high: number, act: Interaction[], o: Look = {}) => button(s, x(l), y(t), u, act, { width: x(wide) / u, height: y(high) / u, ...o }),
    spot: (name: string, l: number, t: number, act: Interaction[]): SerializedObject => ({ ...PIECES.find((p) => p.id === 'spot')!.build(u, [])[0], name, left: x(l), top: y(t), act }),
    q: (id: Preset, l: number, t: number, wide: number, more: Partial<QuestionBlock> = {}, extra: Extra = {}) => blockAt({ ...newQuestion(id, size, more), w: x(wide) }, x(l), y(t), extra),
    block: (kind: Worded, l: number, t: number, wide: number, high: number, more: object = {}) => blockAt({ ...newWorded(kind, size), w: x(wide), h: y(high), ...more } as BlockSpec, x(l), y(t)),
  }
}
type Tools = ReturnType<typeof on>
const WIDE = () => on(1920, 1080), TALL = () => on(1080, 1350), PHONE = () => on(1080, 1920)

const to = (page: string): Interaction => newAct({ do: 'page', page }), pop = (page: string): Interaction => newAct({ do: 'popup', page }), part = (section: string): Interaction => newAct({ do: 'section', section })
const tip = (words: string): Interaction[] => [newAct({ on: 'hover', do: 'tip', text: words })], first = () => newAct({ do: 'first' })
const fade = { effect: 'fade', delay: 0, duration: 0.3 }
const later = (o: SerializedObject): SerializedObject => ({ ...o, startHidden: true, animation: fade })
/** Comes in when its page opens. */
const come = (o: SerializedObject, effect: 'rise' | 'pop' | 'fade' | 'slide', delay = 0): SerializedObject => ({ ...o, animation: { effect, delay, duration: 0.6 } })
/** Buttons of which one at a time opens its own text. */
const oneOf = (buttons: SerializedObject[], texts: SerializedObject[]): SerializedObject[] => [...texts.map(later), ...buttons.map((b, i) => ({ ...b, act: texts.map((t, j) => newAct({ do: i === j ? 'toggle' : 'hide', ids: [t.id!] })) }))]
const page = (id: string, name: string, ground: Parameters<typeof sheet>[1], objects: SerializedObject[], more: Partial<PageDoc> = {}): PageDoc => ({ ...sheet(name, ground, objects, { transition: 'fade', ...more }), id })
const opts = (right: string | string[] | null, ...all: string[]) => all.map((t) => option(t, Array.isArray(right) ? right.includes(t) : t === right))
const pairs = (...all: [string, string][]) => all.map(([left, right]) => ({ id: uid(), left, right }))
const cards = (...all: [string, string][]) => all.map(([front, back]) => ({ id: uid(), front, back }))
const folds = (...all: [string, string][]) => all.map(([title, words]) => ({ id: uid(), title, text: words }))
const rows = (...all: [string, number][]) => all.map(([label, value]) => ({ id: uid(), label, value }))

/** A popup with a heading and a few words, and room for a drawing on its right. */
function popup(id: string, name: string, title: string, words: string, o: { ground?: string; ink?: string; soft?: string; w?: number; h?: number; drawing?: [string, string[]?]; size?: number; place?: PopupSpec['place'] } = {}): PageDoc {
  const { ground = W, ink = INK, soft = SOFT, w = 900, drawing, h = drawing ? 560 : 400, size = 34, place = 'center' } = o, m = w * 0.08, wide = drawing ? w * 0.5 : w - m * 2
  return page(id, name, ground, [
    text(title, m, h * 0.13, wide, size * 1.5, { wt: 700, c: ink, lh: 1.15 }), text(words, m, h * 0.13 + size * (title.length * size * 0.86 > wide ? 4.1 : 2.4), wide, size * 0.94, { c: soft, lh: 1.45 }),
    ...(drawing ? [art(drawing[0], w * 0.64, h * 0.27, w * 0.27, drawing[1])] : []),
  ], { size: { width: w, height: h }, popup: { ...POPUP, place, move: place === 'center' ? 'pop' : 'slide' } })
}

interface Source { id: string; name: string; group: PlayGroup; start: string; about: string; words: string; tools: () => Tools; play?: Partial<PlaySpec>; build: (k: Tools) => PageDoc[] }
const LIST: Source[] = [
  { id: 'quarter', name: 'Quarterly update', group: 'Business presentations', start: 'show', tools: WIDE, play: { progress: 'numbers' }, about: 'A menu instead of a fixed order, so you can jump to what people ask about', words: 'report results numbers company meeting sales strategy', build: (k) => {
    const [menu, how] = [uid(), uid()], NAVY = '#14203A', B = '#2F6BFF', PALE = '#EEF3FF', home = () => k.go('All topics', 5, 88, 13, 6.5, [to(menu)], { fill: PALE, color: '#1B3FA0', size: 2.5 })
    const head = (t: string) => [k.b(0, 0, 1.2, 100, B), k.t(t, 5, 8, 80, 6, { wt: 700, c: NAVY })], body = '#4A5570'
    return [
      page(uid(), 'Welcome', NAVY, [
        k.c(92, 12, 34, '#1D3060'), k.c(99, 62, 24, B), k.a('a-bars', 63, 38, 29, ['#1D3060', '#2F6BFF', '#7FA3FF', '#FFD84D', '#FFFFFF']), come(k.t('How the quarter went', 6, 27, 54, 11, { wt: 700, c: W, lh: 1.05 }), 'rise'), come(k.t('Three topics. Choose where we begin.', 6, 58, 50, 3.6, { c: '#C4D2F5' }), 'rise', 0.2),
        k.go('Choose a topic', 6, 72, 20, 9.5, [to(menu)], { fill: '#FFD84D', color: NAVY, size: 3.2 }),
      ]),
      page(menu, 'Topics', PALE, [
        k.t('What would you like to see?', 6, 11, 80, 6.4, { wt: 700, c: NAVY }),
        ...[['Results', 'What we sold, and where', B, 'x-iso-chart'], ['Plans', 'The three things we do next', '#1B3FA0', 'x-iso-office'], ['People', 'Who joined, and what we learned', NAVY, 'x-iso-laptop']].flatMap(([t, s, f, d], i) => [
          k.go('', 6 + i * 30, 29, 28, 54, [part(t)], { fill: f, name: t }), k.m(d, 20 + i * 30, 45.5, i === 1 ? 9.5 : 13), k.t(t, 8 + i * 30, 62, 24, 4.6, { wt: 600, c: W }), k.t(s, 8 + i * 30, 70, 23, 2.6, { c: '#DCE6FF', lh: 1.3 })]),
      ]),
      page(uid(), 'Results', W, [
        ...head('Results'), ...[[1840, '', '', 'orders shipped in three months'], [12, '+', '%', 'more than the quarter before'], [96, '', '%', 'arrived on time']].map(([value, before, after, title], i) => k.block('stat', 5 + i * 15.5, 27, 14.5, 24, { value, before, after, title, color: '#1B3FA0', fill: PALE, size: 24 })),
        k.block('chart', 54, 24, 41, 60, { title: 'Orders each month', rows: rows(['October', 540], ['November', 610], ['December', 690]), color: B, size: 30 }), k.t('December was the best month so far. Most of the growth came from people who had ordered before.', 5, 57, 44, 3, { c: body, lh: 1.5 }),
        k.go('How we count', 20, 88, 15, 6.5, [pop(how)], { fill: W, color: '#1B3FA0', stroke: '#B9CAF5', size: 2.5 }), home(),
      ], { section: 'Results' }),
      page(uid(), 'Plans', W, [
        ...head('What we do next'), k.t('Press a plan to see what it means.', 5, 20, 60, 3, { c: body }),
        ...oneOf(['Faster delivery', 'One price list', 'A smaller range'].map((t, i) => k.go(t, 5 + i * 30.5, 31, 29, 18, [], { fill: [B, '#1B3FA0', NAVY][i], size: 3.6 })),
          ['A second warehouse opens in the north, so most orders arrive the next day.', 'Shops and the website show the same prices from the first of next month.', 'We stop selling what fewer than one in a hundred people buy, and do the rest better.'].map((t, i) => k.go(t, 5, 54, 90, 22, [], { fill: PALE, color: NAVY, size: 3.2, weight: 500, align: 'left', name: `Plan ${i + 1}` }))), home(),
      ], { section: 'Plans' }),
      page(uid(), 'People', W, [
        ...head('People'), k.block('fold', 5, 24, 52, 58, { title: '', size: 30, color: '#1B3FA0', items: folds(['Who joined?', 'Four people: two in the warehouse, one in support and one in design.'], ['What did we learn?', 'Short weekly meetings work better for us than one long one each month.'], ['What do we need?', 'Somebody who speaks French, for our customers in Belgium.']) }),
        k.a('c-2', 62, 30, 15), k.a('c-5', 78, 30, 15), home(),
      ], { section: 'People' }),
      popup(how, 'How we count', 'How we count', 'An order counts on the day it leaves the warehouse. Orders that came back are taken off again.', { ink: NAVY, soft: body }),
    ]
  } },

  { id: 'planets', name: 'Solar system quiz', group: 'Educational quizzes', start: 'quiz', tools: TALL, play: { pass: 60 }, about: 'Six questions of six kinds, with an explanation after each', words: 'space school science kids planets astronomy test', build: (k) => {
    const SKY = '#0E1033', list: SerializedObject[] = [
      k.q('one', 8, 19, 84, { title: 'Which planet is the largest?', options: opts('Jupiter', 'Saturn', 'Jupiter', 'Neptune', 'Earth'), shuffle: true, why: 'All the other planets together would fit inside it.' }),
      k.q('many', 8, 19, 84, { title: 'Which of these are giant planets?', options: opts(['Jupiter', 'Uranus'], 'Jupiter', 'Mars', 'Uranus', 'Venus'), why: 'The four giants are Jupiter, Saturn, Uranus and Neptune.' }),
      k.q('truth', 8, 19, 84, { title: 'Venus is hotter than Mercury.', why: 'Mercury is closer to the Sun, but the thick air of Venus keeps the heat in.' }),
      k.q('blanks', 8, 19, 84, { title: 'Fill in the missing words', text: 'The Earth goes around the [Sun] once a [year], and turns around itself once a [day].' }),
      k.q('match', 8, 19, 84, { title: 'What belongs together?', pairs: pairs(['Mars', 'The red planet'], ['Saturn', 'Bright rings'], ['Earth', 'Oceans of water']) }),
      k.q('order', 8, 19, 84, { title: 'Put these in order, starting next to the Sun', options: opts(null, 'Mercury', 'Earth', 'Mars', 'Saturn') }),
    ]
    const stars = () => [[4, 4], [70, 3], [66, 13], [91, 31], [7, 92], [55, 95], [88, 88]].map(([x, y], i) => k.c(x, y, 0.5 + (i % 3) * 0.25, '#C9C6FF'))
    return [
      page(uid(), 'Welcome', SKY, [...stars(), { ...k.a('s-ring', 20, 10, 60, ['#FFD84D', '#FF8A3D', '#CDBBFF']), loop: { effect: 'float', period: 5, delay: 0 } }, k.t('How well do you know the solar system?', 8, 46, 84, 8.6, { wt: 700, c: W, lh: 1.1 }), k.t('Six questions, one point each', 8, 75, 84, 3.9, { c: '#C9C6FF' }), k.go('Start', 8, 84, 40, 9, [newAct()], { fill: '#FFD84D', color: SKY, size: 4.4 })]),
      ...list.map((q, i) => page(uid(), `Question ${i + 1}`, SKY, [...stars(), k.a(['s-sphere', 's-ring', 's-sphere', 's-sphere', 's-ring', 's-sphere'][i], 76, 3, 16, [['#FFD84D', '#FF8A3D', '#C25A12'], ['#CDBBFF', '#8B6FE0', '#FFD84D'], ['#FFB9C6', '#E9546B', '#9C2D42'], ['#A9D8FF', '#2F6BFF', '#1B3FA0'], ['#FFD84D', '#FF8A3D', '#CDBBFF'], ['#B5E3C8', '#0B7A5B', '#075F46']][i]), k.t(`Question ${i + 1} of 6`, 8, 9, 60, 4, { wt: 600, c: '#FFD84D' }), q], { transition: 'slide' })),
      page(uid(), 'Result', SKY, [...stars(), k.block('finish', 8, 9, 84, 80, { title: 'Ready to land?', button: 'See my result', thanks: 'Thank you for travelling along', passed: 'You know your way around up there', failed: 'Have another look around, and try again' })], { transition: 'slide' }),
    ]
  } },

  { id: 'camera', name: 'Product tour', group: 'Product demonstrations', start: 'show', tools: WIDE, play: { menu: false }, about: 'A product people explore by themselves, and a path to the right model', words: 'camera demo features launch hotspots explore shop', build: (k) => {
    const [tour, pick, out, home, lens, buy] = Array.from({ length: 6 }, uid), C = '#FFF6EC', O = '#E8590C', D = '#3A1A08', S = '#7A5743', cam = [D, '#FFD84D', O, '#FFE3CC']
    const answer = (id: string, name: string, title: string, words: string, drawing: string) => page(id, name, C, [k.c(80, 50, 40, '#FFE3CC'), k.a(drawing, 64, 24, 30), k.t('Our advice', 6, 16, 50, 3, { wt: 600, c: '#B04308' }), k.t(title, 6, 22, 52, 8.4, { wt: 700, c: D, lh: 1.08 }), k.t(words, 6, 38, 48, 3.3, { c: S, lh: 1.5 }), k.go('Where to buy', 6, 62, 18, 9, [pop(buy)], { fill: '#C2410C', size: 3 }), k.go('Choose again', 26, 62, 18, 9, [to(pick)], { fill: '#FFE3CC', color: D, size: 3 })], { hidden: true })
    return [
      page(uid(), 'Welcome', D, [k.c(74, 52, 44, '#5A2A0E'), come(k.a('camera', 52, 20, 42, cam), 'pop', 0.2), k.t('Small enough to come along', 6, 24, 44, 9.4, { wt: 700, c: W, lh: 1.06 }), k.t('Have a look around our new pocket camera.', 6, 59, 40, 3.5, { c: '#FFD9BD' }), k.go('Take the tour', 6, 74, 19, 9.5, [to(tour)], { fill: '#FFD84D', color: D, size: 3.2 })]),
      page(tour, 'Look around', C, [
        k.t('Look around', 5, 7, 50, 6, { wt: 700, c: D }), k.t('Point at a mark, or press it.', 5, 16, 50, 3, { c: S }), k.c(50, 56, 38, '#FFE3CC'), k.a('camera', 27, 21, 46, cam),
        k.spot('The button', 33, 27, tip('The button has two steps. Press it halfway to focus.')), k.spot('The flash', 63.5, 40, tip('The flash measures the light in the room and never gives more than needed.')), k.spot('The case', 30, 70, tip('The case is made of old aluminium cans. It weighs 310 grams.')),
        k.go('Open up the lens', 76, 48, 19, 8.5, [pop(lens)], { fill: '#C2410C', size: 2.8 }), k.go('Which one suits me?', 76, 60, 19, 8.5, [to(pick)], { fill: D, size: 2.8 }),
      ]),
      page(pick, 'Which one suits you', C, [k.t('What do you take pictures of most?', 6, 14, 88, 6.4, { wt: 700, c: D, a: 'center' }),
        k.go('', 12, 32, 36, 52, [to(out)], { fill: W, stroke: '#F3C9A8', name: 'Trips and nature' }), k.m('hills', 30, 52, 22), k.t('Trips and nature', 12, 72, 36, 4, { wt: 600, c: D, a: 'center' }),
        k.go('', 52, 32, 36, 52, [to(home)], { fill: W, stroke: '#F3C9A8', name: 'People at home' }), k.m('cake', 70, 52, 17), k.t('People at home', 52, 72, 36, 4, { wt: 600, c: D, a: 'center' })]),
      answer(out, 'Advice: outdoors', 'The one for outside', 'It can take rain and dust, and the battery lasts for a weekend without a plug.', 'hills'), answer(home, 'Advice: at home', 'The one for indoors', 'It lets in more light, so you can leave the flash off when somebody blows out the candles.', 'cake'),
      popup(lens, 'The lens', 'Inside the lens', 'Seven pieces of glass move together. That keeps a face sharp, even when somebody runs towards you.', { ink: D, soft: S, drawing: ['s-cylinder', ['#FFE3CC', O, D]] }), popup(buy, 'Where to buy', 'Where to buy', 'Write here which shops have it, or give this button a link to your own shop.', { ink: D, soft: S }),
    ]
  } },

  { id: 'water', name: 'The water cycle', group: 'Interactive infographics', start: 'info', tools: PHONE, about: 'A drawing with marks to press, and numbers that come to life', words: 'nature science school climate rain sea geography diagram', build: (k) => {
    const SKY = '#DDF1FF', N = '#0B3A5C', B = '#1473B0', steps = [['It rises', 'The Sun warms the sea. Water turns into vapour that nobody can see.', 11, 37.5], ['It cools', 'High up it is cold. The vapour becomes tiny drops, and they make a cloud.', 27, 15.5], ['It falls', 'The drops grow until they are too heavy. It rains, hails or snows.', 69, 27], ['It flows', 'Streams and rivers bring the water back to the sea, and it begins again.', 60, 43.5]] as const
    const words = steps.map(([t, s]) => k.go(`${t}. ${s}`, 7, 53.5, 86, 9.5, [], { fill: N, color: W, size: 3.5, weight: 500, align: 'left', name: t }))
    const art = (id: string, x: number, y: number, w: number, c?: string[], more?: Extra) => k.a(id, x, y, w, c, more)
    return [
      page(uid(), 'The water cycle', SKY, [
        k.b(0, 0, 100, 51, '#BFE4FF'), k.t('Where does rain come from?', 7, 3, 64, 7.2, { wt: 700, c: N, lh: 1.08 }), art('st-sun', 76, 3, 18), k.b(0, 40, 100, 11, B), k.b(0, 42.5, 100, 8.5, '#0F5F94'), k.c(72, 54, 34, '#5DB092'), k.c(100, 53, 40, '#0B7A5B'), k.b(0, 51, 100, 49, SKY), { ...art('st-cloud', 18, 15, 26), loop: { effect: 'float', period: 6, delay: 0 } }, { ...art('st-cloud', 62, 18, 28), loop: { effect: 'float', period: 7, delay: 1 } },
        k.t('Press the four numbers', 7, 56.5, 86, 4.2, { wt: 600, c: N, a: 'center' }), ...oneOf(steps.map(([t, , x, y], i) => k.go(String(i + 1), x, y, 9, 5, [], { fill: '#FFD84D', color: N, size: 4.4, weight: 700, name: `${i + 1}: ${t}` })), words),
        k.block('stat', 7, 64.5, 41, 14.8, { value: 71, after: '%', title: 'of the Earth is covered by water', color: B, size: 34 }), k.block('stat', 52, 64.5, 41, 14.8, { value: 97, after: '%', title: 'of all water, roughly, is salty', color: B, size: 34 }),
        k.block('fold', 7, 81, 86, 17, { title: '', size: 35, color: B, items: folds(['How long does it take?', 'A drop stays in the air for about nine days. In the deep sea it can stay for thousands of years.'], ['Is water ever used up?', 'No. It is the same water again and again, but clean fresh water can run short in one place.']) }),
      ]),
    ]
  } },

  { id: 'profile', name: 'Company profile', group: 'Company profiles', start: 'show', tools: WIDE, about: 'Your story, your people and your work, with a menu on every page', words: 'about us team studio agency history contact', build: (k) => {
    const G = '#0B5A46', P = '#F3F8F1', L = '#CFE8D5', S = '#41584F', Y = '#FFD84D', ids = { team: [uid(), uid(), uid()], visit: uid() }, parts = ['Story', 'People', 'Work', 'Contact']
    const bar = (here: string) => [k.b(0, 0, 100, 10, G), k.t('Fernhill', 5, 2.9, 20, 3.8, { wt: 700, c: W }), ...parts.map((p, i) => k.go(p, 52 + i * 11, 2, 10, 6, [part(p)], p === here ? { fill: Y, color: '#123D31', size: 2.5 } : { fill: G, color: W, size: 2.5 }))]
    const team = [['Ada', 'Runs the workshop', 'Ada started with one saw in a garage. She still makes the first chair of every series herself.', 'c-2'], ['Noor', 'Draws the furniture', 'Noor draws by hand first. Ask about the drawer with forty old versions.', 'c-7'], ['Tom', 'Looks after customers', 'Tom answers every letter. He knows the name of each dog that came to the shop.', 'c-1']]
    return [
      page(uid(), 'Welcome', G, [k.c(82, 46, 52, '#0E6B54'), k.a('plant', 64, 14, 28), come(k.t('Furniture that stays', 6, 26, 56, 11, { wt: 700, c: W, lh: 1.04 }), 'rise'), k.t('Fernhill makes tables and chairs that can be repaired.', 6, 57, 46, 3.5, { c: '#D9EFE3', lh: 1.4 }), k.go('Meet us', 6, 74, 16, 9.5, [part('Story')], { fill: Y, color: '#123D31', size: 3.2 })]),
      page(uid(), 'Our story', P, [...bar('Story'), k.t('Twenty years in four steps', 5, 17, 60, 6, { wt: 700, c: G }),
        k.b(8, 41.2, 84, 0.6, L), k.t('Press a year', 7, 64, 86, 3, { c: S, a: 'center' }), ...oneOf(['2006', '2012', '2019', 'Today'].map((t, i) => k.go(t, 7 + i * 24.3, 36, 13, 11, [], { fill: i === 3 ? '#B45309' : G, size: 3.6 })), ['We began in a garage, with one saw and a borrowed van.', 'We moved to the old mill by the river. Eight people could work there.', 'We promised to repair every chair we ever sold. So far we kept that promise.', 'Fourteen people, two apprentices, and a shop that smells of oak.'].map((t, i) => k.go(t, 7, 56, 86, 20, [], { fill: L, color: '#123D31', size: 3.4, weight: 500, name: `Story ${i + 1}` })))], { section: 'Story' }),
      page(uid(), 'Our people', P, [...bar('People'), k.t('Who you will meet', 5, 17, 60, 6, { wt: 700, c: G }), ...team.flatMap(([n, job, , d], i) => [k.go('', 5 + i * 30.5, 31, 29, 56, [pop(ids.team[i])], { fill: W, stroke: L, name: `About ${n}` }), k.m(d, 19.5 + i * 30.5, i ? 49.5 : 48, i ? 11 : 9.5), k.t(n, 5 + i * 30.5, 68, 29, 4, { wt: 600, c: G, a: 'center' }), k.t(job, 5 + i * 30.5, 75, 29, 2.7, { c: S, a: 'center' })])], { section: 'People' }),
      page(uid(), 'Our work', P, [...bar('Work'), k.t('What leaves the workshop', 5, 17, 60, 6, { wt: 700, c: G }), k.block('chart', 5, 30, 52, 58, { title: 'Pieces made last year', shape: 'bar', rows: rows(['Chairs', 420], ['Tables', 160], ['Shelves', 95], ['Repairs', 310]), color: G, size: 30 }), k.block('stat', 60, 30, 35, 27, { value: 310, title: 'old pieces that we made new again', color: G, size: 30 }), k.a('house', 69, 60, 17)], { section: 'Work' }),
      page(uid(), 'Contact', P, [...bar('Contact'), k.t('Come and sit down', 5, 21, 50, 8, { wt: 700, c: G, lh: 1.05 }), k.t('The Old Mill\n12 River Lane\nOpen from Tuesday to Saturday, 10 to 17', 5, 43, 50, 3.4, { c: S, lh: 1.6 }), k.go('How to get here', 5, 68, 19, 9, [pop(ids.visit)], { fill: G, size: 3 }), k.go('To the beginning', 26, 68, 19, 9, [first()], { fill: L, color: '#123D31', size: 3 }), k.a('city', 58, 34, 36)], { section: 'Contact' }),
      ...team.map(([n, job, words, d], i) => popup(ids.team[i], `About ${n}`, n, `${job}. ${words}`, { ink: G, soft: S, drawing: [d] })), popup(ids.visit, 'How to get here', 'How to get here', 'Take bus 4 to River Lane. The mill is the red building behind the bridge, and there is room for bicycles in front.', { ink: G, soft: S }),
    ]
  } },

  { id: 'phishing', name: 'Spot the fake email', group: 'Training materials', start: 'lesson', tools: TALL, play: { nav: 'buttons', pass: 75, menu: false }, about: 'An example to search, a choice with consequences, and a short check', words: 'security work staff safety onboarding phishing course', build: (k) => {
    const [mail, choice, good, bad, check, more, result] = Array.from({ length: 7 }, uid), R = '#B42318', N = '#1F2A44', P = '#F5F6FB', S = '#4A5470', next = (id: string, t = 'Go on') => k.go(t, 8, 88, 40, 7.5, [to(id)], { fill: N, size: 4 })
    const head = (t: string, s?: string) => [k.b(0, 0, 100, 1.2, R), k.t(t, 8, 6, 84, 6.6, { wt: 700, c: N, lh: 1.1 }), ...(s ? [k.t(s, 8, 15.5, 84, 3.6, { c: S, lh: 1.35 })] : [])]
    const ending = (id: string, name: string, ok: boolean, title: string, words: string) => page(id, name, ok ? '#E9F7EF' : '#FDECEA', [k.a(ok ? 'st-check' : 'st-bolt', 34, 10, ok ? 32 : 26), k.t(title, 8, 42, 84, 7.6, { wt: 700, c: ok ? '#0B5A3C' : R, lh: 1.1, a: 'center' }), k.t(words, 10, 60, 80, 4, { c: N, lh: 1.45, a: 'center' }), ok ? next(check) : k.go('Choose again', 8, 88, 40, 7.5, [to(choice)], { fill: R, size: 4 })])
    return [
      page(uid(), 'Welcome', N, [k.c(90, 8, 34, '#2C3A5E'), k.m('x-shield', 50, 27, 36, ['#FFD84D', '#FF8A3D', '#FFFFFF']), k.t('Can you spot a fake email?', 8, 52, 84, 9, { wt: 700, c: W, lh: 1.08 }), k.t('Five minutes that can save us a lot of trouble.', 8, 73, 84, 3.9, { c: '#CAD3EC', lh: 1.4 }), k.go('Begin', 8, 85, 40, 8.5, [to(mail)], { fill: '#FFD84D', color: N, size: 4.4 })]),
      page(mail, 'The email', P, [...head('Find what is wrong', 'Press the three marks to see what gives it away.'), k.b(8, 25, 84, 57, W, 2.4), k.t('From: IT Helpdesk <help@c0mpany-login.example>', 12, 28.5, 68, 3.2, { c: N, wt: 500, lh: 1.35 }), k.b(12, 37, 76, 0.2, '#D5DAE8'), k.t('Your password ends TODAY', 12, 39.5, 68, 4.4, { wt: 700, c: N }), k.t('Dear user,\n\nIf you do not act within one hour, your account is deleted.', 12, 48, 70, 3.6, { c: N, lh: 1.5 }), k.b(12, 70, 46, 7.5, '#2F6BFF', 1.4), k.t('Keep my password', 12, 72, 46, 3.5, { wt: 600, c: W, a: 'center' }),
        k.spot('The sender', 82, 28.5, tip('The address has a zero where an o should be. Our helpdesk never writes from there.')), k.spot('The hurry', 82, 48, tip('Somebody wants you to hurry, so that you do not think.')), k.spot('The button', 60, 71.2, tip('Point at a button before you press it. You see where it really leads.')), next(choice)]),
      page(choice, 'What do you do', P, [...head('You get this email at work. What do you do?'), ...[['Press the button, to be safe', bad], ['Reply and ask if it is real', bad], ['Report it, and delete it', good]].map(([t, id], i) => k.go(t, 8, 28 + i * 16, 84, 13, [to(id)], { fill: W, color: N, stroke: '#B8C1DC', size: 4.2 }))]),
      ending(good, 'A good choice', true, 'Exactly right', 'Reporting takes ten seconds. It warns everybody else who got the same email.'), ending(bad, 'Not the best choice', false, 'That is what they hope for', 'Now they know that you are there and that you read along. Never answer, and never press.'),
      page(check, 'Check yourself', P, [...head('Check yourself'), k.q('many', 8, 15, 84, { title: 'What gives a fake email away?', options: opts(['A strange address', 'A lot of hurry'], 'A strange address', 'A lot of hurry', 'A friendly tone'), points: 2 }), next(more)]),
      page(more, 'One more', P, [...head('One more'), k.q('truth', 8, 15, 84, { title: 'Our helpdesk may ask for your password.', options: opts('False', 'True', 'False'), points: 2, why: 'Nobody here will ever ask for it. If somebody does, it is not us.' }), next(result)]),
      page(result, 'Result', P, [k.block('finish', 8, 8, 84, 80, { title: 'All done?', button: 'Finish the training', thanks: 'Thank you for taking the time', passed: 'You passed. Stay awake out there.', failed: 'Have another look at the marks in the email.', color: N })]),
    ]
  } },

  { id: 'colour', name: 'Colour for beginners', group: 'Online learning', start: 'lesson', tools: TALL, about: 'A course in three parts, with cards to practise and a list of what is done', words: 'course art paint design lesson flashcards school', build: (k) => {
    const V = '#4A2FBD', P = '#FFFBF2', S = '#5B5470', R = '#E5383B', Y = '#FFC300', B = '#2667FF', head = (n: string, t: string) => [k.c(97, 2, 17, '#FFE9A8'), k.t(n, 8, 5, 70, 3.5, { wt: 600, c: V }), k.t(t, 8, 9, 78, 7, { wt: 700, c: INK, lh: 1.1 })]
    const mix = (x: number, a: string, b: string, out: string, name: string) => [k.c(x - 5.5, 53, 8, a), k.c(x + 5.5, 53, 8, b), later(k.go(name, x - 12, 64, 24, 7, [], { fill: out, color: name === 'Orange' ? INK : W, size: 3.8, name }))]
    const made = [mix(20, R, Y, '#FB8500', 'Orange'), mix(50, Y, B, '#2B7A3D', 'Green'), mix(80, B, R, '#7B2CBF', 'Purple')]
    return [
      page(uid(), 'Welcome', V, [k.c(88, 10, 36, '#5E43D6'), k.a('palette', 22, 10, 56), k.t('Colour for beginners', 8, 49, 84, 10, { wt: 700, c: W, lh: 1.05 }), k.t('Mix, compare and remember. Three short parts.', 8, 72, 84, 4, { c: '#DDD5FF', lh: 1.4 }), k.go('Open the course', 8, 84, 48, 8.5, [newAct()], { fill: '#FFC300', color: INK, size: 4.2 })], { section: 'Start' }),
      page(uid(), 'The plan', P, [...head('Your course', 'What you will do'), k.block('path', 8, 23, 84, 60, { title: 'Your progress', by: 'section', color: V }), k.go('To part one', 8, 88, 40, 7.5, [part('Mixing')], { fill: V, size: 4 })], { section: 'Start' }),
      page(uid(), 'Three become six', P, [...head('Part 1: Mixing', 'Three become six'), k.t('Painters start with red, yellow and blue. Mix two of them, and you get a new colour.', 8, 27, 84, 3.9, { c: S, lh: 1.45 }), ...made.flat(), k.go('Mix them', 8, 78, 40, 7.5, [newAct({ do: 'show', ids: made.map((m) => m[2].id!) })], { fill: INK, size: 4 }), k.go('Go on', 8, 88, 40, 7.5, [newAct()], { fill: V, size: 4 })], { section: 'Mixing' }),
      page(uid(), 'Words to know', P, [...head('Part 2: Words', 'Turn the cards'), k.block('flash', 8, 23, 84, 60, { title: '', color: V, cards: cards(['Warm colours', 'Red, orange and yellow. They seem to come closer.'], ['Cool colours', 'Blue, green and purple. They seem to step back.'], ['Opposite colours', 'Two that sit across from each other on the colour wheel, like red and green.'], ['Tint', 'A colour with white mixed in.'], ['Shade', 'A colour with black mixed in.']) }), k.go('Go on', 8, 88, 40, 7.5, [newAct()], { fill: V, size: 4 })], { section: 'Words' }),
      page(uid(), 'What makes what', P, [...head('Part 3: Practice', 'What makes what?'), k.q('match', 8, 22, 84, { title: 'Which two make this colour?', color: V, pairs: pairs(['Green', 'Yellow and blue'], ['Orange', 'Red and yellow'], ['Purple', 'Blue and red']) })], { section: 'Practice' }),
      page(uid(), 'Last question', P, [...head('Part 3: Practice', 'Last question'), k.q('one', 8, 22, 84, { title: 'You add white to red. What is that called?', color: V, options: opts('A tint', 'A shade', 'A tint', 'An opposite'), why: 'White makes a tint, and black makes a shade.' })], { section: 'Practice' }),
      page(uid(), 'Well done', P, [k.block('finish', 8, 9, 84, 78, { title: 'That was the course', button: 'See how I did', thanks: 'Now go and mix something', color: V })], { section: 'Practice' }),
    ]
  } },

  { id: 'festival', name: 'Festival guide', group: 'Event presentations', start: 'show', tools: WIDE, play: { menu: false }, about: 'A programme for two days and a map to press', words: 'music event programme map conference schedule summer', build: (k) => {
    const [plan, map, ...spots] = Array.from({ length: 6 }, uid), N = '#2B0B3F', F = '#FF5C8A', Y = '#FFD23F', C = '#FFF3E4', S = '#67456F'
    const bar = () => [k.go('Programme', 62, 5, 16, 7.5, [to(plan)], { fill: N, size: 2.8 }), k.go('Map', 79, 5, 16, 7.5, [to(map)], { fill: N, size: 2.8 })]
    const day = (name: string, list: string[][]) => k.go(list.map(([t, w]) => `${t}   ${w}`).join('\n'), 5, 38, 90, 48, [], { fill: W, color: N, size: 4, weight: 500, align: 'left', name })
    const sat = day('Saturday programme', [['14:00', 'Gates open, with the brass band'], ['16:00', 'The Paper Kites workshop, for children'], ['18:30', 'Mira Vale, main stage'], ['21:00', 'Dancing by the lake']]), sun = later(day('Sunday programme', [['10:00', 'Breakfast on the grass'], ['12:00', 'Open stage: bring your own song'], ['15:00', 'The Long Table, a lunch for everyone'], ['17:30', 'Last concert, in the old barn']]))
    const places = [['Main stage', 'The large concerts are here. There is a quiet place for families on the left side.', 10, 62], ['Food', 'Twelve kitchens, half of them without meat. Bring your own cup.', 49, 66], ['Camping', 'Open from Friday at noon. Dogs are welcome on a lead.', 74, 36], ['First aid', 'Somebody is here day and night. Call, or just walk in.', 66, 72]] as const
    return [
      page(uid(), 'Welcome', F, [k.a('confetti', 48, -4, 58, [Y, W, N, '#FF9EBB']), k.a('balloons', 66, 20, 22), come(k.t('Lakeside weekend', 6, 22, 58, 13, { wt: 700, c: N, lh: 0.98 }), 'pop'), k.t('Two days of music, food and wet feet', 6, 60, 50, 4, { wt: 500, c: N }), k.go('See the programme', 6, 74, 23, 10, [to(plan)], { fill: N, size: 3.2 }), k.go('Find your way', 31, 74, 19, 10, [to(map)], { fill: Y, color: N, size: 3.2 })]),
      page(plan, 'Programme', C, [k.t('Programme', 5, 5, 50, 6.4, { wt: 700, c: N }), ...bar(), k.go('Saturday', 5, 22, 18, 10, [newAct({ do: 'show', ids: [sat.id!] }), newAct({ do: 'hide', ids: [sun.id!] })], { fill: F, color: N, size: 3.4 }), k.go('Sunday', 24.5, 22, 18, 10, [newAct({ do: 'show', ids: [sun.id!] }), newAct({ do: 'hide', ids: [sat.id!] })], { fill: Y, color: N, size: 3.4 }), sat, sun]),
      page(map, 'Map', C, [k.t('Where is what?', 5, 5, 50, 6.4, { wt: 700, c: N }), ...bar(), k.b(5, 20, 90, 73, '#BFE3B4', 3), { ...k.a('o-0', 27, 25, 22, ['#8FD0F5']), name: 'The lake' }, k.b(12, 84, 76, 1.6, '#F2DDB5', 1), k.b(56, 30, 1, 55, '#F2DDB5', 0.5), k.t('Lake', 33, 43, 10, 3, { wt: 600, c: '#0B4A6E', a: 'center' }), ...places.map(([n, , x, y], i) => k.go(n, x, y, 15, 8, [pop(spots[i])], { fill: N, size: 2.8 }))]),
      ...places.map(([n, t], i) => popup(spots[i], n, n, t, { ink: N, soft: S })),
    ]
  } },

  { id: 'plants', name: 'Plant shop catalogue', group: 'Product catalogs', start: 'show', tools: TALL, play: { menu: false, nav: 'buttons', progress: 'none' }, about: 'An overview that opens each product, with care tips in a popup', words: 'shop products prices plants garden store catalog catalogue', build: (k) => {
    const shelf = uid(), G = '#17503B', P = '#F4F1E8', S = '#4C5A50', T = '#A34716'
    const list = [['Window fern', '18', 'Likes a bright room without direct sun.', 'plant', '#DCEBDD', 'Water it twice a week. Brown tips mean that the air is too dry.'], ['Orange tree', '42', 'Smells of holidays when it flowers.', 'citrus', '#FFF0C2', 'Put it outside in summer. Bring it in before the first frost.'], ['Olive branch', '12', 'Cut this morning, lasts two weeks.', 'branch', '#E4E8D3', 'Give it fresh water every three days, and cut the stem again.'], ['Table flower', '9', 'Small, cheerful and hard to kill.', 'bloom', '#FFDCD2', 'Let the soil dry before you water it again.']].map((p) => ({ name: p[0], price: p[1], line: p[2], art: p[3], tint: p[4], care: p[5], id: uid(), pop: uid() }))
    return [
      page(uid(), 'Cover', G, [k.c(50, 36, 40, '#20694E'), k.a('plant', 29, 9, 42), k.t('Green things for small homes', 8, 59, 84, 9.4, { wt: 700, c: W, lh: 1.06 }), k.go('See the plants', 8, 84, 46, 8.5, [to(shelf)], { fill: '#FFD84D', color: '#17302A', size: 4.2 })]),
      page(shelf, 'All plants', P, [k.t('All plants', 8, 5, 84, 7.4, { wt: 700, c: G }), ...list.flatMap((p, i) => { const x = 8 + (i % 2) * 43, y = 17 + Math.floor(i / 2) * 39; return [k.go('', x, y, 41, 37, [to(p.id)], { fill: W, stroke: '#D9D5C6', name: p.name }), k.b(x + 1.6, y + 1.3, 37.8, 22, p.tint, 1.6), k.m(p.art, x + 20.5, y + 12.3, p.art === 'branch' ? 10.5 : p.art === 'plant' ? 17 : 22), k.t(p.name, x + 3, y + 25.2, 36, 3.9, { wt: 600, c: G }), k.t(`$${p.price}`, x + 3, y + 30.2, 30, 3.7, { wt: 600, c: T })] })]),
      ...list.map((p) => page(p.id, p.name, P, [k.b(0, 0, 100, 52, p.tint), k.m(p.art, 50, 27, p.art === 'branch' ? 20 : p.art === 'plant' ? 38 : 46), k.go('All plants', 6, 4, 27, 6, [to(shelf)], { fill: W, color: G, size: 3.5 }), k.t(p.name, 8, 57, 84, 8, { wt: 700, c: G }), k.t(p.line, 8, 67.5, 84, 4.2, { c: S, lh: 1.4 }), k.t(`$${p.price}`, 8, 76.5, 40, 6.6, { wt: 700, c: T }), k.go('How to look after it', 8, 87, 56, 8, [pop(p.pop)], { fill: G, size: 4 })], { hidden: true })),
      ...list.map((p) => popup(p.pop, `Care: ${p.name}`, p.name, p.care, { ink: G, soft: S, size: 42, h: 440 })),
    ]
  } },

  { id: 'folio', name: 'Portfolio', group: 'Interactive portfolios', start: 'show', tools: WIDE, play: { menu: false, progress: 'none' }, about: 'Work that opens large, with the story behind each piece', words: 'designer artist illustrator work cv showcase gallery', build: (k) => {
    const [work, about] = [uid(), uid()], K = '#111111', P = '#F6F4EF', S = '#55524B', list = [['Jazz in the cellar', 'Poster, two colours', 'record', '#FF6B4A', 'The record is the stage. We printed it on leftover paper from a bookshop.'], ['Night market', 'Identity for a food fair', 'noodles', '#FFD23F', 'Every stall got its own bowl. Together they made a pattern for the bags.'], ['Slow hills', 'Series of travel cards', 'hills', '#9AD1F5', 'Drawn on the train, one card for each hour of the trip.'], ['Shapes at play', 'Cover for a magazine', 'bauhaus', '#D9CCFF', 'Five shapes and five colours. The editors chose a new order for each issue.']].map(([n, kind, d, tint, story]) => ({ n, kind, d, tint, story, id: uid() }))
    return [
      page(uid(), 'Hello', K, [k.a('a-arcs', 52, 34, 48, ['#FF6B4A', '#FFD23F', '#9AD1F5', '#D9CCFF']), come(k.t('Hi, I am Remi.', 6, 20, 70, 13, { wt: 700, c: W, lh: 1 }), 'rise'), k.t('I draw posters, covers and the odd chair.', 6, 42, 42, 4.2, { c: '#CFCBC1', lh: 1.35 }), k.go('See my work', 6, 74, 18, 10, [to(work)], { fill: '#FFD23F', color: K, size: 3.2 }), k.go('About me', 26, 74, 15, 10, [to(about)], { fill: K, color: W, stroke: '#77736A', size: 3.2 })]),
      page(work, 'Work', P, [k.t('Work', 5, 6, 40, 7, { wt: 700, c: K }), k.go('About me', 80, 6, 15, 7.5, [to(about)], { fill: K, size: 2.7 }), ...list.flatMap((p, i) => { const x = 5 + i * 23; return [k.go('', x, 22, 21, 44, [pop(p.id)], { fill: p.tint, name: p.n }), k.m(p.d, x + 10.5, 44, 13), k.t(p.n, x, 69, 21, 3.1, { wt: 600, c: K }), k.t(p.kind, x, 75, 21, 2.5, { c: S })] }), k.t('Press a piece to read how it was made.', 5, 88, 60, 2.7, { c: S })]),
      page(about, 'About me', P, [k.t('About me', 5, 6, 50, 7, { wt: 700, c: K }), k.go('Work', 80, 6, 15, 7.5, [to(work)], { fill: K, size: 2.7 }), k.c(22, 55, 26, '#D9CCFF'), k.a('c-6', 14, 34, 16), k.block('fold', 42, 24, 53, 62, { title: '', size: 30, color: K, items: folds(['Where I learned it', 'At a print shop, and then at an art school that I did not finish.'], ['What I like to make', 'Things on paper, with few colours, that somebody hangs on a wall.'], ['How we could work together', 'Tell me who it is for and when you need it. I answer within two days.']) })]),
      ...list.map((p) => popup(p.id, p.n, p.n, p.story, { ground: p.tint, ink: K, soft: '#2B2925', w: 1100, h: 620, drawing: [p.d] })),
    ]
  } },

  { id: 'survey', name: 'Customer survey', group: 'Surveys', start: 'form', tools: TALL, about: 'Four steps, with a question that only some people see', words: 'feedback opinion form questionnaire customer satisfaction', build: (k) => {
    const T = '#0F766E', P = '#F0FAF8', N = '#10302D', score = uid(), options = ['Very happy', 'Happy', 'Not so happy', 'Unhappy'].map((t) => option(t))
    const step = (n: number, t: string, o: SerializedObject[]) => page(uid(), `Step ${n}`, P, [k.b(0, 0, 100, 1.2, '#CFEAE6'), k.b(0, 0, n * 25, 1.2, T), k.t(`Step ${n} of 4`, 8, 5, 84, 3.5, { wt: 600, c: T }), k.t(t, 8, 8.5, 84, 6.4, { wt: 700, c: N, lh: 1.12 }), ...o], { transition: 'slide' })
    return [
      page(uid(), 'Welcome', T, [k.c(8, 96, 30, '#0B5D57'), k.a('st-chat', 30, 11, 40), k.t('How did we do?', 8, 48, 84, 10.4, { wt: 700, c: W, lh: 1.05 }), k.t('Four short steps. You do not have to tell us who you are.', 8, 64, 84, 4.1, { c: '#D3F3EF', lh: 1.45 }), k.go('Start', 8, 82, 40, 9, [newAct()], { fill: W, color: '#0B5D57', size: 4.4 })]),
      step(1, 'All in all', [k.q('one', 8, 18, 84, { title: 'How happy are you with us?', graded: false, tell: false, options, color: T }, { id: score })]),
      step(2, 'What you used', [k.q('many', 8, 18, 84, { title: 'What did you come for?', graded: false, tell: false, hint: 'Choose all that fit', options: opts(null, 'The shop', 'The website', 'A repair', 'Advice'), color: T })]),
      step(3, 'Tell us more', [k.q('long', 8, 18, 84, { title: 'What should we do better?', required: false, hint: 'You can leave this empty', color: T }), k.q('short', 8, 55, 84, { title: 'We are sorry. What went wrong?', required: false, color: T, when: { id: score, is: options[3].id } })]),
      step(4, 'Almost there', [k.q('list', 8, 18, 84, { title: 'How often do you visit us?', options: opts(null, 'This was the first time', 'A few times a year', 'Every month', 'Every week'), color: T }), k.block('finish', 8, 47, 84, 46, { title: 'Ready to send?', button: 'Send my answers', thanks: 'Thank you. We read every answer.', review: false, again: false, color: T })]),
    ]
  } },

  { id: 'maths', name: 'Maths check', group: 'Assessments', start: 'quiz', tools: TALL, play: { pass: 70, minutes: 10, mix: true, gate: true }, about: 'Ten minutes, mixed questions, and the result only at the end', words: 'test exam school skills numbers grade time limit', build: (k) => {
    const N = '#12324F', P = '#F3F7FB', O = '#C2410C', S = '#46617A', blind = { tell: false, color: N }
    const ask = (name: string, q: SerializedObject) => page(uid(), name, P, [k.a('a-contour', 74, -6, 38, ['#D6E3F0']), k.t(name, 8, 7, 70, 3.8, { wt: 600, c: O }), q], { transition: 'slide' })
    return [
      page(uid(), 'Before you start', N, [k.a('x-iso-chart', 28, 9, 44), k.t('Maths check', 8, 50, 84, 10.4, { wt: 700, c: W }), k.t('You have ten minutes for five questions.\nYou need 70% to pass.\nYou see the result at the end.', 8, 63, 84, 4, { c: '#CFE0F0', lh: 1.55 }), k.go('Start the clock', 8, 84, 46, 8.5, [newAct()], { fill: '#FFD84D', color: N, size: 4.2 })]),
      ask('Percentages', k.q('number', 8, 14, 84, { title: 'A coat costs 80 dollars. You get 25% off. What do you pay?', graded: true, answers: ['60'], min: undefined, why: 'A quarter of 80 is 20, and 80 less 20 is 60.', ...blind })),
      ask('Fractions', k.q('one', 8, 14, 84, { title: 'Which one is the largest?', options: opts('3/4', '2/3', '3/4', '5/8', '1/2'), why: 'As decimals they are 0.67, 0.75, 0.63 and 0.5.', ...blind })),
      ask('Order', k.q('order', 8, 14, 84, { title: 'Put these in order, from small to large', options: opts(null, '-3', '0.25', '1/2', '2'), ...blind })),
      ask('Time', k.q('number', 8, 14, 84, { title: 'A train leaves at 9:45 and arrives at 11:10. How many minutes is that?', graded: true, answers: ['85'], min: undefined, why: 'From 9:45 to 10:45 is 60 minutes, and 25 more make 85.', ...blind })),
      ask('Shapes', k.q('many', 8, 14, 84, { title: 'Which of these always have four equal sides?', options: opts(['A square', 'A rhombus'], 'A square', 'A rectangle', 'A rhombus', 'A trapezium'), ...blind })),
      page(uid(), 'Result', P, [k.block('finish', 8, 9, 84, 78, { title: 'Hand it in?', button: 'Hand it in', thanks: 'Your answers are in', passed: 'You passed. Well done.', failed: 'Not this time. Look at the explanations below.', again: false, color: N }), k.t('You can go back and change an answer until then.', 8, 90, 84, 3.5, { c: S })], { transition: 'slide' }),
    ]
  } },

  { id: 'match', name: 'Find your coffee', group: 'Marketing experiences', start: 'phone', tools: PHONE, play: { nav: 'buttons', progress: 'none' }, about: 'Two questions for a phone that end with the product that fits', words: 'campaign personality quiz brand cafe promotion story recommendation', build: (k) => {
    const [when, calm, busy, a, b, c] = Array.from({ length: 6 }, uid), D = '#3B1D0F', M = '#F7E4CF', Y = '#FFC94D'
    const ask = (id: string, name: string, n: number, q: string, l: [string, string, string], r: [string, string, string]) => page(id, name, M, [k.t(`${n} of 2`, 8, 7, 50, 4.2, { wt: 600, c: '#9A3E0B' }), k.t(q, 8, 11, 84, 9, { wt: 700, c: D, lh: 1.08 }), ...[l, r].flatMap(([t, go, d], i) => [come(k.go('', 8, 31 + i * 32, 84, 29, [to(go)], { fill: i ? Y : '#FFFFFF', name: t }), 'rise', i * 0.12), k.m(d, 29, 45.5 + i * 32, d === 'cake' || d === 'st-cloud' ? 26 : 32), k.t(t, 50, 43.7 + i * 32, 38, 5.8, { wt: 600, c: D, lh: 1.15 })])], { hidden: n > 1 })
    const end = (id: string, name: string, line: string, ground: string, ink: string, drawing: string, colors?: string[]) => page(id, name, ground, [k.a('confetti', 5, 2, 90, [Y, W, '#FF8A3D', '#FFB9C6']), come(k.a(drawing, 22, 14, 56, colors), 'pop', 0.1), k.t('Your coffee is', 8, 49, 84, 5, { wt: 500, c: ink, a: 'center' }), k.t(name, 8, 53, 84, 11.5, { wt: 700, c: ink, a: 'center', lh: 1 }), k.t(line, 10, 69, 80, 4.6, { c: ink, a: 'center', lh: 1.45 }), k.go('Try again', 27, 86, 46, 6.5, [newAct({ do: 'restart' })], { fill: ink, color: ground, size: 4.4 })], { hidden: true })
    return [
      page(uid(), 'Welcome', D, [k.c(50, 36, 46, '#57301C'), { ...k.a('coffee', 18, 21, 64), loop: { effect: 'float', period: 4, delay: 0 } }, k.t('Which coffee are you?', 8, 60, 84, 12.4, { wt: 700, c: W, lh: 1 }), k.go('Find out', 8, 84, 84, 8, [to(when)], { fill: Y, color: D, size: 5.2 })]),
      ask(when, 'Your morning', 1, 'How does your morning begin?', ['Slowly', calm, 'st-cloud'], ['Running', busy, 'runner']), ask(calm, 'A quiet moment', 2, 'And what is on the table?', ['A book', a, 'books'], ['Cake', b, 'cake']), ask(busy, 'On the way', 2, 'What do you never forget?', ['My laptop', c, 'laptop'], ['A snack', b, 'citrus']),
      end(a, 'Filter', 'Patient and clear. You are at your best when nobody is in a hurry.', '#DCEBDD', '#17402F', 'coffee'), end(b, 'Cappuccino', 'Warm, generous and a little sweet. People like to sit next to you.', '#FFDCD2', '#5B1F12', 'coffee'), end(c, 'Espresso', 'Short, strong and already gone. You finish what others start.', '#FFD97A', '#3B1D0F', 'coffee'),
    ]
  } },
]

export const PLAY_TEMPLATES: PlayTemplate[] = LIST.map(({ start, tools, play, build, ...t }) => { const s = STARTS.find((x) => x.id === start)!, { size } = tools(); return { ...t, ...size, play: specOf({ ...s, play: { ...s.play, ...play } }), build: () => build(tools()) } })
/** Older favourites keep their names, so these have one that cannot be mistaken. */
export const favoriteId = (t: Pick<PlayTemplate, 'id'>): string => `play-${t.id}`
