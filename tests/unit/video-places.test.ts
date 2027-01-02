import { describe, expect, it } from 'vitest'
import { adaptTo } from '@/features/video/adapt'
import { OUTLINES } from '@/features/video/outlines'
import { canFill, fillAll, fillPlace, placesIn } from '@/features/video/places'
import { clipLength, duration, placeClips } from '@/features/video/timeline'
import { VIDEO_SIZES } from '@/features/templates/categories'
import type { Asset, VideoDoc, VideoOverlay } from '@/types'

const file = (p: Partial<Asset>): Asset => ({ id: p.name ?? 'a', name: 'a', type: 'image', mime: 'image/png', size: 1, createdAt: 0, width: 1600, height: 900, ...p }) as Asset
const film = (duration: number) => file({ id: `f${duration}`, name: `film ${duration}`, type: 'video', duration })
const sizeOf = (id: string) => VIDEO_SIZES.find((v) => v.id === id)!
const doc = (id: string) => OUTLINES.find((o) => o.id === id)!.doc()
const WIDE = { width: 1920, height: 1080 }, TALL = { width: 1080, height: 1920 }

describe('templates with places', () => {
  it.each(OUTLINES.map((o) => [o.id, o] as const))('%s has places, a real size and words on screen at the right time', (_, o) => {
    const d = o.doc(), end = duration(d)
    expect(sizeOf(o.size)).toBeTruthy()
    expect(placesIn(d).length).toBeGreaterThan(1)
    expect(o.at).toBeLessThan(end)
    for (const x of d.overlays) { expect(x.end - x.start).toBeGreaterThan(0.4); expect(x.start).toBeGreaterThanOrEqual(0); expect(x.end).toBeLessThanOrEqual(end + 0.01); expect(d.tracks?.some((t) => t.id === x.track)).toBe(true) }
  })
  it('covers the uses people asked for', () => expect(OUTLINES.map((o) => o.id)).toEqual(['youtube', 'short', 'before', 'reel', 'story', 'facebook', 'advert', 'company', 'highlights', 'lesson', 'tutorial', 'talk', 'memories', 'vlog', 'cinema']))
})

describe('filling a place', () => {
  it('keeps the length, the join and everything else when a film is long enough', () => {
    const d = doc('youtube'), p = placesIn(d).filter((x) => x.type === 'clip')[1], was = d.clips.find((c) => c.id === p.id)!, { doc: next, again } = fillPlace(d, p.id, film(60)), now = next.clips.find((c) => c.id === p.id)!
    expect(again).toBe(false)
    expect(now).toMatchObject({ kind: 'video', assetId: 'f60', in: 0, out: was.out, sourceDuration: 60, transition: was.transition, volume: 1 })
    expect([now.slot, now.color]).toEqual([undefined, undefined])
    expect(duration(next)).toBeCloseTo(duration(d))
    expect(next.overlays).toBe(d.overlays)
  })
  it('plays a short film again, so nothing after it moves', () => {
    const d = doc('youtube'), p = placesIn(d).filter((x) => x.type === 'clip')[1], i = d.clips.findIndex((c) => c.id === p.id), { doc: next, again } = fillPlace(d, p.id, film(2.5))
    expect(again).toBe(true)
    expect(next.clips.slice(i, i + 3).map(clipLength)).toEqual([2.5, 2.5, 1])
    expect(next.clips.slice(i, i + 3).map((c) => c.transition.kind)).toEqual([d.clips[i].transition.kind, 'none', 'none'])
    expect(new Set(next.clips.map((c) => c.id)).size).toBe(next.clips.length)
    expect(placeClips(next.clips).at(-1)!.start).toBeCloseTo(placeClips(d.clips).at(-1)!.start)
  })
  it('cuts a picture to the form of the place', () => {
    const d = doc('talk'), you = placesIn(d).find((p) => p.hint === 'You, talking')!, now = fillPlace(d, you.id, file({ width: 1600, height: 800 })).doc.overlays.find((o) => o.id === you.id)!
    expect(now).toMatchObject({ kind: 'image', round: 0.5, ratio: 0.5, crop: { left: 0.25, right: 0.25, top: 0, bottom: 0 } })
    expect(now.shape).toBeUndefined()
    const tall = fillPlace(d, you.id, file({ width: 500, height: 1000 })).doc.overlays.find((o) => o.id === you.id)!
    expect(tall.crop).toEqual({ left: 0, right: 0, top: 0.25, bottom: 0.25 })
  })
  it('goes through the places in order, leaves sound out and counts what is left over', () => {
    const d = doc('reel'), files = [file({ name: 'one' }), file({ name: 'song', type: 'audio' }), file({ name: 'two' })], r = fillAll(d, files)
    expect([r.filled, r.left]).toEqual([2, 0])
    expect(r.doc.clips.map((c) => c.assetId)).toEqual(['one', 'two', undefined, undefined, undefined, undefined])
    expect(fillAll(d, [file({ name: 'three' })], d.clips[2].id).doc.clips[2].assetId).toBe('three')
    expect(fillAll(d, Array.from({ length: 9 }, (_, i) => file({ name: `p${i}` })))).toMatchObject({ filled: 6, left: 3 })
    expect(canFill(file({ type: 'pdf' as Asset['type'] }))).toBe(false)
  })
})

