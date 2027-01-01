import { describe, expect, it } from 'vitest'
import { cutOut, insertPart, slideParts, swapPart } from '@/features/video/ripple'
import { audioEnd, clipLength, duration, overlaySource, placeClips, sourceTime } from '@/features/video/timeline'
import type { VideoAudio, VideoClip, VideoDoc, VideoOverlay } from '@/types'

const clip = (id: string, a: number, b: number, p: Partial<VideoClip> = {}): VideoClip => ({ id, kind: 'video', assetId: id, name: id, in: a, out: b, sourceDuration: 60, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...p })
const over = (id: string, start: number, end: number, p: Partial<VideoOverlay> = {}): VideoOverlay => ({ id, kind: 'text', track: 'words', start, end, x: 0.5, y: 0.5, width: 0.5, opacity: 1, effect: 'fade', exit: 'fade', text: id, assetId: id, ...p })
const sound = (id: string, start: number, a: number, b: number, p: Partial<VideoAudio> = {}): VideoAudio => ({ id, track: 'voice', assetId: id, name: id, start, in: a, out: b, sourceDuration: 60, volume: 1, ...p })
const TRACKS: VideoDoc['tracks'] = [{ id: 'cam', kind: 'overlay', name: 'Camera', take: 'camera' }, { id: 'words', kind: 'text', name: 'Words' }, { id: 'voice', kind: 'audio', name: 'Microphone', take: 'mic' }, { id: 'music', kind: 'audio', name: 'Music' }]
const doc = (p: Partial<VideoDoc>): VideoDoc => ({ background: '#000', clips: [], overlays: [], audio: [], tracks: TRACKS, ...p })
/** What is on screen and what is heard at a moment: the file and the place in it. */
const seen = (d: VideoDoc, t: number) => { const p = placeClips(d.clips).filter((x) => t >= x.start && t < x.end).at(-1); return p && [p.clip.assetId, +sourceTime(p, t).toFixed(3)] }
const heard = (d: VideoDoc, t: number, track = 'voice') => { const a = d.audio.find((x) => x.track === track && t >= x.start && t < audioEnd(x)); return a && [a.assetId, +(a.in + t - a.start).toFixed(3)] }
const film = (d: VideoDoc, t: number) => { const o = d.overlays.find((x) => x.kind === 'video' && t >= x.start && t < x.end); return o && [o.assetId, +overlaySource(o, t).toFixed(3)] }

