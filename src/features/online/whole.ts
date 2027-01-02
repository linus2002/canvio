import { create } from 'zustand'
import { storage } from '@/services/storage'
import { ApiError, api } from '@/services/workspace/api'
import { createDesign, mediaIn, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { SaveStatus } from '@/stores/editor'
import type { DesignContent, DocumentDoc, EmailDoc, VideoDoc } from '@/types'
import { errorMessage } from '@/utils'
import { clearUnsent, find, putCover, putFiles, readUnsent, revs, writeUnsent } from './projects'

/* Documents, videos and emails are kept as one piece, so one person edits while the others watch. Each save says which
   version it was made to. When that is no longer the newest, both versions are kept. */

/** Counts up when the editor has to read the project again. */
export const useWhole = create<{ fresh: number; sent: number }>(() => ({ fresh: 0, sent: 0 }))

type Window = 'share' | 'history' | 'publish'
let left: { id: string; window: Window; at: number } | null = null
/** These editors start again when their project goes online. The window it was done from then opens again too. */
export const keepWindow = (id: string, window: Window): void => { left = { id, window, at: Date.now() } }
export function windowLeft<W extends Window = 'share' | 'history'>(id: string): W | null {
  if (left?.id !== id || Date.now() - left.at > 30_000) return null
  // Only for the next start. React may ask twice while it starts, so it is forgotten a moment later.
  setTimeout(() => { left = null }, 500)
  return left.window as W
}

type Part = { document: DocumentDoc } | { video: VideoDoc } | { email: EmailDoc }
interface Facts { title: string; width: number; height: number; pageCount: number; thumbnail?: Blob }

/** Saves wait for each other, or a second one would still name the version before the first. */
const lines = new Map<string, Promise<unknown>>()
/** Sends what was just stored in this browser. Answers how it went, for the word next to the title. */
export function pushWhole(id: string, part: Part, facts: Facts): Promise<SaveStatus> {
  const next = (lines.get(id) ?? Promise.resolve()).then(() => push(id, part, facts))
  lines.set(id, next.catch(() => undefined))
  return next
}
async function push(id: string, part: Part, { thumbnail, ...facts }: Facts): Promise<SaveStatus> {
  const d = find(id), user = useWorkspace.getState().me?.id
  if (!d?.online || !user) return 'saved'
  const rev = revs.get(id) ?? (await storage.get<DesignContent>('contents', id))?.rev ?? d.online.rev
  try {
    const r = await api<{ rev: number }>('PUT', `/projects/${id}/content`, { rev, content: part, ...facts })
    revs.set(id, r.rev)
    const now = await storage.get<DesignContent>('contents', id)
    if (now) await storage.put('contents', { ...now, rev: r.rev })
    await clearUnsent(id)
    void putFiles(id, mediaIn({ pages: [], ...part })).catch((e) => toast(errorMessage(e), 'error'))
    if (thumbnail) void putCover(id, thumbnail).catch(() => undefined)
    return 'saved'
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (e.offline || e.status >= 500) { await writeUnsent(id, { user, dirty: true, rev }); return 'offline' }
    if (e.code !== 'changed' && e.code !== 'busy' && e.status !== 403 && e.status !== 404) throw e
    await keepBoth(id, part, facts, thumbnail)
    return 'saved'
  }
}
/** Someone else's version came first. Theirs stays the project, and this one becomes a project of its own. */
async function keepBoth(id: string, part: Part, facts: Omit<Facts, 'thumbnail'>, thumbnail?: Blob): Promise<void> {
  const d = find(id)
  const mine = d && (await createDesign({ title: `${facts.title} (your version)`, kind: d.kind, categoryId: d.categoryId, width: facts.width, height: facts.height, ...part, extra: { pageCount: facts.pageCount, thumbnail } }))
  await clearUnsent(id)
  await storage.remove('contents', id)
  revs.delete(id)
  useWhole.setState((s) => ({ fresh: s.fresh + 1 }))
  if (mine) toast(`"${facts.title}" was changed by someone else. What you made is kept as "${mine.title}".`, 'info')
}

/** Sends what was saved without a connection. */
export async function sendWaiting(id: string): Promise<boolean> {
  const d = find(id), waiting = await readUnsent(id)
  if (!d?.online || !waiting?.dirty) return false
  const c = await storage.get<DesignContent>('contents', id), part = c?.video ? { video: c.video } : c?.document ? { document: c.document } : c?.email ? { email: c.email } : null
  if (!part) return false
  const now = useLibrary.getState().designs.find((x) => x.id === id)!
  const sent = (await pushWhole(id, part, { title: now.title, width: now.width, height: now.height, pageCount: now.pageCount, thumbnail: now.thumbnail })) === 'saved'
  if (sent) useWhole.setState((s) => ({ sent: s.sent + 1 }))
  return sent
}
