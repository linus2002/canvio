import { addRemoteFiles, getAsset, releaseAssetUrl } from '@/services/assets'
import { clearDraft } from '@/services/draft'
import { fingerprint } from '@/services/fileInfo'
import { registerFontAsset } from '@/services/fonts'
import { files, local, storage } from '@/services/storage'
import { ApiError, api, apiFile, atLeast, linkInUse, type AssetCard, type ProjectCard } from '@/services/workspace/api'
import { sendBytes } from '@/services/workspace/send'
import { addAssets, readAll, readProject, setOnline, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { followAccount, homeOf, onNews, useWorkspace } from '@/stores/workspace'
import type { Asset, CommentThread, DesignContent, DesignMeta } from '@/types'

/* Projects that live in the online workspace. This browser keeps a copy of them, so they open fast and without a connection. */

const lib = useLibrary.getState, setLib = useLibrary.setState
const byEdit = (l: DesignMeta[]) => l.sort((a, b) => b.updatedAt - a.updatedAt)
export const find = (id: string): DesignMeta | undefined => lib().designs.find((d) => d.id === id)

/** Changes made here that the server has not confirmed yet, with the shared document they belong to. */
export interface Unsent { id: string; user: string; project: string; state?: Uint8Array; dirty: boolean; rev?: number }
const unsentKey = (id: string) => `online-${id}`
export const readUnsent = (id: string): Promise<Unsent | undefined> => local.get<Unsent>('settings', unsentKey(id))
export const writeUnsent = (id: string, u: Omit<Unsent, 'id' | 'project'>): Promise<void> => local.put('settings', { ...u, id: unsentKey(id), project: id })
/** The version of a document or video that is open here. */
export const revs = new Map<string, number>()
export const clearUnsent = (id: string): Promise<void> => local.remove('settings', unsentKey(id))

function metaFrom(c: ProjectCard, user: string, old?: DesignMeta): DesignMeta {
  const mine = c.owner?.id === user, inTeam = !!homeOf({ team: c.teamId ? { id: c.teamId } : undefined })
  return {
    starred: false, shares: [], collaborators: [], ...old,
    id: c.id, title: c.title, kind: c.kind, categoryId: c.categoryId, width: c.width, height: c.height, pageCount: c.pageCount, createdAt: c.createdAt, updatedAt: c.updatedAt, trashedAt: c.trashedAt,
    // Folders of a personal project are this person's own business and stay in this browser.
    folderId: inTeam ? c.folderId : old?.online && !old.online.teamId ? old.folderId : old && !old.online ? old.folderId : null,
    owner: c.owner?.name ?? 'Someone', origin: mine || inTeam ? 'own' : 'shared', sharedBy: mine ? undefined : c.owner?.name, isBrandTemplate: c.isTemplate, media: c.media,
    online: { user, level: c.level, owner: c.owner, teamId: c.teamId, teamAccess: c.teamAccess, rev: c.rev, expires: c.expires, review: c.review, cover: old?.online?.cover ?? null, here: c.here },
  }
}

/** Takes in what the server says about a project. */
export async function takeCard(c: ProjectCard): Promise<DesignMeta | undefined> {
  const user = useWorkspace.getState().me?.id
  if (!user) return undefined
  const next = metaFrom(c, user, find(c.id))
  await storage.put('designs', next)
  setLib((s) => ({ designs: byEdit([next, ...s.designs.filter((d) => d.id !== c.id)]) }))
  if (c.thumbnail && c.thumbnail !== next.online!.cover) void getCover(c)
  return next
}
async function getCover(c: ProjectCard): Promise<void> {
  const thumbnail = await apiFile(`/projects/${c.id}/thumbnail`).catch(() => undefined), now = find(c.id)
  if (!thumbnail || !now?.online) return
  const next = { ...now, thumbnail, online: { ...now.online, cover: c.thumbnail } }
  await storage.put('designs', next)
  setLib((s) => ({ designs: s.designs.map((d) => (d.id === c.id ? next : d)) }))
}

/** Removes this browser's copy. Nothing happens to the project itself. */
export async function dropCopy(id: string): Promise<void> {
  const gone = find(id) ?? (await storage.get<DesignMeta>('designs', id))
  if (!gone?.online) return
  await storage.remove('contents', id)
  await storage.remove('designs', id)
  await clearUnsent(id)
  clearDraft(id)
  setLib((s) => ({ designs: s.designs.filter((d) => d.id !== id) }))
  // Files that only came along with this project go too.
  const used = new Set((await storage.list<DesignMeta>('designs')).flatMap((d) => d.media ?? []))
  await dropFiles((a) => !!a.online && !a.online.teamId && !!gone.media?.includes(a.id) && !used.has(a.id))
}
export async function dropFiles(which: (a: Asset) => boolean): Promise<void> {
  const all = await storage.list<Asset>('assets'), out = all.filter(which), ids = new Set(out.map((a) => a.id)), kept = new Set(all.filter((a) => !ids.has(a.id)).flatMap((a) => [a.fileRef, a.thumbRef]))
  if (!out.length) return
  // A copy someone made for themselves keeps its files, which from then on are simply theirs.
  const own = new Set((await storage.list<DesignMeta>('designs')).filter((d) => !d.online).flatMap((d) => d.media ?? []))
  for (const a of out) {
    if (own.has(a.id)) { ids.delete(a.id); const { online: _o, folderId: _f, ...mine } = a, next: Asset = { ...mine, hidden: true }; await storage.put('assets', next); setLib((s) => ({ assets: s.assets.map((x) => (x.id === a.id ? next : x)) })); continue }
    await storage.remove('assets', a.id)
    for (const ref of [a.fileRef, a.thumbRef]) if (ref && !kept.has(ref)) await files.remove(ref)
    releaseAssetUrl(a.id)
  }
  setLib((s) => ({ assets: s.assets.filter((a) => !ids.has(a.id)) }))
}

export async function refreshProjects(): Promise<void> {
  const list = await api<ProjectCard[]>('GET', '/projects')
  for (const c of list) await takeCard(c)
  const have = new Set(list.map((c) => c.id))
  for (const d of lib().designs.filter((x) => x.online && !have.has(x.id))) await gone(d.id)
}
/** Access was taken away or the project was deleted. */
async function gone(id: string): Promise<void> {
  const d = find(id)
  if (!d?.online) return
  await dropCopy(id)
}

/* Files */

const FACTS = ['type', 'width', 'height', 'duration', 'pages', 'alpha', 'role', 'family', 'font', 'tags', 'description', 'folderId', 'origin'] as const

/** A file of the workspace as a library record. Its bytes are fetched when something needs them. */
export function assetFrom(c: AssetCard, user: string, old?: Asset): Asset {
  const facts = Object.fromEntries(FACTS.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]))
  return {
    ...facts, id: c.id, name: c.name, mime: c.mime, size: c.size, type: c.type as Asset['type'], ownerId: c.ownerId, createdAt: c.createdAt, updatedAt: c.updatedAt, hash: old?.hash,
    fileRef: old?.fileRef ?? `online-${c.hash}`, thumbRef: old?.thumbRef ?? (c.hasThumb ? `online-thumb-${c.id}` : undefined), starred: old?.starred, accessedAt: old?.accessedAt, trashedAt: (c.trashedAt as number | null) ?? null, source: 'shared',
    // A project's files are not part of anyone's own library until they are saved there.
    hidden: !c.teamId, online: { user, teamId: c.teamId, owner: c.owner ?? null, editableBy: c.editableBy, hash: c.hash },
  }
}
addRemoteFiles(async (a, ref, part) => {
  if (!a.online) return undefined
  const b = await apiFile(`/assets/${a.id}${part === 'thumb' ? '?part=thumb' : ''}`).catch(() => undefined)
  if (!b) return undefined
  const blob = part === 'file' ? new Blob([b], { type: a.mime }) : b
  await files.put(ref, blob).catch(() => undefined)
  return blob
})