describe('another frame shape', () => {
  const words = (o: Partial<VideoOverlay>): VideoOverlay => ({ id: 'w', kind: 'text', text: 'Some words', start: 0, end: 2, x: 0.5, y: 0.5, width: 0.5, opacity: 1, effect: 'none', fontSize: 100, ...o })
  const only = (...overlays: VideoOverlay[]): VideoDoc => ({ background: '#000', clips: [], overlays, audio: [] })
  it('does nothing when only the number of pixels changes', () => { const d = doc('youtube'); expect(adaptTo(d, WIDE, { width: 1280, height: 720 })).toBe(d) })
  it('keeps clips, times and order, and everything inside the frame', () => {
    for (const o of OUTLINES) for (const to of VIDEO_SIZES) {
      const d = o.doc(), from = sizeOf(o.size), n = adaptTo(d, from, to)
      expect(n.clips).toBe(d.clips)
      expect(n.overlays.map((x) => [x.id, x.start, x.end])).toEqual(d.overlays.map((x) => [x.id, x.start, x.end]))
      n.overlays.forEach((x, i) => { const was = d.overlays[i]; if (was.x - was.width / 2 >= 0 && was.x + was.width / 2 <= 1) { expect(x.x - x.width / 2).toBeGreaterThan(-0.02); expect(x.x + x.width / 2).toBeLessThan(1.02) } if (x.kind === 'text') expect(x.fontSize).toBeGreaterThanOrEqual(10) })
    }
  })
  it('lets words that stand alone use the room at the sides of a narrow frame', () => {
    expect(adaptTo(only(words({})), WIDE, TALL).overlays[0].width).toBeCloseTo(0.889, 2)
    const beside = words({ id: 'b', x: 0.85, width: 0.2 })
    expect(adaptTo(only(words({ x: 0.3 }), beside), WIDE, TALL).overlays[0].width).toBe(0.5)
  })
  it('makes words smaller only when they would run into something', () => {
    expect(adaptTo(only(words({ text: 'Short' })), WIDE, TALL).overlays[0].fontSize).toBe(100)
    expect(adaptTo(only(words({ text: 'Incomprehensibilities', fontSize: 160 })), WIDE, TALL).overlays[0].fontSize).toBeLessThan(100)
  })
  it('keeps what stands on a shape together with it', () => {
    const d = doc('memories'), n = adaptTo(d, sizeOf('video-43'), TALL), at = d.overlays.findIndex((o) => o.name === 'Paper'), paper = n.overlays[at], caption = n.overlays.find((o) => o.text === 'Where this was')!, high = (paper.width * 1080 * paper.ratio!) / 1920
    expect(Math.abs(caption.y - paper.y)).toBeLessThan(high / 2)
  })
  it('stretches bars from edge to edge', () => {
    const n = adaptTo(doc('cinema'), WIDE, TALL).overlays.find((o) => o.name === 'Top bar')!
    expect([n.width, (n.ratio! * 1080) / 1920]).toEqual([1, expect.closeTo(0.12, 2)])
  })
})
