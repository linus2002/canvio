import type { ImageAdjustments, TintMode } from '@/types'
import { parseColor } from '@/utils/color'
import { NOISE, TEXTURES, type Tile } from './textures'

/* What each photo effect does, without saying where it runs. Photos on a page use these through the canvas library and
   videos through a small pipeline of their own, also in the export worker, so nothing here may touch the page.

   Each has a shader and a twin in plain code for computers without WebGL; keep the two in step. Distances follow the
   size of the picture, so a large one looks the same as a small one. Colours are not multiplied by their opacity. */

export type Values = Record<string, number | string>
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Spec {
  type: string
  /** Numbers the shader gets, as `u` and the name. */
  numbers: string[]
  /** Colours, as `c` and the name. */
  colors?: Record<string, string>
  /** Other settings, kept with the effect and not sent. */
  rest?: Values
  /** The effect does nothing while all of these are zero. */
  amounts: string[]
  /** Pictures it reads, as `uTile0` and on. */
  tiles?: (v: Values) => (Tile | null)[]
  derive?: (v: Values) => Record<string, number>
  derived?: string[]
  glsl: string
  cpu: (img: Pixels, v: Values) => void
}

const spec = (type: string, s: Omit<Spec, 'type'>): Spec => ({ type, ...s })

export const rgb = (c: unknown): [number, number, number] => { const p = parseColor(String(c)) ?? { r: 0, g: 0, b: 0 }; return [p.r / 255, p.g / 255, p.b / 255] }
const unit = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, x: number) => { const t = unit((x - a) / (b - a)); return t * t * (3 - 2 * t) }
// `uTexture` is the photo itself.
export const name = (k: string) => (k === 'texture' ? 'uTextureShare' : `u${k[0].toUpperCase()}${k.slice(1)}`), tone = (k: string) => `c${k[0].toUpperCase()}${k.slice(1)}`

export const HEAD = `
  precision highp float;
  uniform sampler2D uTexture;
  uniform float uStepW;
  uniform float uStepH;
  varying vec2 vTexCoord;
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  float edge() { return 1.0 / min(uStepW, uStepH); }
`

/** The start of the shader of an effect: its settings, by the names above. */
export const numbersOf = (s: Spec): string[] => [...s.numbers, ...(s.derived ?? [])]
export const tilesOf = (s: Spec): number => s.tiles?.({ ...s.rest }).length ?? 0
export const sourceOf = (s: Spec): string => `${HEAD}${numbersOf(s).map((k) => `uniform float ${name(k)};`).join('\n')}\n${Object.keys(s.colors ?? {}).map((k) => `uniform vec3 ${tone(k)};`).join('\n')}\n${Array.from({ length: tilesOf(s) }, (_, i) => `uniform sampler2D uTile${i};`).join('\n')}\n${s.glsl}`
export const defaultsOf = (s: Spec): Values => ({ ...Object.fromEntries(s.numbers.map((k) => [k, 0])), ...s.colors, ...s.rest })

/* Colour: every adjustment that looks at one pixel, in a single pass */

export const NEUTRAL: ImageAdjustments = {
  brightness: 0, contrast: 0, saturation: 0, exposure: 0, temperature: 0, tint: 0,
  highlights: 0, shadows: 0, grayscale: 0, sepia: 0, blur: 0, sharpness: 0,
  vibrance: 0, hue: 0, gamma: 0, fade: 0, clarity: 0, glow: 0, gaussian: 0, motion: 0, motionAngle: 0,
  duotone: 0, overlay: 0, gradient: 0, gradientAngle: 0, texture: 0, vignette: 0, grain: 0, noise: 0,
  bulge: 0, swirl: 0, wave: 0, tiltX: 0, tiltY: 0, straighten: 0, outline: 0,
}

const KEYS = ['brightness', 'contrast', 'saturation', 'exposure', 'temperature', 'tint', 'highlights', 'shadows', 'grayscale', 'sepia', 'vibrance', 'hue', 'gamma', 'fade'] as const
type ColorAdjustments = Pick<ImageAdjustments, (typeof KEYS)[number]>
export const colorsOf = (a: ImageAdjustments): ColorAdjustments => Object.fromEntries(KEYS.map((k) => [k, a[k]])) as unknown as ColorAdjustments

