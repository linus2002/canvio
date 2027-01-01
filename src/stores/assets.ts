import { releaseAssetUrl } from '@/services/assets'
import { files, storage } from '@/services/storage'
import type { Asset, AssetCollection, AssetFolder, BrandKit, BrandSlot, DesignMeta } from '@/types'
import { uid } from '@/utils'
import { addAssets, guard, markNew, patchAssets, patchBrandKit, teamRules, tell, tellGone, useLibrary } from './library'
import { toast } from './ui'
import { homeOf, useWorkspace } from './workspace'

/* Everything people do with files in the library: folders, collections, trash, copies and where a file is used. */

const get = useLibrary.getState
const set = useLibrary.setState
const byName = <T extends { name: string }>(l: T[]) => l.sort((a, b) => a.name.localeCompare(b.name))
const count = (n: number, one = 'file') => `${n} ${n === 1 ? one : `${one}s`}`

/* Where a file is used */

export interface Usage { designs: DesignMeta[]; kits: BrandKit[] }
export function usageOf(id: string): Usage {
  const { designs, brandKits } = get()
  return { designs: designs.filter((d) => d.media?.includes(id)), kits: brandKits.filter((k) => Object.values(k.files).some((l) => l.includes(id))) }
}

/* Copies */

/** A second entry for the same bytes: it can have its own name, folder and tags, and takes no extra room. */
export async function duplicateAssets(ids: string[], change: Partial<Asset> = {}): Promise<Asset[]> {
  const now = Date.now(), rules = teamRules(), sources = get().assets.filter((a) => ids.includes(a.id) && a.fileRef)
  if (rules && (useWorkspace.getState().active || sources.some((a) => a.online))) {
    const out: Asset[] = []
    await guard(async () => { for (const a of sources) out.push(await rules.copy(a, { name: a.name.replace(/(\.[^.]+)?$/, (e) => ` copy${e}`), createdAt: now, updatedAt: now, accessedAt: undefined, starred: false, trashedAt: null, ...change })) })
    return out
  }
  const made = sources.map((a): Asset => {
    const name = a.name.replace(/(\.[^.]+)?$/, (e) => ` copy${e}`)
    // A font keeps the name designs know it by, so a copy cannot take its place.
    return { ...a, name, id: uid(), createdAt: now, updatedAt: now, accessedAt: undefined, starred: false, trashedAt: null, ...change }
  })
  await guard(async () => { await storage.putMany(made.map((item) => ({ collection: 'assets' as const, item }))); addAssets(made) })
  return made
}

/* Folders */

export const createAssetFolder = (name: string, parentId: string | null = null): Promise<AssetFolder | undefined> =>
  guard(async () => {
    const now = Date.now(), f: AssetFolder = { id: uid(), name, parentId, createdAt: now, updatedAt: now, ...markNew('upload') }
    await tell('assetFolder', f)
    await storage.put('assetFolders', f)
    set((s) => ({ assetFolders: byName([...s.assetFolders, f]) }))
    return f
  })

/** The folder and everything below it. */
export function folderTree(id: string, all = get().assetFolders): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) for (const f of all) if (f.parentId === out[i] && !out.includes(f.id)) out.push(f.id)
  return out
}
/** From the top level down to the folder. */
export function folderPath(id: string | null | undefined, all = get().assetFolders): AssetFolder[] {
  const out: AssetFolder[] = []
  for (let f = all.find((x) => x.id === id); f && !out.includes(f); f = all.find((x) => x.id === f!.parentId)) out.unshift(f)
  return out
}

async function patchFolders(ids: string[], patch: Partial<AssetFolder>): Promise<void> {
  const next = get().assetFolders.filter((f) => ids.includes(f.id)).map((f) => ({ ...f, updatedAt: Date.now(), ...patch }))
  await guard(async () => {
    for (const f of next) await tell('assetFolder', f)
    await storage.putMany(next.map((item) => ({ collection: 'assetFolders' as const, item })))
    set((s) => ({ assetFolders: byName(s.assetFolders.map((f) => next.find((n) => n.id === f.id) ?? f)) }))
  })
}
export const renameAssetFolder = (id: string, name: string): Promise<void> => patchFolders([id], { name })
export async function moveAssetFolder(id: string, parentId: string | null): Promise<void> {
  if (parentId && folderTree(id).includes(parentId)) { toast('A folder cannot go inside itself'); return }
  await patchFolders([id], { parentId })
}
export const moveAssets = (ids: string[], folderId: string | null): Promise<void> => patchAssets(ids, { folderId })

