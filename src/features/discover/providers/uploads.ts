import { isPicture } from '@/services/assets'
import { useLibrary } from '@/stores/library'
import type { Asset } from '@/types'
import type { Ask, Format, Found, FoundType, Provider } from '../types'
import { answer } from './answer'

/* The person's own files, so a search also finds what they brought along themselves. */

const FORMAT: Record<string, Format> = { 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }
const typeOf = (a: Asset): FoundType | null => (a.type === 'svg' ? 'graphic' : isPicture(a) ? 'photo' : a.type === 'video' || a.type === 'audio' ? a.type : null)
/** Pieces that came out of this library are left out: they are in the results as themselves. */
export const uploadItems = (assets = useLibrary.getState().assets): Found[] => assets.flatMap((a) => {
  const type = typeOf(a), format = FORMAT[a.mime]
  if (!type || !format || a.trashedAt || a.origin) return []
  return [{ id: `uploads:${a.id}`, asset: a.id, name: a.name.replace(/\.\w{2,4}$/, ''), type, group: '', tags: (a.tags ?? []).join(' '), provider: 'uploads', licence: { name: 'Your own file', credit: false }, format, width: a.width, height: a.height, duration: a.duration, added: a.createdAt, look: type === 'photo' ? 'photo' : undefined }]
})
export const uploads: Provider = {
  id: 'uploads', name: 'Your uploads', about: 'Files from your media library', types: () => ['photo', 'graphic', 'video', 'audio'], sorts: () => ['new', 'name'],
  // While somebody is only looking around, their own files are in "Saved" and stay out of the way.
  search: async (ask: Ask, page) => (ask.topic && ask.filters.provider !== 'uploads' ? { items: [], more: false } : answer(uploadItems(), { ...ask, group: undefined }, page)),
}
