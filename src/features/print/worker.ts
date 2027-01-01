import { zlibSync } from 'fflate'
import wasm from './lcms/lcms.wasm?url'
import { ColorEngine, GAMUT_LIMIT, loadLcms } from './engine'
import { encodeJpeg } from './jpeg'

/* Colour conversion and packing of pictures, away from the window so it stays usable. One job at a time, in order. */

export type Job =
  | { type: 'start'; profile: ArrayBuffer | null; intent: 'relative' | 'perceptual' }
  /** A picture for a PDF. `quality` 0 keeps every pixel as it is. */
  | { type: 'image'; pixels: ArrayBuffer; width: number; height: number; quality: number }
  /** How a page looks in print. `mark` paints what the press cannot reach. */
  | { type: 'proof'; pixels: ArrayBuffer; mark: boolean }
  | { type: 'pack'; data: ArrayBuffer }
export interface ImageDone { data: Uint8Array; filter: 'DCTDecode' | 'FlateDecode'; channels: 3 | 4; mask: Uint8Array | null; whole: number; outside: number }

let engine: ColorEngine | null = null
const WARNING = [0, 200, 120]

const jobs = {
  async start(m: Extract<Job, { type: 'start' }>) {
    engine?.close()
    engine = null
    if (m.profile) engine = new ColorEngine(await loadLcms({ locateFile: () => wasm }), new Uint8Array(m.profile), m.intent)
    return true
  },
  image(m: Extract<Job, { type: 'image' }>): ImageDone {
    const px = new Uint8Array(m.pixels), n = m.width * m.height, rgb = new Uint8Array(n * 3)
    let clear = false
    for (let i = 0, a = 0, b = 0; i < n; i++, a += 4) { rgb[b++] = px[a]; rgb[b++] = px[a + 1]; rgb[b++] = px[a + 2]; if (px[a + 3] < 255) clear = true }
    let mask: Uint8Array | null = null
    if (clear) { mask = new Uint8Array(n); for (let i = 0; i < n; i++) mask[i] = px[i * 4 + 3] }
    const channels = engine ? 4 as const : 3 as const, out = engine ? engine.cmyk(rgb) : rgb
    // Out of reach is counted on a sample; the exact share does not matter.
    let outside = 0
    if (engine) {
      const step = Math.max(1, Math.floor(n / 20000)), c = Math.floor(n / step), some = new Uint8Array(c * 3)
      for (let i = 0; i < c; i++) some.set(rgb.subarray(i * step * 3, i * step * 3 + 3), i * 3)
      for (const d of engine.shift(some)) if (d > GAMUT_LIMIT) outside++
      outside /= Math.max(1, c)
    }
    const data = m.quality ? encodeJpeg(out, m.width, m.height, channels, m.quality) : zlibSync(out, { level: 6 })
    return { data, filter: m.quality ? 'DCTDecode' : 'FlateDecode', channels, mask: mask && zlibSync(mask, { level: 6 }), whole: n, outside }
  },
  proof(m: Extract<Job, { type: 'proof' }>) {
    const px = new Uint8Array(m.pixels), n = px.length / 4, rgb = new Uint8Array(n * 3)
    for (let i = 0; i < n; i++) { rgb[i * 3] = px[i * 4]; rgb[i * 3 + 1] = px[i * 4 + 1]; rgb[i * 3 + 2] = px[i * 4 + 2] }
    if (!engine) return { pixels: px, outside: 0 }
    const inks = engine.cmyk(rgb), seen = engine.screen(inks), far = engine.shift(rgb, inks)
    let outside = 0
    for (let i = 0; i < n; i++) {
      const bad = far[i] > GAMUT_LIMIT
      if (bad) outside++
      for (let c = 0; c < 3; c++) px[i * 4 + c] = m.mark && bad ? WARNING[c] : seen[i * 3 + c]
    }
    return { pixels: px, outside: outside / n }
  },
  pack: (m: Extract<Job, { type: 'pack' }>) => zlibSync(new Uint8Array(m.data), { level: 6 }),
}

const send = postMessage as (m: unknown, move?: Transferable[]) => void
let line: Promise<void> = Promise.resolve()
self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => {
  line = line.then(async () => {
    try {
      const done = await (jobs[job.type] as (j: Job) => unknown)(job)
      const move = done instanceof Uint8Array ? [done.buffer] : [(done as Partial<ImageDone>).data?.buffer, (done as Partial<ImageDone>).mask?.buffer, (done as { pixels?: Uint8Array }).pixels?.buffer].filter((b) => !!b)
      send({ id, done }, move as Transferable[])
    } catch (e) { send({ id, error: e instanceof Error ? e.message : 'The colours could not be converted' }) }
  })
}
