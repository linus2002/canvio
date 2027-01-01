import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import type { PageDoc, SerializedObject } from '@/types'
import { between, editText, keepers, readPages, seed, writePages } from '../../shared/pages.mjs'

const box = (id: string, extra = {}): SerializedObject => ({ id, type: 'Rect', left: 0, top: 0, fill: '#f00', ...extra })
const page = (id: string, objects: SerializedObject[] = [], extra: Partial<PageDoc> = {}): PageDoc => ({ id, name: id, background: { type: 'color', color: '#ffffff' }, objects, notes: '', transition: 'none', duration: 5, ...extra })
const start = (pages: PageDoc[]) => {
  const first = seed({ title: 'T', width: 100, height: 100, pages })
  return [1, 2].map(() => { const d = new Y.Doc(); Y.applyUpdate(d, Y.encodeStateAsUpdate(first)); return d })
}
const meet = (a: Y.Doc, b: Y.Doc) => { const x = Y.encodeStateAsUpdate(a), y = Y.encodeStateAsUpdate(b); Y.applyUpdate(a, y); Y.applyUpdate(b, x) }
const edit = (d: Y.Doc, fn: (p: PageDoc[]) => PageDoc[]) => { const was = readPages(d); writePages(d, was, fn(was)) }
const change = (id: string, patch: object) => (pages: PageDoc[]) => pages.map((p) => ({ ...p, objects: p.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }))
const ids = (d: Y.Doc) => readPages(d).map((p) => p.objects.map((o) => o.id).join(''))

describe('order keys', () => {
  it('always finds room between two keys', () => {
    let a: string | null = null, b: string | null = null
    for (let i = 0; i < 2000; i++) {
      const k: string = between(a, b)
      if (a) expect(k > a).toBe(true)
      if (b) expect(k < b).toBe(true)
      if (i % 3) a = k
      else b = k
    }
  })
  it('moves as few things as possible', () => {
    expect([...keepers(['b', 'c', 'a', 'd'])].sort()).toEqual([0, 1, 3])
    expect([...keepers([undefined, 'c', undefined, 'd'])].sort()).toEqual([1, 3])
  })
})

describe('two people on one design', () => {
  it('reads back exactly what was written', () => {
    const pages = [page('p', [box('a', { objects: [box('x')] }), { id: 't', type: 'Textbox', text: 'Hello', styles: [] }]), page('q', [], { notes: 'n', hidden: true })]
    expect(readPages(start(pages)[0])).toEqual(pages)
  })
  it('keeps changes to different properties of one element', () => {
    const [a, b] = start([page('p', [box('a')])])
    edit(a, change('a', { left: 50 })); edit(b, change('a', { fill: '#00f' })); meet(a, b)
    for (const d of [a, b]) expect(readPages(d)[0].objects[0]).toMatchObject({ left: 50, fill: '#00f' })
  })
  it('agrees on one value when both change the same property', () => {
    const [a, b] = start([page('p', [box('a')])])
    edit(a, change('a', { left: 50 })); edit(b, change('a', { left: 70 })); meet(a, b)
    expect(readPages(a)).toEqual(readPages(b))
  })
  it('keeps both new elements, and the words both typed', () => {
    const [a, b] = start([page('p', [{ id: 't', type: 'Textbox', text: 'Big sale' }])])
    edit(a, (p) => [{ ...p[0], objects: [...p[0].objects, box('a')] }]); edit(b, (p) => [{ ...p[0], objects: [...p[0].objects, box('b')] }])
    edit(a, change('t', { text: 'Very big sale' })); edit(b, change('t', { text: 'Big sale today' })); meet(a, b)
    expect(ids(a)).toEqual(ids(b))
    expect(ids(a)[0]).toHaveLength(3)
    expect(readPages(a)[0].objects[0].text).toBe('Very big sale today')
  })
  it('merges reordering with a deletion', () => {
    const [a, b] = start([page('p', ['a', 'b', 'c', 'd'].map((i) => box(i)))])
    edit(a, (p) => [{ ...p[0], objects: [p[0].objects[3], ...p[0].objects.slice(0, 3)] }]); edit(b, (p) => [{ ...p[0], objects: p[0].objects.filter((o) => o.id !== 'b') }]); meet(a, b)
    expect(ids(a)).toEqual(['dac']); expect(ids(b)).toEqual(['dac'])
  })
  it('merges page changes, and a deleted page stays deleted', () => {
    const [a, b] = start([page('p'), page('q'), page('r')])
    edit(a, (p) => [p[2], p[0], p[1]]); edit(b, (p) => [p[0], p[2], page('new')]); meet(a, b)
    expect(readPages(a).map((p) => p.id)).toEqual(readPages(b).map((p) => p.id))
    expect(readPages(a).map((p) => p.id)).not.toContain('q')
    expect(readPages(a)).toHaveLength(3)
    const [c, d] = start([page('p', [box('a')]), page('q')])
    edit(c, change('a', { left: 9 })); edit(d, (p) => p.slice(1)); meet(c, d)
    expect(readPages(c).map((p) => p.id)).toEqual(['q'])
  })
  it('hands back the same objects for whatever did not change', () => {
    const [a, b] = start([page('p', [box('a'), box('b')]), page('q')])
    const was = readPages(a)
    edit(b, change('b', { left: 3 })); meet(a, b)
    const now = readPages(a, was)
    expect(now[0].objects[0]).toBe(was[0].objects[0])
    expect(now[0].objects[1]).not.toBe(was[0].objects[1])
    expect(now[1]).toBe(was[1])
    expect(readPages(a, now)).toBe(now)
  })
  it('places typing correctly when the text has moved on', () => {
    const t = new Y.Doc().getText('t')
    t.insert(0, 'one two three')
    editText(t, 'two three', 'two big three')
    expect(t.toString()).toBe('one two big three')
    editText(t, 'one two big three', 'one three')
    expect(t.toString()).toBe('one three')
  })
  it('ends the same after many random edits on three computers', () => {
    const docs = [...start([page('p', ['a', 'b', 'c'].map((i) => box(i)))]), new Y.Doc()]
    Y.applyUpdate(docs[2], Y.encodeStateAsUpdate(docs[0]))
    let n = 0
    for (let i = 0; i < 300; i++) {
      const d = docs[Math.floor(Math.random() * 3)], r = Math.random()
      edit(d, (p) => p.map((x) => {
        const o = [...x.objects], k = Math.floor(Math.random() * o.length)
        if (r < 0.3) o.push(box(`n${n++}`))
        else if (r < 0.45 && o.length > 2) o.splice(k, 1)
        else if (r < 0.7) o.unshift(...o.splice(k, 1))
        else o[k] = { ...o[k], left: i }
        return { ...x, objects: o }
      }))
      if (Math.random() < 0.2) meet(docs[Math.floor(Math.random() * 3)], docs[Math.floor(Math.random() * 3)])
    }
    meet(docs[0], docs[1]); meet(docs[1], docs[2]); meet(docs[0], docs[2]); meet(docs[0], docs[1])
    expect(readPages(docs[1])).toEqual(readPages(docs[0])); expect(readPages(docs[2])).toEqual(readPages(docs[0]))
  })
})
