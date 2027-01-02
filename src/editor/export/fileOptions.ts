import type { AudioCodec, VideoCodec } from 'mediabunny'
import type { Container, Quality } from '@/editor/export/movie'

/* What kinds of video file this computer can make, and how large they get. */

export type Picked<T extends string> = T | 'auto'
/** Best supported elsewhere first. Automatic takes the first one this computer can make. */
export const CODECS: Record<Container, VideoCodec[]> = { mp4: ['avc', 'hevc', 'av1', 'vp9'], webm: ['vp9', 'vp8', 'av1'] }
export const SOUND_CODECS: Record<Container, AudioCodec[]> = { mp4: ['aac', 'opus'], webm: ['opus', 'vorbis'] }
export const CODEC_NAMES: Record<string, { name: string; note: string }> = {
  avc: { name: 'H.264', note: 'Plays on practically everything.' },
  hevc: { name: 'H.265 (HEVC)', note: 'Smaller files. Older devices and some browsers cannot play it.' },
  av1: { name: 'AV1', note: 'The smallest files. Needs a recent device, and takes longer to make.' },
  vp9: { name: 'VP9', note: 'Made for web pages. Some phones and video programs cannot open it.' },
  vp8: { name: 'VP8', note: 'For older browsers. Files are larger.' },
  aac: { name: 'AAC', note: '' }, opus: { name: 'Opus', note: '' }, vorbis: { name: 'Vorbis', note: '' },
}
export const isCodec = (v: unknown): v is VideoCodec => typeof v === 'string' && ['avc', 'hevc', 'av1', 'vp9', 'vp8'].includes(v)
export const isSoundCodec = (v: unknown): v is AudioCodec => typeof v === 'string' && ['aac', 'opus', 'vorbis'].includes(v)

/** Videos have even sides. */
export const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2)

const FACTOR: Record<Quality, number> = { small: 0.3 * Math.exp(2.5538 * 0.25), good: 0.3 * Math.exp(2.5538 * 0.75), best: 0.3 * Math.exp(2.5538) }
const LEAN: Partial<Record<VideoCodec, number>> = { avc: 1, hevc: 0.6, vp9: 0.6, av1: 0.4, vp8: 1.2 }
/** Bits per second the encoder aims for when nobody chose a number. The same sum the encoder library makes. */
export const autoRate = (codec: VideoCodec, width: number, height: number, quality: Quality): number => Math.ceil((3_000_000 * ((width * height) / (1920 * 1080)) ** 0.95 * (LEAN[codec] ?? 1) * FACTOR[quality]) / 1000) * 1000
/** Bytes a video takes at most, more or less. Calm pictures need less than the encoder may use. */
export const sizeFor = (rate: number, sound: number, seconds: number): number => ((rate + sound) * seconds) / 8

/** Files that may get larger than this are put together in parts, instead of in memory. */
export const LARGE = 400_000_000

/** The kinds this computer can really make at a size. */
export async function codecsFor(container: Container, width: number, height: number, fps: number, bitrate?: number): Promise<VideoCodec[]> {
  if (typeof VideoEncoder === 'undefined') return []
  const { canEncodeVideo } = await import('mediabunny'), w = even(width), h = even(height)
  const can = await Promise.all(CODECS[container].map((c) => canEncodeVideo(c, { width: w, height: h, frameRate: fps, bitrate: bitrate ?? autoRate(c, w, h, 'good') }).catch(() => false)))
  return CODECS[container].filter((_, i) => can[i])
}
export async function soundCodecsFor(container: Container): Promise<AudioCodec[]> {
  if (typeof AudioEncoder === 'undefined') return []
  const { canEncodeAudio } = await import('mediabunny')
  const can = await Promise.all(SOUND_CODECS[container].map((c) => canEncodeAudio(c, { numberOfChannels: 2, sampleRate: 48000, bitrate: 128_000 }).catch(() => false)))
  return SOUND_CODECS[container].filter((_, i) => can[i])
}
