import { describe, expect, it } from 'vitest'
import { RATE, addSound, between } from '@/features/video/mixer'
import { appendAssets, addSubtitles } from '@/features/video/make'
import { accepts, addTrack, clipToOverlay, normalize, overlayToClip, roomAround, settle, shiftTrack, stack } from '@/features/video/rows'
import { parseSubtitles } from '@/features/video/subtitles'
import { clipLength, duration, fadeAt, placeClips, snapShift, sounds, sourceTime, splitAt, trimClip, trimOverlay } from '@/features/video/timeline'
import type { Asset, VideoAudio, VideoClip, VideoDoc, VideoOverlay } from '@/types'

const clip = (id: string, length: number, extra: Partial<VideoClip> = {}): VideoClip => ({ id, kind: 'video', assetId: `a-${id}`, name: id, in: 0, out: length, sourceDuration: 10, volume: 1, fit: 'cover', transition: { kind: 'none', duration: 0.6 }, ...extra })
const over = (id: string, start: number, end: number, extra: Partial<VideoOverlay> = {}): VideoOverlay => ({ id, kind: 'text', text: id, start, end, x: 0.5, y: 0.5, width: 0.5, opacity: 1, effect: 'none', ...extra })
const tune = (id: string, start: number, length: number, extra: Partial<VideoAudio> = {}): VideoAudio => ({ id, assetId: `a-${id}`, name: id, start, in: 0, out: length, sourceDuration: 20, volume: 1, ...extra })
const doc = (d: Partial<VideoDoc>): VideoDoc => ({ background: '#000000', clips: [], overlays: [], audio: [], ...d })

describe('speed and fades', () => {
  it('shortens a clip that plays faster', () => {
    const c = clip('a', 4, { speed: 2 })
    expect(clipLength(c)).toBe(2)
    expect(sourceTime(placeClips([clip('z', 1), c])[1], 2)).toBe(2)
    expect(trimClip(c, 'end', -1).out).toBe(2)
    expect(splitAt(doc({ clips: [c] }), 0.5, null)!.clips.map((x) => [x.in, x.out])).toEqual([[0, 1], [1, 4]])
  })
  it('fades at both ends', () => {
    const f = { fadeIn: 1, fadeOut: 2 }
    expect([0, 0.5, 2, 5, 6].map((t) => fadeAt(f, t, 6))).toEqual([0, 0.5, 1, 0.5, 0])
  })
  it('leaves out what is muted, item by item or by track', () => {
    const d = doc({ clips: [clip('a', 2), clip('b', 2, { muted: true })], audio: [tune('m', 0, 2, { track: 't' }), tune('n', 0, 2, { track: 'u' })], tracks: [{ id: 't', kind: 'audio', name: 'A', muted: true }, { id: 'u', kind: 'audio', name: 'B' }] })
    expect(sounds(d).map((s) => s.id)).toEqual(['a', 'n'])
  })
  it('keeps a video overlay inside its source and the free room', () => {
    const o = over('v', 2, 4, { kind: 'video', in: 1, sourceDuration: 5, speed: 1 })
    expect(trimOverlay(o, 'end', 99).end).toBe(6)
    expect(trimOverlay(o, 'start', -99)).toMatchObject({ start: 1, in: 0 })
    expect(trimOverlay(o, 'end', 99, [0, 4.5]).end).toBe(4.5)
  })
  it('snaps to the nearest point in reach', () => {
    expect(snapShift([1.95, 5], [0, 2, 5.2], 0.1)).toMatchObject({ at: 2 })
    expect(snapShift([1.5], [0, 2], 0.1)).toBeNull()
  })
})

