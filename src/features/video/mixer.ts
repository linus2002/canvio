import type { AudioSample, Input, InputAudioTrack } from 'mediabunny'
import type { SoundSource } from '@/editor/export/movie'
import { BLOCK, LEVEL_RATE, REACH, limit } from './loudness'
import type { Sound } from './timeline'

/* Mixes every sound of a video, a second at a time, straight from the files. Works in a worker. */

export const RATE = 48000
type Planes = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]

/** Smooth interpolation between samples, for other sample rates and speeds. */
export function between(b: Float32Array, i: number, f: number): number {
  const p0 = b[i - 1] ?? 0, p1 = b[i] ?? 0, p2 = b[i + 1] ?? 0, p3 = b[i + 2] ?? 0
  const c = (p2 - p0) / 2, v = p1 - p2, w = c + v, a = w + v + (p3 - p1) / 2
  return ((a * f - (w + a)) * f + c) * f + p1
}

const inFile = (s: Pick<Sound, 'start' | 'in' | 'speed' | 'at'>, t: number) => s.at?.(t) ?? s.in + (t - s.start) * s.speed

/** Adds part of a sound to the mix. `from` and `source` say which output frame and source frame the window starts at. */
export function addSound(out: Planes, from: number, s: Pick<Sound, 'start' | 'end' | 'in' | 'speed' | 'at' | 'gain'>, source: Planes, sourceFrom: number, sourceRate: number): void {
  const n = out[0].length
  const first = Math.max(0, Math.ceil(s.start * RATE - 1e-6) - from), last = Math.min(n, Math.ceil(s.end * RATE - 1e-6) - from)
  // Loudness changes slowly, so it is worked out every few samples and drawn in between.
  const STEP = 64
  for (let a = first; a < last; a += STEP) {
    const b = Math.min(last, a + STEP), g0 = s.gain((from + a) / RATE), g1 = s.gain(Math.min((from + b) / RATE, s.end - 1e-6))
    if (!g0 && !g1) continue
    // A speed that changes is as good as even over so short a time.
    const s0 = s.at?.((from + a) / RATE), s1 = s.at?.((from + b) / RATE)
    for (let i = a; i < b; i++) {
      const at = (s0 === undefined ? s.in + ((from + i) / RATE - s.start) * s.speed : s0 + ((s1! - s0) * (i - a)) / (b - a)) * sourceRate - sourceFrom
      const k = Math.floor(at), f = at - k, g = g0 + ((g1 - g0) * (i - a)) / (b - a)
      out[0][i] += between(source[0], k, f) * g
      out[1][i] += between(source[1], k, f) * g
    }
  }
}

function planesOf(s: AudioSample): Planes {
  const get = (planeIndex: number) => { const d = new Float32Array(s.numberOfFrames); s.copyTo(d, { planeIndex, format: 'f32-planar' }); return d }
  const l = get(0)
  if (s.numberOfChannels === 1) return [l, l]
  const r = get(1)
  // Surround sound keeps its centre channel, where the voices are.
  if (s.numberOfChannels >= 5) { const c = get(2); for (let i = 0; i < c.length; i++) { l[i] += c[i] * 0.7; r[i] += c[i] * 0.7 } }
  return [l, r]
}

/** Reads one sound, mostly from front to back, and keeps only what is needed next. */
class Reader {
  private held: { at: number; planes: Planes }[] = []
  private stream: AsyncGenerator<AudioSample, void, unknown> | null = null
  private done = false
  /** Everything before this has been let go. */
  private low = 0
  constructor(private track: InputAudioTrack, readonly rate: number, private until: number) {}

  async window(from: number, frames: number): Promise<Planes> {
    const mb = await import('mediabunny')
    // Going back means opening the file again, as when it is played backwards.
    if (this.stream && from < this.low) { await this.stream.return(); this.stream = null; this.held = []; this.done = false }
    this.stream ??= new mb.AudioSampleSink(this.track).samples(Math.max(0, from / this.rate), this.until)
    this.low = from
    const end = from + frames
    while (!this.done) {
      const last = this.held.at(-1)
      if (last && last.at + last.planes[0].length >= end) break
      const r = await this.stream.next()
      if (r.done) { this.done = true; break }
      this.held.push({ at: Math.round(r.value.timestamp * this.rate), planes: planesOf(r.value) })
      r.value.close()
    }
    this.held = this.held.filter((h) => h.at + h.planes[0].length > from)
    const out: Planes = [new Float32Array(frames), new Float32Array(frames)]
    for (const h of this.held) for (const c of [0, 1]) {
      const p = h.planes[c], a = Math.max(0, from - h.at), b = Math.min(p.length, end - h.at)
      if (b > a) out[c].set(p.subarray(a, b), h.at + a - from)
    }
    return out
  }
  async close(): Promise<void> { this.done = true; this.held = []; await this.stream?.return() }
}

