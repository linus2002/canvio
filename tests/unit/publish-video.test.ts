import { describe, expect, it } from 'vitest'
import { partsOf, rateFor, sizeOf, videoStamp, withoutWords } from '@/features/video/publishVideo'
import type { VideoDoc } from '@/types'

const card = (id: string, page?: string) => ({ id, kind: 'color', color: '#123456', name: `Slide ${id}`, in: 0, out: 5, sourceDuration: 5, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...(page ? { slide: { page } } : {}) })
const word = (text: string) => ({ id: 'w', role: 'subtitle', kind: 'text', text, start: 1, end: 2 })
const doc = (clips: object[], overlays: object[] = []) => ({ background: '#000', clips, overlays, audio: [] }) as unknown as VideoDoc
const work = (d: VideoDoc, title = 'A') => ({ id: 'x', title, doc: d, width: 1920, height: 1080 })

describe('a video for a page of its own', () => {
  it('stays under the limit, and says so when it cannot', () => {
    for (const [w, h] of [[1920, 1080], [1280, 720], [854, 480]]) for (const minutes of [0.1, 5, 10, 30, 60, 120]) {
      const rate = rateFor(w, h, minutes * 60)
      if (rate) expect(((rate + 160_000) * minutes * 60) / 8).toBeLessThanOrEqual(340 * 1024 * 1024 + 1)
    }
    expect(rateFor(1920, 1080, 60)).toBe(5_500_000); expect(rateFor(1920, 1080, 30 * 60)).toBeGreaterThan(1_000_000)
    expect(rateFor(1920, 1080, 90 * 60)).toBeNull(); expect(rateFor(1280, 720, 60 * 60)).toBeGreaterThan(350_000); expect(rateFor(1280, 720, 10 * 3600)).toBeNull()
  })
  it('keeps the shape, in even numbers', () => { expect(sizeOf({ width: 1920, height: 1080 }, 720)).toEqual([1280, 720]); expect(sizeOf({ width: 1080, height: 1920 }, 480)).toEqual([480, 854]) })
  it('tells a change of the picture from a change of the words', () => {
    const a = videoStamp(work(doc([card('1')], [word('One')])), 720), half = (s: string) => [s.slice(0, 8), s.slice(8)]
    expect(a).toMatch(/^[0-9a-f]{16}$/); const [pic, text] = half(a)
    const words = half(videoStamp(work(doc([card('1')], [word('Two')])), 720)); expect(words[0]).toBe(pic); expect(words[1]).not.toBe(text)
    const title = half(videoStamp(work(doc([card('1')], [word('One')]), 'B'), 720)); expect(title[0]).toBe(pic); expect(title[1]).not.toBe(text)
    expect(half(videoStamp(work(doc([card('2')], [word('One')])), 720))[0]).not.toBe(pic); expect(half(videoStamp(work(doc([card('1')], [word('One')])), 1080))[0]).not.toBe(pic)
  })
  it('takes subtitles out of the picture and slides become parts', () => {
    expect(withoutWords(doc([card('1')], [word('One'), { id: 't', kind: 'text', text: 'Title' }])).overlays.map((o) => o.id)).toEqual(['t'])
    expect(partsOf(doc([card('1', 'a'), card('2', 'b')]))).toEqual([{ at: 0, name: 'Slide 1' }, { at: 5, name: 'Slide 2' }]); expect(partsOf(doc([card('1', 'a')]))).toEqual([]); expect(partsOf(doc([card('1')]))).toEqual([])
  })
})
