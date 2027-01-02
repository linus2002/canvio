import type { Progress } from '@/editor/export/movie'
import { Parts } from '@/utils/parts'

/* Makes a small copy of a large film, only for watching it in the editor. Runs in a worker. */

export interface LightenJob { kind: 'lighten'; file: Blob }
/** Longest side of a light copy. The preview is rarely shown larger. */
const LONG = 1280

/** Null when a light copy would not help or cannot be made. Every moment stays where it is in the film. */
export async function lighten({ file }: LightenJob, onProgress: Progress): Promise<Blob | null> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) })
  try {
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack()
    if (!v || !(await v.canDecode())) return null
    const k = Math.min(1, LONG / Math.max(v.displayWidth, v.displayHeight)), side = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2), width = side(v.displayWidth), height = side(v.displayHeight)
    const codec = await mb.getFirstEncodableVideoCodec(['avc', 'vp9'], { width, height, bitrate: mb.QUALITY_MEDIUM })
    if (!codec) return null
    const ac = a && (await a.getCodec()), copies = !!ac && ['aac', 'mp3', 'opus', 'flac'].includes(ac)
    // Sound that cannot come along would make the preview silent.
    const sound = a && !copies ? (await a.canDecode()) && (await mb.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: Math.min(2, a.numberOfChannels), sampleRate: a.sampleRate })) : null
    if (a && !copies && !sound) return null
    const parts = new Parts(), target = new mb.StreamTarget(new WritableStream({ write: (c) => parts.write(c) }), { chunked: true })
    const c = await mb.Conversion.init({
      input, output: new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: false }), target }), showWarnings: false, trim: { start: 0 },
      // Jumping around is quick when whole pictures are never far apart.
      video: (t) => (t.id === v.id ? { width, height, fit: 'fill', codec, bitrate: mb.QUALITY_MEDIUM, keyFrameInterval: 0.5 } : { discard: true }),
      audio: (t) => (t.id !== a?.id ? { discard: true } : sound ? { codec: sound, bitrate: 128_000, numberOfChannels: Math.min(2, a.numberOfChannels) } : {}),
    })
    if (!c.isValid) return null
    let told = 0
    c.onProgress = (share) => { if (share - told >= 0.01) { told = share; onProgress(share, '') } }
    await c.execute()
    return parts.done('video/mp4')
  } finally { input.dispose() }
}