/** The CPU twin of the shader below; keep the two in step. */
export function adjustPixels(data: Uint8ClampedArray, a: ColorAdjustments): void {
  const gain = 2 ** a.exposure
  const slope = a.contrast >= 0 ? 1 + a.contrast * 1.5 : 1 + a.contrast * 0.8
  const bend = 2 ** -a.gamma, turn = a.hue * Math.PI, cos = Math.cos(turn), sin = Math.sin(turn) / Math.sqrt(3), rest = (1 - cos) / 3, unit = (v: number) => Math.min(1, Math.max(0, v))
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255
    r = (r * gain + a.brightness * 0.5 - 0.5) * slope + 0.5 + a.temperature * 0.18 + a.tint * 0.08
    g = (g * gain + a.brightness * 0.5 - 0.5) * slope + 0.5 - a.tint * 0.14
    b = (b * gain + a.brightness * 0.5 - 0.5) * slope + 0.5 - a.temperature * 0.18 + a.tint * 0.08
    let l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const lift = a.highlights * 0.35 * smooth(0.4, 1, l) + a.shadows * 0.35 * (1 - smooth(0, 0.6, l))
    r += lift; g += lift; b += lift; l += lift
    const sat = (1 + a.saturation) * (1 - a.grayscale)
    r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat
    if (a.vibrance) {
      // The dull colours move most, so skin and bright areas stay believable.
      const v = 1 + a.vibrance * (1 - unit(Math.max(r, g, b) - Math.min(r, g, b)))
      r = l + (r - l) * v; g = l + (g - l) * v; b = l + (b - l) * v
    }
    if (a.hue) {
      const s = (r + g + b) * rest, hr = r * cos + s + (b - g) * sin, hg = g * cos + s + (r - b) * sin
      b = b * cos + s + (g - r) * sin; r = hr; g = hg
    }
    if (a.sepia) {
      const sr = r * 0.393 + g * 0.769 + b * 0.189, sg = r * 0.349 + g * 0.686 + b * 0.168, sb = r * 0.272 + g * 0.534 + b * 0.131
      r += (sr - r) * a.sepia; g += (sg - g) * a.sepia; b += (sb - b) * a.sepia
    }
    if (a.gamma) { r = unit(r) ** bend; g = unit(g) ** bend; b = unit(b) ** bend }
    if (a.fade) { const k = 1 - a.fade * 0.35, up = a.fade * 0.22; r = unit(r) * k + up; g = unit(g) * k + up; b = unit(b) * k + up }
    data[i] = r * 255; data[i + 1] = g * 255; data[i + 2] = b * 255
  }
}

export const Adjust = spec('CanvioAdjust', {
  numbers: [...KEYS], amounts: [...KEYS],
  glsl: `
    void main() {
        vec4 tex = texture2D(uTexture, vTexCoord);
        vec3 c = tex.rgb * pow(2.0, uExposure) + uBrightness * 0.5;
        float slope = uContrast >= 0.0 ? 1.0 + uContrast * 1.5 : 1.0 + uContrast * 0.8;
        c = (c - 0.5) * slope + 0.5;
        c += vec3(uTemperature * 0.18 + uTint * 0.08, -uTint * 0.14, -uTemperature * 0.18 + uTint * 0.08);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float lift = uHighlights * 0.35 * smoothstep(0.4, 1.0, l) + uShadows * 0.35 * (1.0 - smoothstep(0.0, 0.6, l));
        c += lift; l += lift;
        c = mix(vec3(l), c, (1.0 + uSaturation) * (1.0 - uGrayscale));
        if (uVibrance != 0.0) c = mix(vec3(l), c, 1.0 + uVibrance * (1.0 - clamp(max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), 0.0, 1.0)));
        if (uHue != 0.0) { float t = uHue * 3.14159265; c = c * cos(t) + vec3((c.r + c.g + c.b) * (1.0 - cos(t)) / 3.0) + (c.brg - c.gbr) * sin(t) / sqrt(3.0); }
        vec3 s = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
        c = mix(c, s, uSepia);
        if (uGamma != 0.0) c = pow(clamp(c, 0.0, 1.0), vec3(pow(2.0, -uGamma)));
        if (uFade != 0.0) c = clamp(c, 0.0, 1.0) * (1.0 - uFade * 0.35) + uFade * 0.22;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
      }`,
  cpu: ({ data }, v) => adjustPixels(data, v as unknown as ColorAdjustments),
})

/** Reach of the sharpening halo, so a large photo looks as crisp as a small one once it is on the page. */
const halo = (w: number, h: number) => Math.max(1, Math.round(Math.max(w, h) / 1600))

