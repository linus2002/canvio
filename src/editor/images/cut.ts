import { classRegistry, filters, getFilterBackend, type TWebGLUniformLocationMap } from 'fabric'
import { assetUrl, loadImageElement } from '@/services/assets'

/* What has been cut away from a photo, kept beside it as a grey picture: white stays, black goes. The photo itself is not
   touched, so anything can be brought back later. */

interface Cut { canvas: HTMLCanvasElement; pixels?: ImageData }
const KEEP = 16
const ready = new Map<string, Cut>()

const remember = (id: string, c: Cut): void => {
  ready.delete(id); ready.set(id, c)
  for (const old of ready.keys()) { if (ready.size <= KEEP) break; ready.delete(old); (getFilterBackend(false) as { evictCachesForKey?(k: string): void } | undefined)?.evictCachesForKey?.(key(old)) }
}
const key = (id: string) => `canvio-cut-${id}`
export const hasCut = (id: string): boolean => ready.has(id)
export const keepCut = (id: string, canvas: HTMLCanvasElement): void => remember(id, { canvas })
/** Gets a cut ready. False when its picture is not on this computer. */
export async function loadCut(id: string): Promise<boolean> {
  if (ready.has(id)) return true
  const url = await assetUrl(id)
  if (!url) return false
  try {
    const img = await loadImageElement(url), c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d')!.drawImage(img, 0, 0)
    remember(id, { canvas: c })
    return true
  } catch { return false }
}
export const cutCanvas = (id: string): HTMLCanvasElement | undefined => ready.get(id)?.canvas

/** Takes the cut out of a photo. The plain code is the twin of the shader. */
export function cutPixels(data: Uint8ClampedArray, w: number, h: number, m: { width: number; height: number; data: Uint8ClampedArray }): void {
  for (let y = 0; y < h; y++) {
    const v = Math.min(m.height - 1, Math.max(0, ((y + 0.5) * m.height) / h - 0.5)), y0 = Math.floor(v), y1 = Math.min(m.height - 1, y0 + 1), ty = v - y0
    for (let x = 0; x < w; x++) {
      const u = Math.min(m.width - 1, Math.max(0, ((x + 0.5) * m.width) / w - 0.5)), x0 = Math.floor(u), x1 = Math.min(m.width - 1, x0 + 1), tx = u - x0, at = (X: number, Y: number) => m.data[(Y * m.width + X) * 4]
      data[(y * w + x) * 4 + 3] *= ((at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) + (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty) / 255
    }
  }
}

type Backend = { getCachedTexture(id: string, source: TexImageSource, filter?: number): WebGLTexture | null }
export class CutFilter extends filters.BaseFilter<'CanvioCut', { assetId: string }> {
  static type = 'CanvioCut'
  static defaults = { assetId: '' }
  static uniformLocations = ['uCut']
  declare assetId: string

  /** A saved photo waits for its cut, so it never shows whole for a moment. */
  static async fromObject({ assetId }: { assetId: string }): Promise<CutFilter> { await loadCut(assetId); return new CutFilter({ assetId }) }
  protected getFragmentSource(): string {
    return `
      precision highp float;
      uniform sampler2D uTexture;
      uniform sampler2D uCut;
      varying vec2 vTexCoord;
      void main() {
        vec4 tex = texture2D(uTexture, vTexCoord);
        float a = tex.a * texture2D(uCut, vTexCoord).r;
        gl_FragColor = vec4(tex.rgb * step(0.001, a), a);
      }`
  }
  applyToWebGL(o: Parameters<filters.BaseFilter<string, object>['applyToWebGL']>[0]): void {
    const { context: gl, filterBackend } = o as unknown as { context: WebGLRenderingContext; filterBackend: Backend }, c = ready.get(this.assetId)
    const tex = c && filterBackend.getCachedTexture(key(this.assetId), c.canvas, gl.LINEAR)
    if (tex) this.bindAdditionalTexture(gl, tex, gl.TEXTURE1)
    super.applyToWebGL(o)
    if (tex) this.unbindAdditionalTexture(gl, gl.TEXTURE1)
  }
  sendUniformData(gl: WebGLRenderingContext, loc: TWebGLUniformLocationMap): void { gl.uniform1i(loc.uCut, 1) }
  applyTo2d({ imageData: { data, width, height } }: { imageData: ImageData }): void {
    const c = ready.get(this.assetId)
    if (c) cutPixels(data, width, height, (c.pixels ??= c.canvas.getContext('2d')!.getImageData(0, 0, c.canvas.width, c.canvas.height)))
  }
  /** Without its picture there is nothing to take out, and the whole photo shows. */
  isNeutralState(): boolean { return !ready.has(this.assetId) }
}
classRegistry.setClass(CutFilter)
