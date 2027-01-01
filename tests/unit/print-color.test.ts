import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ColorEngine, GAMUT_LIMIT, loadLcms, readProfile } from '@/features/print/engine'
import { encodeJpeg } from '@/features/print/jpeg'

const profile = (id: string) => new Uint8Array(readFileSync(`public/profiles/${id}.icc`))
const lcms = () => loadLcms({ wasmBinary: new Uint8Array(readFileSync('src/features/print/lcms/lcms.wasm')) })
const percent = (v: Uint8Array) => [...v].map((x) => Math.round(x / 2.55))

describe('print colours', () => {
  it('turns screen colours into the same inks as Little CMS does elsewhere', async () => {
    // Worked out with Python's ImageCms: FOGRA39, relative colorimetric, black point compensation.
    const e = new ColorEngine(await lcms(), profile('fogra39'), 'relative')
    expect(percent(e.cmyk(Uint8Array.of(255, 255, 255)))).toEqual([0, 0, 0, 0])
    const red = percent(e.cmyk(Uint8Array.of(255, 0, 0)))
    expect(red[1]).toBeGreaterThan(90); expect(red[2]).toBeGreaterThan(90); expect(red[0]).toBeLessThan(5)
    // Screen black becomes a mix of all four inks, which is why pure black has a rule of its own.
    expect(percent(e.cmyk(Uint8Array.of(0, 0, 0))).filter((v) => v > 30).length).toBe(4)
    e.close()
  })
  it('knows which colours the press cannot reach', async () => {
    const e = new ColorEngine(await lcms(), profile('fogra39'), 'relative')
    const [grey, white, black, green, violet] = e.shift(Uint8Array.of(128, 128, 128, 255, 255, 255, 0, 0, 0, 0, 255, 0, 113, 0, 214))
    for (const v of [grey, white, black]) expect(v).toBeLessThan(GAMUT_LIMIT)
    for (const v of [green, violet]) expect(v).toBeGreaterThan(GAMUT_LIMIT * 2)
    e.close()
  })
  it('works with every profile that comes along and refuses others', async () => {
    const cms = await lcms()
    for (const id of ['fogra39', 'fogra47', 'crpc6']) expect(readProfile(cms, profile(id)).space).toBe('CMYK')
    expect(() => new ColorEngine(cms, profile('srgb'), 'relative')).toThrow('not for CMYK')
    expect(() => readProfile(cms, new Uint8Array(200))).toThrow('not a colour profile')
  })
  it('writes four-ink JPEG files', () => {
    const px = new Uint8Array(20 * 13 * 4).map((_, i) => (i % 4 === 3 ? 0 : (i * 3) % 256)), out = encodeJpeg(px, 20, 13, 4, 92)
    expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xdb])
    expect([...out.subarray(-2)]).toEqual([0xff, 0xd9])
  })
})