/** The CPU twin of the shader below: pushes each pixel away from the average of its neighbours. */
export function sharpenPixels(data: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const from = new Uint8ClampedArray(data), r = halo(w, h), k = amount * 2
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - r) * w, down = Math.min(h - 1, y + r) * w, row = y * w
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4, l = (row + Math.max(0, x - r)) * 4, rt = (row + Math.min(w - 1, x + r)) * 4, u = (up + x) * 4, d = (down + x) * 4
      for (let c = 0; c < 3; c++) data[i + c] = from[i + c] + k * (from[i + c] - (from[l + c] + from[rt + c] + from[u + c] + from[d + c]) / 4)
    }
  }
}

export const Sharpen = spec('CanvioSharpen', {
  numbers: ['amount'], amounts: ['amount'],
  glsl: `
    void main() {
        vec4 tex = texture2D(uTexture, vTexCoord);
        float r = max(1.0, floor(1.0 / min(uStepW, uStepH) / 1600.0 + 0.5));
        vec2 dx = vec2(uStepW * r, 0.0), dy = vec2(0.0, uStepH * r);
        vec3 near = (texture2D(uTexture, vTexCoord - dx).rgb + texture2D(uTexture, vTexCoord + dx).rgb + texture2D(uTexture, vTexCoord - dy).rgb + texture2D(uTexture, vTexCoord + dy).rgb) / 4.0;
        vec3 c = tex.rgb + uAmount * 2.0 * (tex.rgb - near);
        gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
      }`,
  cpu: ({ data, width, height }, v) => sharpenPixels(data, width, height, Number(v.amount)),
})

/* Detail: clarity and glow, from the average of 32 points around each pixel */

/** Points spread evenly over a disc. */
const DISC = Array.from({ length: 32 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 32), a = i * 2.39996323; return [r * Math.cos(a), r * Math.sin(a)] as const })
const at = (w: number, h: number, x: number, y: number) => (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4

export const Detail = spec('CanvioDetail', {
  numbers: ['clarity', 'glow'], amounts: ['clarity', 'glow'],
  glsl: `
    void main() {
      vec4 tex = texture2D(uTexture, vTexCoord);
      float r = edge() * 0.018;
      vec3 near = vec3(0.0), light = vec3(0.0); float n = 0.0;
      for (int i = 0; i < 32; i++) {
        float f = float(i), q = sqrt((f + 0.5) / 32.0) * r, a = f * 2.39996323;
        vec4 s = texture2D(uTexture, vTexCoord + vec2(cos(a) * uStepW, sin(a) * uStepH) * q);
        near += s.rgb * s.a; light += s.rgb * s.a * smoothstep(0.45, 0.95, luma(s.rgb)); n += s.a;
      }
      near = n > 0.0 ? near / n : tex.rgb; light = n > 0.0 ? light / n : vec3(0.0);
      float l = luma(tex.rgb), mid = 1.0 - abs(l * 2.0 - 1.0);
      vec3 c = tex.rgb + (l - luma(near)) * uClarity * 1.4 * mid;
      c = 1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - clamp(light * uGlow * 0.9, 0.0, 1.0));
      gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
    }`,
  cpu: ({ data, width: w, height: h }, v) => {
    const from = new Uint8ClampedArray(data), r = Math.max(w, h) * 0.018, clarity = Number(v.clarity), glow = Number(v.glow)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      let nr = 0, ng = 0, nb = 0, lr = 0, lg = 0, lb = 0, n = 0
      for (const [dx, dy] of DISC) {
        const j = at(w, h, x + dx * r, y + dy * r), a = from[j + 3] / 255, R = from[j] / 255, G = from[j + 1] / 255, B = from[j + 2] / 255, k = a * smooth(0.45, 0.95, R * 0.2126 + G * 0.7152 + B * 0.0722)
        nr += R * a; ng += G * a; nb += B * a; lr += R * k; lg += G * k; lb += B * k; n += a
      }
      const own = [from[i] / 255, from[i + 1] / 255, from[i + 2] / 255], l = own[0] * 0.2126 + own[1] * 0.7152 + own[2] * 0.0722, near = n ? (nr * 0.2126 + ng * 0.7152 + nb * 0.0722) / n : l
      const add = (l - near) * clarity * 1.4 * (1 - Math.abs(l * 2 - 1)), light = n ? [lr / n, lg / n, lb / n] : [0, 0, 0]
      for (let c = 0; c < 3; c++) data[i + c] = (1 - (1 - unit(own[c] + add)) * (1 - unit(light[c] * glow * 0.9))) * 255
    }
  },
})

/* Blurs along a line: one pass of a Gaussian, or the trail of something that moves */

