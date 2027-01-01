import { describe, expect, it } from 'vitest'
import { History } from '@/editor/canvas/history'
import { nearest } from '@/editor/canvas/snapping'
import { buildDeck, clearBackdrop, DECK_THEMES, dominantColors, harmonies, paletteMap, parseOutline } from '@/features/ai/local'
import { poseAt } from '@/features/animation/engine'
import { contrast, normalizeHex, parseColor, readableOn, toHsl } from '@/utils/color'
import { formatBytes, formatTime, safeFileName } from '@/utils'

describe('undo history', () => {
  it('walks back and forward, and drops the future after a new edit', () => {
    const h = new History('a')
    h.push('b'); h.push('c')
    expect([h.undo(), h.undo(), h.undo()]).toEqual(['b', 'a', null])
    expect(h.redo()).toBe('b')
    h.push('d')
    expect([h.canRedo, h.current, h.undo()]).toEqual([false, 'd', 'b'])
  })
  it('keeps a limited number of steps', () => {
    const h = new History(0, 3)
    for (let i = 1; i <= 10; i++) h.push(i)
    expect([h.undo(), h.undo(), h.undo(), h.undo()]).toEqual([9, 8, 7, null])
  })
  it('takes remote changes without adding a step', () => {
    const h = new History('a')
    h.replace('remote')
    expect([h.current, h.canUndo]).toEqual(['remote', false])
  })
})

describe('snapping', () => {
  it('picks the smallest shift inside the tolerance', () => {
    expect(nearest([10, 60, 110], [0, 57, 118], 6)).toEqual({ shift: -3, at: 57 })
    expect(nearest([10], [30], 6)).toBeNull()
  })
})

describe('outline to slides', () => {
  const slides = parseOutline('# Plan\n- one\n* two\n1. three\n\nNext\n- four')
  it('reads titles and points', () => expect(slides).toEqual([{ title: 'Plan', points: ['one', 'two', 'three'] }, { title: 'Next', points: ['four'] }]))
  it('treats a leading point as a title rather than losing it', () => expect(parseOutline('- alone')).toEqual([{ title: 'alone', points: [] }]))
  it('makes one page for each slide in every theme', () => DECK_THEMES.forEach((t) => {
    const deck = buildDeck(slides, t)
    expect(deck).toHaveLength(2)
    expect(JSON.stringify(deck)).toContain('four')
    expect(contrast(t.bg, t.ink)).toBeGreaterThan(7)
  }))
})

describe('colour', () => {
  it('reads and rejects values', () => {
    expect(normalizeHex('abc')).toBe('#aabbcc')
    expect(normalizeHex('nope')).toBeNull()
    expect(parseColor('rgba(255, 0, 0, 0.5)')).toEqual({ r: 255, g: 0, b: 0, a: 0.5 })
  })
  it('chooses readable text', () => {
    for (const c of ['#ffffff', '#000000', '#0b7a5b', '#ffd84d', '#888888']) expect(contrast(readableOn(c), c)).toBeGreaterThan(4)
  })
  it('keeps light colours light when a palette is applied', () => {
    const palette = harmonies('#3355cc')[2].colors
    const m = paletteMap(['#101010', '#777777', '#dddddd', '#ffffff'], palette)
    const l = [...m.values()].map((c) => toHsl(c)[2])
    expect(l).toEqual([...l].sort((a, b) => a - b))
    expect(m.get('#ffffff')).toBe('#ffffff')
  })
  it('finds the main colours of an image', () => {
    const px = new Uint8ClampedArray(4 * 4000)
    for (let i = 0; i < 4000; i++) px.set(i < 3000 ? [200, 20, 20, 255] : [20, 20, 200, 255], i * 4)
    expect(dominantColors(px)).toEqual(['#c81414', '#1414c8'])
  })
})

describe('plain background removal', () => {
  it('clears the backdrop but keeps the same colour inside the subject', () => {
    const n = 20, data = new Uint8ClampedArray(n * n * 4).fill(255)
    const paint = (x0: number, x1: number, c: number[]) => { for (let y = x0; y < x1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * n + x) * 4) }
    paint(4, 16, [200, 0, 0])
    paint(8, 12, [255, 255, 255])
    clearBackdrop({ data, width: n, height: n } as ImageData, 10)
    const alpha = (x: number, y: number) => data[(y * n + x) * 4 + 3]
    expect([alpha(0, 0), alpha(19, 10), alpha(10, 10), alpha(6, 10)]).toEqual([0, 0, 255, 255])
  })
})

describe('entrance effects', () => {
  it('start hidden and end exactly at rest', () => {
    for (const e of ['fade', 'rise', 'drop', 'slide', 'pop', 'spin'] as const) {
      expect(poseAt(e, 0.5, 1, 0.2).opacity).toBe(0)
      expect(poseAt(e, 0.5, 1, 1.5)).toEqual({ dx: 0, dy: 0, scale: 1, angle: 0, opacity: 1 })
    }
  })
})

describe('labels', () => {
  it('formats sizes, times and file names', () => {
    expect(formatBytes(1536)).toMatch(/^(1\.5|2) KB$/)
    expect(formatTime(75)).toMatch(/^1:15/)
    expect(safeFileName('a/b:c*?"<>|')).not.toMatch(/[\\/:*?"<>|]/)
    expect(safeFileName('///')).not.toBe('')
  })
})