/** Lists the files a project uses that this library does not know yet. Returns the new ones. */
export async function getFiles(id: string): Promise<Asset[]> {
  const user = useWorkspace.getState().me?.id ?? (linkInUse() ? 'guest' : undefined)
  if (!user) return []
  const have = new Set(lib().assets.map((a) => a.id)), fresh = (await api<AssetCard[]>('GET', `/projects/${id}/assets`)).filter((c) => !have.has(c.id)).map((c) => assetFrom(c, user))
  if (!fresh.length) return []
  await storage.putMany(fresh.map((item) => ({ collection: 'assets' as const, item })))
  addAssets(fresh)
  await Promise.all(fresh.filter((a) => a.type === 'font').map((a) => registerFontAsset(a).catch(() => undefined)))
  return fresh
}

export async function sendFile(path: string, id: string, asId = id, extra: Partial<Asset> = {}): Promise<AssetCard | undefined> {
  const a = await getAsset(id)
  if (!a) return undefined
  const about = { name: a.name, mime: a.mime, ...Object.fromEntries(FACTS.filter((k) => k !== 'folderId').map((k) => [k, a[k]])), ...extra }
  const card = await sendBytes<AssetCard>(path, a.blob, { 'x-asset': encodeURIComponent(JSON.stringify(about)) })
  if (a.poster && isImage(a.poster) && !card.hasThumb) await api('PUT', `/assets/${asId}/thumbnail`, undefined, { blob: a.poster }).catch(() => undefined)
  return card
}
const isImage = (b: Blob) => /^image\/(webp|png|jpeg)$/.test(b.type)

