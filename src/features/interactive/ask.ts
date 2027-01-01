import { canGrade, gapText } from '@shared/player.mjs'
import type { AskOption, BlockSpec, Interaction, PageDoc, QuestionBlock, QuestionType, SerializedObject } from '@/types'
import { uid } from '@/utils'
import { wants } from './deeds'
import { blockOf } from './links'

/* Everything there is to know about the blocks made of words, apart from how they look and work. */

export const QUESTION_TYPES: { value: QuestionType; label: string; group: 'Choosing' | 'Writing' | 'Sorting' }[] = [
  { value: 'one', label: 'One answer', group: 'Choosing' }, { value: 'many', label: 'More than one answer', group: 'Choosing' }, { value: 'list', label: 'Dropdown list', group: 'Choosing' },
  { value: 'short', label: 'Short answer', group: 'Writing' }, { value: 'long', label: 'Long answer', group: 'Writing' }, { value: 'number', label: 'Number', group: 'Writing' }, { value: 'email', label: 'Email address', group: 'Writing' }, { value: 'date', label: 'Date', group: 'Writing' }, { value: 'file', label: 'Files', group: 'Writing' }, { value: 'blanks', label: 'Fill in the blanks', group: 'Writing' },
  { value: 'match', label: 'Matching', group: 'Sorting' }, { value: 'order', label: 'Put in order', group: 'Sorting' },
]
export const typeLabel = (t: QuestionType): string => QUESTION_TYPES.find((x) => x.value === t)?.label ?? t
/** Types that can have a right answer. */
export const gradable = (t: QuestionType): boolean => !['long', 'email', 'date', 'file'].includes(t)
export const choosing = (t: QuestionType): boolean => t === 'one' || t === 'many' || t === 'list'

export const option = (text: string, right = false): AskOption => ({ id: uid(), text, ...(right ? { right: true } : {}) })
const LOOK = { color: '#7100d6', fill: '#ffffff', ink: '#2a1140' }
const sizes = (page: { width: number; height: number }) => { const short = Math.min(page.width, page.height); return { size: Math.round(short * 0.038), radius: Math.round(short * 0.022), w: Math.round(Math.min(page.width * 0.84, short * 1.05)) } }

/** What a type needs to be there from the start. What was written for another type stays where it still fits. */
export function asType(b: QuestionBlock, type: QuestionType): QuestionBlock {
  const next: QuestionBlock = { ...b, type, graded: b.graded && gradable(type) }
  if (choosing(type) || type === 'order') {
    if (!next.options?.length) next.options = ['First choice', 'Second choice', 'Third choice'].map((t, i) => option(t, i === 0 && type !== 'order'))
    // One right answer is all that one choice can have.
    if (type === 'one' || type === 'list') { const i = Math.max(0, next.options.findIndex((o) => o.right)); next.options = next.options.map((o, j) => ({ ...o, right: j === i || undefined })) }
  }
  if (type === 'match' && !next.pairs?.length) next.pairs = [['France', 'Paris'], ['Japan', 'Tokyo'], ['Kenya', 'Nairobi']].map(([left, right]) => ({ id: uid(), left, right }))
  if (type === 'blanks' && !next.text) next.text = 'Water freezes at [0|zero] degrees and boils at [100] degrees.'
  if ((type === 'short' || type === 'number') && !next.answers) next.answers = []
  return next
}
const PRESETS: Record<string, { title: string; type: QuestionType; options?: AskOption[]; graded?: boolean; more?: Partial<QuestionBlock> }> = {}
const preset = (id: string, title: string, type: QuestionType, graded = false, options?: () => AskOption[], more?: Partial<QuestionBlock>) => { Object.defineProperty(PRESETS, id, { enumerable: true, get: () => ({ title, type, graded, options: options?.(), more }) }) }
preset('one', 'Which one is right?', 'one', true, () => [option('First choice', true), option('Second choice'), option('Third choice')])
preset('many', 'Which of these are right?', 'many', true, () => [option('First choice', true), option('Second choice', true), option('Third choice')], { hint: 'Choose all that fit' })
preset('truth', 'The sun is a star.', 'one', true, () => [option('True', true), option('False')])
preset('yesno', 'Would you do this again?', 'one', false, () => [option('Yes'), option('No')])
preset('picture', 'Which picture fits?', 'one', true, () => [option('First', true), option('Second')])
preset('list', 'Where did you hear about us?', 'list', false, () => ['A friend', 'The internet', 'Somewhere else'].map((t) => option(t)))
preset('short', 'What is your name?', 'short')
preset('long', 'What would you like to tell us?', 'long')
preset('number', 'How many people are coming?', 'number', false, undefined, { min: 1 })
preset('email', 'What is your email address?', 'email')
preset('date', 'Which day suits you?', 'date')
preset('file', 'Send us a file', 'file', false, undefined, { hint: 'Up to 5 files of 10 MB each' })
preset('blanks', 'Fill in the missing words', 'blanks', true)
preset('match', 'What belongs together?', 'match', true)
preset('order', 'Put these in order', 'order', true, () => ['First', 'Second', 'Third', 'Fourth'].map((t) => option(t)))
export type Preset = 'one' | 'many' | 'truth' | 'yesno' | 'picture' | 'list' | 'short' | 'long' | 'number' | 'email' | 'date' | 'file' | 'blanks' | 'match' | 'order'