const along = (falloff: string) => `
  void main() {
    vec2 d = vec2(uDx * uStepW, uDy * uStepH);
    vec4 sum = vec4(0.0); float n = 0.0;
    for (int i = -20; i <= 20; i++) {
      float f = float(i) / 20.0, k = ${falloff};
      vec4 s = texture2D(uTexture, vTexCoord + d * f);
      sum += vec4(s.rgb * s.a, s.a) * k; n += k;
    }
    gl_FragColor = vec4(sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0), sum.a / n);
  }`
const alongCpu = (falloff: (f: number) => number) => ({ data, width: w, height: h }: Pixels, v: Values) => {
  const from = new Uint8ClampedArray(data), dx = Number(v.dx), dy = Number(v.dy), steps = Array.from({ length: 41 }, (_, i) => { const f = (i - 20) / 20; return [dx * f, dy * f, falloff(f)] as const }), total = steps.reduce((s, x) => s + x[2], 0)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0
    for (const [sx, sy, k] of steps) { const j = at(w, h, x + sx, y + sy), p = (from[j + 3] / 255) * k; r += from[j] * p; g += from[j + 1] * p; b += from[j + 2] * p; a += p }
    const i = (y * w + x) * 4
    data[i] = a ? r / a : 0; data[i + 1] = a ? g / a : 0; data[i + 2] = a ? b / a : 0; data[i + 3] = (a / total) * 255
  }
}
/** `dx` and `dy` are how far it reaches, in pixels of the photo. */
export const Gauss = spec('CanvioGauss', { numbers: ['dx', 'dy'], amounts: ['dx', 'dy'], glsl: along('exp(-4.5 * f * f)'), cpu: alongCpu((f) => Math.exp(-4.5 * f * f)) })
export const Motion = spec('CanvioMotion', { numbers: ['dx', 'dy'], amounts: ['dx', 'dy'], glsl: along('1.0'), cpu: alongCpu(() => 1) })

/* Finish: colour over the photo, texture, dark corners and grain */

const MODES: TintMode[] = ['normal', 'multiply', 'screen', 'overlay', 'soft']
const mode = (m: unknown) => Math.max(0, MODES.indexOf(m as TintMode))
const BLEND = `
  vec3 blend(vec3 a, vec3 b, float m) {
    if (m < 0.5) return b;
    if (m < 1.5) return a * b;
    if (m < 2.5) return 1.0 - (1.0 - a) * (1.0 - b);
    if (m < 3.5) return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
    return (1.0 - 2.0 * b) * a * a + 2.0 * b * a;
  }`
const blend = (a: number, b: number, m: number) => (m === 0 ? b : m === 1 ? a * b : m === 2 ? 1 - (1 - a) * (1 - b) : m === 3 ? (a >= 0.5 ? 1 - 2 * (1 - a) * (1 - b) : 2 * a * b) : (1 - 2 * b) * a * a + 2 * b * a)

