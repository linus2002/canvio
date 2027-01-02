import { describe, expect, it } from 'vitest'
import { clipNow, moveFor, overlayNow, placeAt, putStop, rebase } from '@/features/video/moves'
import { playedFor, rampFor, sourceAfter, speedAt } from '@/features/video/ramp'
import { offsetBetween } from '@/features/video/lineUp'
import { LEVEL_RATE } from '@/features/video/loudness'
import { cutOut } from '@/features/video/ripple'
import { clipLength, overlaySource, placeClips, sounds, sourceTime, splitAt, trimClip, trimOverlay } from '@/features/video/timeline'
import type { VideoClip, VideoDoc, VideoOverlay, VideoStop } from '@/types'

const stop = (p: Partial<VideoStop>): VideoStop => ({ at: 0, x: 0.5, y: 0.5, size: 1, angle: 0, opacity: 1, ...p })
const clip = (p: Partial<VideoClip> = {}): VideoClip => ({ id: 'c', kind: 'video', assetId: 'f', name: 'c', in: 2, out: 8, sourceDuration: 10, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...p })
const text = (p: Partial<VideoOverlay> = {}): VideoOverlay => ({ id: 'o', kind: 'text', text: 'Hi', start: 1, end: 5, x: 0.5, y: 0.5, width: 0.5, opacity: 1, effect: 'none', fontSize: 60, ...p })
const doc = (p: Partial<VideoDoc> = {}): VideoDoc => ({ background: '#000', clips: [], overlays: [], audio: [], ...p })

describe('speed that changes', () => {
  const x = { ramp: [{ at: 2, v: 1 }, { at: 4, v: 4 }, { at: 6, v: 0.5 }] }
  it('without points it is the plain speed', () => { expect(playedFor({ speed: 2 }, 1, 5)).toBe(2); expect(sourceAfter({ speed: 2 }, 1, 2)).toBe(5) })
  it('agrees with adding up tiny steps', () => {
    let sum = 0
    for (let i = 0; i < 80000; i++) sum += 0.0001 / speedAt(x, 0.5 + (i + 0.5) * 0.0001)
    expect(playedFor(x, 0.5, 8.5)).toBeCloseTo(sum, 5)
  })
  it('there and back again is the same moment, in both directions', () => {
    for (const from of [0, 1, 3, 5, 9]) for (const to of [0, 2, 3.3, 4, 5.9, 12]) expect(sourceAfter(x, from, playedFor(x, from, to))).toBeCloseTo(to, 9)
  })
  const c = clip({ ramp: rampFor('hero', 2, 8) }), d = doc({ clips: [c] })
  it('a cut keeps every frame where it was', () => {
    const before = placeClips(d.clips)[0], cut = splitAt(d, 1.5, null)!, parts = placeClips(cut.clips)
    expect(parts[1].end).toBeCloseTo(before.end, 9)
    for (const t of [0.3, 1.4, 1.6, 2.5]) { const p = parts.find((q) => t >= q.start && t < q.end)!; expect(sourceTime(p, t)).toBeCloseTo(sourceTime(before, t), 9) }
  })
  it('trimming by a second takes a second off', () => {
    expect(clipLength(trimClip(c, 'end', -1))).toBeCloseTo(clipLength(c) - 1, 9)
    expect(clipLength(trimClip(c, 'start', 1))).toBeCloseTo(clipLength(c) - 1, 9)
    expect(trimClip(c, 'start', -99).in).toBe(0)
  })
  it('the sound follows the picture', () => {
    const [s] = sounds(d), p = placeClips(d.clips)[0]
    for (const t of [0, 0.7, 1.9]) expect(s.at!(t)).toBeCloseTo(sourceTime(p, t), 9)
  })
  it('a part taken out of the middle leaves the rest in place', () => {
    const before = placeClips(d.clips)[0], after = placeClips(cutOut(d, 1, 1.5).clips)
    expect(sourceTime(after[1], 1.2)).toBeCloseTo(sourceTime(before, 1.7), 6)
  })
})

