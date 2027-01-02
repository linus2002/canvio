import { saveAsset, probeMedia } from '@/services/assets'
import { putVideo } from '@/features/video/bridge'
import { slideParts, swapPart } from '@/features/video/ripple'
import { normalize } from '@/features/video/rows'
import { coverOf } from '@/features/video/stills'
import { createAssetFolder } from '@/stores/assets'
import { addAssets, createDesign, loadContent, readProject, useLibrary } from '@/stores/library'
import type { Asset, DesignMeta, VideoDoc } from '@/types'
import { uid } from '@/utils'
import { buildVideo, onPictures, type Take } from './layouts'
import { dropDraft, readPieces, type Draft, type PieceTrack } from './pieces'

/* Turns the stored pieces into ordinary files and a project. */

/** Collects a file that is written in parts, mostly in order, without holding all of it in memory. */
export class Parts {
  private blob = new Blob([])
  write({ data, position }: { data: Uint8Array<ArrayBuffer>; position: number }): void {
    const { size } = this.blob, end = position + data.length
    this.blob = position === size ? new Blob([this.blob, data])
      : position > size ? new Blob([this.blob, new Uint8Array(position - size), data])
        : new Blob([this.blob.slice(0, position), data, ...(end < size ? [this.blob.slice(end)] : [])])
  }
  done(type: string): Blob { return this.blob.slice(0, this.blob.size, type) }
}

interface Ready { blob: Blob; mime: string; duration: number; width?: number; height?: number }

/** A browser writes its recordings without a length or a table of contents, so players cannot jump in them. This adds both, and leaves picture and sound as they are. */
export async function tidyFile(raw: Blob, type: string, onShare: (share: number) => void = () => undefined): Promise<Ready> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(raw) })
  try {
    const mp4 = type.includes('mp4'), video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack()
    if (!video && !audio) throw new Error('Nothing was recorded')
    const parts = new Parts(), target = new mb.StreamTarget(new WritableStream({ write: (c) => parts.write(c) }), { chunked: true })
    const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat({ fastStart: false }) : new mb.WebMOutputFormat(), target })
    const c = await mb.Conversion.init({ input, output })
    if (!c.isValid) throw new Error('The recording could not be read')
    // It reports after every picture and every bit of sound. Drawing each of those took longer than the work itself.
    let told = 0
    c.onProgress = (share) => { if (share - told >= 0.01) { told = share; onShare(share) } }
    await c.execute()
    const mime = `${video ? 'video' : 'audio'}/${mp4 ? 'mp4' : 'webm'}`, blob = parts.done(mime)
    const out = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) })
    try {
      const v = await out.getPrimaryVideoTrack()
      return { blob, mime, duration: await out.computeDuration(), ...(v ? { width: await v.getDisplayWidth(), height: await v.getDisplayHeight() } : {}) }
    } finally { out.dispose() }
  } finally { input.dispose() }
}

/** When each picture of a file comes on screen, in seconds. */
async function pictureTimes(blob: Blob): Promise<number[]> {
  const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) }), times: number[] = []
  try {
    const v = await input.getPrimaryVideoTrack()
    if (v) for await (const p of new mb.EncodedPacketSink(v).packets(undefined, undefined, { metadataOnly: true })) times.push(p.timestamp)
    return times.sort((a, b) => a - b)
  } finally { input.dispose() }
}

const NAMES: Record<PieceTrack['key'], string> = { screen: 'Screen', camera: 'Camera', mic: 'Microphone' }
const FOLDER = 'Recordings'
async function folder(): Promise<string | null> {
  const here = useLibrary.getState().assetFolders.find((f) => f.name === FOLDER && !f.parentId && !f.trashedAt)
  return (here ?? (await createAssetFolder(FOLDER)))?.id ?? null
}

const nameOf = (d: Draft, key: PieceTrack['key']) => (d.deck && key === 'screen' ? 'Slides' : NAMES[key])

