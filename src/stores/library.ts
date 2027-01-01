import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { create } from 'zustand'
import { fullKit } from '@/features/brand-kit/kit'
import { moveOldFiles } from '@/services/assets'
import { fontFamily, registerFontAsset } from '@/services/fonts'
import { storage, storageErrorMessage } from '@/services/storage'
import type {
  ActivityItem, Asset, AssetCollection, AssetFolder, BrandKit, DesignContent, DesignMeta, DocumentDoc, EmailDoc, Folder, PageDoc, PlaySpec, PrintSpec, ProjectKind, VideoDoc, WorkbookDoc,
} from '@/types'
import { renamePages } from '@/features/interactive/links'
import { errorMessage, uid } from '@/utils'
import { displayName } from './profile'
import { toast } from './ui'
import { homeOf, useWorkspace } from './workspace'
import type { TeamRight } from '@/services/workspace/api'

interface LibraryState {
  ready: boolean
  error: string | null
  designs: DesignMeta[]
  folders: Folder[]
  assets: Asset[]
  assetFolders: AssetFolder[]
  collections: AssetCollection[]
  brandKits: BrandKit[]
  activity: ActivityItem[]
  activeBrandKitId: string | null
}

export const useLibrary = create<LibraryState>(() => ({
  ready: false,
  error: null,
  designs: [],
  folders: [],
  assets: [],
  assetFolders: [],
  collections: [],
  brandKits: [],
  activity: [],
  activeBrandKitId: null,
}))

const set = useLibrary.setState
const get = useLibrary.getState

/** The online workspace plugs in here, so this file works the same without one. */
interface OnlineRules {
  /** Sends what belongs online and returns what is left to keep here. Throws when the server says no. */
  patch: (d: DesignMeta, patch: Partial<DesignMeta>) => Promise<Partial<DesignMeta>>
  destroy: (d: DesignMeta) => Promise<void>
  /** The latest content, or the copy that is kept here when the workspace cannot be reached. */
  load: (d: DesignMeta) => Promise<DesignContent | undefined>
  toTeam: (id: string, teamId: string) => Promise<DesignMeta>
  /** Fetches files, so a copy of a project does not depend on the workspace. */
  fetchFiles: (ids: string[]) => Promise<void>
}
let online: OnlineRules | null = null
export const setOnline = (rules: OnlineRules): void => { online = rules }
/** Copies that belong to someone else's account on this computer are never listed. */
const visible = <T extends { online?: { user: string }; team?: { user: string } }>(list: T[]): T[] => {
  const me = useWorkspace.getState().me?.id
  return list.filter((x) => { const user = x.online?.user ?? x.team?.user; return !user || user === me || user === 'guest' })
}

/* What a team shares goes to the server before it changes here. */
export type TeamItemType = 'folder' | 'assetFolder' | 'collection' | 'kit'
export type TeamItem = Folder | AssetFolder | AssetCollection | BrandKit
interface TeamRules {
  /** For something new: the team on screen, when this person may add to it. */
  mark: (right: TeamRight) => { id: string; user: string; by: string } | undefined
  put: (type: TeamItemType, item: TeamItem) => Promise<void>
  remove: (item: TeamItem) => Promise<void>
  patchFile: (a: Asset, patch: Partial<Asset>) => Promise<void>
  removeFile: (a: Asset) => Promise<void>
  /** Makes a file that was just added part of the team's library. */
  adopt: (a: Asset, teamId: string) => Promise<Asset>
  copy: (a: Asset, change: Partial<Asset>) => Promise<Asset>
}
let team: TeamRules | null = null
export const setTeamRules = (rules: TeamRules): void => { team = rules }
export const teamRules = (): TeamRules | null => team
export const markNew = (right: TeamRight): { team?: { id: string; user: string; by: string } } => { const m = team?.mark(right); return m ? { team: m } : {} }
export const tell = async (type: TeamItemType, item: TeamItem): Promise<void> => { if (item.team && team) await team.put(type, item) }
export const tellGone = async (item: TeamItem | undefined): Promise<void> => { if (item?.team && team) await team.remove(item) }

