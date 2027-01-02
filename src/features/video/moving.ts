import type { Picture } from './compositor'

/* Pictures that move by themselves: animated GIF, WebP and PNG files. Where a browser cannot take them apart, the first picture stands still. */

interface Decoder {
  tracks: { ready: Promise<void>; selectedTrack: { animated: boolean; frameCount: number } | null }
  completed: Promise<void>
  decode(o: { frameIndex: number }): Promise<{ image: VideoFrame }>
  close(): void
}
type DecoderClass = { new (o: { data: ReadableStream | ArrayBuffer; type: string }): Decoder; isTypeSupported(type: string): Promise<boolean> }

/** Room for all pictures of one file together, in pixels. Larger ones are kept smaller. */
const ROOM = 32_000_000
const MOST = 900
const KINDS = new Set(['image/gif', 'image/webp', 'image/png', 'image/apng', 'image/avif'])

/** How large the pictures are kept, and which ones, so a long file does not fill the memory. */
export function plan(width: number, height: number, count: number): { scale: number; every: number } {
  const every = Math.max(1, Math.ceil(count / MOST)), kept = Math.ceil(count / every)
  return { scale: Math.min(1, Math.sqrt(ROOM / (width * height * kept))), every }
}

/** Null when nothing moves in this file. */
export async function movingPicture(blob: Blob): Promise<Picture | null> {
  const Kind = (globalThis as unknown as { ImageDecoder?: DecoderClass }).ImageDecoder
  if (!Kind || !KINDS.has(blob.type) || !(await Kind.isTypeSupported(blob.type).catch(() => false))) return null
  const d = new Kind({ data: await blob.arrayBuffer(), type: blob.type }), frames: NonNullable<Picture['frames']> = []
  try {
    await d.tracks.ready
    await d.completed
    const t = d.tracks.selectedTrack
    if (!t?.animated || t.frameCount < 2) return null
    let until = 0, how: ReturnType<typeof plan> | null = null, width = 0, height = 0
    for (let i = 0; i < t.frameCount; i++) {
      const { image } = await d.decode({ frameIndex: i })
      how ??= plan((width = image.displayWidth), (height = image.displayHeight), t.frameCount)
      // Browsers show pictures without a time for a tenth of a second.
      until += image.duration && image.duration > 10_000 ? image.duration / 1e6 : 0.1
      if (i % how.every === 0) frames.push({ source: await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(width * how.scale)), resizeHeight: Math.max(1, Math.round(height * how.scale)), resizeQuality: 'high' }), until })
      else frames[frames.length - 1].until = until
      image.close()
    }
    return { source: frames[0].source, width, height, frames }
  } catch { frames.forEach((f) => f.source.close()); return null } finally { d.close() }
}

/** The picture to show `t` seconds after it came on. It starts over when it is through. */
export function pictureNow(p: Picture, t: number): Picture {
  if (!p.frames) return p
  const at = Math.max(0, t) % p.frames.at(-1)!.until, { source } = p.frames.find((f) => f.until > at) ?? p.frames[0]
  return { source, width: source.width, height: source.height }
}