export const Finish = spec('CanvioFinish', {
  // `seed` moves the grain, so it lives in a video. The frame is the part of the photo that is not cropped away, so corners and gradients follow what can be seen.
  numbers: ['duotone', 'overlay', 'gradient', 'gradientAngle', 'texture', 'vignette', 'grain', 'noise', 'seed', 'frameX', 'frameY', 'frameW', 'frameH'],
  colors: { duoDark: '#2a0a5e', duoLight: '#ffd9a8', overlayColor: '#ff7a3d', gradientFrom: '#7100d6', gradientTo: '#ff4fcb' },
  rest: { overlayMode: 'soft', gradientMode: 'soft', textureId: 'paper' },
  amounts: ['duotone', 'overlay', 'gradient', 'texture', 'vignette', 'grain', 'noise'],
  tiles: (v) => [NOISE, TEXTURES.find((t) => t.id === v.textureId) ?? null],
  derived: ['overlayBlend', 'gradientBlend', 'textureBlend', 'textureTimes'],
  derive: (v) => { const t = TEXTURES.find((x) => x.id === v.textureId); return { overlayBlend: mode(v.overlayMode), gradientBlend: mode(v.gradientMode), textureBlend: mode(t?.mode), textureTimes: t?.times ?? 0 } },
  glsl: `${BLEND}
    void main() {
      vec4 tex = texture2D(uTexture, vTexCoord);
      vec3 c = tex.rgb;
      vec2 f = (vTexCoord - vec2(uFrameX, uFrameY)) / vec2(uFrameW, uFrameH), px = vTexCoord / vec2(uStepW, uStepH);
      if (uDuotone > 0.0) c = mix(c, mix(cDuoDark, cDuoLight, luma(c)), uDuotone);
      if (uOverlay > 0.0) c = mix(c, blend(c, cOverlayColor, uOverlayBlend), uOverlay);
      if (uGradient > 0.0) { float a = uGradientAngle * 3.14159265; vec2 d = vec2(sin(a), -cos(a)); float t = clamp(dot(f - 0.5, d) / (abs(d.x) + abs(d.y)) + 0.5, 0.0, 1.0); c = mix(c, blend(c, mix(cGradientFrom, cGradientTo, t), uGradientBlend), uGradient); }
      if (uTextureShare > 0.0) { vec2 uv = uTextureTimes > 0.0 ? fract(px / edge() * uTextureTimes) : clamp(f, 0.0, 0.999); c = mix(c, blend(c, texture2D(uTile1, uv).rgb, uTextureBlend), uTextureShare); }
      if (uVignette != 0.0) { float d = smoothstep(0.35, 1.05, length((f - 0.5) * 1.6)); c = uVignette > 0.0 ? c * (1.0 - d * uVignette) : mix(c, vec3(1.0), -d * uVignette); }
      if (uGrain > 0.0 || uNoise > 0.0) { vec3 g = texture2D(uTile0, fract(px / max(1.0, edge() / 1600.0) / 512.0 + vec2(uSeed * 0.381, uSeed * 0.617))).rgb - 0.5; float l = luma(c); c += vec3(g.r) * uGrain * 0.5 * (1.0 - abs(l - 0.5)) + g * uNoise * 0.7; }
      gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
    }`,
  cpu: ({ data, width: w, height: h }, v) => {
    const n = (k: string) => Number(v[k]), [dark, light, over, from, to] = ['duoDark', 'duoLight', 'overlayColor', 'gradientFrom', 'gradientTo'].map((k) => rgb(v[k])), big = Math.max(w, h)
    const a = n('gradientAngle') * Math.PI, dx = Math.sin(a), dy = -Math.cos(a), noise = NOISE.pixels(), t = TEXTURES.find((x) => x.id === v.textureId), tile = n('texture') && t ? t.pixels() : null, size = t?.size ?? 1, fine = Math.max(1, big / 1600), sx = n('seed') * 0.381, sy = n('seed') * 0.617
    const wrap = (x: number) => x - Math.floor(x)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, px = x + 0.5, py = y + 0.5, fx = (px / w - n('frameX')) / n('frameW'), fy = (py / h - n('frameY')) / n('frameH'), c = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]
      const luma = () => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, mix = (k: number, to: (j: number) => number) => { for (let j = 0; j < 3; j++) c[j] += (to(j) - c[j]) * k }
      if (n('duotone') > 0) { const l = luma(); mix(n('duotone'), (j) => dark[j] + (light[j] - dark[j]) * l) }
      if (n('overlay') > 0) mix(n('overlay'), (j) => blend(c[j], over[j], n('overlayBlend')))
      if (n('gradient') > 0) { const s = unit(((fx - 0.5) * dx + (fy - 0.5) * dy) / (Math.abs(dx) + Math.abs(dy)) + 0.5); mix(n('gradient'), (j) => blend(c[j], from[j] + (to[j] - from[j]) * s, n('gradientBlend'))) }
      if (tile) {
        const times = n('textureTimes'), u = times > 0 ? wrap((px / big) * times) : Math.min(0.999, unit(fx)), q = times > 0 ? wrap((py / big) * times) : Math.min(0.999, unit(fy)), k = (Math.floor(q * size) * size + Math.floor(u * size)) * 4
        mix(n('texture'), (j) => blend(c[j], tile[k + j] / 255, n('textureBlend')))
      }
      const vig = n('vignette')
      if (vig) { const d = smooth(0.35, 1.05, Math.hypot(fx - 0.5, fy - 0.5) * 1.6); for (let j = 0; j < 3; j++) c[j] = vig > 0 ? c[j] * (1 - d * vig) : c[j] + (1 - c[j]) * -d * vig }
      if (n('grain') > 0 || n('noise') > 0) {
        const k = (Math.floor(wrap(py / fine / 512 + sy) * 512) * 512 + Math.floor(wrap(px / fine / 512 + sx) * 512)) * 4, soft = n('grain') * 0.5 * (1 - Math.abs(luma() - 0.5)), g = noise[k] / 255 - 0.5
        for (let j = 0; j < 3; j++) c[j] += g * soft + (noise[k + j] / 255 - 0.5) * n('noise') * 0.7
      }
      for (let j = 0; j < 3; j++) data[i + j] = c[j] * 255
    }
  },
})