/** Puts a new take in the recording it was made for. Null when that is gone, or the slide was cut out of it. */
async function replace(d: Draft, takes: Take[]): Promise<Finished | null> {
  const made = useLibrary.getState().designs.find((x) => x.id === d.into!.id && !x.trashedAt), video = made && (await readProject(made.id))?.video
  if (!made || !video) return null
  const before = normalize(video), part = slideParts(before).find((p) => p.clips.includes(d.into!.clip))
  if (!part) return null
  await putVideo(made.id, swapPart(before, part.from, part.to, buildVideo(d.look, takes, undefined, d.deck)))
  return { made: useLibrary.getState().designs.find((x) => x.id === made.id) ?? made, before }
}

/** `before` is the recording without the new take, for going back to the old one. */
export interface Finished { made: DesignMeta; before?: VideoDoc }
/** Nothing is deleted until the project exists. If this fails halfway, the pieces are still there for another try. */
export async function finishRecording(d: Draft, onProgress: (share: number, label: string) => void = () => undefined): Promise<Finished> {
  const takes: Take[] = [], assets: Asset[] = [], posters = new Map<string, Blob>(), into = await folder(), now = Date.now()
  for (const [i, t] of d.tracks.entries()) {
    const label = `Saving the ${nameOf(d, t.key).toLowerCase()}`
    onProgress(i / d.tracks.length, label)
    const pieces = await readPieces(d.id, t.key), raw = new Blob(pieces, { type: t.mime })
    if (!raw.size) continue
    let r: Ready
    try { r = await tidyFile(raw, t.mime, (s) => onProgress((i + s) / d.tracks.length, label)) } catch (e) {
      // A track too short to hold a single picture is left out, as long as another one is there.
      if (d.tracks.length > 1 && raw.size < 4096) continue
      throw e
    }
    const poster = t.key === 'mic' ? undefined : (await probeMedia(r.blob, 'video').catch(() => undefined))?.poster
    const name = `${d.title}, ${nameOf(d, t.key).toLowerCase()}`
    const a = await saveAsset({ id: uid(), name, type: t.key === 'mic' ? 'audio' : 'video', mime: r.mime, size: r.blob.size, duration: r.duration, ...(r.width ? { width: r.width, height: r.height } : {}), folderId: into, source: 'made', tags: ['recording'], createdAt: now, updatedAt: now, blob: r.blob, poster })
    assets.push(a)
    if (poster) posters.set(a.id, poster)
    if (d.deck && t.key === 'screen') d = { ...d, deck: { ...d.deck, marks: onPictures(d.deck.marks, await pictureTimes(r.blob).catch(() => []), t.start) } }
    takes.push({ kind: t.key, assetId: a.id, name: nameOf(d, t.key), width: r.width, height: r.height, duration: r.duration, start: t.start, sound: t.sound })
  }
  if (!takes.length) throw new Error('Nothing was recorded')
  addAssets(assets)
  if (d.into) {
    onProgress(1, 'Putting it in its place')
    const done = await replace(d, takes)
    if (done) { await dropDraft(d.id).catch(() => undefined); return done }
  }
  const video = buildVideo(d.look, takes, d.title, d.deck), { width, height } = d.look
  onProgress(1, 'Making the project')
  const pictures = new Map<string, ImageBitmap>()
  for (const x of [...video.clips, ...video.overlays]) { const p = x.assetId && posters.get(x.assetId); if (p) pictures.set(x.id, await createImageBitmap(p)) }
  const thumbnail = await coverOf(video, width, height, Math.min(1, takes[0].duration / 2), (id) => { const b = pictures.get(id); return b ? { source: b, width: b.width, height: b.height } : null })
  for (const b of pictures.values()) b.close()
  const made = await createDesign({ title: d.title, categoryId: 'recording', width, height, kind: 'video', video, extra: { thumbnail } })
  if (!made) throw new Error('The project could not be made')
  await dropDraft(d.id).catch(() => undefined)
  return { made }
}

export const videoOf = async (id: string) => (await loadContent(id))?.video