const sent = new Map<string, Set<string>>()
/** Sends the files a project uses that are not online yet. Safe to call after every change. */
export async function putFiles(id: string, ids: string[], onProgress?: (done: number, all: number) => void): Promise<void> {
  const done = sent.get(id) ?? new Set<string>(), fresh = ids.filter((x) => !done.has(x))
  sent.set(id, done)
  if (!fresh.length) return
  const { need } = await api<{ need: string[] }>('POST', `/projects/${id}/assets`, { ids: fresh })
  const failed: string[] = []
  for (const [i, a] of need.entries()) {
    onProgress?.(i, need.length)
    try { await sendFile(`/projects/${id}/assets/${a}`, a) } catch (e) { if (e instanceof ApiError && e.offline) throw e; failed.push(lib().assets.find((x) => x.id === a)?.name ?? 'A file') }
  }
  for (const x of fresh) done.add(x)
  if (failed.length) throw new Error(`${failed[0]}${failed.length > 1 ? ` and ${failed.length - 1} more` : ''} could not be sent, so other people do not see ${failed.length > 1 ? 'them' : 'it'}.`)
}

export async function putCover(id: string, thumbnail: Blob): Promise<void> {
  const d = find(id)
  if (!d?.online || !atLeast(d.online.level, 'edit') || thumbnail.type !== 'image/webp') return
  const cover = (await fingerprint(thumbnail)) ?? null
  if (cover && cover === d.online.cover) return
  const r = await api<{ thumbnail: string }>('PUT', `/projects/${id}/thumbnail`, undefined, { blob: thumbnail })
  const now = find(id)
  if (now?.online) { const next = { ...now, online: { ...now.online, cover: r.thumbnail } }; await storage.put('designs', next); setLib((s) => ({ designs: s.designs.map((x) => (x.id === id ? next : x)) })) }
}

/* Going online */

export const isLiveKind = (k: DesignMeta['kind']): boolean => k === 'design' || k === 'animation' || k === 'whiteboard' || k === 'sheet'

/** Moves a project from this browser to the workspace, with its files and comments. The copy here stays usable offline. */
export async function putOnline(id: string, teamId: string | null = null, onProgress?: (text: string) => void): Promise<DesignMeta> {
  // The content first: waiting for it also brings the title and the list of files up to date.
  const content = await readProject(id), d = find(id)
  if (!d || !content) throw new Error('This project no longer exists')
  if (d.online) return d
  onProgress?.('Sending the project')
  const ready: DesignContent = isLiveKind(d.kind) && !content.sheet ? { ...content, pages: await plainPages(content) } : content
  const comments = (await storage.list<CommentThread>('comments')).filter((c) => c.designId === id)
  const card = await api<ProjectCard>('POST', '/projects', {
    id, title: d.title, kind: d.kind, categoryId: d.categoryId, width: d.width, height: d.height, pageCount: d.pageCount, createdAt: d.createdAt, isTemplate: !!d.isBrandTemplate, teamId, content: { pages: ready.pages, video: ready.video, document: ready.document, sheet: ready.sheet, email: ready.email, print: ready.print, play: ready.play }, comments,
  })
  const next = await takeCard({ ...card, media: d.media ?? [] })
  for (const c of comments) await storage.remove('comments', c.id)
  clearDraft(id)
  try {
    if (d.media?.length) await putFiles(id, d.media, (n, all) => onProgress?.(`Sending file ${n + 1} of ${all}`))
    if (d.thumbnail) await putCover(id, d.thumbnail)
  } catch (e) { toast((e as Error).message, 'error', { label: 'Retry', run: () => void putFiles(id, d.media ?? []).then(() => toast('Files sent', 'success'), (x: Error) => toast(x.message, 'error')) }) }
  return next!
}
/** Template artwork is turned into ordinary objects first, or every browser would make its own version of it. */
async function plainPages(content: DesignContent): Promise<DesignContent['pages']> {
  const { materialize, needsMaterialize } = await import('@/editor/canvas/render')
  return Promise.all(content.pages.map(async (p) => (needsMaterialize(p.objects) ? { ...p, objects: await materialize(p.objects) } : p)))
}

