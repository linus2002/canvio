import { drafts, pieceOf } from '@/features/recording/pieces'
import { LIGHT, files, room, storage, type Room } from '@/services/storage'
import type { Asset, AssetType, DesignMeta, DesignContent } from '@/types'

export type Pile = 'images' | 'videos' | 'audio' | 'documents' | 'other'
export const PILE: Record<AssetType, Pile> = { image: 'images', svg: 'images', gif: 'images', video: 'videos', audio: 'audio', pdf: 'documents', docx: 'documents', pptx: 'documents', font: 'other', icc: 'other' }

export interface StorageReport {
  piles: Record<Pile, { bytes: number; count: number }>
  /** Small previews, project covers and the projects themselves. */
  projects: number
  total: number
  /** Real size of each file in the store, by asset. */
  sizeOf: Map<string, number>
  /** Files whose bytes are not in this browser: in the cloud copy only, or lost. */
  away: string[]
  /** Small copies of large films, for the video editor. */
  light: { refs: string[]; bytes: number }
  /** What a recording stored so far that is still going on, or was interrupted. */
  unfinished: number
  /** Bytes no record points to any more. */
  stray: { refs: string[]; bytes: number }
  room?: Room
}

const AN_HOUR = 3_600_000

/** Adds up what is really stored. Bytes that copies share are counted once. */
export function measure(assets: (Asset & { blob?: Blob; poster?: Blob })[], sizes: Map<string, number>, projects: number, recordings: Set<string> = new Set()): Omit<StorageReport, 'room'> {
  const piles: StorageReport['piles'] = { images: { bytes: 0, count: 0 }, videos: { bytes: 0, count: 0 }, audio: { bytes: 0, count: 0 }, documents: { bytes: 0, count: 0 }, other: { bytes: 0, count: 0 } }
  const seen = new Set<string>(), sizeOf = new Map<string, number>(), away: string[] = []
  for (const a of assets) {
    const own = (a.fileRef ? sizes.get(a.fileRef) : a.blob?.size) ?? 0, pile = piles[PILE[a.type]]
    sizeOf.set(a.id, own)
    if (a.fileRef && !sizes.has(a.fileRef)) away.push(a.id)
    pile.count++
    if (!a.fileRef || !seen.has(a.fileRef)) pile.bytes += own
    if (a.fileRef) seen.add(a.fileRef)
    if (a.thumbRef) { if (!seen.has(a.thumbRef)) piles.other.bytes += sizes.get(a.thumbRef) ?? 0; seen.add(a.thumbRef) } else piles.other.bytes += a.poster?.size ?? 0
  }
  const small = [...sizes].filter(([ref]) => ref.startsWith(LIGHT) && seen.has(ref.slice(LIGHT.length))), light = { refs: small.map(([r]) => r), bytes: small.reduce((n, [, b]) => n + b, 0) }
  piles.other.bytes += light.bytes
  for (const r of light.refs) seen.add(r)
  const spare = [...sizes].filter(([ref]) => !seen.has(ref)), waiting = (ref: string) => recordings.has(pieceOf(ref) ?? ''), loose = spare.filter(([ref]) => !waiting(ref))
  const unfinished = spare.reduce((n, [ref, b]) => n + (waiting(ref) ? b : 0), 0)
  const stray = { refs: loose.map(([r]) => r), bytes: loose.reduce((n, [, b]) => n + b, 0) }
  return { piles, projects, total: Object.values(piles).reduce((n, p) => n + p.bytes, 0) + projects + unfinished + stray.bytes, sizeOf, away, light, unfinished, stray }
}

export async function storageReport(): Promise<StorageReport> {
  // Records are read fresh, so another tab's work is counted too.
  const [assets, sizes, designs, contents, space, going] = await Promise.all([storage.list<Asset>('assets'), files.sizes(), storage.list<DesignMeta>('designs'), storage.list<DesignContent>('contents'), room(), drafts()])
  const text = new TextEncoder()
  const projects = designs.reduce((n, d) => n + (d.thumbnail?.size ?? 0), 0) + contents.reduce((n, c) => n + text.encode(JSON.stringify(c)).length, 0)
  return { ...measure(assets, sizes, projects, new Set(going.map((d) => d.id))), room: space }
}

/** Clears bytes that belong to nothing. They are looked up again first, and never while files are coming in. */
export async function clearStray(refs: string[]): Promise<number> {
  const assets = await storage.list<Asset>('assets'), used = new Set(assets.flatMap((a) => [a.fileRef, a.thumbRef])), going = new Set((await drafts()).map((d) => d.id))
  let n = 0
  for (const r of refs) if (!used.has(r) && !going.has(pieceOf(r) ?? '')) { await files.remove(r); n++ }
  return n
}

/** Deletes light copies. The films they were made from stay. */
export async function clearLight(refs: string[]): Promise<void> { for (const r of refs) if (r.startsWith(LIGHT)) await files.remove(r) }

/** Files that nothing points to: no project, kit, collection or star, and not touched for an hour. */
export function unusedAssets(assets: Asset[], designs: DesignMeta[], kept: Set<string>, now = Date.now()): Asset[] {
  const used = new Set(designs.flatMap((d) => d.media ?? []))
  return assets.filter((a) => !a.trashedAt && !a.starred && !used.has(a.id) && !kept.has(a.id) && now - Math.max(a.createdAt, a.accessedAt ?? 0) > AN_HOUR)
}

/** The same content stored more than once. The first of each set is the oldest. */
export function repeatedAssets(assets: Asset[]): Asset[][] {
  const by = new Map<string, Asset[]>()
  for (const a of assets) if (a.hash && !a.trashedAt) by.set(a.hash, [...(by.get(a.hash) ?? []), a])
  return [...by.values()].filter((l) => new Set(l.map((a) => a.fileRef)).size > 1).map((l) => l.sort((a, b) => a.createdAt - b.createdAt))
}
