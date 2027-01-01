import { describe, expect, it } from 'vitest'
import { dragBox } from '@/editor/images/CropDialog'
import { applyCase, applyList, nextListMark } from '@/editor/text/textTools'

describe('lists', () => {
  it('adds, switches and removes marks', () => {
    const bullets = applyList('milk\n\neggs', 'bullet')
    expect(bullets).toBe('•  milk\n\n•  eggs')
    const numbers = applyList(bullets, 'number')
    expect(numbers).toBe('1.  milk\n\n2.  eggs')
    expect(applyList(numbers, undefined)).toBe('milk\n\neggs')
  })
  it('continues numbering on a new line', () => expect(nextListMark('1.  milk\n', 9, 'number')).toBe('2.  '))
})

it('changes case', () => expect([applyCase('big sale', 'upper'), applyCase('BIG "SALE"', 'title')]).toEqual(['BIG SALE', 'Big "Sale"']))

describe('crop box', () => {
  const b = { x: 10, y: 10, width: 100, height: 100 }
  it('stays inside the photo', () => {
    expect(dragBox(b, 'move', 500, -500, 200, 200, null)).toEqual({ x: 100, y: 0, width: 100, height: 100 })
    expect(dragBox(b, 'se', 500, 500, 200, 150, null)).toEqual({ x: 10, y: 10, width: 190, height: 140 })
  })
  it('keeps its ratio and the opposite corner', () => {
    const r = dragBox(b, 'nw', 40, 0, 200, 200, 1)
    expect([r.width, r.height, r.x + r.width, r.y + r.height]).toEqual([60, 60, 110, 110])
  })
})
