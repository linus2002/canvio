import { describe, expect, it } from 'vitest'
import { measure } from '@/features/assets/storageUse'
import type { Mark } from '@/features/recording/deck'
import { Parts } from '@/features/recording/finish'
import { arrange, buildVideo, cornerPlace, LAYOUTS, newLook, onPictures, SHAPES, type Take } from '@/features/recording/layouts'
import { pieceOf } from '@/features/recording/pieces'
import { clock, pickMime, timeLeft, whyNot } from '@/features/recording/support'

const take = (p: Partial<Take> & Pick<Take, 'kind'>): Take => ({ assetId: p.kind, name: p.kind, width: 1280, height: 720, duration: 10, start: 0, sound: null, ...p })

describe('where the screen and the camera go', () => {
  it('stays inside the frame for every layout and shape', () => {
    for (const l of LAYOUTS) for (const s of SHAPES) for (const ratio of [0.5625, 0.625, 2.16]) {
      const at = arrange(newLook(l.id, s), l.screen ? ratio : null, l.camera)
      for (const r of [at.screen, at.camera]) if (r) {
        expect(r.x, `${l.id} ${s.id}`).toBeGreaterThanOrEqual(-0.01); expect(r.y).toBeGreaterThanOrEqual(-0.01)
        expect(r.x + r.w).toBeLessThanOrEqual(s.width + 0.01); expect(r.y + r.h, `${l.id} ${s.id}`).toBeLessThanOrEqual(s.height + 0.01)
      }
      if (at.screen) expect(at.screen.h / at.screen.w).toBeCloseTo(ratio, 5)
      expect(!!at.camera).toBe(l.camera)
    }
  })
  it('keeps side by side apart, and fills the frame with a camera alone', () => {
    for (const s of SHAPES) { const { screen: a, camera: c } = arrange(newLook('side', s), 0.5625, true); expect(a!.x + a!.w <= c!.x || a!.y + a!.h <= c!.y).toBe(true) }
    expect(arrange(newLook('bubble'), null, true).camera).toMatchObject({ x: 0, y: 0, w: 1920, h: 1080 })
  })
  it('puts the camera in a corner', () => {
    const l = newLook('bubble'), p = cornerPlace(l, 'left', 'top')
    expect(p.x).toBeLessThan(0.2); expect(p.y).toBeLessThan(0.3)
  })
})

describe('the project a recording becomes', () => {
  it('starts every track at the same moment, and keeps the voice apart', () => {
    const v = buildVideo(newLook('bubble'), [take({ kind: 'screen', start: 0.1, duration: 10 }), take({ kind: 'camera', start: 0.35, duration: 9.7, sound: 'mic', width: 640, height: 480 })])
    expect(v.clips[0]).toMatchObject({ assetId: 'screen', in: 0.25, out: 10 })
    expect(v.overlays[0]).toMatchObject({ assetId: 'camera', in: 0, start: 0, end: 9.7, muted: true, round: 0.5, flipX: true })
    expect(v.audio[0]).toMatchObject({ assetId: 'camera', in: 0, start: 0, out: 9.7 })
    // A square cut out of a 4:3 camera, from both sides.
    expect(v.overlays[0].crop).toEqual({ left: 0.125, right: 0.125, top: 0, bottom: 0 })
  })
  it('does not count a voice twice when only the camera was recorded', () => {
    const v = buildVideo(newLook('camera'), [take({ kind: 'camera', sound: 'mic' })])
    expect([v.clips.length, v.overlays.length, v.audio.length]).toEqual([1, 0, 0])
    expect(v.clips[0]).toMatchObject({ volume: 1, flipX: true, fit: 'cover' })
  })
  it('keeps a voice that is all there is', () => {
    const v = buildVideo(newLook('screen'), [take({ kind: 'mic', sound: 'mic', duration: 4 })])
    expect(v.audio[0]).toMatchObject({ assetId: 'mic', out: 4 })
  })
  it('opens a tutorial with its title', () => {
    const v = buildVideo(newLook('tutorial'), [take({ kind: 'screen', duration: 3 })], 'How to bake')
    expect(v.overlays[0]).toMatchObject({ kind: 'text', text: 'How to bake', end: 3 })
  })
})

describe('storing it', () => {
  it('puts parts in their place, also when one is written again', async () => {
    const p = new Parts(), b = (...n: number[]) => new Uint8Array(n)
    p.write({ data: b(1, 2, 3, 4), position: 0 }); p.write({ data: b(5, 6), position: 4 }); p.write({ data: b(9, 9), position: 1 }); p.write({ data: b(7), position: 7 })
    const out = p.done('video/webm')
    expect([...new Uint8Array(await out.arrayBuffer())]).toEqual([1, 9, 9, 4, 5, 6, 0, 7]); expect(out.type).toBe('video/webm')
  })
  it('never takes an unfinished recording for leftovers', () => {
    expect(pieceOf('rec-a-b1-screen-12')).toBe('a-b1'); expect(pieceOf('file-1')).toBeNull()
    const r = measure([], new Map([['rec-x-screen-0', 50], ['rec-gone-mic-0', 5], ['loose', 7]]), 1, new Set(['x']))
    expect([r.unfinished, r.stray, r.total]).toEqual([50, { refs: ['rec-gone-mic-0', 'loose'], bytes: 12 }, 63])
  })
})

