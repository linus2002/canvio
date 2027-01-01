import { classRegistry, filters, type TWebGLUniformLocationMap } from 'fabric'
import type { ImageAdjustments } from '@/types'

export const NEUTRAL: ImageAdjustments = {
  brightness: 0, contrast: 0, saturation: 0, exposure: 0, temperature: 0, tint: 0,
  highlights: 0, shadows: 0, grayscale: 0, sepia: 0, blur: 0, sharpness: 0,
}

type ColorAdjustments = Omit<ImageAdjustments, 'blur' | 'sharpness'>
const KEYS = Object.keys(NEUTRAL).filter((k) => k !== 'blur' && k !== 'sharpness') as (keyof ColorAdjustments)[]
const uniform = (k: string) => `u${k[0].toUpperCase()}${k.slice(1)}`

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The CPU twin of the shader below; keep the two in step. */
export function adjustPixels(data: Uint8ClampedArray, a: ColorAdjustments): void {
  const gain = 2 ** a.exposure
  const slope = a.contrast >= 0 ? 1 + a.contrast * 1.5 : 1 + a.contrast * 0.8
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
    if (a.sepia) {
      const sr = r * 0.393 + g * 0.769 + b * 0.189, sg = r * 0.349 + g * 0.686 + b * 0.168, sb = r * 0.272 + g * 0.534 + b * 0.131
      r += (sr - r) * a.sepia; g += (sg - g) * a.sepia; b += (sb - b) * a.sepia
    }
    data[i] = r * 255; data[i + 1] = g * 255; data[i + 2] = b * 255
  }
}

/** All colour adjustments in a single pass, on the GPU when WebGL is available. */
export class AdjustFilter extends filters.BaseFilter<'CanvioAdjust', ColorAdjustments> {
  static type = 'CanvioAdjust'
  static defaults = Object.fromEntries(KEYS.map((k) => [k, 0]))
  static uniformLocations = KEYS.map(uniform)

  private get values(): ColorAdjustments {
    return this as unknown as ColorAdjustments
  }

  protected getFragmentSource(): string {
    return `
      precision highp float;
      uniform sampler2D uTexture;
      ${KEYS.map((k) => `uniform float ${uniform(k)};`).join('\n')}
      varying vec2 vTexCoord;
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
        vec3 s = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
        c = mix(c, s, uSepia);
        gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
      }`
  }

  applyTo2d({ imageData }: { imageData: ImageData }): void {
    adjustPixels(imageData.data, this.values)
  }

  sendUniformData(gl: WebGLRenderingContext, loc: TWebGLUniformLocationMap): void {
    for (const k of KEYS) gl.uniform1f(loc[uniform(k)], this.values[k])
  }

  isNeutralState(): boolean {
    return KEYS.every((k) => this.values[k] === 0)
  }
}
classRegistry.setClass(AdjustFilter)

/** Reach of the sharpening halo, so a large photo looks as crisp as a small one once it is on the page. */
const reach = (w: number, h: number) => Math.max(1, Math.round(Math.max(w, h) / 1600))

/** The CPU twin of the shader below: pushes each pixel away from the average of its neighbours. */
export function sharpenPixels(data: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const from = new Uint8ClampedArray(data), r = reach(w, h), k = amount * 2
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - r) * w, down = Math.min(h - 1, y + r) * w, row = y * w
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4, l = (row + Math.max(0, x - r)) * 4, rt = (row + Math.min(w - 1, x + r)) * 4, u = (up + x) * 4, d = (down + x) * 4
      for (let c = 0; c < 3; c++) data[i + c] = from[i + c] + k * (from[i + c] - (from[l + c] + from[rt + c] + from[u + c] + from[d + c]) / 4)
    }
  }
}

export class SharpenFilter extends filters.BaseFilter<'CanvioSharpen', { amount: number }> {
  static type = 'CanvioSharpen'
  static defaults = { amount: 0 }
  static uniformLocations = ['uAmount']
  declare amount: number

  protected getFragmentSource(): string {
    return `
      precision highp float;
      uniform sampler2D uTexture;
      uniform float uStepW;
      uniform float uStepH;
      uniform float uAmount;
      varying vec2 vTexCoord;
      void main() {
        vec4 tex = texture2D(uTexture, vTexCoord);
        float r = max(1.0, floor(1.0 / min(uStepW, uStepH) / 1600.0 + 0.5));
        vec2 dx = vec2(uStepW * r, 0.0), dy = vec2(0.0, uStepH * r);
        vec3 near = (texture2D(uTexture, vTexCoord - dx).rgb + texture2D(uTexture, vTexCoord + dx).rgb + texture2D(uTexture, vTexCoord - dy).rgb + texture2D(uTexture, vTexCoord + dy).rgb) / 4.0;
        vec3 c = tex.rgb + uAmount * 2.0 * (tex.rgb - near);
        gl_FragColor = vec4(clamp(c, 0.0, 1.0) * step(0.001, tex.a), tex.a);
      }`
  }

  applyTo2d({ imageData: { data, width, height } }: { imageData: ImageData }): void { sharpenPixels(data, width, height, this.amount) }
  sendUniformData(gl: WebGLRenderingContext, loc: TWebGLUniformLocationMap): void { gl.uniform1f(loc.uAmount, this.amount) }
  isNeutralState(): boolean { return this.amount === 0 }
}
classRegistry.setClass(SharpenFilter)

/** Colour first, then sharpening, then blur. Neutral steps are left out. */
export function filtersFor({ blur, sharpness, ...color }: ImageAdjustments): filters.BaseFilter<string>[] {
  const list: { isNeutralState(): boolean }[] = [new AdjustFilter(color), new SharpenFilter({ amount: sharpness })]
  return [...list.filter((f) => !f.isNeutralState()), ...(blur > 0 ? [new filters.Blur({ blur: blur * 0.5 })] : [])] as filters.BaseFilter<string>[]
}

export const FILTER_PRESETS: { id: string; name: string; adjust: Partial<ImageAdjustments> }[] = [
  { id: 'none', name: 'Original', adjust: {} },
  { id: 'bright', name: 'Daylight', adjust: { exposure: 0.2, saturation: 0.15, shadows: 0.2, temperature: 0.08 } },
  { id: 'warm', name: 'Amber', adjust: { temperature: 0.4, saturation: 0.1, contrast: 0.05, highlights: -0.15 } },
  { id: 'cool', name: 'Harbor', adjust: { temperature: -0.35, contrast: 0.1, saturation: -0.05 } },
  { id: 'vivid', name: 'Market', adjust: { saturation: 0.5, contrast: 0.18 } },
  { id: 'faded', name: 'Linen', adjust: { contrast: -0.3, saturation: -0.3, shadows: 0.35, temperature: 0.1 } },
  { id: 'dusk', name: 'Dusk', adjust: { tint: 0.4, temperature: -0.1, exposure: -0.12, contrast: 0.1 } },
  { id: 'fern', name: 'Fern', adjust: { tint: -0.35, saturation: -0.1, contrast: 0.08 } },
  { id: 'mono', name: 'Mono', adjust: { grayscale: 1, contrast: 0.1 } },
  { id: 'noir', name: 'Ink', adjust: { grayscale: 1, contrast: 0.55, shadows: -0.2 } },
  { id: 'sepia', name: 'Archive', adjust: { sepia: 0.75, contrast: -0.08 } },
  { id: 'soft', name: 'Haze', adjust: { exposure: 0.12, contrast: -0.2, blur: 0.02, highlights: 0.2 } },
]