describe('tracks', () => {
  it('gives old videos rows without changing what is in front', () => {
    const old = doc({ overlays: [over('back', 0, 4, { kind: 'image' }), over('front', 1, 3), over('later', 5, 6, { kind: 'image' })], audio: [tune('x', 0, 4), tune('y', 2, 4)] })
    const d = normalize(old)
    expect(d.tracks!.map((t) => t.kind)).toEqual(['image', 'text', 'audio', 'audio'])
    expect(stack(d).map((o) => o.id)).toEqual(['back', 'later', 'front'])
    expect(d.overlays.map(({ track: _, ...o }) => o)).toEqual(old.overlays)
    expect(normalize(d)).toBe(d)
    expect(duration(d)).toBe(duration(old))
  })
  it('only takes items of its kind', () => {
    const { track } = addTrack(doc({}), 'image')
    expect([over('p', 0, 1, { kind: 'image' }), over('t', 0, 1), tune('a', 0, 1)].map((x) => accepts(track, x))).toEqual([true, false, false])
  })
  it('moves an item that lands on another one to a free row', () => {
    let d = normalize(doc({ overlays: [over('a', 0, 3)] }))
    const first = d.overlays[0].track!
    d = settle({ ...d, overlays: [...d.overlays, over('b', 2, 4, { track: first })] }, 'b')
    expect(d.overlays[1].track).not.toBe(first)
    expect(d.tracks!.filter((t) => t.kind === 'text')).toHaveLength(2)
    d = settle({ ...d, overlays: [...d.overlays, over('c', 3, 4, { track: first })] }, 'c')
    expect(d.overlays[2].track).toBe(first)
    expect(roomAround(d, d.overlays[0])).toEqual([0, 3])
  })
  it('never puts anything on a locked track', () => {
    const d = normalize(doc({}))
    const locked = { ...d, tracks: d.tracks!.map((t) => ({ ...t, locked: true })), overlays: [over('a', 0, 1)] }
    const text = settle(locked, 'a')
    expect(text.tracks!.find((t) => t.id === text.overlays[0].track)!.locked).toBeUndefined()
  })
  it('changes the order of picture tracks past the audio ones', () => {
    let d = doc({ tracks: [{ id: '1', kind: 'text', name: '1' }, { id: 's', kind: 'audio', name: 's' }, { id: '2', kind: 'image', name: '2' }] })
    d = shiftTrack(d, '1', 1)
    expect(d.tracks!.map((t) => t.id)).toEqual(['2', 's', '1'])
    expect(shiftTrack(d, '1', 1)).toBe(d)
  })
  it('turns a clip into an overlay and back', () => {
    const c = clip('a', 6, { in: 2, speed: 2, flipX: true })
    const o = clipToOverlay(c, 3, 1)
    expect([o.start, o.end, o.in]).toEqual([3, 5, 2])
    expect(overlayToClip(o)).toMatchObject({ in: 2, out: 6, speed: 2, flipX: true, kind: 'video' })
    expect(overlayToClip(over('t', 0, 1))).toBeNull()
  })
  it('appends files: pictures in a row, sound underneath', () => {
    const file = (id: string, type: Asset['type'], length?: number) => ({ id, name: id, type, duration: length }) as Asset
    const d = appendAssets(doc({ clips: [clip('a', 2)] }), [file('v', 'video', 5), file('m', 'audio', 3), file('p', 'image'), file('n', 'audio', 2)])
    expect(d.clips.map((c) => c.kind)).toEqual(['video', 'video', 'image'])
    expect(d.audio.map((a) => [a.start, a.out])).toEqual([[0, 3], [3, 2]])
    expect(new Set(d.audio.map((a) => a.track)).size).toBe(1)
  })
})

describe('subtitles', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHello <i>there</i>\r\nsecond line\r\n\r\n2\r\n00:01:00,250 --> 00:01:02,000\r\nBye &amp; thanks\r\n'
  it('reads SubRip', () => expect(parseSubtitles(srt)).toEqual([{ start: 1, end: 2.5, text: 'Hello there\nsecond line' }, { start: 60.25, end: 62, text: 'Bye & thanks' }]))
  it('reads WebVTT with settings and ignores notes', () => expect(parseSubtitles('WEBVTT\n\nNOTE a --> b\n\nintro\n00:02.000 --> 00:03.000 align:start\nHi')).toEqual([{ start: 2, end: 3, text: 'Hi' }]))
  it('finds nothing in other files', () => expect(parseSubtitles('not subtitles')).toEqual([]))
  it('adds them on their own track, within the video', () => {
    const d = addSubtitles(normalize(doc({ clips: [clip('a', 5)] })), parseSubtitles(srt))
    expect(d.overlays.map((o) => [o.start, o.end, o.role])).toEqual([[1, 2.5, 'subtitle']])
    expect(d.tracks!.find((t) => t.id === d.overlays[0].track)!.name).toBe('Subtitles')
  })
})

describe('mixing', () => {
  const wave = (rate: number, hz: number, n: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate))
  it('draws a smooth line between samples', () => {
    const w = wave(44100, 440, 200)
    expect(between(w, 100, 0)).toBe(w[100])
    expect(between(w, 100, 0.5)).toBeCloseTo(Math.sin((2 * Math.PI * 440 * 100.5) / 44100), 4)
  })
  it('places, resamples and speeds up a sound', () => {
    const src = wave(44100, 300, 44100), out: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(RATE), new Float32Array(RATE)]
    addSound(out, 0, { start: 0.25, end: 0.65, in: 0.1, speed: 2, gain: () => 0.5 }, [src, src], 0, 44100)
    expect(Math.max(...out[0].subarray(0, RATE * 0.25))).toBe(0)
    expect(Math.max(...out[0].subarray(RATE * 0.65 + 1))).toBe(0)
    const i = Math.round(RATE * 0.4)
    expect(out[1][i]).toBeCloseTo(0.5 * Math.sin(2 * Math.PI * 300 * (0.1 + (i / RATE - 0.25) * 2)), 3)
  })
})
