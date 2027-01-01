import { getAsset } from '@/services/assets'
import { emptyVideo, loadContent, logActivity, saveContent, settleDraft, useLibrary } from '@/stores/library'
import type { Asset, VideoDoc } from '@/types'
import { appendAssets, isPicture } from './make'
import { coverOf } from './stills'

/** Adds library files to the end of a saved video that is not open in an editor. */
export async function appendToVideo(designId: string, assets: Asset[]): Promise<void> {
  const usable = assets.filter((a) => a.type === 'video' || a.type === 'audio' || isPicture(a))
  if (!usable.length) throw new Error('Only videos, pictures and sound can go into a video')
  await settleDraft(designId)
  const content = await loadContent(designId), meta = useLibrary.getState().designs.find((d) => d.id === designId)
  if (!content || !meta) throw new Error('This video could not be opened')
  const video = appendAssets(content.video ?? emptyVideo(), usable)
  // Footage cannot be drawn without playing it, so its own cover picture stands in.
  const first = usable.find((a) => a.type !== 'audio')
  const thumbnail = meta.thumbnail ?? (first && (await getAsset(first.id))?.poster) ?? (first ? await coverOf(video, meta.width, meta.height, 0) : undefined)
  await saveContent(designId, { pages: [], video }, thumbnail ? { thumbnail } : {})
  void logActivity(meta, 'Edited')
}

/** Saves a video that is not open in an editor, also where others can see it. */
export async function putVideo(id: string, video: VideoDoc): Promise<void> {
  const meta = useLibrary.getState().designs.find((d) => d.id === id)
  if (!meta) throw new Error('This video could not be opened')
  await saveContent(id, { pages: [], video }, {})
  if (meta.online) await (await import('@/features/online/whole')).pushWhole(id, { video }, { title: meta.title, width: meta.width, height: meta.height, pageCount: 1 })
  void logActivity(meta, 'Edited')
}