/* Other tabs reload their lists when this one changes something. */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('canvio-library')
export const announce = (): void => channel?.postMessage('changed')

export async function readAll(): Promise<void> {
  const [designs, folders, assets, assetFolders, collections, brandKits, activity] = await Promise.all([
    storage.list<DesignMeta>('designs'),
    storage.list<Folder>('folders'),
    storage.list<Asset>('assets'),
    storage.list<AssetFolder>('assetFolders'),
    storage.list<AssetCollection>('collections'),
    storage.list<BrandKit>('brandKits'),
    storage.list<ActivityItem>('activity'),
  ])
  set({
    designs: visible(designs).sort((a, b) => b.updatedAt - a.updatedAt),
    folders: visible(folders).sort((a, b) => a.name.localeCompare(b.name)),
    assets: visible(assets).sort((a, b) => b.createdAt - a.createdAt),
    assetFolders: visible(assetFolders).sort((a, b) => a.name.localeCompare(b.name)),
    collections: visible(collections).sort((a, b) => a.name.localeCompare(b.name)),
    brandKits: visible(brandKits).map((k) => fullKit(k, assets)).sort((a, b) => a.createdAt - b.createdAt),
    activity: activity.sort((a, b) => b.at - a.at),
  })
}

let loading: Promise<void> | undefined

export function loadLibrary(): Promise<void> {
  return (loading ??= (async () => {
    try {
      await readAll()
      if (!get().brandKits.length) await createBrandKit('My brand')
      const last = rememberedKit()
      set((s) => ({ activeBrandKitId: (s.brandKits.find((k) => k.id === last) ?? s.brandKits[0])?.id ?? null }))
      for (const a of get().assets) if (a.type === 'font') void registerFontAsset(a).catch(() => undefined)
      let timer: ReturnType<typeof setTimeout>
      channel?.addEventListener('message', (e) => {
        const id = (e.data as { saved?: string } | null)?.saved
        if (id) return useOtherTab.setState((s) => ({ saved: { ...s.saved, [id]: (s.saved[id] ?? 0) + 1 } }))
        clearTimeout(timer)
        timer = setTimeout(() => void readAll().catch(() => undefined), 200)
      })
      // Ask the browser not to evict the user's work when disk space runs low.
      void navigator.storage?.persist?.().catch(() => false)
      set({ ready: true })
      // Older libraries are brought up to date quietly, after the first screen is there.
      setTimeout(() => void tidyUp().catch(() => undefined), 1500)
    } catch (e) {
      loading = undefined
      set({ error: storageErrorMessage(e) })
    }
  })())
}

/** Bytes of older files move to the file store, and older projects get a list of the files they use. */
async function tidyUp(): Promise<void> {
  // Two tabs doing this at once would store some files twice.
  const work = async () => {
    await moveOldFiles((a) => set((s) => ({ assets: s.assets.map((x) => (x.id === a.id ? a : x)) })))
    if (await storage.get('settings', 'media-index-2')) return
    for (const d of get().designs) {
      const content = await loadContent(d.id)
      const now = content && get().designs.find((x) => x.id === d.id)
      if (!now) continue
      const next = { ...now, media: mediaIn(content) }
      if (JSON.stringify(next.media) === JSON.stringify(now.media)) continue
      await storage.put('designs', next)
      set((s) => ({ designs: s.designs.map((x) => (x.id === d.id ? next : x)) }))
    }
    await storage.put('settings', { id: 'media-index-2' })
  }
  if (navigator.locks) await navigator.locks.request('canvio-tidy', { ifAvailable: true }, (lock) => (lock ? work() : undefined))
  else await work()
}

export async function guard<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    const out = await work()
    announce()
    return out
  } catch (e) {
    toast(storageErrorMessage(e), 'error')
    return undefined
  }
}

