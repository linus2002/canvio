import { getAsset } from '@/services/assets'
import type { PrintSpec, SpotColor } from '@/types/print'
import { parseColor, toHex } from '@/utils/color'
import wasm from './lcms/lcms.wasm?url'
import { ColorEngine, GAMUT_LIMIT, loadLcms, readProfile } from './engine'
import type { ImageDone, Job } from './worker'

export interface ProfileInfo { id: string; name: string; about: string; file: string; condition: string; outline: string }
export const PROFILE_LIST: ProfileInfo[] = [
  { id: 'fogra39', name: 'Coated FOGRA39', about: 'Glossy and matt coated paper. The usual choice in Europe and Asia.', file: 'fogra39.icc', condition: 'FOGRA39', outline: 'FOGRA39L Coated, ISO 12647-2' },
  { id: 'fogra47', name: 'Uncoated FOGRA47', about: 'Uncoated paper, such as letterheads. Adds about 8 MB to a PDF.', file: 'fogra47.icc', condition: 'FOGRA47', outline: 'Uncoated FOGRA47L, ISO 12647-2' },
  { id: 'crpc6', name: 'Coated GRACoL 2013 (CRPC6)', about: 'Coated paper in the Americas. Adds about 3 MB to a PDF.', file: 'crpc6.icc', condition: 'CGATS21_CRPC6', outline: 'GRACoL 2013, CGATS.21-2 CRPC6' },
]
export const profileName = (c: PrintSpec['color']): string => PROFILE_LIST.find((p) => p.id === c.profile)?.name ?? (c.profileName || 'Your profile')

const files = new Map<string, Promise<Uint8Array>>()
/** The bytes of a profile. Kept, because settings, previews and downloads all ask for it. */
export function profileData(id: string): Promise<Uint8Array> {
  const known = files.get(id)
  if (known) return known
  const load = (async () => {
    if (id.startsWith('asset:')) {
      const a = await getAsset(id.slice(6))
      if (!a) throw new Error('The colour profile of this design is missing. Choose another one in the print settings.')
      return new Uint8Array(await a.blob.arrayBuffer())
    }
    const r = await fetch(`${import.meta.env.BASE_URL}profiles/${id === 'srgb' ? 'srgb.icc' : PROFILE_LIST.find((p) => p.id === id)?.file ?? 'fogra39.icc'}`)
    if (!r.ok) throw new Error('The colour profile could not be loaded. Check your connection and try again.')
    return new Uint8Array(await r.arrayBuffer())
  })()
  files.set(id, load)
  load.catch(() => files.delete(id))
  return load
}

const lcms = () => loadLcms({ locateFile: () => wasm })
/** Tries a profile with real colours. Gives its name, or says why it cannot be used. */
export async function testProfile(data: Uint8Array): Promise<string> {
  const cms = await lcms(), { name } = readProfile(cms, data), e = new ColorEngine(cms, data, 'relative')
  try { e.shift(new Uint8Array([200, 40, 90])) } finally { e.close() }
  return name
}

let engine: { key: string; made: Promise<ColorEngine> } | null = null
/** For single colours, where waiting for the worker would be slower than the sum. */
export function engineFor(c: Pick<PrintSpec['color'], 'profile' | 'intent'>): Promise<ColorEngine> {
  const key = `${c.profile}|${c.intent}`
  if (engine?.key === key) return engine.made
  const old = engine
  const made = (async () => { const e = new ColorEngine(await lcms(), await profileData(c.profile), c.intent); void old?.made.then((x) => setTimeout(() => x.close(), 5000), () => undefined); return e })()
  engine = { key, made }
  made.catch(() => { if (engine?.made === made) engine = null })
  return made
}

export type Ink = [number, number, number, number]
/** Full black for letters and lines, and a deeper one for areas. 240% ink in all, which coated and uncoated paper can take. */
export const PURE_BLACK: Ink = [0, 0, 0, 1], RICH_BLACK: Ink = [0.6, 0.4, 0.4, 1]

