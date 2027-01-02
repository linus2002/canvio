import { report } from '@/services/problems'
import { create } from 'zustand'
import { classify, importFile, type ImportOptions } from '@/services/assets'
import { registerFontAsset } from '@/services/fonts'
import { storage, storageErrorMessage } from '@/services/storage'
import type { Asset, AssetType, BrandSlot, UploadRecord } from '@/types'
import { errorMessage, uid } from '@/utils'
import { addToCollection, addToKit, destroyAssets, duplicateAssets } from './assets'
import { addAssets, patchAssets, teamRules, useLibrary } from './library'
import { homeOf, useWorkspace } from './workspace'

export interface UploadItem {
  id: string
  file: File
  name: string
  size: number
  type?: AssetType
  status: 'waiting' | 'working' | UploadRecord['status']
  progress: number
  note?: string
  assetId?: string
  target: UploadTarget
}
/** Where new files go, on top of any facts to set on them. */
export type UploadTarget = Partial<Asset> & { brandKitId?: string; brandSlot?: BrandSlot; collectionId?: string }

interface UploadState { items: UploadItem[]; history: UploadRecord[] | null }
export const useUploads = create<UploadState>(() => ({ items: [], history: null }))
const { getState: get, setState: set } = useUploads

export const isActive = (i: UploadItem): boolean => i.status === 'waiting' || i.status === 'working'
const HISTORY_LIMIT = 500
/** Reading and shrinking pictures is heavy, so only a few files are handled at a time. */
const AT_ONCE = 3
const stops = new Map<string, AbortController>()
const patch = (id: string, p: Partial<UploadItem>) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }))

let busy = 0
const queue: (() => void)[] = []
async function turn(): Promise<void> {
  if (busy >= AT_ONCE) await new Promise<void>((r) => queue.push(r))
  busy++
}
const release = () => { busy--; queue.shift()?.() }

const log = (i: UploadItem, r: Pick<UploadRecord, 'status' | 'note' | 'assetId'>): Promise<void> => addHistory({ name: i.name, size: i.size, type: i.type, ...r })
export async function addHistory(r: Omit<UploadRecord, 'id' | 'at'>): Promise<void> {
  const item: UploadRecord = { id: uid(), at: Date.now(), ...r }
  const all = [item, ...(get().history ?? await readHistory())]
  set({ history: all.slice(0, HISTORY_LIMIT) })
  await storage.put('uploads', item).catch(() => undefined)
  for (const old of all.slice(HISTORY_LIMIT)) void storage.remove('uploads', old.id).catch(() => undefined)
}
const readHistory = async () => (await storage.list<UploadRecord>('uploads').catch(() => [])).sort((a, b) => b.at - a.at)
export async function loadUploadHistory(): Promise<void> { if (!get().history) set({ history: await readHistory() }) }
export const removeHistory = async (ids: string[]): Promise<void> => {
  set((s) => ({ history: s.history?.filter((r) => !ids.includes(r.id)) ?? null }))
  for (const id of ids) await storage.remove('uploads', id).catch(() => undefined)
}
/** Imports are kept in the same list, and are cleared on their own page. */
export async function clearUploadHistory(): Promise<void> {
  const all = (get().history ?? []).filter((r) => !r.import)
  set((s) => ({ history: s.history?.filter((r) => r.import) ?? [] }))
  for (const r of all) await storage.remove('uploads', r.id).catch(() => undefined)
}

async function place(asset: Asset, t: UploadTarget): Promise<void> {
  if (t.brandKitId) await addToKit(t.brandKitId, t.brandSlot ?? 'elements', [asset.id])
  if (t.collectionId) await addToCollection(t.collectionId, [asset.id])
}