const ACTIVITY_LIMIT = 60

export async function logActivity(design: Pick<DesignMeta, 'id' | 'title'>, action: string): Promise<void> {
  // The workspace keeps its own record of who did what.
  if (get().designs.find((d) => d.id === design.id)?.online) return
  const last = get().activity[0]
  // Repeated edits to one design read better as a single, refreshed entry.
  const item: ActivityItem =
    last?.designId === design.id && last.action === action
      ? { ...last, title: design.title, at: Date.now() }
      : { id: uid(), designId: design.id, title: design.title, action, at: Date.now() }
  const next = [item, ...get().activity.filter((a) => a.id !== item.id)]
  set({ activity: next.slice(0, ACTIVITY_LIMIT) })
  await storage.put('activity', item).catch(() => undefined)
  for (const old of next.slice(ACTIVITY_LIMIT)) void storage.remove('activity', old.id).catch(() => undefined)
}

/* Designs */

export const blankPage = (n = 1): PageDoc => ({
  id: uid(),
  name: `Page ${n}`,
  background: { type: 'color', color: '#ffffff' },
  objects: [],
  notes: '',
  transition: 'none',
  duration: 5,
})

/** Millimetres suit a letter; every document can change them. */
export const emptyDocument = (): DocumentDoc => ({
  content: '<p></p>',
  settings: {
    paper: 'a4', orientation: 'portrait', margins: { top: 25, right: 22, bottom: 25, left: 22 }, header: '', footer: '',
    headerAlign: 'left', footerAlign: 'left', numbers: 'none', numberStart: 1, cleanFirst: false,
  },
})

