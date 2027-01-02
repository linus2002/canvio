import type { WrappedCanvas } from 'mediabunny'
import { encodeMp4, withFallback, type Progress, type SoundSource } from '@/editor/export/movie'
import { openMix } from './mixer'
import { encodeSound } from './soundOnly'

/* Makes a copy of a stretch of film that runs backwards, picture and sound. Players cannot run a file backwards, so the
   copy is what the timeline plays and what an export reads. Runs in a worker. */

export interface ReverseJob { kind: 'reverse'; file: Blob; name: string; from: number; to: number; film: boolean }

/** Frames held at once. Going back through a file means decoding each stretch forwards first. */
const ROOM = 200 * 1024 * 1024

export async function reverse({ file, name, from, to, film }: ReverseJob, onProgress: Progress, signal: AbortSignal): Promise<Blob> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) }), length = to - from
  // The sound of the stretch as it is, read a second at a time and turned around.
  const mix = await openMix([{ id: 'a', assetId: 'a', name, start: 0, end: length, in: from, speed: 1, gain: () => 1 }], async () => input)
  try {
    const back: SoundSource | null = mix && {
      rate: mix.rate, channels: mix.channels,
      read: async (at, n) => {
        const total = Math.ceil(length * mix.rate), end = total - at, start = Math.max(0, end - n), got = await mix.read(start, end - start)
        return got.map((p) => { const out = new Float32Array(n); for (let i = 0; i < p.length; i++) out[i] = p[p.length - 1 - i]; return out })
      },
    }
    if (!film) {
      if (!back) throw new Error(`${name} has no sound to reverse`)
      const aac = await mb.canEncodeAudio('aac', { numberOfChannels: back.channels, sampleRate: back.rate })
      return await encodeSound(back, length, aac ? 'm4a' : 'wav', 'best', onProgress, signal)
    }
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error(`This browser cannot take ${name} apart, so it cannot be reversed here`)
    const first = await track.getFirstTimestamp(), sw = await track.getDisplayWidth(), sh = await track.getDisplayHeight()
    const k = Math.min(1, 1920 / Math.max(sw, sh), 1080 / Math.min(sw, sh)), width = Math.max(2, Math.round((sw * k) / 2) * 2), height = Math.max(2, Math.round((sh * k) / 2) * 2)
    const rate = (await track.computePacketStats(120)).averagePacketRate, fps = Math.min(60, Math.max(10, Math.round(rate) || 30))
    const hold = Math.min(90, Math.max(4, Math.floor(ROOM / (width * height * 4)))), count = Math.max(1, Math.round(length * fps))
    return await withFallback(async (software) => {
      const sink = new mb.CanvasSink(track, { width, height, fit: 'fill', poolSize: hold + 1 })
      let held: (WrappedCanvas | null)[] = [], base = count
      const make = (container: 'mp4' | 'webm') => encodeMp4({
        software, width, height, fps, duration: count / fps, container, quality: 'best', sound: back, onProgress, signal,
        draw: async (ctx, t) => {
          // Counted from the end: the first frame of the copy is the last of the original.
          const i = count - 1 - Math.round(t * fps)
          if (i < base) {
            base = Math.max(0, i - hold + 1)
            held = []
            const times = Array.from({ length: i - base + 1 }, (_, n) => Math.max(first, from + (base + n + 0.5) / fps))
            for await (const c of sink.canvasesAtTimestamps(times)) held.push(c)
          }
          const c = held[i - base] ?? held.find(Boolean)
          if (c) ctx.drawImage(c.canvas as CanvasImageSource, 0, 0, width, height)
        },
      })
      const mp4 = (await mb.canEncodeVideo('avc', { width, height })) && (!back || (await mb.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: back.rate })))
      return make(mp4 ? 'mp4' : 'webm')
    })
  } finally { await mix?.close(); input.dispose() }
}