describe('movement', () => {
  const o = text({ stops: [stop({ at: 1, x: 0.2 }), stop({ at: 3, x: 0.8, size: 2, opacity: 0.5, ease: 'even' })] })
  it('goes evenly, stays at both ends, and takes the letters along', () => {
    expect([0, 1, 2, 3, 4].map((t) => Math.round(placeAt(o, t).x * 100) / 100)).toEqual([0.2, 0.2, 0.5, 0.8, 0.8])
    expect(overlayNow(o, 2)).toMatchObject({ width: 0.75, fontSize: 90, opacity: 0.75 })
  })
  it('can start and stop gently, or jump', () => {
    const at = (ease: VideoStop['ease'], t: number) => placeAt({ ...o, stops: [o.stops![0], { ...o.stops![1], ease }] }, t).x
    expect(at(undefined, 1.2)).toBeLessThan(at('even', 1.2)); expect(at(undefined, 2)).toBeCloseTo(0.5)
    expect([at('jump', 2.9), at('jump', 3)]).toEqual([0.2, 0.8])
  })
  it('a change at a moment that has a place changes that one', () => {
    expect(putStop(o, 1.01, { y: 0.1 })).toHaveLength(2)
    const s = putStop(o, 2, { y: 0.1 })
    expect(s).toHaveLength(3); expect(s[1]).toMatchObject({ at: 2, x: 0.5, y: 0.1, size: 1.5 })
  })
  it('a clip moves from where it is', () => {
    const c = clip({ offsetX: 0.1, zoom: 2 }), m = { ...c, stops: moveFor(c, 'in', 2, 8) }
    expect(clipNow(m, 2)).toMatchObject({ offsetX: 0.1, zoom: 2 }); expect(clipNow(m, 8).zoom).toBeCloseTo(2.4)
  })
  it('stays put when text is cut or its start is trimmed', () => {
    const now = (x: VideoOverlay, t: number) => placeAt(x, t - x.start).x, cut = splitAt(doc({ overlays: [o] }), 3, { type: 'overlay', id: 'o' })!.overlays
    for (const t of [3, 3.5, 4.5]) { expect(now(cut[1], t)).toBeCloseTo(now(o, t)); expect(now(trimOverlay(o, 'start', 1), t)).toBeCloseTo(now(o, t)) }
  })
  it('stays with the film when that is cut', () => {
    const film = text({ kind: 'video', in: 1, speed: 2, stops: [stop({ at: 2, x: 0 }), stop({ at: 6, x: 1, ease: 'even' })] }), [, b] = splitAt(doc({ overlays: [film] }), 3, { type: 'overlay', id: 'o' })!.overlays
    expect(placeAt(b, overlaySource(b, 3.5)).x).toBeCloseTo(placeAt(film, overlaySource(film, 3.5)).x)
  })
  it('a still picture on the main track keeps its movement when it is cut', () => {
    const c = clip({ kind: 'image', in: 0, out: 4, stops: [stop({ at: 0, x: 0 }), stop({ at: 4, x: 1, ease: 'even' })] }), [, b] = splitAt(doc({ clips: [c] }), 3, null)!.clips
    expect(placeAt(b, 0.5).x).toBeCloseTo(placeAt(c, 3.5).x)
  })
  it('can count from somewhere else', () => expect(rebase(o.stops, 1, 0.5)!.map((s) => s.at)).toEqual([0, 1]))
})

describe('lining up two recordings by what is heard', () => {
  // The same noise, as two microphones would hear it: another loudness, and some noise of their own.
  let seed = 7
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const world = Float32Array.from({ length: 60 * LEVEL_RATE }, () => (random() < 0.06 ? 0.2 + random() * 0.6 : 0.02)), heard = (from: number, to: number, loud: number) => world.slice(from * LEVEL_RATE, to * LEVEL_RATE).map((v) => Math.min(1, v * loud + random() * 0.01))
  it('finds the shift either way', () => {
    expect(offsetBetween(heard(0, 40, 1), heard(7, 30, 0.4))).toBeCloseTo(7, 1)
    expect(offsetBetween(heard(12, 50, 0.5), heard(4, 30, 1))).toBeCloseTo(-8, 1)
  })
  it('does not guess', () => {
    expect(offsetBetween(heard(0, 20, 1), heard(30, 55, 1))).toBeNull()
    expect(offsetBetween(new Float32Array(1000), heard(0, 20, 1))).toBeNull()
  })
})