/* Warp: straightening, perspective and distortions. It always fills the whole photo. */

export const Warp = spec('CanvioWarp', {
  numbers: ['bulge', 'swirl', 'wave', 'tiltX', 'tiltY', 'straighten'], amounts: ['bulge', 'swirl', 'wave', 'tiltX', 'tiltY', 'straighten'],
  glsl: `
    vec4 pick(vec2 p) { return texture2D(uTexture, (clamp(p, vec2(0.0), 1.0 / vec2(uStepW, uStepH) - 1.0) + 0.5) * vec2(uStepW, uStepH)); }
    void main() {
      vec2 size = 1.0 / vec2(uStepW, uStepH), p = vTexCoord - 0.5;
      float a = uTiltX * 0.9, b = uTiltY * 0.9;
      p *= (1.0 - (abs(a) + abs(b)) * 0.5) / (1.0 + a * p.x + b * p.y);
      float t = uStraighten * 0.78539816, s = 1.0 / (cos(t) + max(size.x / size.y, size.y / size.x) * abs(sin(t)));
      vec2 q = p * size * s;
      q = vec2(q.x * cos(t) + q.y * sin(t), q.y * cos(t) - q.x * sin(t));
      float r = min(1.0, length(q) / (min(size.x, size.y) * 0.5)), k = (1.0 - r) * (1.0 - r);
      q *= 1.0 - uBulge * 0.7 * k;
      float w = uSwirl * 4.0 * k;
      q = vec2(q.x * cos(w) - q.y * sin(w), q.y * cos(w) + q.x * sin(w));
      q += vec2(sin(vTexCoord.y * 25.1327412), sin(vTexCoord.x * 25.1327412)) * uWave * 0.03 * edge();
      vec2 at = q + size * 0.5 - 0.5, base = floor(at), f = at - base;
      vec4 c00 = pick(base), c10 = pick(base + vec2(1.0, 0.0)), c01 = pick(base + vec2(0.0, 1.0)), c11 = pick(base + 1.0);
      c00.rgb *= c00.a; c10.rgb *= c10.a; c01.rgb *= c01.a; c11.rgb *= c11.a;
      vec4 c = mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
      gl_FragColor = vec4(c.a > 0.001 ? c.rgb / c.a : vec3(0.0), c.a);
    }`,
  cpu: ({ data, width: w, height: h }, v) => {
    const from = new Uint8ClampedArray(data), place = warp(v as unknown as WarpValues, w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = place(x + 0.5, y + 0.5), sx = p.x - 0.5, sy = p.y - 0.5, bx = Math.floor(sx), by = Math.floor(sy), fx = sx - bx, fy = sy - by, i = (y * w + x) * 4
      let r = 0, g = 0, b = 0, a = 0
      for (const [ox, oy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const j = at(w, h, bx + ox, by + oy), q = (from[j + 3] / 255) * k; r += from[j] * q; g += from[j + 1] * q; b += from[j + 2] * q; a += q }
      data[i] = a > 0.001 ? r / a : 0; data[i + 1] = a > 0.001 ? g / a : 0; data[i + 2] = a > 0.001 ? b / a : 0; data[i + 3] = a * 255
    }
  },
})

type WarpValues = Pick<ImageAdjustments, 'bulge' | 'swirl' | 'wave' | 'tiltX' | 'tiltY' | 'straighten'>
/** Where in the photo the colour at a place of the result comes from. Both in pixels of the photo. */
export function warp(v: WarpValues, w: number, h: number): (x: number, y: number) => { x: number; y: number } {
  const a = v.tiltX * 0.9, b = v.tiltY * 0.9, room = 1 - (Math.abs(a) + Math.abs(b)) * 0.5, t = v.straighten * (Math.PI / 4), cos = Math.cos(t), sin = Math.sin(t), s = 1 / (cos + Math.max(w / h, h / w) * Math.abs(sin)), half = Math.min(w, h) / 2, waves = Math.PI * 8
  return (x, y) => {
    const u = x / w, q = y / h, px = u - 0.5, py = q - 0.5, d = room / (1 + a * px + b * py), ax = px * d * w * s, ay = py * d * h * s
    let rx = ax * cos + ay * sin, ry = ay * cos - ax * sin
    const k = (1 - Math.min(1, Math.hypot(rx, ry) / half)) ** 2, grow = 1 - v.bulge * 0.7 * k, turn = v.swirl * 4 * k, c = Math.cos(turn), n = Math.sin(turn)
    rx *= grow; ry *= grow
    const far = v.wave * 0.03 * Math.max(w, h)
    return { x: rx * c - ry * n + Math.sin(q * waves) * far + w / 2, y: ry * c + rx * n + Math.sin(u * waves) * far + h / 2 }
  }
}

/* Outline: a line around what is left of a cut-out photo */

const RIM = Array.from({ length: 32 }, (_, i) => { const a = (i % 16) * (Math.PI / 8) + (i > 15 ? Math.PI / 16 : 0), r = i > 15 ? 0.55 : 1; return [Math.cos(a) * r, Math.sin(a) * r] as const })
export const Outline = spec('CanvioOutline', {
  numbers: ['outline'], colors: { outlineColor: '#ffffff' }, amounts: ['outline'],
  glsl: `
    void main() {
      vec4 tex = texture2D(uTexture, vTexCoord);
      float r = uOutline * 0.025 * edge(), m = tex.a;
      for (int i = 0; i < 32; i++) {
        float f = float(i), a = mod(f, 16.0) * 0.39269908 + step(15.5, f) * 0.19634954, q = f > 15.5 ? 0.55 : 1.0;
        vec2 p = vTexCoord + vec2(cos(a) * uStepW, sin(a) * uStepH) * r * q;
        if (p.x >= 0.0 && p.y >= 0.0 && p.x <= 1.0 && p.y <= 1.0) m = max(m, texture2D(uTexture, p).a);
      }
      gl_FragColor = m > 0.001 ? vec4((tex.rgb * tex.a + cOutlineColor * m * (1.0 - tex.a)) / (tex.a + m * (1.0 - tex.a)), tex.a + m * (1.0 - tex.a)) : vec4(0.0);
    }`,
  cpu: ({ data, width: w, height: h }, v) => {
    const from = new Uint8ClampedArray(data), r = Number(v.outline) * 0.025 * Math.max(w, h), c = rgb(v.outlineColor)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, a = from[i + 3] / 255
      if (a === 1) continue
      let m = a
      for (const [dx, dy] of RIM) { const sx = Math.round(x + dx * r), sy = Math.round(y + dy * r); if (sx >= 0 && sy >= 0 && sx < w && sy < h) m = Math.max(m, from[(sy * w + sx) * 4 + 3] / 255) }
      const all = a + m * (1 - a)
      for (let j = 0; j < 3; j++) data[i + j] = all ? ((from[i + j] / 255) * a + c[j] * m * (1 - a)) / all * 255 : 0
      data[i + 3] = all * 255
    }
  },
})

