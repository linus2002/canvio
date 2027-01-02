/* Opens TIFF and HEIC pictures, which most browsers cannot. It happens in a worker, because a large photo takes seconds. */

export interface PictureJob { kind: 'tiff' | 'heic'; data: ArrayBuffer; /** Counted from 0. */ page: number }
export type PictureReply = { ok: true; blob: Blob; width: number; height: number; pages: number } | { ok: false; why: string }

/** A picture with more points than this needs more memory than a tab gets. */
const MOST = 120_000_000
const fits = (w: number, h: number) => {
  if (!(w > 0 && h > 0)) throw new Error('the picture is damaged')
  if (w * h > MOST) throw new Error(`the picture is ${w} x ${h}, which is more than a browser can open. Make it smaller first`)
}

async function tiff(data: ArrayBuffer, page: number): Promise<{ px: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; pages: number }> {
  const UTIF = (await import('utif2')).default
  const all = UTIF.decode(data).filter((i) => i.t256 && i.t257), one = all[page]
  if (!one) throw new Error('the picture is damaged')
  const w = Number((one.t256 as number[])[0]), h = Number((one.t257 as number[])[0])
  fits(w, h)
  UTIF.decodeImage(data, one)
  if (!one.data?.length) throw new Error('this kind of TIFF cannot be opened')
  return { px: new Uint8ClampedArray(UTIF.toRGBA8(one)), w, h, pages: all.length }
}

interface HeifImage { get_width(): number; get_height(): number; is_primary?(): boolean; display(into: { data: Uint8ClampedArray; width: number; height: number }, done: (r: unknown) => void): void; free?(): void }
async function heic(data: ArrayBuffer): Promise<{ px: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; pages: number }> {
  const lib = await (await import('libheif-js/libheif-wasm/libheif-bundle.mjs')).default(), images = new lib.HeifDecoder().decode(new Uint8Array(data)) as HeifImage[]
  const one = images.find((i) => i.is_primary?.()) ?? images[0]
  if (!one) throw new Error('the picture is damaged, or holds something else than a photo')
  const w = one.get_width(), h = one.get_height()
  fits(w, h)
  const into = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
  await new Promise<void>((ok, no) => one.display(into, (r) => (r ? ok() : no(new Error('the picture could not be unpacked')))))
  for (const i of images) i.free?.()
  return { px: into.data, w, h, pages: 1 }
}

const solid = (px: Uint8ClampedArray) => { for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return false; return true }

async function work(j: PictureJob): Promise<PictureReply> {
  const { px, w, h, pages } = await (j.kind === 'tiff' ? tiff(j.data, j.page) : heic(j.data)), c = new OffscreenCanvas(w, h)
  c.getContext('2d')!.putImageData(new ImageData(px, w, h), 0, 0)
  const whole = solid(px)
  // Phone photos were compressed before. Scans and drawings were not, so they stay exact unless that makes a huge file.
  let blob = await c.convertToBlob(j.kind === 'heic' && whole ? { type: 'image/jpeg', quality: 0.95 } : { type: 'image/png' })
  if (whole && blob.type === 'image/png' && blob.size > 24 * 1024 * 1024) blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
  return { ok: true, blob, width: w, height: h, pages }
}

self.onmessage = ({ data }: MessageEvent<PictureJob>) => {
  void work(data).catch((e: Error): PictureReply => ({ ok: false, why: /memory|allocation/i.test(e.message) ? 'there is not enough memory to open it' : e.message || 'it could not be opened' })).then((r) => self.postMessage(r))
}