/* Changes to the card go to the server first, and what it answers is kept. */

const ONLINE_KEYS = ['title', 'folderId', 'isBrandTemplate', 'trashedAt'] as const
setOnline({
  async patch(d, patch) {
    const send: Record<string, unknown> = {}
    if ('title' in patch && patch.title !== d.title) send.title = patch.title
    if ('folderId' in patch && d.online!.teamId) send.folderId = patch.folderId
    if ('isBrandTemplate' in patch) send.isTemplate = !!patch.isBrandTemplate
    if ('trashedAt' in patch) send.trashed = !!patch.trashedAt
    if (patch.thumbnail) void putCover(d.id, patch.thumbnail).catch(() => undefined)
    if (!Object.keys(send).length) return patch
    const next = await takeCard(await api<ProjectCard>('PATCH', `/projects/${d.id}`, send))
    const rest = { ...patch }
    for (const k of ONLINE_KEYS) if (k !== 'folderId' || d.online!.teamId) delete rest[k]
    return next ? rest : patch
  },
  async load(d) {
    const here = await storage.get<DesignContent>('contents', d.id)
    const waiting = await readUnsent(d.id)
    if (here && waiting?.dirty) { if (waiting.rev !== undefined) revs.set(d.id, waiting.rev); return here }
    try {
      const { rev, content } = await api<{ rev: number; content: Omit<DesignContent, 'id'> }>('GET', `/projects/${d.id}/content`)
      const fresh: DesignContent = { pages: content.pages ?? [], ...(content.video ? { video: content.video } : {}), ...(content.document ? { document: content.document } : {}), ...(content.sheet ? { sheet: content.sheet } : {}), ...(content.email ? { email: content.email } : {}), ...(content.print ? { print: content.print } : {}), ...(content.play ? { play: content.play } : {}), id: d.id, rev }
      await getFiles(d.id).catch(() => undefined)
      await storage.put('contents', fresh)
      revs.set(d.id, rev)
      return fresh
    } catch (e) { if (e instanceof ApiError && !e.offline && e.status < 500) throw e; return here }
  },
  toTeam: (id, teamId) => putOnline(id, teamId),
  async fetchFiles(ids) { for (const id of ids) if (lib().assets.find((a) => a.id === id)?.online) await getAsset(id) },
  async destroy(d) {
    await api('DELETE', `/projects/${d.id}`)
    await dropCopy(d.id)
  },
})
export async function moveToTeam(id: string, teamId: string | null): Promise<void> {
  if (!find(id)?.online) { if (teamId) await putOnline(id, teamId); return }
  await takeCard(await api<ProjectCard>('PATCH', `/projects/${id}`, { teamId }))
}
export async function leaveProject(id: string): Promise<void> { await api('POST', `/projects/${id}/leave`, {}); await dropCopy(id) }

local.skip = (c, id, item) => {
  const o = item as { online?: unknown; team?: unknown } | undefined
  if (o?.online || o?.team) return true
  if (c === 'designs' || c === 'contents') return !!find(id)?.online
  if (c === 'assets') return !!lib().assets.find((a) => a.id === id)?.online
  return false
}

followAccount({
  async arrived() { await readAll(); await refreshProjects().catch(() => undefined) },
  async left(user, { forget }) {
    for (const d of (await storage.list<DesignMeta>('designs')).filter((x) => x.online?.user === user)) {
      // Work the server never got is worth more than a tidy disk. It waits, hidden, for the same person.
      if (!forget && (await readUnsent(d.id))?.dirty) continue
      await dropCopy(d.id)
    }
    const kept = new Set((await storage.list<DesignMeta>('designs')).flatMap((d) => d.media ?? []))
    await dropFiles((a) => a.online?.user === user && !kept.has(a.id))
    await readAll()
  },
})
onNews((n) => {
  if (n.type === 'project') void takeCard(n.project)
  else if (n.type === 'project-gone') void gone(n.id)
})