export function newQuestion(id: Preset, page: { width: number; height: number }, more: Partial<QuestionBlock> = {}): QuestionBlock {
  const p = PRESETS[id]
  return asType({ kind: 'question', ...LOOK, ...sizes(page), h: 10, title: p.title, type: p.type, required: true, graded: !!p.graded, points: 1, tell: true, shuffle: false, ...(p.options ? { options: p.options } : {}), ...p.more, ...more }, p.type)
}
export type Worded = Exclude<BlockSpec['kind'], 'video' | 'audio' | 'question'>
export function newWorded(kind: Worded, page: { width: number; height: number }): BlockSpec {
  const look = { ...LOOK, ...sizes(page) }, e = look.size
  switch (kind) {
    case 'finish': return { kind, ...look, h: e * 15, title: 'Ready?', button: 'See my result', thanks: 'Thank you for taking part', review: true, again: true }
    case 'flash': return { kind, ...look, h: e * 18, title: 'Flashcards', shuffle: false, cards: [['Hello in Spanish', 'Hola'], ['Thank you in Spanish', 'Gracias'], ['Goodbye in Spanish', 'Adiós']].map(([front, back]) => ({ id: uid(), front, back })) }
    case 'fold': return { kind, ...look, h: e * 15, title: 'Good to know', single: true, items: ['What is this about?', 'How does it work?', 'Where can I learn more?'].map((title) => ({ id: uid(), title, text: 'Write the answer here. It opens when someone presses the line above.' })) }
    case 'stat': return { kind, ...look, w: Math.round(look.w * 0.46), h: e * 7, title: 'happy customers', value: 1250, from: 0, before: '', after: '', decimals: 0, seconds: 1.5 }
    case 'chart': return { kind, ...look, h: e * 17, title: 'Visitors each month', shape: 'column', unit: '', rows: [['Jan', 120], ['Feb', 180], ['Mar', 150], ['Apr', 240]].map(([label, value]) => ({ id: uid(), label: String(label), value: Number(value), ...(label === 'Apr' ? { note: 'The month the new building opened' } : {}) })) }
    case 'path': return { kind, ...look, h: e * 15, title: 'Your progress', by: 'section' }
  }
}

/** All questions of a project with the page they are on, in order. */
export const questionsIn = (pages: PageDoc[]): { id: string; page: PageDoc; b: QuestionBlock }[] => pages.flatMap((page) => page.objects.flatMap((o) => { const b = blockOf(o); return b?.kind === 'question' && o.id ? [{ id: o.id, page, b }] : [] }))

/** What a block still needs before it works, or null. */
export function lacks(b: BlockSpec, pages: PageDoc[]): string | null {
  if (b.kind === 'video') return b.assetId || b.link ? null : 'Choose a video'
  if (b.kind === 'audio') return b.assetId ? null : 'Choose a sound'
  if (b.kind === 'flash') return !b.cards.length ? 'Add a card' : b.cards.some((c) => (!c.front.trim() && !c.assetId) || !c.back.trim()) ? 'A card has an empty side' : null
  if (b.kind === 'fold') return b.items.length ? null : 'Add something to open'
  if (b.kind === 'chart') return b.rows.length ? null : 'Add a bar'
  if (b.kind !== 'question') return null
  if (!b.title.trim()) return 'Write the question'
  const o = b.options ?? []
  if (choosing(b.type) || b.type === 'order') {
    if (o.length < 2) return 'Give at least two choices'
    if (o.some((x) => !x.text.trim() && !x.assetId)) return 'A choice is empty'
  }
  if (b.type === 'match') { if ((b.pairs ?? []).length < 2) return 'Give at least two pairs'; if (b.pairs!.some((p) => !p.left.trim() || !p.right.trim())) return 'A pair is not complete' }
  if (b.type === 'blanks') { const { gaps } = gapText(b.text); if (!gaps.length) return 'Put a word in [square brackets]'; if (gaps.some((g) => !g.length)) return 'A gap has no word in it' }
  if (canGrade(b)) {
    if (choosing(b.type) && !o.some((x) => x.right)) return 'Mark the right answer'
    if ((b.type === 'short' || b.type === 'number') && !(b.answers ?? []).some((a) => a.trim())) return 'Write the right answer'
  }
  if (b.when) {
    const on = questionsIn(pages).find((q) => q.id === b.when!.id)
    if (!on) return 'The question it depends on is gone'
    if (b.when.is && choosing(on.b.type) && !on.b.options?.some((x) => x.id === b.when!.is)) return 'The answer it depends on is gone'
  }
  return null
}

/** Everything in a project that does not work yet, with the element to go to. */
export const openEnds = (pages: PageDoc[]): { page: PageDoc; n: number; o: SerializedObject; key: string; why: string }[] => pages.flatMap((page, n) => page.objects.flatMap((o) => {
  const b = blockOf(o), block = b ? lacks(b, pages) : null
  return [...(block ? [{ page, n, o, key: `${o.id}-block`, why: block }] : []), ...((o.act as Interaction[] | undefined) ?? []).flatMap((a) => { const why = wants(a, page, pages); return why ? [{ page, n, o, key: a.id, why }] : [] })]
}))
