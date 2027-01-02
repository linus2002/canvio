import { describe, expect, it } from 'vitest'
import { lead } from '@/features/video/voice'
import { BLOCK, LEVEL_RATE, REACH, limit, lineAt, presence, putPoint, waveShape } from '@/features/video/loudness'
import { addSubtitles, subtitleRow } from '@/features/video/make'
import { pictureNow, plan } from '@/features/video/moving'
import { cuesOf, subtitleTracks } from '@/features/video/subtitles'
import { audioEnd, sounds, splitAt, trimAudio } from '@/features/video/timeline'
import type { VideoAudio, VideoDoc } from '@/types'

const audio = (p: Partial<VideoAudio> = {}): VideoAudio => ({ id: 'a', assetId: 'f', name: 'a', start: 1, in: 2, out: 6, sourceDuration: 10, volume: 1, ...p })
const doc = (p: Partial<VideoDoc> = {}): VideoDoc => ({ background: '#000', clips: [], overlays: [], audio: [], tracks: [], ...p })

describe('volume over time', () => {
  const points = [{ at: 1, v: 1 }, { at: 3, v: 0 }]
  it('runs straight between points and level outside them', () => expect([0, 1, 2, 3, 9].map((t) => lineAt(points, t))).toEqual([1, 1, 0.5, 0, 0]))
  it('is one without points', () => expect([lineAt(undefined, 2), lineAt([], 2)]).toEqual([1, 1]))
  it('puts a new point in order, and over one at the same moment', () => {
    expect(putPoint(points, { at: 2, v: 2 }).map((p) => p.at)).toEqual([1, 2, 3])
    expect(putPoint(points, { at: 3.01, v: 1 })).toEqual([{ at: 1, v: 1 }, { at: 3.01, v: 1 }])
  })
})

describe('sound at another speed', () => {
  const fast = audio({ speed: 2 })
  it('ends sooner', () => expect(audioEnd(fast)).toBe(3))
  it('is cut at the same moment of the file', () => {
    const [a, b] = splitAt(doc({ audio: [fast] }), 2, { type: 'audio', id: 'a' })!.audio
    expect([a.in, a.out, b.in, b.out, b.start]).toEqual([2, 4, 4, 6, 2])
  })
  it('trims by what is heard', () => {
    expect(trimAudio(fast, 'end', 0.5).out).toBe(7)
    expect(trimAudio(fast, 'start', 0.5)).toMatchObject({ in: 3, start: 1.5 })
    expect(trimAudio(fast, 'start', -9)).toMatchObject({ in: 0, start: 0 })
    expect(trimAudio(fast, 'end', 9, [0, 3.5]).out).toBe(7)
  })
})

describe('making room for a voice', () => {
  const said = new Float32Array(10 * LEVEL_RATE).fill(0)
  said.fill(0.5, 4 * LEVEL_RATE, 5 * LEVEL_RATE); said.fill(0.5, 5.4 * LEVEL_RATE, 6 * LEVEL_RATE)
  const levels = new Map([['voice', said], ['silent', null]])
  it('notices a voice, holds through a short pause and starts just before it', () => {
    const p = presence([{ assetId: 'voice', start: 0, end: 10, in: 0, speed: 1, gain: () => 1 }], levels, 10)
    expect([p(3), p(4.5), p(5.2), p(8)].map((v) => Math.round(v * 100) / 100)).toEqual([0, 1, 1, 0])
    expect(p(3.9)).toBeGreaterThan(0.3)
  })
  it('turns music down only then, and never for a file without sound', () => {
    const music = audio({ id: 'm', assetId: 'music', start: 0, in: 0, out: 10, duck: 0.5 }), voice = (assetId: string) => audio({ id: 'v', assetId, start: 0, in: 0, out: 10 })
    const gain = (assetId: string) => sounds(doc({ audio: [music, voice(assetId)] }), [], levels).find((s) => s.id === 'm')!.gain
    expect([gain('voice')(1), gain('voice')(4.5), gain('silent')(4.5)]).toEqual([1, 0.5, 1])
  })
})

describe('the limiter', () => {
  const peaks = (v: number) => { const p = new Float32Array(REACH * 2 + 40).fill(0.5); p[REACH + 20] = v; return p }
  it('leaves sound that fits alone', () => expect(limit(peaks(0.9))).toBeNull())
  it('brings a peak under the top without a jump', () => {
    const g = limit(peaks(1.96))!
    expect(Math.max(g[20], g[21]) * 1.96).toBeLessThanOrEqual(0.9801)
    for (let i = 1; i < g.length; i++) expect(Math.abs(g[i] - g[i - 1])).toBeLessThan(0.13)
    expect(BLOCK).toBe(64)
  })
})

it('a wave has one step for every column and stays inside its box', () => {
  const d = waveShape(new Float32Array(100).fill(4), 0, 2, 5, 1), ys = [...d.matchAll(/[ML]\d+ (-?[\d.]+)/g)].map((m) => Number(m[1]))
  expect(ys.every((y) => y >= 0 && y <= 2)).toBe(true)
  expect(d.match(/L/g)).toHaveLength(21)
})
it('what was recorded before the video moved is cut off', () => expect([lead(0.3, 0.1), lead(0.1, 0.2)].map((v) => Math.round(v * 10) / 10)).toEqual([0.2, 0]))

describe('pictures that move', () => {
  const frame = (n: number, until: number) => ({ source: { width: n, height: 1 } as ImageBitmap, until }), p = { source: frame(1, 0).source, width: 9, height: 9, frames: [frame(1, 0.1), frame(2, 0.5)] }
  it('shows each in its time and starts over', () => expect([0, 0.09, 0.1, 0.49, 0.5, 1.15].map((t) => pictureNow(p, t).width)).toEqual([1, 1, 2, 2, 1, 2]))
  it('keeps long and large files small enough', () => {
    expect(plan(100, 100, 10)).toEqual({ scale: 1, every: 1 })
    const big = plan(1000, 1000, 2000)
    expect(big.every).toBe(3)
    expect(1e6 * big.scale ** 2 * Math.ceil(2000 / big.every)).toBeLessThanOrEqual(32_000_001)
  })
})

describe('several sets of subtitles', () => {
  const cues = [{ start: 0, end: 1, text: 'One' }]
  it('each gets a row, and an empty one is used first', () => {
    const made = subtitleRow(doc(), 'Filipino'), a = addSubtitles(made.doc, cues, made.track.id), b = addSubtitles(a, cues)
    expect(subtitleTracks(b).map((t) => t.name)).toEqual(['Filipino', 'Subtitles'])
    expect(b.overlays.map((o) => o.track)).toEqual([made.track.id, b.tracks![1].id])
    expect(subtitleRow(b).track.name).toBe('Subtitles 2')
  })
  it('a hidden set can still be read on its own', () => {
    const d = addSubtitles(doc(), cues), id = d.tracks![0].id, hidden = { ...d, tracks: [{ ...d.tracks![0], hidden: true }] }
    expect([cuesOf(hidden).length, cuesOf(hidden, id).length]).toEqual([0, 1])
  })
})