/* Trash */

export async function trashAssets(ids: string[]): Promise<void> {
  if (!ids.length) return
  await patchAssets(ids, { trashedAt: Date.now() })
  toast(`${count(ids.length)} moved to trash`, 'info', { label: 'Undo', run: () => void restoreAssets(ids) })
}
export async function restoreAssets(ids: string[]): Promise<void> {
  // A file whose folder is gone or still in the trash comes back at the top level.
  const open = new Set(get().assetFolders.filter((f) => !f.trashedAt).map((f) => f.id))
  await patchAssets(ids, (a) => ({ trashedAt: null, folderId: a.folderId && open.has(a.folderId) ? a.folderId : null }))
}

/** What is inside goes along and carries the same moment, so restoring the folder brings back exactly that. */
export async function trashAssetFolder(id: string): Promise<void> {
  const tree = folderTree(id).filter((f) => !get().assetFolders.find((x) => x.id === f)?.trashedAt)
  const inside = get().assets.filter((a) => a.folderId && tree.includes(a.folderId) && !a.trashedAt).map((a) => a.id), trashedAt = Date.now()
  const name = get().assetFolders.find((f) => f.id === id)?.name
  await patchFolders(tree, { trashedAt })
  await patchAssets(inside, { trashedAt })
  toast(`"${name}" moved to trash${inside.length ? ` with ${count(inside.length)}` : ''}`, 'info', { label: 'Undo', run: () => void restoreAssetFolder(id) })
}
export async function restoreAssetFolder(id: string): Promise<void> {
  const { assetFolders, assets } = get(), folder = assetFolders.find((f) => f.id === id)
  if (!folder?.trashedAt) return
  const at = folder.trashedAt
  const tree = folderTree(id).filter((f) => assetFolders.find((x) => x.id === f)?.trashedAt === at)
  const parent = assetFolders.find((f) => f.id === folder.parentId)
  await patchFolders(tree, { trashedAt: null })
  if (folder.parentId && (!parent || parent.trashedAt)) await patchFolders([id], { parentId: null })
  await patchAssets(assets.filter((a) => a.folderId && tree.includes(a.folderId) && a.trashedAt === at).map((a) => a.id), { trashedAt: null })
}

/** Removes files for good. Bytes shared with a copy stay until the last copy goes. */
export async function destroyAssets(ids: string[]): Promise<void> {
  const gone = get().assets.filter((a) => ids.includes(a.id)), rest = get().assets.filter((a) => !ids.includes(a.id))
  await guard(async () => {
    const rules = teamRules()
    if (rules) for (const a of gone) if (a.online?.teamId) await rules.removeFile(a)
    // Lists a team shares may belong to somebody else. A file that is gone simply does not show in them.
    const lists = get().collections.filter((c) => !c.team && c.assetIds.some((x) => ids.includes(x))).map((c) => ({ ...c, assetIds: c.assetIds.filter((x) => !ids.includes(x)), updatedAt: Date.now() }))
    for (const k of get().brandKits) if (!k.team && Object.values(k.files).some((l) => l.some((x) => ids.includes(x)))) await patchBrandKit(k.id, { files: Object.fromEntries(Object.entries(k.files).map(([s, l]) => [s, l.filter((x) => !ids.includes(x))])) as BrandKit['files'] })
    await storage.putMany(lists.map((item) => ({ collection: 'collections' as const, item })))
    for (const a of gone) {
      await storage.remove('assets', a.id)
      for (const ref of [a.fileRef, a.thumbRef]) if (ref && !rest.some((r) => r.fileRef === ref || r.thumbRef === ref)) await files.remove(ref)
      releaseAssetUrl(a.id)
    }
    set((s) => ({ assets: s.assets.filter((a) => !ids.includes(a.id)), collections: s.collections.map((c) => lists.find((l) => l.id === c.id) ?? c) }))
  })
}
export async function destroyAssetFolder(id: string): Promise<void> {
  const tree = folderTree(id)
  await destroyAssets(get().assets.filter((a) => a.trashedAt && a.folderId && tree.includes(a.folderId)).map((a) => a.id))
  // Files that were taken out of the trash on their own keep existing, at the top level.
  await patchAssets(get().assets.filter((a) => a.folderId && tree.includes(a.folderId)).map((a) => a.id), { folderId: null })
  await guard(async () => { for (const f of [...tree].reverse()) { await tellGone(get().assetFolders.find((x) => x.id === f)); await storage.remove('assetFolders', f) } set((s) => ({ assetFolders: s.assetFolders.filter((f) => !tree.includes(f.id)) })) })
}
/** Only the trash on screen: a team's and your own are emptied separately. */
export async function emptyAssetTrash(): Promise<void> {
  const active = useWorkspace.getState().active
  await destroyAssets(get().assets.filter((a) => a.trashedAt && homeOf(a) === active).map((a) => a.id))
  const top = get().assetFolders.filter((f) => f.trashedAt && homeOf(f) === active).map((f) => f.id)
  for (const id of top) if (get().assetFolders.some((f) => f.id === id)) await destroyAssetFolder(id)
}

