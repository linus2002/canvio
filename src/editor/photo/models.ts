import type { Mask, Pic } from './masks'

/* The two small models that run on this computer: one finds the subject of a photo, the other enlarges. They are loaded
   from our own address the first time they are needed, and nothing of the photo leaves the computer. */

interface Tensor { data: Float32Array; dims: readonly number[] }
interface Session { inputNames: readonly string[]; outputNames: readonly string[]; run(feeds: Record<string, unknown>): Promise<Record<string, Tensor>> }
interface Ort { env: { wasm: { wasmPaths: string; numThreads: number }; logLevel: string }; InferenceSession: { create(url: string, o: object): Promise<Session> }; Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown }

let ort: Promise<{ o: Ort; gpu: boolean }> | null = null
const open = new Map<string, Promise<Session>>()
/** The graphics card is many times quicker. It needs a browser that lets such a program wait for the card, which Chrome and Edge do. */
const hasCard = async (): Promise<boolean> => 'Suspending' in WebAssembly && !!(await within((navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter() ?? Promise.resolve(null), 5000).catch(() => null))
// The address is put together here so the build leaves these files as they are.
const base = (): string => `${self.location.origin}/ai/`
const fetchOrt = async (gpu: boolean): Promise<{ o: Ort; gpu: boolean }> => {
  const file = `${base()}${gpu ? 'ort.jspi.min.mjs' : 'ort.wasm.min.mjs'}`, o = (await import(/* @vite-ignore */ file)) as Ort
  o.env.wasm.wasmPaths = base(); o.env.wasm.numThreads = 1; o.env.logLevel = 'error'
  return { o, gpu }
}
async function load(name: 'subject' | 'enlarge'): Promise<{ o: Ort; s: Session; gpu: boolean }> {
  const { o, gpu } = await ort!
  if (!open.has(name)) open.set(name, o.InferenceSession.create(`${base()}${name}.onnx`, { executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'] }).catch((e) => { open.delete(name); throw e }))
  return { o, s: await open.get(name)!, gpu }
}
/* A graphics card can stop without a word, for one after the computer slept. Then the answer never comes. The first
   answer includes preparing the card, so it gets longer. */
const FIRST = 25_000, NEXT = 15_000
const answered = new Set<string>()
const within = <T>(job: Promise<T>, ms: number): Promise<T> => { let t: ReturnType<typeof setTimeout>; return Promise.race([job, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('The graphics card does not answer')), ms) })]).finally(() => clearTimeout(t)) }
let onLost: () => void = () => undefined
/** Without the card from now on, or a call for when it is lost. */
export const setCard = (o: { off?: boolean; lost?: () => void }): void => { if (o.off) ort ??= fetchOrt(false); if (o.lost) onLost = o.lost }

/** Runs a model, and once more without the graphics card when that gives up or stays silent. */
async function ask(name: 'subject' | 'enlarge', input: Float32Array, side: number): Promise<Float32Array> {
  const go = async () => { const { o, s } = await load(name); return (await s.run({ [s.inputNames[0]]: new o.Tensor('float32', input, [1, 3, side, side]) }))[s.outputNames[0]].data }
  const card = !!(await (ort ??= hasCard().then(fetchOrt).catch((e) => { ort = null; throw e }))).gpu
  if (!card) return go()
  try { const out = await within(go(), answered.has(name) ? NEXT : FIRST); answered.add(name); return out } catch {
    open.clear(); ort = fetchOrt(false); onLost()
    return go()
  }
}

const SIDE = 320, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225]
/** Where the main subject is, as a small square mask over the whole photo. */
export async function findSubject(img: Pic): Promise<Mask> {
  const { width: w, height: h, data } = img, input = new Float32Array(SIDE * SIDE * 3), kx = w / SIDE, ky = h / SIDE
  let top = 1
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    // Averaging all the pixels that fall together keeps thin parts from being missed.
    const x0 = Math.floor(x * kx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * kx)), y0 = Math.floor(y * ky), y1 = Math.max(y0 + 1, Math.floor((y + 1) * ky)), sum = [0, 0, 0]
    let n = 0
    for (let yy = y0; yy < Math.min(h, y1); yy++) for (let xx = x0; xx < Math.min(w, x1); xx++) { const i = (yy * w + xx) * 4, a = data[i + 3] / 255; for (let c = 0; c < 3; c++) sum[c] += data[i + c] * a + 255 * (1 - a); n++ }
    for (let c = 0; c < 3; c++) { const v = sum[c] / n; if (v > top) top = v; input[c * SIDE * SIDE + y * SIDE + x] = v }
  }
  for (let c = 0; c < 3; c++) for (let p = 0; p < SIDE * SIDE; p++) { const i = c * SIDE * SIDE + p; input[i] = (input[i] / top - MEAN[c]) / SPREAD[c] }
  const d = await ask('subject', input, SIDE)
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < SIDE * SIDE; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i] }
  const m = new Uint8ClampedArray(SIDE * SIDE)
  // A photo of nothing in particular gives faint guesses everywhere; stretching those would invent a subject.
  for (let i = 0; i < m.length; i++) m[i] = (hi < 0.3 ? 0 : (d[i] - lo) / (hi - lo || 1)) * 255
  return { w: SIDE, h: SIDE, d: m }
}

const TILE = 112, LAP = 8
/** Two or four times as large, with edges and texture drawn again by the model. Worked through in squares that overlap a little. */
export async function enlarge(img: Pic, times: 2 | 4, onProgress: (share: number) => void): Promise<Pic> {
  const { width: w, height: h, data } = img, W = w * times, H = h * times, T = TILE * times, per = 4 / times, out = new Uint8ClampedArray(W * H * 4), across = Math.ceil(w / TILE), down = Math.ceil(h / TILE)
  for (let ty = 0; ty < down; ty++) for (let tx = 0; tx < across; tx++) {
    const side = TILE + LAP * 2, input = new Float32Array(side * side * 3)
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const sx = Math.min(w - 1, Math.max(0, tx * TILE + x - LAP)), sy = Math.min(h - 1, Math.max(0, ty * TILE + y - LAP)), i = (sy * w + sx) * 4; for (let c = 0; c < 3; c++) input[c * side * side + y * side + x] = data[i + c] / 255 }
    const d = await ask('enlarge', input, side), big = side * 4
    // The model always makes it four times as large; for twice, four of its pixels become one.
    for (let y = 0; y < T; y++) { const Y = ty * T + y; if (Y >= H) break; for (let x = 0; x < T; x++) { const X = tx * T + x; if (X >= W) break; const i = (Y * W + X) * 4; for (let c = 0; c < 3; c++) { let v = 0; for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) v += d[c * big * big + (y * per + b + LAP * 4) * big + x * per + a + LAP * 4]; out[i + c] = (v * 255) / (per * per) } } }
    onProgress((ty * across + tx + 1) / (across * down))
  }
  // The model knows nothing of see-through parts, so those are enlarged evenly.
  const a = (X: number, Y: number) => data[(Y * w + X) * 4 + 3]
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.min(w - 1, Math.max(0, (x + 0.5) / times - 0.5)), v = Math.min(h - 1, Math.max(0, (y + 0.5) / times - 0.5)), x0 = u | 0, y0 = v | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = u - x0, fy = v - y0
    out[(y * W + x) * 4 + 3] = (a(x0, y0) * (1 - fx) + a(x1, y0) * fx) * (1 - fy) + (a(x0, y1) * (1 - fx) + a(x1, y1) * fx) * fy
  }
  return { width: W, height: H, data: out }
}