async function work(item: UploadItem): Promise<Asset | undefined> {
  const stop = new AbortController()
  stops.set(item.id, stop)
  await turn()
  try {
    stop.signal.throwIfAborted()
    patch(item.id, { status: 'working' })
    const { brandKitId: _k, brandSlot: _s, collectionId: _c, ...facts } = item.target
    let again: Asset | undefined, note: string | undefined
    // Files added in a team's workspace are the team's. Everywhere else they stay personal.
    const home = useWorkspace.getState().active, to = teamRules()?.mark('upload')
    if (home && !to) throw new Error('Your role in this team does not allow adding files')
    const o: ImportOptions = {
      signal: stop.signal,
      onProgress: (progress) => patch(item.id, { progress }),
      onNote: (n) => { note = n },
      same: (hash) => (again = useLibrary.getState().assets.find((a) => a.hash === hash && !a.hidden && homeOf(a) === home)),
    }
    let asset = await importFile(item.file, facts, o)
    if (again) {
      const note = again.trashedAt ? 'It was in the trash, so it was restored' : 'Already in your library'
      if (again.trashedAt) await patchAssets([again.id], { trashedAt: null, folderId: null })
      await place(asset, item.target)
      patch(item.id, { status: 'duplicate', progress: 1, note, assetId: asset.id })
      await log(item, { status: 'duplicate', note, assetId: asset.id })
      return useLibrary.getState().assets.find((a) => a.id === asset.id)
    }
    addAssets([asset])
    if (to) asset = await teamRules()!.adopt(asset, to.id).catch(async (e) => { await destroyAssets([asset.id]); throw e })
    if (asset.type === 'font') await registerFontAsset(asset).catch(async () => { await destroyAssets([asset.id]); throw new Error(`${item.name}: this font file could not be read`) })
    await place(asset, item.target)
    patch(item.id, { status: 'done', progress: 1, note, assetId: asset.id })
    await log(item, { status: 'done', note, assetId: asset.id })
    return asset
  } catch (e) {
    report('upload', e)
    const cancelled = stop.signal.aborted
    const note = cancelled ? 'Cancelled' : e instanceof DOMException ? storageErrorMessage(e) : errorMessage(e)
    patch(item.id, { status: cancelled ? 'cancelled' : 'failed', note })
    await log(item, { status: cancelled ? 'cancelled' : 'failed', note })
    return undefined
  } finally {
    stops.delete(item.id)
    release()
  }
}

/** Takes files in, and resolves with the ones that made it, in the order they were given. */
export async function uploadFiles(files: Iterable<File>, target: UploadTarget = {}): Promise<Asset[]> {
  const items = [...files].map((file): UploadItem => {
    const kind = classify(file)
    return { id: uid(), file, name: file.name, size: file.size, type: 'type' in kind ? kind.type : undefined, status: 'waiting', progress: 0, target }
  })
  set((s) => ({ items: [...s.items.filter(isActive), ...items] }))
  // Two of the same file in one batch: the second waits for the first, so it can be recognised.
  const seen = new Map<string, Promise<unknown>>()
  const jobs = items.map((i) => {
    const key = `${i.size}`, before = seen.get(key), job = before ? before.then(() => work(i)) : work(i)
    seen.set(key, job)
    return job
  })
  return (await Promise.all(jobs)).filter((a): a is Asset => !!a)
}

export const cancelUpload = (id: string): void => stops.get(id)?.abort(new DOMException('Cancelled', 'AbortError'))
export const cancelUploads = (): void => { for (const s of [...stops.values()]) s.abort(new DOMException('Cancelled', 'AbortError')) }
export async function retryUpload(id: string): Promise<void> {
  const i = get().items.find((x) => x.id === id)
  if (!i) return
  const next: UploadItem = { ...i, status: 'waiting', progress: 0, note: undefined }
  patch(id, next)
  await work(next)
}
/** Adds a second entry for a file that was recognised. */
export async function keepBoth(id: string): Promise<void> {
  const i = get().items.find((x) => x.id === id)
  if (!i?.assetId) return
  const [copy] = await duplicateAssets([i.assetId], { folderId: i.target.folderId ?? null })
  if (copy) patch(id, { status: 'done', note: 'Added a second copy', assetId: copy.id })
}
export const dismissUploads = (): void => set((s) => ({ items: s.items.filter(isActive) }))