/** Every library file a project points to. */
export function mediaIn(content: Omit<DesignContent, 'id'>): string[] {
  const found = new Set<string>()
  // Designs name a font by its family, not by the file it came from.
  const fonts = new Map(get().assets.filter((a) => a.type === 'font').map((a) => [fontFamily(a), a.id]))
  const look = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(look)
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'assetId' && typeof x === 'string') { if (!x.startsWith('art:')) found.add(x) } else if (typeof x === 'string') { if ((k === 'fontFamily' || k === 'headingFont') && fonts.size) { const f = fonts.get(x.replace(/"/g, '')); if (f) found.add(f) } } else if (typeof x === 'object') look(x) }
  }
  look([content.pages, content.video, content.document, content.email])
  if (content.print?.color.profile.startsWith('asset:')) found.add(content.print.color.profile.slice(6))
  // Cells name their font in their format.
  if (fonts.size) for (const s of content.sheet?.sheets ?? []) for (const x of Object.values(s.styles)) { const f = x.font && fonts.get(x.font); if (f) found.add(f) }
  return [...found]
}

export const emptyWorkbook = (): WorkbookDoc => ({ sheets: [{ id: `s${uid().replace(/[^A-Za-z0-9]/g, '')}`, name: 'Sheet 1', rows: 1000, cols: 26, cells: {}, styles: {}, rowInfo: {}, colInfo: {}, merges: {}, rules: {}, checks: {}, locks: {}, charts: {} }] })

export const emptyVideo = (): VideoDoc => ({ background: '#101814', clips: [], overlays: [], audio: [] })

export interface NewDesign {
  title: string
  categoryId: string
  width: number
  height: number
  kind?: ProjectKind
  pages?: PageDoc[]
  video?: VideoDoc
  document?: DocumentDoc
  sheet?: WorkbookDoc
  email?: EmailDoc
  print?: PrintSpec
  play?: PlaySpec
  extra?: Partial<DesignMeta>
}

export async function createDesign(d: NewDesign): Promise<DesignMeta | undefined> {
  const now = Date.now()
  const kind = d.kind ?? 'design'
  const pages = kind === 'video' || kind === 'document' || kind === 'sheet' || kind === 'email' ? [] : d.pages ?? [blankPage()]
  const content = { pages, ...(kind === 'video' ? { video: d.video ?? emptyVideo() } : {}), ...(kind === 'document' ? { document: d.document ?? emptyDocument() } : {}), ...(kind === 'sheet' ? { sheet: d.sheet ?? emptyWorkbook() } : {}), ...(kind === 'email' ? { email: d.email ?? (await import('@/features/email/model')).emptyEmail() } : {}), ...(d.print && pages.length ? { print: d.print } : {}), ...(d.play && pages.length ? { play: d.play } : {}) }
  const meta: DesignMeta = {
    id: uid(), title: d.title, kind, categoryId: d.categoryId, width: d.width, height: d.height,
    pageCount: Math.max(1, pages.length, content.sheet?.sheets.length ?? 0), folderId: null, starred: false, trashedAt: null,
    createdAt: now, updatedAt: now, owner: displayName(), origin: 'own', shares: [], collaborators: [], media: mediaIn(content), ...d.extra,
  }
  const made = await guard(async () => {
    await storage.putMany([{ collection: 'designs', item: meta }, { collection: 'contents', item: { id: meta.id, ...content } }])
    set((s) => ({ designs: [meta, ...s.designs] }))
    markUsed(meta.media ?? [])
    await logActivity(meta, 'Created')
    return meta
  })
  // In a team's workspace, new work belongs to the team.
  const to = made && team?.mark('create')
  if (!to || !online) return made
  try { return await online.toTeam(made.id, to.id) } catch (e) { toast(`Kept in your personal projects. ${errorMessage(e)}`, 'error'); return made }
}

/** Changes to a project's record wait for each other, and each starts from what is stored. Otherwise a save could
    bring back what another change, or another window, just took away, such as a link that was turned off. */
let line: Promise<unknown> = Promise.resolve()
function inLine<T>(fn: () => Promise<T>): Promise<T> {
  const next = line.then(fn)
  line = next.catch(() => undefined)
  return next
}
const recordOf = async (id: string): Promise<DesignMeta | undefined> => { const here = get().designs.find((d) => d.id === id); return here && ((await storage.get<DesignMeta>('designs', id)) ?? here) }

/** `touch` marks a content edit. Housekeeping such as starring leaves the edit time alone. */
export async function patchDesign(id: string, patch: Partial<DesignMeta>, touch = false): Promise<void> {
  let current = get().designs.find((d) => d.id === id)
  if (!current) return
  if (current.online && online) {
    try { patch = await online.patch(current, patch) } catch (e) { toast(errorMessage(e), 'error'); return }
    current = get().designs.find((d) => d.id === id)
    if (!current) return
  }
  // A rescue copy from a closed tab would bring the old name back.
  const left = patch.title ? readDraft<{ title?: string }>(id) : null
  if (left?.title) writeDraft(id, { ...left, title: patch.title })
  await guard(() => inLine(async () => {
    const now = await recordOf(id)
    if (!now) return
    const next = { ...now, ...patch, ...(touch ? { updatedAt: Date.now() } : {}) }
    await storage.put('designs', next)
    set((s) => {
      const rest = s.designs.map((d) => (d.id === id ? next : d))
      return { designs: touch ? rest.sort((a, b) => b.updatedAt - a.updatedAt) : rest }
    })
  }))
}

/* Designs that are open in two tabs follow each other. Documents, spreadsheets and videos are stored whole, so a tab
   that kept an older copy open would write over what another tab saved. */
const seen = new Map<string, string>()
const isWhole = (c: Pick<DesignContent, 'video' | 'document' | 'sheet' | 'email'>) => !!(c.video || c.document || c.sheet || c.email)
async function keepOther(d: DesignMeta, stored: DesignContent): Promise<void> {
  const now = Date.now(), copy: DesignMeta = { ...d, id: uid(), title: `${d.title} (from another tab)`, createdAt: now, updatedAt: now - 1, shares: [], collaborators: [], starred: false }
  await storage.putMany([{ collection: 'designs', item: copy }, { collection: 'contents', item: { ...stored, id: copy.id } }])
  set((s) => ({ designs: [copy, ...s.designs] }))
  toast(`"${d.title}" was also changed in another tab. That version is kept as "${copy.title}".`, 'info')
}
/** Counts how often another tab saved a project, so a page that shows it can read it again. */
export const useOtherTab = create<{ saved: Record<string, number> }>(() => ({ saved: {} }))

/** Throws on failure so the editor can show that the work is not saved. */
/** Resolves once every save that was started has been written. */
export const savesDone = (): Promise<void> => inLine(async () => undefined)
export const saveContent = (id: string, content: Omit<DesignContent, 'id'>, patch: Partial<DesignMeta>): Promise<void> => inLine(async () => {
  const current = await recordOf(id)
  if (!current) throw new Error('This design no longer exists')
  const next: DesignMeta = { ...current, ...patch, media: mediaIn(content), updatedAt: Date.now() }
  // Which version of the online project this is stays with it.
  const stored = await storage.get<DesignContent>('contents', id), stamp = uid()
  if (current.online && content.rev === undefined) content = { ...content, rev: stored?.rev }
  if (!current.online && isWhole(content) && stored?.stamp && seen.has(id) && seen.get(id) !== stored.stamp) await keepOther(current, stored)
  const kept: DesignContent = { ...content, id, stamp }
  await storage.putMany([{ collection: 'designs', item: next }, { collection: 'contents', item: kept }])
  seen.set(id, stamp)
  if (!current.online && isWhole(content)) channel?.postMessage({ saved: id })
  set((s) => ({ designs: [next, ...s.designs.filter((d) => d.id !== id)] }))
  const before = new Set(current.media)
  markUsed(next.media!.filter((m) => !before.has(m)))
  announce()
})

/**
 * A tab that closed in the middle of saving leaves its last edits aside until the project is opened again.
 * Anything else that uses the project first puts them in their place, or it would work from an older state,
 * and opening it later would undo what it did.
 */
export async function settleDraft(id: string): Promise<void> {
  const d = get().designs.find((x) => x.id === id), left = d && !d.online ? readDraft<Partial<DesignContent> & { doc?: DesignContent['video']; title?: string; width?: number; height?: number }>(id) : null
  if (!left) return
  await line
  const c = await storage.get<DesignContent>('contents', id)
  if (!c) return
  if (c.stamp) seen.set(id, c.stamp)
  const { pages = c.pages, document = c.document, sheet = c.sheet, email = c.email, doc: video = c.video, title, width, height } = left, print = 'print' in left ? left.print ?? undefined : c.print, play = 'play' in left ? left.play ?? undefined : c.play
  await saveContent(id, { ...c, pages, document, sheet, email, video, print, play }, { ...(title ? { title } : {}), ...(width && height ? { width, height } : {}), ...(pages.length ? { pageCount: pages.length } : {}) })
  clearDraft(id)
}
/** Another project than the one that is open, with the last edit from before its tab was closed. */
export const readProject = async (id: string): Promise<DesignContent | undefined> => { await settleDraft(id); return loadContent(id) }

/** Saves already on their way are finished first, so what comes back holds the latest edit. */
export async function loadContent(id: string): Promise<DesignContent | undefined> {
  await line
  const d = get().designs.find((x) => x.id === id)
  if (d?.online && online) return online.load(d)
  const c = await storage.get<DesignContent>('contents', id)
  if (c?.stamp) seen.set(id, c.stamp); else seen.delete(id)
  return c
}

export async function duplicateDesign(id: string, title?: string, extra: Partial<DesignMeta> = {}): Promise<DesignMeta | undefined> {
  await settleDraft(id)
  const src = get().designs.find((d) => d.id === id)
  const content = await loadContent(id)
  if (!src || !content) return undefined
  if (src.online && online) await online.fetchFiles(mediaIn(content))
  return createDesign({
    title: title ?? `${src.title} copy`, categoryId: src.categoryId, width: src.width, height: src.height, kind: src.kind,
    pages: renamePages(content.pages, uid), video: content.video, document: content.document, sheet: content.sheet, email: content.email, print: content.print, play: content.play,
    extra: { folderId: src.online?.teamId ? null : src.folderId, thumbnail: src.thumbnail, exportSettings: src.exportSettings, ...extra },
  })
}

export async function trashDesign(id: string): Promise<void> {
  const d = get().designs.find((x) => x.id === id)
  if (!d) return
  await patchDesign(id, { trashedAt: Date.now() })
  await logActivity(d, 'Moved to trash')
  toast(`"${d.title}" moved to Recently deleted`, 'info', { label: 'Undo', run: () => void restoreDesign(id) })
}

export async function restoreDesign(id: string): Promise<void> {
  await patchDesign(id, { trashedAt: null })
  const d = get().designs.find((x) => x.id === id)
  if (d) await logActivity(d, 'Restored')
}

export async function destroyDesign(id: string): Promise<void> {
  const mine = get().designs.find((d) => d.id === id)
  if (mine?.online && online) { try { await online.destroy(mine) } catch (e) { toast(errorMessage(e), 'error') } return }
  await guard(async () => {
    await Promise.all([storage.remove('designs', id), storage.remove('contents', id)])
    clearDraft(id)
    for (const c of await storage.list<{ id: string; designId: string }>('comments')) {
      if (c.designId === id) await storage.remove('comments', c.id)
    }
    for (const a of get().activity.filter((x) => x.designId === id)) await storage.remove('activity', a.id)
    set((s) => ({ designs: s.designs.filter((d) => d.id !== id), activity: s.activity.filter((a) => a.designId !== id) }))
  })
}

/* Folders */

const FOLDER_COLORS = ['#DCC8FF', '#FFC2EC', '#CFCBFF', '#F6C9FB', '#E6D3FF', '#FFD3F1']

export const createFolder = (name: string): Promise<Folder | undefined> =>
  guard(async () => {
    const f: Folder = { id: uid(), name, color: FOLDER_COLORS[get().folders.length % FOLDER_COLORS.length], createdAt: Date.now(), ...markNew('create') }
    await tell('folder', f)
    await storage.put('folders', f)
    set((s) => ({ folders: [...s.folders, f].sort((a, b) => a.name.localeCompare(b.name)) }))
    return f
  })

export const renameFolder = (id: string, name: string): Promise<void> =>
  guard(async () => {
    const f = get().folders.find((x) => x.id === id)
    if (!f) return
    await tell('folder', { ...f, name })
    await storage.put('folders', { ...f, name })
    set((s) => ({ folders: s.folders.map((x) => (x.id === id ? { ...x, name } : x)) }))
  }).then(() => undefined)

/** Designs inside go back to the top level; nothing is deleted with the folder. */
export const deleteFolder = (id: string): Promise<void> =>
  guard(async () => {
    await tellGone(get().folders.find((f) => f.id === id))
    const moved = get().designs.filter((d) => d.folderId === id).map((d) => ({ ...d, folderId: null }))
    await storage.putMany(moved.map((item) => ({ collection: 'designs' as const, item })))
    await storage.remove('folders', id)
    set((s) => ({
      folders: s.folders.filter((f) => f.id !== id),
      designs: s.designs.map((d) => (d.folderId === id ? { ...d, folderId: null } : d)),
    }))
  }).then(() => undefined)

/* Assets */

export function addAssets(assets: Asset[]): void {
  set((s) => ({ assets: [...assets, ...s.assets.filter((a) => !assets.some((b) => b.id === a.id))] }))
  announce()
}

export async function patchAssets(ids: string[], patch: Partial<Asset> | ((a: Asset) => Partial<Asset>), touch = true): Promise<void> {
  const now = Date.now()
  const before = new Map(get().assets.map((a) => [a.id, a]))
  const next = get().assets.filter((a) => ids.includes(a.id)).map((a) => ({ ...a, ...(touch ? { updatedAt: now } : {}), ...(typeof patch === 'function' ? patch(a) : patch) }))
  if (!next.length) return
  await guard(async () => {
    if (team) for (const a of next) if (a.online?.teamId) await team.patchFile(before.get(a.id)!, a)
    await storage.putMany(next.map((item) => ({ collection: 'assets' as const, item })))
    const by = new Map(next.map((a) => [a.id, a]))
    set((s) => ({ assets: s.assets.map((a) => by.get(a.id) ?? a) }))
  })
}
export const patchAsset = (id: string, patch: Partial<Asset>): Promise<void> => patchAssets([id], patch)

/** Notes when files were last put in a project or opened, which orders "Recently used". */
export function markUsed(ids: string[]): void {
  if (ids.length) void patchAssets(ids, { accessedAt: Date.now() }, false)
}

/* Brand kits */

export const createBrandKit = (name: string): Promise<BrandKit | undefined> =>
  guard(async () => {
    const now = Date.now()
    const kit = fullKit({
      id: uid(), name, createdAt: now, updatedAt: now,
      roles: { primary: ['#7100d6'], secondary: ['#4b00a8', '#a000e8'], accent: ['#d000d9', '#ff4fcb'], background: ['#ffffff'], text: ['#1b1226'] },
      fonts: { heading: 'Poppins', subheading: 'Poppins', body: 'Poppins', accent: 'Poppins' },
    })
    Object.assign(kit, markNew('kits'))
    await tell('kit', kit)
    await storage.put('brandKits', kit)
    set((s) => ({ brandKits: [...s.brandKits, kit] }))
    setActiveBrandKit(kit.id)
    return kit
  })

export const patchBrandKit = (id: string, patch: Partial<Omit<BrandKit, 'colors'>>): Promise<void> =>
  guard(async () => {
    const kit = get().brandKits.find((k) => k.id === id)
    if (!kit) return
    const next = fullKit({ ...kit, ...patch, updatedAt: Date.now() })
    set((s) => ({ brandKits: s.brandKits.map((k) => (k.id === id ? next : k)) }))
    await tell('kit', next)
    await storage.put('brandKits', next)
  }).then(() => undefined)

/** Files stay in the library. Only the kit and its choices go. */
export const deleteBrandKit = (id: string): Promise<void> =>
  guard(async () => {
    await tellGone(get().brandKits.find((k) => k.id === id))
    await storage.remove('brandKits', id)
    set((s) => {
      const brandKits = s.brandKits.filter((k) => k.id !== id)
      return { brandKits, activeBrandKitId: s.activeBrandKitId === id ? brandKits[0]?.id ?? null : s.activeBrandKitId }
    })
  }).then(() => undefined)

/** The kit in use is remembered, so a reload does not quietly switch to another brand. */
const KIT_KEY = 'canvio-brand-kit'
export const setActiveBrandKit = (activeBrandKitId: string): void => {
  set({ activeBrandKitId })
  try { localStorage.setItem(KIT_KEY, activeBrandKitId) } catch { /* Private windows may refuse; the choice then lasts until reload. */ }
}
const rememberedKit = (): string | null => { try { return localStorage.getItem(KIT_KEY) } catch { return null } }

/** Each workspace has its own kits. Coming from another one, its first kit is the one in use. */
export function useActiveBrandKit(): BrandKit | undefined {
  const active = useWorkspace((s) => s.active), teams = useWorkspace((s) => s.teams)
  return useLibrary((s) => { const kits = s.brandKits.filter((k) => homeOf(k, teams) === active); return kits.find((k) => k.id === s.activeBrandKitId) ?? kits[0] })
}