/** The loudness of a whole file, `LEVEL_RATE` numbers a second. Null when it makes no sound. */
export async function measure(input: Input): Promise<Float32Array<ArrayBuffer> | null> {
  const mb = await import('mediabunny'), track = await input.getPrimaryAudioTrack()
  if (!track || !(await track.canDecode())) return null
  const out = new Float32Array(Math.ceil((await track.computeDuration()) * LEVEL_RATE) + 1)
  for await (const s of new mb.AudioSampleSink(track).samples()) {
    const [l, r] = planesOf(s), at = s.timestamp, rate = s.sampleRate
    s.close()
    for (let i = 0; i < l.length; i++) {
      const k = Math.floor((at + i / rate) * LEVEL_RATE), v = Math.max(Math.abs(l[i]), Math.abs(r[i]))
      if (k >= 0 && k < out.length && v > out[k]) out[k] = v
    }
  }
  return out
}

/** Returns null when nothing in the video makes a sound. */
export async function openMix(list: Sound[], open: (assetId: string, name: string) => Promise<Input>): Promise<(SoundSource & { close: () => Promise<void> }) | null> {
  const tracks = new Map<string, InputAudioTrack | null>()
  for (const s of list) {
    if (tracks.has(s.assetId)) continue
    // A video without a sound track is simply silent.
    const t = await (await open(s.assetId, s.name)).getPrimaryAudioTrack()
    if (t && !(await t.canDecode())) throw new Error(`This browser cannot read the sound of ${s.name}. Mute it and export again.`)
    tracks.set(s.assetId, t)
  }
  const live = list.filter((s) => tracks.get(s.assetId))
  if (!live.length) return null
  const readers = new Map<string, Reader>()
  const mixed = async (from: number, frames: number): Promise<Planes> => {
    const out: Planes = [new Float32Array(frames), new Float32Array(frames)]
    const t0 = from / RATE, t1 = (from + frames) / RATE
    for (const s of live) {
      if (s.end <= t0 || s.start >= t1) { if (s.end <= t0) { await readers.get(s.id)?.close(); readers.delete(s.id) } continue }
      const track = tracks.get(s.assetId)!
      let r = readers.get(s.id)
      if (!r) { r = new Reader(track, track.sampleRate, inFile(s, s.end) + 0.1); readers.set(s.id, r) }
      const a = inFile(s, Math.max(t0, s.start)), b = inFile(s, Math.min(t1, s.end))
      const start = Math.floor(a * r.rate) - 2
      addSound(out, from, s, await r.window(start, Math.ceil(b * r.rate) + 4 - start), start, r.rate)
    }
    return out
  }
  // Mixed in whole seconds that are kept for a moment, because the limiter looks a little ahead and back.
  const kept = new Map<number, { planes: Planes; peaks: Float32Array }>()
  const second = async (i: number) => {
    let m = kept.get(i)
    if (!m) {
      const planes = i < 0 ? [new Float32Array(RATE), new Float32Array(RATE)] as Planes : await mixed(i * RATE, RATE), peaks = new Float32Array(RATE / BLOCK)
      for (const p of planes) for (let k = 0; k < RATE; k++) { const v = Math.abs(p[k]), b = (k / BLOCK) | 0; if (v > peaks[b]) peaks[b] = v }
      m = { planes, peaks }
      kept.set(i, m)
      if (kept.size > 4) kept.delete(kept.keys().next().value!)
    }
    return m
  }
  const PER = RATE / BLOCK
  return {
    rate: RATE, channels: 2,
    read: async (from, frames) => {
      const out: Planes = [new Float32Array(frames), new Float32Array(frames)]
      const first = Math.floor(from / BLOCK), blocks = Math.ceil((from + frames) / BLOCK) - first, peaks = new Float32Array(blocks + REACH * 2)
      const a = first - REACH
      for (let i = Math.floor(a / PER); i * PER < a + peaks.length; i++) {
        const m = await second(i)
        for (let b = Math.max(a, i * PER); b < Math.min(a + peaks.length, (i + 1) * PER); b++) peaks[b - a] = m.peaks[b - i * PER]
        const s0 = Math.max(from, i * RATE), s1 = Math.min(from + frames, (i + 1) * RATE)
        if (s1 > s0) for (const c of [0, 1]) out[c].set(m.planes[c].subarray(s0 - i * RATE, s1 - i * RATE), s0 - from)
      }
      const edges = limit(peaks)
      if (edges) for (let k = 0; k < frames; k++) {
        const at = (from + k) / BLOCK - first, b = Math.floor(at), g = edges[b] + (edges[b + 1] - edges[b]) * (at - b)
        if (g < 1) { out[0][k] *= g; out[1][k] *= g }
      }
      return out
    },
    close: async () => { await Promise.all([...readers.values()].map((r) => r.close())); readers.clear(); kept.clear() },
  }
}