const isBlack = (r: number, g: number, b: number) => r === 0 && g === 0 && b === 0
/** What a colour is printed with. `large` is for areas, which look washed out in black ink alone. */
export function inkOf(e: ColorEngine, c: PrintSpec['color'], [r, g, b]: [number, number, number], large = false): Ink {
  if (isBlack(r, g, b) && c.black !== 'profile') return c.black === 'rich' && large ? RICH_BLACK : PURE_BLACK
  return [...e.cmyk(Uint8Array.of(r, g, b))].map((v) => Math.round((v / 255) * 1000) / 1000) as Ink
}
export const spotFor = (c: PrintSpec['color'], hex: string): SpotColor | undefined => c.spots.find((s) => s.color === hex.toLowerCase())
export const inkText = (i: Ink): string => `C${Math.round(i[0] * 100)} M${Math.round(i[1] * 100)} Y${Math.round(i[2] * 100)} K${Math.round(i[3] * 100)}`

export interface ColorCheck { hex: string; ink: Ink; shift: number; printed: string; outside: boolean; spot?: string }
/** What happens to each colour on paper. */
export async function checkColors(list: string[], c: PrintSpec['color']): Promise<ColorCheck[]> {
  const e = await engineFor(c), out: ColorCheck[] = []
  for (const text of new Set(list)) {
    const p = parseColor(text)
    if (!p) continue
    const hex = toHex(p).slice(0, 7).toLowerCase(), rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
    if (out.some((x) => x.hex === hex)) continue
    const ink = inkOf(e, c, rgb), cmyk = Uint8Array.from(ink, (v) => Math.round(v * 255)), shift = isBlack(...rgb) ? 0 : e.shift(Uint8Array.from(rgb), cmyk)[0], back = e.screen(cmyk)
    out.push({ hex, ink, shift, printed: `#${[...back].map((v) => v.toString(16).padStart(2, '0')).join('')}`, outside: shift > GAMUT_LIMIT, spot: spotFor(c, hex)?.name })
  }
  return out
}

/** The worker for one download or preview. Close it when done. */
export class ColorWorker {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'print-colors' })
  private waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>()
  private count = 0
  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<{ id: number; done?: never; error?: string }>) => {
      const w = this.waiting.get(data.id)
      this.waiting.delete(data.id)
      if (data.error) w?.reject(new Error(data.error)); else w?.resolve(data.done as never)
    }
    this.worker.onerror = () => this.fail('The print file could not be prepared. Reload the page and try again.')
  }
  private fail(why: string): void { for (const w of this.waiting.values()) w.reject(new Error(why)); this.waiting.clear() }
  private ask<T>(job: Job, move: Transferable[] = []): Promise<T> {
    return new Promise<T>((resolve, reject) => { const id = ++this.count; this.waiting.set(id, { resolve, reject }); this.worker.postMessage({ id, job }, move) })
  }
  /** Without settings, pictures stay in RGB. */
  async start(c: PrintSpec['color'] | null): Promise<void> { await this.ask({ type: 'start', profile: c ? (await profileData(c.profile)).slice().buffer : null, intent: c?.intent ?? 'relative' }) }
  image(px: ImageData, quality: number): Promise<ImageDone> { return this.ask({ type: 'image', pixels: px.data.buffer as ArrayBuffer, width: px.width, height: px.height, quality }, [px.data.buffer as ArrayBuffer]) }
  async proof(c: HTMLCanvasElement, mark: boolean): Promise<number> {
    const g = c.getContext('2d', { willReadFrequently: true })!, px = g.getImageData(0, 0, c.width, c.height)
    const done = await this.ask<{ pixels: Uint8Array; outside: number }>({ type: 'proof', pixels: px.data.buffer as ArrayBuffer, mark }, [px.data.buffer as ArrayBuffer])
    g.putImageData(new ImageData(new Uint8ClampedArray(done.pixels.buffer as ArrayBuffer), c.width, c.height), 0, 0)
    return done.outside
  }
  pack(data: Uint8Array): Promise<Uint8Array> { const copy = data.slice(); return this.ask({ type: 'pack', data: copy.buffer }, [copy.buffer]) }
  close(): void { this.worker.terminate(); this.fail('Cancelled') }
}
