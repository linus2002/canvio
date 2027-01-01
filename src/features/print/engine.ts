import { INTENT_PERCEPTUAL, INTENT_RELATIVE_COLORIMETRIC, TYPE_CMYK_8, TYPE_RGB_8, cmsFLAGS_BLACKPOINTCOMPENSATION, instantiate, type Lcms } from './lcms/lcms'

/* Colour conversion by Little CMS. It knows nothing about the page, so it runs in a worker, in the window and in tests alike. */

const BAND = 1 << 20
/* Lab in 32-bit numbers. The bindings reserve too little memory for the 64-bit kind, which then overwrites the engine's own data. */
const TYPE_Lab_FLT = (1 << 22) | (10 << 16) | (3 << 3) | 4
export type Lab = [number, number, number]

let code: Promise<Lcms> | undefined
export const loadLcms = (from: Parameters<typeof instantiate>[0]): Promise<Lcms> => (code ??= instantiate(from).catch((e) => { code = undefined; throw e }))

/** What a profile file says about itself, or why it cannot be used here. */
export function readProfile(cms: Lcms, data: Uint8Array): { name: string; space: string } {
  // "acsp" at byte 36 marks every ICC profile.
  if (data.length < 132 || String.fromCharCode(...data.subarray(36, 40)) !== 'acsp') throw new Error('This is not a colour profile')
  const p = cms.cmsOpenProfileFromMem(data, data.length)
  if (!p) throw new Error('This colour profile is damaged')
  try {
    return { name: cms.cmsGetProfileInfoASCII(p, 0, 'en', 'US').replace(/[^\x20-\x7e]/g, '').trim() || 'Unnamed profile', space: cms.cmsGetColorSpaceASCII(p).trim() }
  } finally { cms.cmsCloseProfile(p) }
}

const linear = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
const curve = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389 / 27 + 16) / 116)
/** sRGB to Lab as printers use it, with the D50 white of ICC profiles. */
export function labOf(r: number, g: number, b: number): Lab {
  const R = linear[r], G = linear[g], B = linear[b]
  const x = curve((0.4360747 * R + 0.3850649 * G + 0.1430804 * B) / 0.9642), y = curve(0.2225045 * R + 0.7168786 * G + 0.0606169 * B), z = curve((0.0139322 * R + 0.0971045 * G + 0.7141733 * B) / 0.8251)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** Differences up to this are hard to see side by side on paper. */
export const GAMUT_LIMIT = 6

export class ColorEngine {
  private profile: number
  private rgb: number
  private lab: number
  private made = new Map<string, number>()
  /** The darkest the press gets, which black on screen is moved to. */
  private darkest: number

  constructor(private cms: Lcms, data: Uint8Array, private intent: 'relative' | 'perceptual') {
    if (readProfile(cms, data).space !== 'CMYK') throw new Error('This colour profile is not for CMYK printing')
    this.profile = cms.cmsOpenProfileFromMem(data, data.length)
    this.rgb = cms.cmsCreate_sRGBProfile()
    this.lab = cms.cmsCreateLab4Profile()
    this.darkest = this.toLab(this.cmyk(Uint8Array.of(0, 0, 0)))[0]
  }

  private transform(name: 'out' | 'back' | 'lab'): number {
    const known = this.made.get(name)
    if (known) return known
    const how = this.intent === 'perceptual' ? INTENT_PERCEPTUAL : INTENT_RELATIVE_COLORIMETRIC
    const t = name === 'out' ? this.cms.cmsCreateTransform(this.rgb, TYPE_RGB_8, this.profile, TYPE_CMYK_8, how, cmsFLAGS_BLACKPOINTCOMPENSATION)
      : name === 'back' ? this.cms.cmsCreateTransform(this.profile, TYPE_CMYK_8, this.rgb, TYPE_RGB_8, INTENT_RELATIVE_COLORIMETRIC, 0)
        : this.cms.cmsCreateTransform(this.profile, TYPE_CMYK_8, this.lab, TYPE_Lab_FLT, INTENT_RELATIVE_COLORIMETRIC, 0)
    if (!t) throw new Error('This colour profile cannot be used for this')
    this.made.set(name, t)
    return t
  }

  /** In bands, so a large photo does not need its size again in the engine's own memory. */
  private run(name: 'out' | 'back', px: Uint8Array, from: number, to: number): Uint8Array {
    const n = px.length / from, out = new Uint8Array(n * to), t = this.transform(name)
    for (let i = 0; i < n; i += BAND) { const c = Math.min(BAND, n - i); out.set(this.cms.cmsDoTransform(t, px.subarray(i * from, (i + c) * from), c), i * to) }
    return out
  }
  /** Ink amounts from 0 to 255 for every pixel. */
  cmyk(rgb: Uint8Array): Uint8Array { return this.run('out', rgb, 3, 4) }
  /** What those inks look like on a screen. */
  screen(cmyk: Uint8Array): Uint8Array { return this.run('back', cmyk, 4, 3) }
  toLab(cmyk: Uint8Array): Float32Array { return this.cms.cmsDoTransform(this.transform('lab'), cmyk, cmyk.length / 4) }

  /** How far a colour moves when it is printed. Dark tones are compared with the black the press can reach. */
  shift(rgb: Uint8Array, cmyk = this.cmyk(rgb)): Float32Array {
    const n = rgb.length / 3, out = new Float32Array(n)
    for (let at = 0; at < n; at += BAND) {
      const c = Math.min(BAND, n - at), lab = this.toLab(cmyk.subarray(at * 4, (at + c) * 4))
      for (let i = 0; i < c; i++) {
        const k = (at + i) * 3, [L, a, b] = labOf(rgb[k], rgb[k + 1], rgb[k + 2])
        out[at + i] = Math.hypot(lab[i * 3] - (this.darkest + (L * (100 - this.darkest)) / 100), lab[i * 3 + 1] - a, lab[i * 3 + 2] - b)
      }
    }
    return out
  }

  close(): void {
    for (const t of this.made.values()) this.cms.cmsDeleteTransform(t)
    for (const p of [this.profile, this.rgb, this.lab]) this.cms.cmsCloseProfile(p)
  }
}
