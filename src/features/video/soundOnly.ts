import { ExportCancelled, breathe, soundRate, type Progress, type Quality, type SoundSource } from '@/editor/export/movie'
import { formatTime } from '@/utils'

/* The sound of a video as a file of its own. */

export type SoundFormat = 'm4a' | 'wav'
export const isSound = (f: string): f is SoundFormat => f === 'm4a' || f === 'wav'

export async function encodeSound(mix: SoundSource, seconds: number, format: SoundFormat, quality: Quality, onProgress: Progress, signal: AbortSignal): Promise<Blob> {
  const mb = await import('mediabunny'), target = new mb.BufferTarget(), wav = format === 'wav'
  if (!wav && !(await mb.canEncodeAudio('aac', { numberOfChannels: mix.channels, sampleRate: mix.rate }))) throw new Error('This browser cannot make M4A files. Choose WAV, or use Chrome, Edge or Safari.')
  const output = new mb.Output({ format: wav ? new mb.WavOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new mb.AudioSampleSource(wav ? { codec: 'pcm-s16' } : { codec: 'aac', bitrate: await soundRate('aac', { numberOfChannels: mix.channels, sampleRate: mix.rate }, quality) })
  output.addAudioTrack(source)
  await output.start()
  try {
    const total = Math.ceil(seconds * mix.rate)
    for (let at = 0; at < total; at += mix.rate) {
      if (signal.aborted) throw new ExportCancelled()
      const n = Math.min(mix.rate, total - at), planes = await mix.read(at, n), data = new Float32Array(n * planes.length)
      planes.forEach((p, c) => data.set(p, c * n))
      const sample = new mb.AudioSample({ data, format: 'f32-planar', numberOfChannels: planes.length, sampleRate: mix.rate, timestamp: at / mix.rate })
      await source.add(sample)
      sample.close()
      onProgress(at / total, `${formatTime(at / mix.rate)} of ${formatTime(seconds)}`)
      await breathe()
    }
    source.close()
    await output.finalize()
  } catch (e) { await output.cancel().catch(() => undefined); throw e }
  return new Blob([target.buffer!], { type: wav ? 'audio/wav' : 'audio/mp4' })
}

export const SPEECH_RATE = 16_000
/** Small, plain sound for recognising speech: one channel, 16,000 samples a second. */
export async function speechWav(mix: SoundSource, from: number, seconds: number): Promise<Uint8Array<ArrayBuffer>> {
  const k = mix.rate / SPEECH_RATE, total = Math.floor(seconds * SPEECH_RATE), out = new Uint8Array(44 + total * 2), v = new DataView(out.buffer)
  const word = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, SPEECH_RATE, true); v.setUint32(28, SPEECH_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, total * 2, true)
  for (let at = 0; at < total; at += SPEECH_RATE) {
    const n = Math.min(SPEECH_RATE, total - at), planes = await mix.read(Math.round(from * mix.rate) + at * k, n * k)
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let j = 0; j < k; j++) for (const p of planes) sum += p[i * k + j]
      v.setInt16(44 + (at + i) * 2, Math.round(Math.max(-1, Math.min(1, sum / k / planes.length)) * 32767), true)
    }
    await breathe()
  }
  return out
}
