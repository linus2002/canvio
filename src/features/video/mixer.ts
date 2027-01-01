import type { AudioSample, Input, InputAudioTrack } from 'mediabunny'
import type { SoundSource } from '@/editor/export/movie'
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

/** Adds part of a sound to the mix. `from` and `source` say which output frame and source frame the window starts at. */
export function addSound(out: Planes, from: number, s: Pick<Sound, 'start' | 'end' | 'in' | 'speed' | 'gain'>, source: Planes, sourceFrom: number, sourceRate: number): void {
  const n = out[0].length
  const first = Math.max(0, Math.ceil(s.start * RATE - 1e-6) - from), last = Math.min(n, Math.ceil(s.end * RATE - 1e-6) - from)
  // Loudness changes slowly, so it is worked out every few samples and drawn in between.
  const STEP = 64
  for (let a = first; a < last; a += STEP) {
    const b = Math.min(last, a + STEP), g0 = s.gain((from + a) / RATE), g1 = s.gain(Math.min((from + b) / RATE, s.end - 1e-6))
    if (!g0 && !g1) continue
    for (let i = a; i < b; i++) {
      const at = (s.in + ((from + i) / RATE - s.start) * s.speed) * sourceRate - sourceFrom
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

/** Reads one sound from front to back and keeps only what the current second needs. */
class Reader {
  private held: { at: number; planes: Planes }[] = []
  private stream: AsyncGenerator<AudioSample, void, unknown> | null = null
  private done = false
  constructor(private track: InputAudioTrack, readonly rate: number, private until: number) {}

  async window(from: number, frames: number): Promise<Planes> {
    const mb = await import('mediabunny')
    this.stream ??= new mb.AudioSampleSink(this.track).samples(Math.max(0, from / this.rate), this.until)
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
  return {
    rate: RATE, channels: 2,
    read: async (from, frames) => {
      const out: Planes = [new Float32Array(frames), new Float32Array(frames)]
      const t0 = from / RATE, t1 = (from + frames) / RATE
      for (const s of live) {
        if (s.end <= t0 || s.start >= t1) { if (s.end <= t0) { await readers.get(s.id)?.close(); readers.delete(s.id) } continue }
        const track = tracks.get(s.assetId)!
        let r = readers.get(s.id)
        if (!r) { r = new Reader(track, track.sampleRate, s.in + (s.end - s.start) * s.speed + 0.1); readers.set(s.id, r) }
        const a = s.in + Math.max(0, t0 - s.start) * s.speed, b = s.in + (Math.min(t1, s.end) - s.start) * s.speed
        const start = Math.floor(a * r.rate) - 2
        addSound(out, from, s, await r.window(start, Math.ceil(b * r.rate) + 4 - start), start, r.rate)
      }
      for (const p of out) for (let i = 0; i < p.length; i++) if (p[i] > 1 || p[i] < -1) p[i] = Math.sign(p[i])
      return out
    },
    close: async () => { await Promise.all([...readers.values()].map((r) => r.close())); readers.clear() },
  }
}
