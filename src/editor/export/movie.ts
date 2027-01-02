import type { AudioBufferSource as EncodedAudio, AudioCodec, AudioSampleSource, VideoCodec } from 'mediabunny'
import { Parts } from '@/utils/parts'
import { CODECS, CODEC_NAMES, LARGE, SOUND_CODECS, autoRate, sizeFor } from './fileOptions'

/* Also used inside the video export worker, so nothing here may need the page. */

export class ExportCancelled extends Error {
  constructor() { super('Export cancelled') }
}
export interface Progress { (fraction: number, label: string): void }

/** Encoders run off the main thread, but drawing does not, so give the page a chance to breathe. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r))

export type Container = 'mp4' | 'webm'
export type Quality = 'small' | 'good' | 'best'

/** Sound that is mixed as it is needed, so a long video never holds all of it in memory. */
export interface SoundSource { rate: number; channels: number; read: (fromFrame: number, frames: number) => Promise<Float32Array<ArrayBuffer>[]> }

export interface MovieOptions {
  width: number
  height: number
  fps: number
  duration: number
  draw: (ctx: CanvasRenderingContext2D, t: number) => void | Promise<void>
  audio?: AudioBuffer | null
  sound?: SoundSource | null
  container?: Container
  quality?: Quality
  /** Bits per second for the picture, when the file has to stay under a size. */
  bitrate?: number
  /** One kind of picture or sound only. Without these the best one this computer can make is used. */
  codec?: VideoCodec
  soundCodec?: AudioCodec
  /** Puts the file together in parts, so it never has to fit in memory. Decided by its size when left out. */
  inParts?: boolean
  /** Only encodes with the processor, and leaves the graphics card out of it. */
  software?: boolean
  onProgress: Progress
  signal: AbortSignal
}

/** The encoder of a graphics card sometimes refuses a picture halfway. Trouble with reading a video is something else. */
export const refusedByEncoder = (e: unknown): boolean => e instanceof Error && !(e instanceof ExportCancelled) && ['EncodingError', 'OperationError'].includes(e.name) && !/decod/i.test(e.message)
/** Starts over once without the graphics card when its encoder gives up. */
export async function withFallback<T>(make: (software: boolean) => Promise<T>): Promise<T> {
  try { return await make(false) } catch (e) { if (!refusedByEncoder(e)) throw e }
  return make(true)
}

const SOUND_RATES = { small: 96_000, good: 160_000, best: 224_000 }
/** The bit rate for sound. Windows only offers a few for AAC, so the nearest one below is used when the wanted one is refused. */
export async function soundRate(codec: AudioCodec, shape: { numberOfChannels: number; sampleRate: number }, quality: Quality = 'good'): Promise<number> {
  const { canEncodeAudio } = await import('mediabunny'), wanted = SOUND_RATES[quality]
  for (const bitrate of [wanted, 192_000, 160_000, 128_000, 96_000]) if (bitrate <= wanted && (await canEncodeAudio(codec, { ...shape, bitrate }))) return bitrate
  return wanted
}

