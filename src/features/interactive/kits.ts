import { box, circle, page, text } from '@/features/templates/dsl'
import type { BlockSpec, PageDoc, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { newQuestion, newWorded, option } from './ask'
import { newAct } from './deeds'
import { button } from './pieces'

/* Small working projects to start from. They show how the parts fit together, and every word can be changed. */

type Size = { width: number; height: number }
/** A block placed on a page. Its drawing is made when the page is first opened. */
export const blockAt = (spec: BlockSpec, left: number, top: number, more: Partial<SerializedObject> = {}): SerializedObject => ({ type: 'Block', id: uid(), name: spec.title, spec: spec as unknown as SerializedObject['spec'], left, top, ...more })
const CREAM = '#FBF7FF', DEEP = '#2A0A52', INK = '#1B1226', SOFT = '#5F5570'

export function quizPages(size: Size): PageDoc[] {
  const { width: w, height: h } = size, u = w / 100, left = w * 0.08, wide = w * 0.84
  const ask = (name: string, n: number, spec: BlockSpec) => page(name, CREAM, [
    circle(w, 0, 20 * u, '#EAD9FF'), text(`Question ${n}`, left, h * 0.07, wide, 3.4 * u, { wt: 600, c: '#7100D6' }), blockAt({ ...spec, w: wide }, left, h * 0.14),
  ], { transition: 'slide' })
  return [
    page('Welcome', DEEP, [
      circle(w * 0.98, h * 0.05, 30 * u, '#4B00A8'), circle(w * 0.02, h * 0.98, 24 * u, '#7100D6'),
      text('How well do you know our planet?', left, h * 0.25, wide, 9.4 * u, { wt: 700, c: '#FFFFFF', lh: 1.1 }), text('Three questions. It takes about a minute.', left, h * 0.57, wide, 3.8 * u, { c: '#E6D5FF' }),
      button('Start the quiz', left, h * 0.68, u, [newAct()], { width: 42, height: 11, size: 4, fill: '#FFFFFF', color: DEEP }),
    ]),
    ask('Question 1', 1, newQuestion('one', size, { title: 'Which is the largest ocean?', options: [option('Atlantic Ocean'), option('Pacific Ocean', true), option('Indian Ocean'), option('Arctic Ocean')], shuffle: true, why: 'The Pacific covers about a third of the Earth.' })),
    ask('Question 2', 2, newQuestion('truth', size, { title: 'Antarctica is a desert.', why: 'So little rain and snow falls there that it counts as one.' })),
    ask('Question 3', 3, newQuestion('order', size, { title: 'Put these in order, from small to large', options: ['Moon', 'Earth', 'Jupiter', 'Sun'].map((t) => option(t)) })),
    page('Result', CREAM, [circle(w, 0, 20 * u, '#EAD9FF'), blockAt({ ...newWorded('finish', size), title: 'All done?', button: 'See my result', w: wide, h: h * 0.72 } as BlockSpec, left, h * 0.12)], { transition: 'slide' }),
  ]
}

export function lessonPages(size: Size): PageDoc[] {
  const { width: w, height: h } = size, u = w / 100, left = w * 0.08, wide = w * 0.84
  const head = (t: string) => [box(0, 0, w, h * 0.012, '#7100D6'), text(t, left, h * 0.06, wide, 6.4 * u, { wt: 700, c: INK, lh: 1.12 })]
  return [
    page('What you will learn', CREAM, [...head('Say hello in Spanish'), text('Three short steps: read, practise, then check yourself.', left, h * 0.15, wide, 3.5 * u, { c: SOFT }), blockAt({ ...newWorded('path', size), w: wide, h: h * 0.5 } as BlockSpec, left, h * 0.25), button('Begin', left, h * 0.82, u, [newAct()], { width: 30, height: 10, size: 3.8 })], { section: 'Read' }),
    page('When to say what', CREAM, [...head('When to say what'), blockAt({ ...newWorded('fold', size), title: '', w: wide, h: h * 0.62, items: [['Hola', 'Hello, at any time of the day.'], ['Buenos días', 'Good morning, until about noon.'], ['Buenas tardes', 'Good afternoon, until it gets dark.'], ['Buenas noches', 'Good evening, and also good night.']].map(([title, t]) => ({ id: uid(), title, text: t })) } as BlockSpec, left, h * 0.2)], { section: 'Read', transition: 'slide' }),
    page('Practise', CREAM, [...head('Practise the words'), blockAt({ ...newWorded('flash', size), title: '', w: wide, h: h * 0.6, cards: [['Hello', 'Hola'], ['Good morning', 'Buenos días'], ['Good afternoon', 'Buenas tardes'], ['Good evening', 'Buenas noches']].map(([front, back]) => ({ id: uid(), front, back })) } as BlockSpec, left, h * 0.2)], { section: 'Practise', transition: 'slide' }),
    page('Check yourself', CREAM, [...head('Check yourself'), blockAt({ ...newQuestion('match', size, { title: 'What belongs together?', pairs: [['Hello', 'Hola'], ['Good morning', 'Buenos días'], ['Good evening', 'Buenas noches']].map(([a, b]) => ({ id: uid(), left: a, right: b })) }), w: wide }, left, h * 0.2)], { section: 'Check', transition: 'slide' }),
  ]
}

export function formPages(size: Size): PageDoc[] {
  const { width: w, height: h } = size, u = w / 100, left = w * 0.08, wide = w * 0.84, coming = uid(), yes = option('Yes, I will be there')
  const step = (name: string, n: number, title: string, objects: SerializedObject[]) => page(name, CREAM, [
    box(0, 0, w, h * 0.012, '#7100D6'), text(`Step ${n} of 3`, left, h * 0.05, wide, 3.2 * u, { wt: 600, c: '#7100D6' }), text(title, left, h * 0.085, wide, 6.4 * u, { wt: 700, c: INK, lh: 1.12 }), ...objects,
  ], { transition: 'slide' })
  const ask = (spec: BlockSpec, top: number, more: Partial<SerializedObject> = {}) => blockAt({ ...spec, w: wide }, left, h * top, more)
  return [
    page('Welcome', DEEP, [
      circle(w * 0.98, h * 0.05, 30 * u, '#4B00A8'), circle(w * 0.02, h * 0.98, 24 * u, '#7100D6'),
      text('Come to our open day', left, h * 0.27, wide, 9.4 * u, { wt: 700, c: '#FFFFFF', lh: 1.1 }), text('Tell us if you can make it. It takes two minutes.', left, h * 0.5, wide, 3.8 * u, { c: '#E6D5FF' }),
      button('Sign up', left, h * 0.62, u, [newAct()], { width: 42, height: 11, size: 4, fill: '#FFFFFF', color: DEEP }),
    ]),
    step('About you', 1, 'Who are you?', [ask(newQuestion('short', size), 0.2), ask(newQuestion('email', size, { hint: 'We only use it for this event' }), 0.44)]),
    // The second question is only asked after a yes to the first.
    step('The day', 2, 'Will you be there?', [ask(newQuestion('yesno', size, { title: 'Can you come?', options: [yes, option('No, not this time')] }), 0.2, { id: coming }), ask(newQuestion('number', size, { title: 'How many people are you bringing?', min: 0, when: { id: coming, is: yes.id } }), 0.545)]),
    step('Anything else', 3, 'Anything else?', [
      ask(newQuestion('long', size, { title: 'What should we know?', hint: 'You can leave this empty', required: false }), 0.17),
      blockAt({ ...newWorded('finish', size), title: 'Ready to send?', button: 'Send', thanks: 'Thank you. We have your answer.', review: false, again: false, w: wide, h: h * 0.425 } as BlockSpec, left, h * 0.535),
    ]),
  ]
}