describe('cutting a part out of every row', () => {
  const whole = doc({
    clips: [clip('a', 0, 10), clip('b', 5, 25, { speed: 2 })],
    overlays: [over('cam', 0, 20, { kind: 'video', track: 'cam', in: 1, sourceDuration: 60, fadeIn: 1, fadeOut: 1 }), over('across', 2, 15), over('inside', 7, 8), over('late', 16, 18)],
    audio: [sound('v', 0, 2, 22, { fadeOut: 1 }), sound('m', 0, 0, 30, { track: 'music' })],
  })
  it('keeps picture, camera and voice at the same place in their files', () => {
    for (const [from, to] of [[3, 6], [0, 4], [9.5, 10.5], [10, 12], [6, 14.25], [4, 10]]) {
      const d = cutOut(whole, from, to), by = to - from
      for (let t = 0.05; t < 20 - by; t += 0.37) {
        const was = t < from ? t : t + by
        if (Math.abs(t - from) < 0.01) continue
        expect(seen(d, t), `${from}-${to} at ${t}`).toEqual(seen(whole, was)); expect(heard(d, t)).toEqual(heard(whole, was)); expect(film(d, t)).toEqual(film(whole, was))
      }
      expect(placeClips(d.clips).at(-1)!.end).toBeCloseTo(20 - by, 6)
    }
  })
  it('shortens words across it, drops what is inside and moves what comes after', () => {
    const d = cutOut(whole, 6, 9), by = (id: string) => d.overlays.find((o) => o.id === id)
    expect(by('across')).toMatchObject({ start: 2, end: 12 }); expect(by('inside')).toBeUndefined(); expect(by('late')).toMatchObject({ start: 13, end: 15 })
  })
  it('leaves no fades in the middle, and every id is its own', () => {
    const d = cutOut(whole, 6, 9), cams = d.overlays.filter((o) => o.kind === 'video')
    expect([cams[0].fadeIn, cams[0].fadeOut, cams[1].fadeIn, cams[1].fadeOut]).toEqual([1, undefined, undefined, 1])
    const ids = [...d.clips, ...d.overlays, ...d.audio].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('lets a locked row play on', () => {
    const d = cutOut({ ...whole, tracks: TRACKS!.map((t) => (t.id === 'music' ? { ...t, locked: true } : t)) }, 6, 9)
    expect(d.audio.filter((a) => a.track === 'music')).toEqual([whole.audio[1]])
  })
  it('copes with transitions on both sides', () => {
    const join = { transition: { kind: 'fade' as const, duration: 1 } }, mixed = doc({ clips: [clip('a', 0, 10), clip('b', 0, 10, join), clip('c', 0, 10, join)], audio: [sound('v', 0, 0, 28)] })
    expect(duration(mixed)).toBe(28)
    for (const [from, to] of [[9.5, 12], [5, 9.5], [9.2, 18.4], [5, 18], [0, 9.4], [20, 28]]) {
      const d = cutOut(mixed, from, to), end = placeClips(d.clips).at(-1)!.end
      expect(end, `${from}-${to}`).toBeCloseTo(28 - (to - from), 6)
      expect(Math.max(...d.audio.map(audioEnd))).toBeCloseTo(end, 6)
    }
  })
  it('does nothing for an empty part, and can take everything', () => {
    expect(cutOut(whole, 5, 5)).toBe(whole)
    const none = cutOut(whole, 0, 40)
    expect([none.clips, none.overlays, none.audio]).toEqual([[], [], []])
  })
  it('works on stills and without a main track', () => {
    const d = cutOut(doc({ clips: [clip('card', 0, 6, { kind: 'color' })], overlays: [over('w', 0, 6)] }), 1, 3)
    expect(d.clips.map((c) => [c.in, c.out])).toEqual([[0, 1], [0, 3]]); expect(d.overlays).toMatchObject([{ start: 0, end: 4 }])
    expect(cutOut(doc({ audio: [sound('v', 0, 0, 10)] }), 2, 5).audio.map((a) => [a.start, a.in, a.out])).toEqual([[0, 0, 2], [2, 5, 10]])
  })
})

describe('putting a part in', () => {
  it('moves everything behind it back by the same time', () => {
    const d = insertPart(doc({ clips: [clip('a', 0, 10)], overlays: [over('w', 6, 8)], audio: [sound('v', 0, 0, 10)] }), doc({ clips: [clip('n', 0, 3)] }), 4)
    expect(d.clips.map((c) => [c.assetId, c.in, c.out])).toEqual([['a', 0, 4], ['n', 0, 3], ['a', 4, 10]])
    expect(d.overlays).toMatchObject([{ start: 9, end: 11 }]); expect(heard(d, 5)).toBeUndefined(); expect(heard(d, 8)).toEqual(['v', 5])
  })
  it('can go in front and behind', () => {
    const base = doc({ clips: [clip('a', 0, 10)], audio: [sound('v', 0, 0, 10)] }), card = doc({ clips: [clip('card', 0, 3, { kind: 'color' })], overlays: [over('title', 0, 3)] })
    const front = insertPart(base, card, 0), back = insertPart(base, card, 10)
    expect(front.clips.map((c) => c.id)).toEqual(['card', 'a']); expect(front.audio[0].start).toBe(3); expect(front.overlays).toMatchObject([{ start: 0, end: 3, track: 'words' }])
    expect(back.clips.map((c) => c.id)).toEqual(['a', 'card']); expect(back.audio[0].start).toBe(0); expect(back.overlays).toMatchObject([{ start: 10, end: 13 }])
  })
})

describe('recording one slide again', () => {
  const slides = doc({
    clips: [clip('s', 0, 5, { id: '1', slide: { page: 'p1' } }), clip('s', 5, 9, { id: '2', slide: { page: 'p2' } }), clip('s', 9, 15, { id: '3', slide: { page: 'p3' } })],
    overlays: [over('c', 0, 15, { kind: 'video', track: 'cam', in: 0.5, sourceDuration: 60 }), over('w', 10, 12)],
    audio: [sound('v', 0, 0.5, 15.5), sound('m', 0, 0, 15, { track: 'music' })],
  })
  const fresh = (long: number) => ({ ...doc({ clips: [clip('new', 0.2, 0.2 + long, { slide: { page: 'p2' } })], overlays: [over('nc', 0, long, { kind: 'video', track: 'x', in: 0.1, sourceDuration: 60 })], audio: [sound('nv', 0, 0, long, { track: 'y' })] }), tracks: [{ id: 'x', kind: 'overlay' as const, name: 'Camera', take: 'camera' as const }, { id: 'y', kind: 'audio' as const, name: 'Microphone', take: 'mic' as const }] })
  it('finds the slides', () => {
    expect(slideParts(slides).map((p) => [p.page, p.from, p.to])).toEqual([['p1', 0, 5], ['p2', 5, 9], ['p3', 9, 15]])
    expect(slideParts(cutOut(slides, 6, 7)).map((p) => [p.page, p.from, p.to, p.clips.length])).toEqual([['p1', 0, 5, 1], ['p2', 5, 8, 2], ['p3', 8, 14, 1]])
  })
  it('replaces picture, camera and voice, and keeps the music whole', () => {
    for (const long of [2, 4, 7]) {
      const d = swapPart(slides, 5, 9, fresh(long)), by = long - 4
      expect([seen(d, 4), film(d, 4), heard(d, 4)]).toEqual([['s', 4], ['c', 4.5], ['v', 4.5]])
      expect([seen(d, 5.5), film(d, 5.5), heard(d, 5.5)]).toEqual([['new', 0.7], ['nc', 0.6], ['nv', 0.5]])
      expect([seen(d, 11 + by), film(d, 11 + by), heard(d, 11 + by)]).toEqual([['s', 11], ['c', 11.5], ['v', 11.5]])
      expect(d.audio.filter((a) => a.assetId === 'm')).toEqual([slides.audio[1]])
      expect(d.overlays.find((o) => o.id === 'w')).toMatchObject({ start: 10 + by, end: 12 + by })
      expect(d.tracks).toHaveLength(4); expect(d.overlays.filter((o) => o.kind === 'video').every((o) => o.track === 'cam')).toBe(true)
      expect(d.clips.map(clipLength).reduce((a, b) => a + b)).toBeCloseTo(15 + by, 6)
    }
  })
  it('does so for the first and the last one too', () => {
    expect(slideParts(swapPart(slides, 0, 5, fresh(3))).map((p) => [p.page, p.from, p.to])).toEqual([['p2', 0, 7], ['p3', 7, 13]])
    const last = swapPart(slides, 9, 15, fresh(3))
    expect(seen(last, 10)).toEqual(['new', 1.2]); expect(heard(last, 10)).toEqual(['nv', 1]); expect(placeClips(last.clips).at(-1)!.end).toBeCloseTo(12, 6)
  })
})
