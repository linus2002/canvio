import { classRegistry, filters, type TWebGLUniformLocationMap } from 'fabric'
import type { ImageAdjustments } from '@/types'
import { Detail, Finish, Gauss, Motion, Outline, WHOLE, Warp, Adjust, Sharpen, colorsOf, defaultsOf, detailOf, finishOf, gaussOf, motionOf, name, numbersOf, outlineOf, rgb, sourceOf, tilesOf, tone, warpOf, type Frame, type Spec, type Values } from './specs'
import { NOISE, bitmap } from './textures'

/* The photo effects as filters of the canvas library. What each one does is in specs.ts. */

interface Pipeline { context: WebGLRenderingContext; filterBackend: { getCachedTexture(id: string, source: TexImageSource, filter?: number): WebGLTexture | null } }

function define(spec: Spec) {
  const numbers = numbersOf(spec), colors = Object.keys(spec.colors ?? {}), tiles = tilesOf(spec)
  class Effect extends filters.BaseFilter<string, Values> {
    static type = spec.type
    static defaults = defaultsOf(spec)
    static uniformLocations = [...numbers.map(name), ...colors.map(tone), ...Array.from({ length: tiles }, (_, i) => `uTile${i}`)]
    private get values(): Values { return this as unknown as Values }
    private get sent(): Values { return { ...this.values, ...spec.derive?.(this.values) } }
    protected getFragmentSource(): string { return sourceOf(spec) }
    applyToWebGL(o: Parameters<filters.BaseFilter<string, Values>['applyToWebGL']>[0]): void {
      const { context: gl, filterBackend } = o as unknown as Pipeline, list = spec.tiles?.(this.values) ?? []
      // Without a picture of its own an effect gets the noise, which its amount of zero then hides.
      list.forEach((t, i) => { const tile = t ?? NOISE, tex = filterBackend.getCachedTexture(`canvio-${tile.id}`, bitmap(tile)); if (tex) this.bindAdditionalTexture(gl, tex, gl.TEXTURE1 + i) })
      super.applyToWebGL(o)
      list.forEach((_, i) => this.unbindAdditionalTexture(gl, gl.TEXTURE1 + i))
    }
    sendUniformData(gl: WebGLRenderingContext, loc: TWebGLUniformLocationMap): void {
      const v = this.sent
      for (const k of numbers) gl.uniform1f(loc[name(k)], Number(v[k]))
      for (const k of colors) gl.uniform3fv(loc[tone(k)], rgb(v[k]))
      for (let i = 0; i < tiles; i++) gl.uniform1i(loc[`uTile${i}`], i + 1)
    }
    applyTo2d({ imageData }: { imageData: ImageData }): void { spec.cpu(imageData, this.sent) }
    isNeutralState(): boolean { return spec.amounts.every((k) => !this.values[k]) }
  }
  classRegistry.setClass(Effect)
  return Effect
}

const AdjustStep = define(Adjust), SharpenStep = define(Sharpen), DetailStep = define(Detail), GaussStep = define(Gauss), MotionStep = define(Motion), FinishStep = define(Finish), WarpStep = define(Warp), OutlineStep = define(Outline)
type Size = { width: number; height: number }

export const colorFilter = (a: ImageAdjustments) => new AdjustStep(colorsOf(a) as unknown as Values)
export const sharpenFilter = (a: ImageAdjustments) => new SharpenStep({ amount: a.sharpness })
export const detailFilter = (a: ImageAdjustments) => new DetailStep(detailOf(a))
export const gaussFilters = (a: ImageAdjustments, size: Size) => gaussOf(a, size).map((v) => new GaussStep(v))
export const motionFilter = (a: ImageAdjustments, size: Size) => new MotionStep(motionOf(a, size))
export const warpFilter = (a: ImageAdjustments) => new WarpStep(warpOf(a))
export const finishFilter = (a: ImageAdjustments, f: Frame = WHOLE) => new FinishStep(finishOf(a, f))
export const outlineFilter = (a: ImageAdjustments) => new OutlineStep(outlineOf(a))