/* Green screen: takes one colour away. Only how colourful a pixel is counts, not how bright, so shadows on the screen go
   too. Distances are measured in units of the colour itself: at 1 a grey would go as well. */

const KEY_GREY = 0.06
const chroma = (r: number, g: number, b: number) => [-0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b] as const
export const Key = spec('CanvioKey', {
  numbers: ['on', 'tolerance', 'softness', 'spill'], colors: { keyColor: '#00b140' }, amounts: ['on'],
  glsl: `
    vec2 chroma(vec3 c) { return vec2(dot(c, vec3(-0.168736, -0.331264, 0.5)), dot(c, vec3(0.5, -0.418688, -0.081312))); }
    float far(vec3 c, vec2 k, float size) { return size > ${KEY_GREY} ? distance(chroma(c), k) / size : distance(c, cKeyColor); }
    void main() {
      vec4 tex = texture2D(uTexture, vTexCoord);
      vec2 k = chroma(cKeyColor), dx = vec2(uStepW, 0.0), dy = vec2(0.0, uStepH);
      float size = length(k);
      float d = far(tex.rgb, k, size);
      float near = (d * 2.0 + far(texture2D(uTexture, vTexCoord - dx).rgb, k, size) + far(texture2D(uTexture, vTexCoord + dx).rgb, k, size) + far(texture2D(uTexture, vTexCoord - dy).rgb, k, size) + far(texture2D(uTexture, vTexCoord + dy).rgb, k, size)) / 6.0;
      float a = smoothstep(uTolerance, uTolerance + uSoftness + 0.001, near);
      vec3 c = tex.rgb;
      if (uSpill > 0.0 && size > ${KEY_GREY}) {
        vec2 dir = k / size;
        vec2 m = dir * max(0.0, dot(chroma(c), dir)) * uSpill * (1.0 - smoothstep(0.9, 1.5, d));
        c -= vec3(1.402 * m.y, -0.344136 * m.x - 0.714136 * m.y, 1.772 * m.x);
      }
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a * a);
    }`,
  cpu: ({ data, width: w, height: h }, v) => {
    const from = new Uint8ClampedArray(data), key = rgb(v.keyColor), k = chroma(...key), size = Math.hypot(...k), tol = Number(v.tolerance), soft = Number(v.softness), spill = Number(v.spill)
    const far = (i: number) => { const r = from[i] / 255, g = from[i + 1] / 255, b = from[i + 2] / 255; if (size <= KEY_GREY) return Math.hypot(r - key[0], g - key[1], b - key[2]); const c = chroma(r, g, b); return Math.hypot(c[0] - k[0], c[1] - k[1]) / size }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, d = far(i), near = (d * 2 + far(at(w, h, x - 1, y)) + far(at(w, h, x + 1, y)) + far(at(w, h, x, y - 1)) + far(at(w, h, x, y + 1))) / 6
      if (spill > 0 && size > KEY_GREY) {
        const c = chroma(from[i] / 255, from[i + 1] / 255, from[i + 2] / 255), dx = k[0] / size, dy = k[1] / size, m = Math.max(0, c[0] * dx + c[1] * dy) * spill * (1 - smooth(0.9, 1.5, d)), mx = dx * m, my = dy * m
        data[i] = from[i] - 1.402 * my * 255; data[i + 1] = from[i + 1] + (0.344136 * mx + 0.714136 * my) * 255; data[i + 2] = from[i + 2] - 1.772 * mx * 255
      }
      data[i + 3] = from[i + 3] * smooth(tol, tol + soft + 0.001, near)
    }
  },
})

