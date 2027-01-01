import type { Asset, AssetFolder, AssetType, DesignMeta } from '@/types'
import { folderPath } from '@/stores/assets'

export type SectionId =
  | 'all' | 'images' | 'videos' | 'audio' | 'documents' | 'graphics' | 'illustrations' | 'icons' | 'fonts'
  | 'uploaded' | 'recent' | 'favourites' | 'shared' | 'trash'
export type SortKey = 'date' | 'name' | 'type' | 'size' | 'used'
export type DateBand = '' | 'day' | 'week' | 'month' | 'year'
export type SizeBand = '' | 'small' | 'medium' | 'large'

export interface Query {
  text: string
  section: SectionId
  /** undefined looks everywhere, null at the top level only. */
  folderId?: string | null
  collectionId?: string
  type: AssetType | ''
  date: DateBand
  size: SizeBand
  tag: string
  sort: SortKey
  down: boolean
}
export const START: Query = { text: '', section: 'all', type: '', date: '', size: '', tag: '', sort: 'date', down: true }

const DAY = 86_400_000
const SPAN: Record<Exclude<DateBand, ''>, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY }
const MB = 1024 * 1024
const picture = (a: Asset) => a.type === 'image' || a.type === 'svg' || a.type === 'gif'
export const isDocument = (a: Pick<Asset, 'type'>): boolean => a.type === 'pdf' || a.type === 'docx' || a.type === 'pptx'

const SECTION: Record<SectionId, (a: Asset, shared: Set<string>) => boolean> = {
  all: () => true,
  images: picture,
  videos: (a) => a.type === 'video',
  audio: (a) => a.type === 'audio',
  documents: isDocument,
  graphics: (a) => a.role === 'graphic',
  illustrations: (a) => a.role === 'illustration',
  icons: (a) => a.role === 'icon',
  fonts: (a) => a.type === 'font',
  // Files from before this was recorded were all uploads or cut-outs.
  uploaded: (a) => !a.source || a.source === 'upload',
  recent: (a) => !!a.accessedAt,
  favourites: (a) => !!a.starred,
  shared: (a, shared) => a.source === 'shared' || shared.has(a.id),
  trash: () => true,
}

/** Files other people can see: whatever sits in a project that is shared, or came from someone else. */
export function sharedIds(designs: DesignMeta[]): Set<string> {
  return new Set(designs.filter((d) => !d.trashedAt && (d.origin === 'shared' || d.shares.length || d.collaborators.length)).flatMap((d) => d.media ?? []))
}

/** Accents and case do not matter: "cafe" finds "Café". */
export const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (s: string) => plain(s).split(/\s+/).filter(Boolean)

function matches(a: Asset, need: string[], folders: AssetFolder[]): boolean {
  if (!need.length) return true
  const text = plain([a.name, a.family, a.font?.name, a.description, ...(a.tags ?? []), ...folderPath(a.folderId, folders).map((f) => f.name)].filter(Boolean).join(' '))
  return need.every((w) => text.includes(w))
}

/**
 * Finds files by something other than their words, such as what a picture shows. A service can be added with
 * `addSearcher`; its answers join the ones from names, tags and folders.
 */
export interface AssetSearcher { id: string; find(text: string, assets: Asset[], signal: AbortSignal): Promise<string[]> }
export const searchers: AssetSearcher[] = []
export function addSearcher(s: AssetSearcher): () => void {
  searchers.push(s)
  return () => { const i = searchers.indexOf(s); if (i >= 0) searchers.splice(i, 1) }
}

const ORDER: Record<SortKey, (a: Asset, b: Asset) => number> = {
  date: (a, b) => a.createdAt - b.createdAt,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  type: (a, b) => a.type.localeCompare(b.type) || b.name.localeCompare(a.name),
  size: (a, b) => a.size - b.size,
  used: (a, b) => (a.accessedAt ?? 0) - (b.accessedAt ?? 0),
}

interface Sources { folders: AssetFolder[]; shared: Set<string>; collection?: string[]; also?: Set<string>; now?: number }

export function findAssets(assets: Asset[], q: Query, { folders, shared, collection, also, now = Date.now() }: Sources): Asset[] {
  const need = words(q.text), listed = collection && new Set(collection)
  const out = assets.filter((a) => {
    // Pictures the app made for itself, such as PDF pages, only show up once they are in the trash.
    if (a.hidden && q.section !== 'trash') return false
    if (!!a.trashedAt !== (q.section === 'trash') || !SECTION[q.section](a, shared)) return false
    if (listed && !listed.has(a.id)) return false
    // A search looks inside every folder below the open one's level, so nothing hides from it.
    if (q.folderId !== undefined && !need.length && (a.folderId ?? null) !== q.folderId) return false
    if (q.folderId && need.length && !folderPath(a.folderId, folders).some((f) => f.id === q.folderId)) return false
    if (q.type && a.type !== q.type) return false
    if (q.date && now - a.createdAt > SPAN[q.date]) return false
    if (q.size && (q.size === 'small' ? a.size >= MB : q.size === 'medium' ? a.size < MB || a.size > 10 * MB : a.size <= 10 * MB)) return false
    if (q.tag && !a.tags?.includes(q.tag)) return false
    return matches(a, need, folders) || !!also?.has(a.id)
  })
  return out.sort((a, b) => ORDER[q.sort](a, b) * (q.down ? -1 : 1))
}

export function tagsOf(assets: Asset[]): string[] {
  const n = new Map<string, number>()
  for (const a of assets) if (!a.trashedAt && !a.hidden) for (const t of a.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t)
}