/** Encodes frame by frame, so the result does not depend on how fast this computer draws. */
export async function encodeMp4(o: MovieOptions): Promise<Blob> {
  const mb = await import('mediabunny')
  const webm = o.container === 'webm'
  const width = Math.max(2, Math.round(o.width / 2) * 2), height = Math.max(2, Math.round(o.height / 2) * 2)
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot create video files. Try the latest Chrome, Edge or Safari.')
  const bitrate = o.bitrate ?? { small: mb.QUALITY_LOW, good: mb.QUALITY_HIGH, best: mb.QUALITY_VERY_HIGH }[o.quality ?? 'good']
  const how = o.software ? { hardwareAcceleration: 'prefer-software' as const } : {}
  const box = webm ? 'webm' : 'mp4', codec = await mb.getFirstEncodableVideoCodec(o.codec ? [o.codec] : CODECS[box], { width, height, bitrate, ...how })
  if (!codec) throw new Error(o.codec ? `This computer cannot make ${CODEC_NAMES[o.codec].name} video at this size. Leave it on Automatic, or choose a smaller resolution.` : 'This browser has no video encoder for this size. Try a smaller resolution, or export a GIF.')
  const canvas = typeof document === 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D
  const expected = sizeFor(o.bitrate ?? autoRate(codec, width, height, o.quality ?? 'good'), SOUND_RATES[o.quality ?? 'good'], o.duration), pieces = o.inParts ?? expected > LARGE ? new Parts() : null
  const whole = new mb.BufferTarget(), target = pieces ? new mb.StreamTarget(new WritableStream({ write: (c) => pieces.write(c) }), { chunked: true }) : whole
  const output = new mb.Output({ format: webm ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: pieces ? false : 'in-memory' }), target })
  const video = new mb.CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2, ...how })
  output.addVideoTrack(video, { frameRate: o.fps })

  let track: EncodedAudio | null = null, parts: AudioSampleSource | null = null
  const shape = o.audio ? { numberOfChannels: o.audio.numberOfChannels, sampleRate: o.audio.sampleRate } : o.sound ? { numberOfChannels: o.sound.channels, sampleRate: o.sound.rate } : null
  if (shape) {
    const ac = await mb.getFirstEncodableAudioCodec(o.soundCodec ? [o.soundCodec] : SOUND_CODECS[box], shape)
    if (!ac) throw new Error(o.soundCodec ? `This browser cannot make ${CODEC_NAMES[o.soundCodec].name} sound. Leave it on Automatic.` : 'This browser cannot encode sound. Mute the clips and export again.')
    const config = { codec: ac, bitrate: await soundRate(ac, shape, o.quality) }
    if (o.audio) output.addAudioTrack((track = new mb.AudioBufferSource(config)))
    else output.addAudioTrack((parts = new mb.AudioSampleSource(config)))
  }
  await output.start()
  const began = performance.now()
  try {
    if (track && o.audio) { await track.add(o.audio); track.close() }
    const frames = Math.max(1, Math.round(o.duration * o.fps))
    const total = o.sound ? Math.ceil(o.duration * o.sound.rate) : 0
    let heard = 0
    for (let i = 0; i < frames; i++) {
      if (o.signal.aborted) throw new ExportCancelled()
      const t = i / o.fps
      // Sound goes in one second at a time, just ahead of the picture.
      while (parts && o.sound && heard < total && heard <= t * o.sound.rate) {
        const n = Math.min(o.sound.rate, total - heard), planes = await o.sound.read(heard, n)
        const data = new Float32Array(n * planes.length)
        planes.forEach((p, c) => data.set(p, c * n))
        const sample = new mb.AudioSample({ data, format: 'f32-planar', numberOfChannels: planes.length, sampleRate: o.sound.rate, timestamp: heard / o.sound.rate })
        await parts.add(sample)
        sample.close()
        heard += n
        if (heard >= total) parts.close()
      }
      await o.draw(ctx, t)
      await video.add(t, 1 / o.fps)
      if (i % 4 === 0) { o.onProgress(i / frames, `Frame ${i + 1} of ${frames}${remaining(began, i / frames)}`); await breathe() }
    }
    video.close()
    o.onProgress(0.99, 'Finishing the file')
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => undefined)
    throw e
  }
  const type = webm ? 'video/webm' : 'video/mp4'
  return pieces ? pieces.done(type) : new Blob([whole.buffer!], { type })
}

/** Only shown once there is enough to go on. */
export function remaining(began: number, share: number): string {
  const spent = (performance.now() - began) / 1000
  if (spent < 3 || share < 0.03) return ''
  const left = (spent / share) * (1 - share)
  return left < 60 ? `, about ${Math.max(5, Math.ceil(left / 5) * 5)} seconds left` : `, about ${Math.ceil(left / 60)} min left`
}
