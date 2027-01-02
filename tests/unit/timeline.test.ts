import { describe, expect, it } from 'vitest'
import { gridShift, clipGain, clipsAt, duration, lanes, moveClip, placeClips, sourceTime, splitAt, trimAudio, trimClip, trimOverlay } from '@/features/video/timeline'
import type { VideoAudio, VideoClip, VideoDoc, VideoOverlay } from '@/types'

const clip = (id: string, length: number, extra: Partial<VideoClip> = {}): VideoClip => ({ id, kind: 'video', name: id, in: 0, out: length, sourceDuration: 10, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...extra }) as VideoClip
const fade = { transition: { kind: 'fade' as const, duration: 1 } }
const doc = (clips: VideoClip[], extra: Partial<VideoDoc> = {}): VideoDoc => ({ background: '#000000', clips, overlays: [], audio: [], ...extra }) as VideoDoc
const sound = { id: 's', in: 1, out: 5, start: 2, sourceDuration: 8, volume: 1 } as VideoAudio
const label = { id: 'o', start: 1, end: 4 } as VideoOverlay

describe('video timeline', () => {
  it('overlaps clips that have a transition', () => {
    const p = placeClips([clip('a', 4), clip('b', 3, fade), clip('c', 2)])
    expect(p.map((x) => [x.start, x.end])).toEqual([[0, 4], [3, 6], [6, 8]])
    expect(clipsAt(p, 3.5).map((x) => x.clip.id)).toEqual(['a', 'b'])
  })
  it('limits a transition to half of the shorter clip', () => expect(placeClips([clip('a', 1), clip('b', 5, fade)])[1].overlap).toBe(0.5))
  it('lasts as long as its longest track', () => {
    expect(duration(doc([]))).toBe(0)
    expect(duration(doc([clip('a', 2)], { audio: [sound], overlays: [label] }))).toBe(6)
  })
  it('crossfades sound', () => {
    const p = placeClips([clip('a', 4), clip('b', 4, fade)])
    expect([clipGain(p, p[0], 1), clipGain(p, p[0], 3.5), clipGain(p, p[1], 3.5), clipGain(p, p[1], 5)]).toEqual([1, 0.5, 0.5, 1])
  })
  it('splits without changing what plays', () => {
    const before = doc([clip('a', 4, { in: 1, out: 5 }), clip('b', 3)])
    const after = splitAt(before, 1.5, null)!
    expect(after.clips.map((c) => [c.in, c.out])).toEqual([[1, 2.5], [2.5, 5], [0, 3]])
    for (const t of [0.5, 1.6, 3.9, 5]) {
      const at = (d: VideoDoc) => { const p = clipsAt(placeClips(d.clips), t)[0]; return sourceTime(p, t) }
      expect(at(after)).toBeCloseTo(at(before))
    }
    expect(duration(after)).toBe(duration(before))
    expect(splitAt(before, 0.05, null)).toBeNull()
  })
  it('splits audio and overlays when they are selected', () => {
    const d = doc([], { audio: [sound], overlays: [label] })
    expect(splitAt(d, 3, { type: 'audio', id: 's' })!.audio.map((a) => [a.start, a.in, a.out])).toEqual([[2, 1, 2], [3, 2, 5]])
    expect(splitAt(d, 2, { type: 'overlay', id: 'o' })!.overlays.map((o) => [o.start, o.end])).toEqual([[1, 2], [2, 4]])
  })
  it('never trims past the source or below the shortest length', () => {
    expect(trimClip(clip('a', 4), 'end', 100).out).toBe(10)
    expect(trimClip(clip('a', 4), 'start', 100).in).toBeCloseTo(3.8)
    expect(trimClip(clip('a', 4, { kind: 'image' }), 'end', 20).out).toBe(24)
    expect(trimAudio(sound, 'start', -5)).toMatchObject({ in: 0, start: 1 })
    expect(trimOverlay(label, 'end', -10).end).toBeCloseTo(1.2)
  })
  it('reorders', () => {
    const list = [clip('a', 1), clip('b', 1), clip('c', 1)]
    expect(moveClip(list, 'c', 0).map((c) => c.id)).toEqual(['c', 'a', 'b'])
    expect(moveClip(list, 'a', 9).map((c) => c.id)).toEqual(['b', 'c', 'a'])
  })
  it('stacks overlapping items in rows', () => expect(lanes([[0, 2], [1, 3], [2, 4]] as [number, number][], (x) => x)).toEqual([[[0, 2], [2, 4]], [[1, 3]]]))
})

describe('the marks of the ruler', () => {
  it('pulls the front of a thing to a mark that is close, and leaves it alone otherwise', () => {
    expect(gridShift([2.95, 4], 1, 0.1)).toEqual({ by: expect.closeTo(0.05, 6), at: 3 })
    expect(gridShift([2.8], 1, 0.1)).toBeNull()
    expect(gridShift([0.52], 0.5, 0.1)?.at).toBe(0.5)
    expect(gridShift([-0.05], 1, 0.1)?.at).toBe(0)
  })
})
