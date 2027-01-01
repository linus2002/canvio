import { describe, expect, it } from 'vitest'
import { PLAY_DEFAULTS, cleanPlay } from '@shared/play.mjs'
import { canGrade, filled, gapText, grade, inWords, isAsked, oddity, rightWords, tally } from '@shared/player.mjs'
import { asType, lacks, newQuestion, newWorded, openEnds, option, questionsIn, type Preset } from '@/features/interactive/ask'
import { triggersFor } from '@/features/interactive/deeds'
import { lessonPages, quizPages } from '@/features/interactive/kits'
import { relinkObjects } from '@/features/interactive/links'
import type { BlockSpec, PageDoc, QuestionBlock, SerializedObject } from '@/types'

const size = { width: 1080, height: 1350 }, q = (id: Preset, more: Partial<QuestionBlock> = {}) => newQuestion(id, size, { graded: true, points: 2, ...more })
const page = (objects: SerializedObject[]): PageDoc => ({ id: 'p', name: 'p', background: { type: 'color', color: '#fff' }, objects, transition: 'none', duration: 4, notes: '' }) as PageDoc
const on = (id: string, block: BlockSpec): SerializedObject => ({ type: 'Group', id, block: block as never })

describe('marking', () => {
  it('one choice: only the right one', () => {
    const b = q('one'), [a, c] = b.options!
    expect(grade(b, a.id)).toEqual({ right: true, points: 2, of: 2 })
    for (const v of [c.id, 'x', undefined, null, [a.id], {}]) expect(grade(b, v).points).toBe(0)
  })
  it('several choices: all the right ones and no others', () => {
    const b = q('many'), [a, c, d] = b.options!
    expect(grade(b, [c.id, a.id]).right).toBe(true)
    for (const v of [[a.id], [a.id, c.id, d.id], [a.id, a.id], [], 'x']) expect(grade(b, v).right).toBe(false)
    expect(grade({ ...b, options: b.options!.map((o) => ({ ...o, right: undefined })) }, []).right).toBe(false)
  })
  it('short text: capitals, spaces and other ways to write it', () => {
    const b = q('short', { answers: ['New York', 'NYC'] })
    for (const v of ['new york', '  New   York ', 'nyc', 'ＮＹＣ']) expect(grade(b, v).right, v).toBe(true)
    for (const v of ['', ' ', 'York', undefined]) expect(grade(b, v).right).toBe(false)
    expect(grade(q('short', { answers: [''] }), '').right).toBe(false)
  })
  it('numbers: by value, with a comma or a point', () => {
    const b = q('number', { answers: ['0.5'], min: undefined })
    for (const v of ['0.5', '0,5', '.50', ' 5e-1 ']) expect(grade(b, v).right, v).toBe(true)
    for (const v of ['5', '', 'half']) expect(grade(b, v).right, v).toBe(false)
  })
  it('gaps and pairs count one by one', () => {
    const b = q('blanks', { text: 'A [red|scarlet] fox and a [blue] bird' })
    expect(gapText(b.text)).toEqual({ parts: ['A ', ' fox and a ', ' bird'], gaps: [['red', 'scarlet'], ['blue']] })
    expect(grade(b, ['Scarlet', 'green'])).toEqual({ right: false, points: 1, of: 2 })
    expect(grade(b, ['red', 'BLUE']).right).toBe(true)
    const m = q('match'), [x, y, z] = m.pairs!
    expect(grade(m, { [x.id]: x.id, [y.id]: z.id, [z.id]: y.id }).points).toBe(0.67)
    expect(grade(m, { [x.id]: x.id, [y.id]: y.id, [z.id]: z.id }).right).toBe(true)
  })
  it('two things that go with the same answer may be swapped', () => {
    const m = q('match', { pairs: [{ id: 'a', left: 'Cat', right: 'Mammal' }, { id: 'b', left: 'Dog', right: 'mammal ' }, { id: 'c', left: 'Eagle', right: 'Bird' }] })
    expect(grade(m, { a: 'b', b: 'b', c: 'c' }).right).toBe(true)
  })
  it('order: all of it', () => {
    const b = q('order'), ids = b.options!.map((o) => o.id)
    expect(grade(b, ids).right).toBe(true)
    expect(grade(b, [...ids].reverse()).points).toBe(0)
    expect(grade(b, ids.slice(0, 2)).right).toBe(false)
  })
  it('never marks what has no right answer', () => {
    for (const id of ['long', 'email', 'date'] as const) expect(canGrade(newQuestion(id, size, { graded: true }))).toBe(false)
    expect(grade(q('one', { graded: false }), 'x')).toEqual({ right: false, points: 0, of: 0 })
  })
})

