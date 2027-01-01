import { describe, expect, it } from 'vitest'
import { endCard } from '@/features/video/ends'
import { insertPart } from '@/features/video/ripple'
import { speechWav } from '@/features/video/soundOnly'
import { voices } from '@/features/video/speech'
import { cuesOf, parseSubtitles, writeSubtitles } from '@/features/video/subtitles'
import { duration } from '@/features/video/timeline'
import type { VideoDoc, VideoOverlay } from '@/types'

const empty: VideoDoc = { background: '#000', clips: [], overlays: [], audio: [], tracks: [] }
const sub = (start: number, end: number, text: string, track = 's'): VideoOverlay => ({ id: `${start}`, kind: 'text', role: 'subtitle', track, start, end, text, x: 0.5, y: 0.8, width: 0.8, opacity: 1, effect: 'none' })

describe('subtitles as a file', () => {
  const list = [{ start: 0, end: 1.25, text: 'Hello & welcome\nto 1 < 2' }, { start: 61.5, end: 63.999, text: 'Später' }, { start: 3600.001, end: 3602, text: 'The end' }]
  it('reads back what it wrote', () => { for (const f of ['srt', 'vtt'] as const) expect(parseSubtitles(writeSubtitles(list, f))).toEqual(list) })
  it('writes the times each format asks for', () => {
    expect(writeSubtitles(list, 'srt')).toContain('2\n00:01:01,500 --> 00:01:03,999\nSpäter\n\n3\n01:00:00,001')
    expect(writeSubtitles(list, 'vtt')).toMatch(/^WEBVTT\n\n00:00:00\.000 --> 00:00:01\.250\nHello &amp; welcome\nto 1 &lt; 2\n/)
  })
  it('keeps one text in one subtitle', () => { expect(parseSubtitles(writeSubtitles([{ start: 0, end: 1, text: 'One\n\n\nTwo --> three' }], 'srt'))).toEqual([{ start: 0, end: 1, text: 'One\nTwo -> three' }]) })
  it('takes the ones that can be seen, in order', () => {
    expect(cuesOf({ ...empty, tracks: [{ id: 's', kind: 'text', name: 's' }, { id: 'h', kind: 'text', name: 'h', hidden: true }], overlays: [sub(5, 6, 'b'), sub(1, 2, 'a'), sub(3, 4, 'x', 'h'), { ...sub(7, 8, 'title'), role: 'title' }, sub(9, 10, ' ')] }).map((c) => c.text)).toEqual(['a', 'b'])
  })
})

describe('cards at both ends', () => {
  it('go in front and behind, with the logo of the brand', () => {
    const kit = { name: 'K', colors: ['#ffee00'], roles: { primary: ['#ffee00'] }, fonts: { heading: 'Lora' }, weights: { heading: 600 }, files: { logo: ['l'] } } as never, logo = { id: 'l', name: 'Logo', width: 400, height: 100 } as never, frame = { width: 1920, height: 1080 }
    const base: VideoDoc = { ...empty, clips: [{ id: 'a', kind: 'image', name: 'a', in: 0, out: 5, sourceDuration: 5, volume: 0, fit: 'cover', transition: { kind: 'none', duration: 0.6 } }] }
    const front = insertPart(base, endCard('intro', 'My film', kit, logo, frame), 0), both = insertPart(front, endCard('outro', 'My film', undefined, undefined, frame), duration(front))
    expect(both.clips.map((c) => c.name)).toEqual(['Intro', 'a', 'Outro']); expect(duration(both)).toBe(11)
    expect(both.overlays.map((o) => [o.text ?? o.assetId, o.start, o.end])).toEqual([['My film', 0, 3], ['l', 0, 3], ['Thank you for watching', 8, 11]])
    expect(both.overlays[0]).toMatchObject({ fontFamily: 'Lora', color: '#16211d' })
    for (const o of both.overlays) expect(both.tracks!.some((t) => t.id === o.track)).toBe(true)
  })
})

describe('sound for recognising speech', () => {
  it('is a small WAV of one channel', async () => {
    const mix = { rate: 48000, channels: 2, read: async (from: number, n: number) => [0, 1].map((c) => Float32Array.from({ length: n }, (_, i) => (from + i < 48000 * 3 ? 0 : c ? 0.25 : 0.75))) as never }
    const w = await speechWav(mix as never, 2, 2.5), v = new DataView(w.buffer)
    expect([w.length, v.getUint32(24, true), v.getUint16(22, true), v.getUint32(40, true)]).toEqual([44 + 2.5 * 32000, 16000, 1, 80000])
    expect([v.getInt16(44 + 15000 * 2, true), v.getInt16(44 + 17000 * 2, true)]).toEqual([0, Math.round(0.5 * 32767)])
  })
  it('listens to the voice alone when it has a row', () => {
    const a = (id: string, track: string) => ({ id, track, assetId: id, name: id, start: 0, in: 0, out: 5, sourceDuration: 5, volume: 1 }), doc: VideoDoc = { ...empty, tracks: [{ id: 'm', kind: 'audio', name: 'Mic', take: 'mic' }, { id: 'x', kind: 'audio', name: 'Music' }], audio: [a('voice', 'm'), a('song', 'x')] }
    expect(voices(doc).map((s) => s.id)).toEqual(['voice']); expect(voices({ ...doc, audio: [a('song', 'x')] }).map((s) => s.id)).toEqual(['song'])
  })
})