describe('what the browser can do', () => {
  it('takes the best kind of file there is', () => {
    expect(pickMime('video', () => true)).toContain('vp9'); expect(pickMime('video', (t) => t.includes('mp4'))).toContain('mp4'); expect(pickMime('audio', () => false)).toBeUndefined()
  })
  it('promises no sound in a file that has none', () => {
    for (const can of [() => true, (t: string) => !t.includes('vp9'), (t: string) => t.includes('mp4')]) expect(pickMime('silent', can)).not.toMatch(/opus|mp4a/)
    expect(pickMime('silent', (t) => !t.includes('vp9'))).toBe('video/webm;codecs=vp8')
  })
  it('explains a refusal, but not a window that was simply closed', () => {
    const no = (n: string, m = '') => new DOMException(m, n)
    expect(whyNot(no('NotAllowedError'), 'screen')).toBeNull()
    expect(whyNot(no('NotAllowedError', 'Permission denied by system'), 'screen')).toContain('privacy settings')
    expect(whyNot(no('NotAllowedError'), 'camera')).toContain('may not use your camera')
    expect(whyNot(no('NotFoundError'), 'microphone')).toContain('No microphone'); expect(whyNot(no('NotReadableError'), 'camera')).toContain('busy')
  })
  it('tells the time and what still fits', () => {
    expect([clock(0), clock(65.9), clock(3725)]).toEqual(['0:00', '1:05', '1:02:05'])
    const MB = 1024 * 1024
    expect(timeLeft(1100 * MB, 0, MB)).toBe(500); expect(timeLeft(50 * MB, 0, MB)).toBe(0); expect(timeLeft(MB, 0, 0)).toBe(Infinity)
  })
})

describe('the recording of a presentation', () => {
  const marks = (...m: [number, string][]): Mark[] => m.map(([at, page]) => ({ at, page, name: page.toUpperCase() })), look = newLook('bubble')
  const made = (m: Mark[], takes: Take[] = [take({ kind: 'screen', start: 0.1, duration: 20 }), take({ kind: 'camera', start: 0.3, duration: 19.6, sound: 'mic' })]) => buildVideo(look, takes, undefined, { id: 'deck', marks: m })
  it('is cut where the slides changed, without losing a moment', () => {
    const v = made(marks([0, 'a'], [5, 'b'], [12, 'c']))
    expect(v.clips.map((c) => [c.name, c.slide!.page, c.in, c.out])).toEqual([['A', 'a', 0.2, 4.9], ['B', 'b', 4.9, 11.9], ['C', 'c', 11.9, 20]])
    expect(new Set(v.clips.map((c) => c.id)).size).toBe(3)
    expect([v.overlays.length, v.audio.length, v.deck]).toEqual([1, 1, { id: 'deck', look }])
    expect(v.tracks!.map((t) => t.take)).toEqual(['camera', 'mic'])
  })
  it('leaves out slides that were only passed by, and a change in the last moment', () => {
    expect(made(marks([0, 'a'], [5, 'b'], [5.1, 'c'], [5.2, 'd'], [19.95, 'e'])).clips.map((c) => [c.name, c.in])).toEqual([['A', 0.2], ['D', 4.9]])
    expect(made(marks([0, 'a'], [0.1, 'b'])).clips.map((c) => [c.name, c.in])).toEqual([['B', 0.2]])
  })
  it('goes back to a slide as a part of its own', () => { expect(made(marks([0, 'a'], [5, 'b'], [9, 'a'])).clips.map((c) => c.name)).toEqual(['A', 'B', 'A']) })
  it('can have no marks at all', () => { expect(made([]).clips).toHaveLength(1) })
  it('starts a slide at its own picture, not just before it', () => {
    const at = (list: [number, string][], times: number[], from = 0) => onPictures(marks(...list), times, from).map((m) => Math.round(m.at * 1e4) / 1e4)
    expect(at([[0, 'a'], [3.0435, 'b'], [7.297, 'c']], [0.01, 2.917, 3.046, 3.3, 7.297, 7.5])).toEqual([0, 3.0461, 7.2971])
    expect(at([[5, 'b']], [4.3, 4.52], 0.5)).toEqual([5.0201])
    // Without a picture close by, the mark stays where it was.
    expect(at([[5, 'b']], [4, 6])).toEqual([5]); expect(at([[5, 'b']], [])).toEqual([5])
  })
})
