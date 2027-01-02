import { combined } from '@/editor/images/looks'
import { Gauss, Key, NEUTRAL, WHOLE, defaultsOf, name, numbersOf, rgb, sourceOf, stepsFor, tilesOf, tone, type Frame, type Spec, type Step, type Values } from '@/editor/images/specs'
import { NOISE, bitmap } from '@/editor/images/textures'
import type { VideoGrade } from '@/types'
import type { Picture } from './compositor'

/* Puts filters, effects and green screens on the frames of a video. Runs on the graphics card, and in plain code where
   there is none. It works the same on the page and in the export worker. */

const VERTEX = 'attribute vec2 aSpot; varying vec2 vTexCoord; uniform float uWay; void main() { vTexCoord = aSpot; gl_Position = vec4((aSpot * 2.0 - 1.0) * vec2(1.0, uWay), 0.0, 1.0); }'
/** The last step: opacity goes into the colours, because that is what a canvas expects. */
const Out: Spec = { type: 'Out', numbers: [], amounts: [], glsl: 'void main() { vec4 c = texture2D(uTexture, vTexCoord); gl_FragColor = vec4(c.rgb * c.a, c.a); }', cpu: () => undefined }

interface Program { program: WebGLProgram; at: (k: string) => WebGLUniformLocation | null }
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
const canvasOf = (w: number, h: number): AnyCanvas => { if (typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

class Card {
  readonly canvas = canvasOf(1, 1)
  readonly gl: WebGLRenderingContext
  readonly most: number
  private programs = new Map<string, Program>()
  private tiles = new Map<string, WebGLTexture>()
  private input: WebGLTexture
  private turns: { texture: WebGLTexture; buffer: WebGLFramebuffer }[] = []
  private size = ''
  constructor() {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null
    if (!gl) throw new Error('No WebGL')
    this.gl = gl
    this.most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.input = this.texture()
  }
  private texture(): WebGLTexture {
    const { gl } = this, t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }
  private programOf(s: Spec): Program {
    let p = this.programs.get(s.type)
    if (!p) {
      const { gl } = this, program = gl.createProgram()!
      for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, sourceOf(s)]] as const) { const sh = gl.createShader(kind)!; gl.shaderSource(sh, text); gl.compileShader(sh); gl.attachShader(program, sh) }
      gl.bindAttribLocation(program, 0, 'aSpot')
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${s.type} did not build: ${gl.getProgramInfoLog(program)}`)
      const places = new Map<string, WebGLUniformLocation | null>()
      p = { program, at: (k) => { if (!places.has(k)) places.set(k, gl.getUniformLocation(program, k)); return places.get(k)! } }
      this.programs.set(s.type, p)
    }
    return p
  }
  private tile(id: string, source: TexImageSource): WebGLTexture {
    let t = this.tiles.get(id)
    if (!t) { const { gl } = this; t = this.texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); this.tiles.set(id, t) }
    return t
  }

  run(source: TexImageSource, steps: Step[], w: number, h: number): AnyCanvas | null {
    const { gl } = this
    if (gl.isContextLost()) return null
    if (this.size !== `${w}:${h}`) {
      this.size = `${w}:${h}`
      this.canvas.width = w; this.canvas.height = h
      for (const t of this.turns) { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.buffer) }
      this.turns = [0, 1].map(() => {
        const texture = this.texture(), buffer = gl.createFramebuffer()!
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
        return { texture, buffer }
      })
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.input)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.disable(gl.BLEND)
    gl.viewport(0, 0, w, h)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    let from = this.input
    const list = [...steps, { spec: Out, values: {} }]
    list.forEach(({ spec, values }, i) => {
      const last = i === list.length - 1, p = this.programOf(spec), v: Values = { ...defaultsOf(spec), ...values }, sent: Values = { ...v, ...spec.derive?.(v) }
      gl.useProgram(p.program)
      const tiles = tilesOf(spec) ? spec.tiles!(v) : []
      tiles.forEach((t, n) => { const use = t ?? NOISE; gl.activeTexture(gl.TEXTURE1 + n); gl.bindTexture(gl.TEXTURE_2D, this.tile(use.id, bitmap(use))); gl.uniform1i(p.at(`uTile${n}`), n + 1) })
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, from)
      gl.uniform1i(p.at('uTexture'), 0)
      gl.uniform1f(p.at('uStepW'), 1 / w); gl.uniform1f(p.at('uStepH'), 1 / h)
      // Everything is worked out upside down compared to a canvas, which counts from the bottom.
      gl.uniform1f(p.at('uWay'), last ? -1 : 1)
      for (const k of numbersOf(spec)) gl.uniform1f(p.at(name(k)), Number(sent[k]) || 0)
      for (const k of Object.keys(spec.colors ?? {})) gl.uniform3fv(p.at(tone(k)), rgb(sent[k]))
      gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : this.turns[i % 2].buffer)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      from = this.turns[i % 2].texture
    })
    return gl.isContextLost() ? null : this.canvas
  }
}

let card: Card | null | undefined
/** Plain code is far slower, so it works on a smaller picture. */
const PLAIN_EDGE = 720
let plain: AnyCanvas | undefined

/** Runs `steps` over a picture. The result is only good until the next call, so draw it right away. */
export function run(pic: Picture, stepsAt: (size: { width: number; height: number }) => Step[], width: number, height: number): Picture {
  let k = Math.min(1, 4096 / Math.max(width, height))
  if (card !== null) {
    if (card?.gl.isContextLost()) card = undefined
    try {
      card ??= new Card()
      k = Math.min(1, card.most / Math.max(width, height))
      const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k)), out = card.run(pic.source as TexImageSource, stepsAt({ width: w, height: h }), w, h)
      if (out) return { source: out, width: w, height: h }
    } catch (e) { console.warn('Video effects run without the graphics card', e); card = null }
  }
  k = Math.min(1, PLAIN_EDGE / Math.max(width, height))
  const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k))
  plain ??= canvasOf(w, h)
  plain.width = w; plain.height = h
  const ctx = plain.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  ctx.drawImage(pic.source, 0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h)
  for (const { spec, values } of stepsAt({ width: w, height: h })) { const v = { ...defaultsOf(spec), ...values }; spec.cpu(img, { ...v, ...spec.derive?.(v) }) }
  ctx.putImageData(img, 0, 0)
  return { source: plain, width: w, height: h }
}
/** For tests: leaves the graphics card out. */
export const withoutCard = (off: boolean): void => { card = off ? null : undefined }

export const isGraded = (g: VideoGrade): boolean => !!(g.key || g.look || (g.adjust && Object.values(g.adjust).some((v) => typeof v === 'number' && v)))

/** A frame with its green screen, filter and effects. `shown` is the part that can be seen, which corners and gradients follow. */
export function graded(pic: Picture, g: VideoGrade, width: number, height: number, time: number, shown: Frame = WHOLE): Picture {
  if (!isGraded(g)) return pic
  const a = combined({ ...NEUTRAL, ...g.adjust }, g.look, g.lookAmount ?? 1)
  return run(pic, (size) => {
    const steps = stepsFor(a, size, shown)
    // Grain changes twelve times a second, like film. The same moment always looks the same.
    for (const s of steps) if (s.values.grain || s.values.noise) s.values.seed = (Math.floor(time * 12) % 97) + 1
    return g.key ? [{ spec: Key, values: { on: 1, keyColor: g.key.color, tolerance: g.key.tolerance, softness: g.key.softness, spill: g.key.spill } }, ...steps] : steps
  }, width, height)
}

/** `amount` is how far the blur reaches, as a share of the longer side. */
export const blurred = (pic: Picture, amount: number, width: number, height: number): Picture =>
  run(pic, (s) => { const d = amount * Math.max(s.width, s.height); return d > 0.3 ? [{ spec: Gauss, values: { dx: d, dy: 0 } }, { spec: Gauss, values: { dx: 0, dy: d } }] : [] }, width, height)