/* Collections */

export const COLLECTION_IDEAS = ['Marketing materials', 'Social media assets', 'Product photography', 'Company branding', 'Presentation assets', 'Campaign graphics', 'Personal resources']

export const createCollection = (name: string, assetIds: string[] = []): Promise<AssetCollection | undefined> =>
  guard(async () => {
    const now = Date.now(), c: AssetCollection = { id: uid(), name, assetIds, createdAt: now, updatedAt: now, ...markNew('upload') }
    await tell('collection', c)
    await storage.put('collections', c)
    set((s) => ({ collections: byName([...s.collections, c]) }))
    return c
  })
export const patchCollection = (id: string, patch: Partial<Pick<AssetCollection, 'name' | 'description' | 'assetIds'>>): Promise<void> =>
  guard(async () => {
    const c = get().collections.find((x) => x.id === id)
    if (!c) return
    const next = { ...c, ...patch, updatedAt: Date.now() }
    await tell('collection', next)
    await storage.put('collections', next)
    set((s) => ({ collections: byName(s.collections.map((x) => (x.id === id ? next : x))) }))
  }).then(() => undefined)
export async function addToCollection(id: string, ids: string[]): Promise<void> {
  const c = get().collections.find((x) => x.id === id)
  if (c) await patchCollection(id, { assetIds: [...new Set([...c.assetIds, ...ids])] })
}
export async function removeFromCollection(id: string, ids: string[]): Promise<void> {
  const c = get().collections.find((x) => x.id === id)
  if (c) await patchCollection(id, { assetIds: c.assetIds.filter((x) => !ids.includes(x)) })
}
/** The files themselves stay. */
export const deleteCollection = (id: string): Promise<void> =>
  guard(async () => { await tellGone(get().collections.find((c) => c.id === id)); await storage.remove('collections', id); set((s) => ({ collections: s.collections.filter((c) => c.id !== id) })) }).then(() => undefined)

/* Brand kits */

export async function addToKit(kitId: string, slot: BrandSlot, ids: string[]): Promise<void> {
  const k = get().brandKits.find((x) => x.id === kitId)
  if (!k || !ids.length) return
  // There is one main logo. The one it replaces stays in the kit.
  const f = k.files, old = slot === 'logo' ? f.logo.filter((x) => x !== ids[0]) : []
  await patchBrandKit(kitId, { files: slot === 'logo' ? { ...f, logo: [ids[0]], altLogos: [...new Set([...f.altLogos.filter((x) => x !== ids[0]), ...old, ...ids.slice(1)])] } : { ...f, [slot]: [...new Set([...f[slot], ...ids])] } })
}
export async function removeFromKit(kitId: string, slot: BrandSlot, id: string): Promise<void> {
  const k = get().brandKits.find((x) => x.id === kitId)
  if (k) await patchBrandKit(kitId, { files: { ...k.files, [slot]: k.files[slot].filter((x) => x !== id) } })
}