describe('answers', () => {
  it('say what is wrong with them', () => {
    expect(oddity(q('email'), 'me@example')).toMatch(/email/)
    expect(oddity(q('email'), 'me@example.com')).toBeNull()
    expect(oddity(q('number', { min: 1, max: 9 }), '0')).toBe('Write 1 or more.')
    expect(oddity(q('number', { min: 1, max: 9 }), '12')).toBe('Write 9 or less.')
    expect(oddity(q('number'), 'two')).toBe('Write a number.')
    expect(oddity(q('number'), '')).toBeNull()
  })
  it('are complete only when every part is there', () => {
    const b = q('blanks', { text: '[a] [b]' }), m = q('match')
    expect([filled(b, ['a']), filled(b, ['a', 'x'])]).toEqual([false, true])
    expect([filled(m, { [m.pairs![0].id]: 'x' }), filled(m, Object.fromEntries(m.pairs!.map((p) => [p.id, 'x'])))]).toEqual([false, true])
  })
  it('read as words', () => {
    const b = q('many'), m = q('match')
    expect(inWords(b, [b.options![0].id, b.options![2].id])).toBe('First choice, Third choice')
    expect(rightWords(b)).toBe('First choice, Second choice')
    expect(rightWords(m)).toBe('France: Paris; Japan: Tokyo; Kenya: Nairobi')
    expect(inWords(q('one'), undefined)).toBe('')
  })
})

describe('questions that depend on others', () => {
  const a = q('yesno', { graded: false }), yes = a.options![0].id, b = q('short', { graded: true, answers: ['x'], when: { id: 'a', is: yes } }), c = q('short', { graded: true, answers: ['y'], when: { id: 'b' } }), blocks = new Map<string, BlockSpec>([['a', a], ['b', b], ['c', c]])
  it('are asked only after that answer, and not after one that was not asked itself', () => {
    expect(isAsked(b, blocks, new Map())).toBe(false)
    expect(isAsked(b, blocks, new Map([['a', yes]]))).toBe(true)
    expect(isAsked(c, blocks, new Map([['a', yes], ['b', 'x']]))).toBe(true)
    // The answer to b is still there, but b itself is not asked any more.
    expect(isAsked(c, blocks, new Map([['a', 'no'], ['b', 'x']]))).toBe(false)
  })
  it('count only when they were asked and met', () => {
    expect(tally(blocks, new Map([['a', 'no'], ['b', 'x']]))).toMatchObject({ points: 0, of: 0, share: null })
    expect(tally(blocks, new Map([['a', yes], ['b', 'x']]))).toMatchObject({ points: 2, of: 4, share: 0.5 })
    expect(tally(blocks, new Map([['a', yes], ['b', 'x']]), (id) => id !== 'c')).toMatchObject({ points: 2, of: 2, share: 1 })
  })
  it('a circle of conditions ends', () => {
    const round = new Map<string, BlockSpec>([['a', q('short', { when: { id: 'b' } })], ['b', q('short', { when: { id: 'a' } })]])
    expect(typeof isAsked(round.get('a')!, round, new Map([['a', 'x'], ['b', 'x']]))).toBe('boolean')
  })
  it('copies depend on the copy', () => {
    const [x, y] = relinkObjects([on('a', a), on('b', b)], new Map([['a', 'a2'], ['b', 'b2']]))
    expect((y.block as unknown as QuestionBlock).when).toEqual({ id: 'a2', is: yes })
    expect(x.block).toBe(a)
  })
})

describe('making questions', () => {
  it('another kind keeps what still fits', () => {
    const b = q('many'), one = asType(b, 'one')
    expect(one.options!.filter((o) => o.right)).toHaveLength(1)
    expect(asType(b, 'long').graded).toBe(false)
    expect(asType(asType(b, 'match'), 'many').options).toEqual(b.options)
    expect(asType(newQuestion('short', size), 'one').options).toHaveLength(3)
  })
  it('says what is missing', () => {
    const say = (b: BlockSpec) => lacks(b, [page([on('a', q('one'))])])
    for (const id of ['one', 'many', 'truth', 'yesno', 'picture', 'list', 'long', 'email', 'date', 'blanks', 'match', 'order'] as const) expect(say(newQuestion(id, size)), id).toBeNull()
    for (const k of ['finish', 'flash', 'fold', 'stat', 'chart', 'path'] as const) expect(say(newWorded(k, size)), k).toBeNull()
    expect(say(q('short'))).toBe('Write the right answer')
    expect(say(q('one', { options: [option('a'), option('b')] }))).toBeNull() // One answer always has a right one.
    expect(say({ ...q('many'), options: [option('a'), option('b')] })).toBe('Mark the right answer')
    expect(say(q('blanks', { text: 'No gaps' }))).toMatch(/brackets/)
    expect(say(q('one', { when: { id: 'gone' } }))).toMatch(/gone/)
    expect(say(q('one', { when: { id: 'a', is: 'gone' } }))).toMatch(/answer it depends on/)
  })
  it('offers right and wrong only when people hear it at once', () => {
    const list = (block: BlockSpec) => triggersFor({ block, animation: null, keys: [] } as never).map((t) => t.value)
    expect(list(q('one'))).toEqual(['enter', 'load', 'done', 'right', 'wrong'])
    expect(list(q('one', { tell: false }))).not.toContain('right')
    expect(list(newWorded('chart', size))).not.toContain('done')
  })
})

describe('starters and settings', () => {
  it('have nothing left to finish', () => {
    for (const pages of [quizPages(size), lessonPages(size)]) expect(openEnds(pages)).toEqual([])
    expect(questionsIn(quizPages(size))).toHaveLength(3)
  })
  it('keep numbers within reason', () => {
    expect(cleanPlay({ pass: 170, minutes: -4, mix: 1, gate: true, remember: false })).toEqual({ ...PLAY_DEFAULTS, pass: 100, minutes: 0, gate: true, remember: false })
    expect(cleanPlay({ pass: '60', minutes: NaN })).toMatchObject({ pass: 0, minutes: 0 })
  })
})