export interface Frame { x: number; y: number; w: number; h: number }
export const WHOLE: Frame = { x: 0, y: 0, w: 1, h: 1 }

const pick = <K extends keyof ImageAdjustments>(a: ImageAdjustments, keys: K[]) => Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]])) as Values
const reach = (amount: number, share: number, size: { width: number; height: number }) => amount * share * Math.max(size.width, size.height)

export const detailOf = (a: ImageAdjustments): Values => pick(a, ['clarity', 'glow'])
export const gaussOf = (a: ImageAdjustments, size: { width: number; height: number }): Values[] => [{ dx: reach(a.gaussian, 0.06, size), dy: 0 }, { dx: 0, dy: reach(a.gaussian, 0.06, size) }]
export const motionOf = (a: ImageAdjustments, size: { width: number; height: number }): Values => { const d = reach(a.motion, 0.05, size), t = a.motionAngle * (Math.PI / 2); return { dx: Math.cos(t) * d, dy: -Math.sin(t) * d } }
export const warpOf = (a: ImageAdjustments): Values => pick(a, ['bulge', 'swirl', 'wave', 'tiltX', 'tiltY', 'straighten'])
export const finishOf = (a: ImageAdjustments, f: Frame = WHOLE): Values => ({ ...pick(a, ['duotone', 'overlay', 'gradient', 'gradientAngle', 'texture', 'vignette', 'grain', 'noise', 'duoDark', 'duoLight', 'overlayColor', 'overlayMode', 'gradientFrom', 'gradientTo', 'gradientMode', 'textureId']), frameX: f.x, frameY: f.y, frameW: f.w, frameH: f.h })
export const outlineOf = (a: ImageAdjustments): Values => pick(a, ['outline', 'outlineColor'])
/** Whether the result depends on how the photo is cropped. */
export const framed = (a: ImageAdjustments): boolean => !!(a.vignette || a.gradient || a.texture)

/** One effect and what it is set to. */
export interface Step { spec: Spec; values: Values }
/** Everything a picture goes through, in order, without the steps that would change nothing. The same order as on a page. */
export function stepsFor(a: ImageAdjustments, size: { width: number; height: number }, frame: Frame = WHOLE): Step[] {
  const line = (k: number) => [{ dx: k, dy: 0 }, { dx: 0, dy: k }].map((values) => ({ spec: Gauss, values }))
  const all: Step[] = [
    { spec: Adjust, values: colorsOf(a) as unknown as Values }, { spec: Detail, values: detailOf(a) }, { spec: Sharpen, values: { amount: a.sharpness } },
    ...line(reach(a.blur, 0.07, size)), ...gaussOf(a, size).map((values) => ({ spec: Gauss, values })), { spec: Motion, values: motionOf(a, size) },
    { spec: Warp, values: warpOf(a) }, { spec: Finish, values: finishOf(a, frame) }, { spec: Outline, values: outlineOf(a) },
  ]
  return all.filter((s) => s.spec.amounts.some((k) => s.values[k]))
}
