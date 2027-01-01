import { useEffect } from 'react'
import { create } from 'zustand'
import { onRoom } from '@/features/online/room'
import { storage } from '@/services/storage'
import { api, linkInUse, type OnlineThread, type Said } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { displayName } from '@/stores/profile'
import { toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { CommentReply, CommentThread, PublicUser } from '@/types'
import { errorMessage, uid } from '@/utils'

/* Comments of a project. For a project that lives in this browser they are kept here, for an online one the workspace has them. */

/** Where a comment belongs. */
export interface Place { pageId: string; objectId?: string; x?: number; y?: number }
interface State {
  designId: string | null
  threads: CommentThread[]
  /** People who can be named with @. */
  people: PublicUser[]
  /** The thread that is pointed at, from a pin or a notification. */
  active: string | null
  /** Waiting for a click on the page, and then the spot that was clicked. */
  marking: boolean
  spot: { pageId: string; x: number; y: number } | null
}
export const useCommentStore = create<State>(() => ({ designId: null, threads: [], people: [], active: null, marking: false, spot: null }))
const set = useCommentStore.setState, get = useCommentStore.getState
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('canvio-comments')

export const isOnline = (designId: string): boolean => { const d = useLibrary.getState().designs.find((x) => x.id === designId); return d ? !!d.online : !!linkInUse() }
const newest = (l: CommentThread[]) => l.sort((a, b) => b.createdAt - a.createdAt)

const reply = (r: Said): CommentReply => ({ id: r.id, author: r.author.name, person: r.author, text: r.text, createdAt: r.createdAt, editedAt: r.editedAt, deleted: r.deleted })
const thread = (designId: string, t: OnlineThread): CommentThread => ({ ...reply(t), designId, pageId: t.pageId, objectId: t.objectId ?? undefined, x: t.x ?? undefined, y: t.y ?? undefined, resolved: t.resolved, resolvedBy: t.resolvedBy?.name, replies: t.replies.map(reply) })

let turn = 0
async function load(designId: string): Promise<void> {
  const mine = ++turn
  const threads = isOnline(designId)
    ? (await api<OnlineThread[]>('GET', `/projects/${designId}/comments`)).map((t) => thread(designId, t))
    : (await storage.list<CommentThread>('comments')).filter((c) => c.designId === designId)
  // Overtaken by a newer read, or by another project.
  if (mine === turn) set({ designId, threads: newest(threads) })
}

/** Keeps the comments of one project up to date for as long as something on screen shows them. */
export function useComments(designId: string | null): CommentThread[] {
  const online = useLibrary((s) => (designId ? !!s.designs.find((d) => d.id === designId)?.online : false))
  const me = useWorkspace((s) => s.me?.id)
  useEffect(() => {
    if (!designId) return
    if (get().designId !== designId) set({ designId, threads: [], people: [], marking: false, spot: null })
    const heard = () => void load(designId).catch(() => undefined)
    heard()
    if (online && me) void api<PublicUser[]>('GET', `/projects/${designId}/people`).then((people) => get().designId === designId && set({ people }), () => undefined)
    channel?.addEventListener('message', heard)
    const off = onRoom(designId, (m) => { if (m.type === 'comments' || m.type === 'synced') heard() })
    return () => { channel?.removeEventListener('message', heard); off() }
  }, [designId, online, me])
  const s = useCommentStore()
  return s.designId === designId ? s.threads : []
}

const put = (t: CommentThread) => set((s) => (s.designId === t.designId ? { threads: newest([t, ...s.threads.filter((x) => x.id !== t.id)]) } : s))
async function write(t: CommentThread): Promise<void> {
  await storage.put('comments', t)
  put(t)
  channel?.postMessage('changed')
}
/** Says so when the workspace refuses, and lets the box keep what was typed. */
async function send(designId: string, method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<OnlineThread> {
  try { return await api<OnlineThread>(method, `/projects/${designId}/comments${path}`, body) } catch (e) { toast(errorMessage(e), 'error'); throw e }
}

export async function addThread(designId: string, text: string, at: Place): Promise<void> {
  if (isOnline(designId)) return put(thread(designId, await send(designId, 'POST', '', { text, ...at })))
  await write({ id: uid(), designId, ...at, text, author: displayName(), createdAt: Date.now(), resolved: false, replies: [] })
}
export async function addReply(t: CommentThread, text: string): Promise<void> {
  if (isOnline(t.designId)) return put(thread(t.designId, await send(t.designId, 'POST', '', { text, parentId: t.id })))
  await write({ ...t, replies: [...t.replies, { id: uid(), author: displayName(), text, createdAt: Date.now() }] })
}
export async function setResolved(t: CommentThread, resolved: boolean): Promise<void> {
  if (isOnline(t.designId)) return put(thread(t.designId, await send(t.designId, 'PATCH', `/${t.id}`, { resolved })))
  await write({ ...t, resolved })
}
/** `id` is the thread itself or one of its replies. */
export async function editComment(t: CommentThread, id: string, text: string): Promise<void> {
  if (isOnline(t.designId)) return put(thread(t.designId, await send(t.designId, 'PATCH', `/${id}`, { text })))
  const now = { text, editedAt: Date.now() }
  await write(id === t.id ? { ...t, ...now } : { ...t, replies: t.replies.map((r) => (r.id === id ? { ...r, ...now } : r)) })
}
export async function deleteComment(t: CommentThread, id: string, whole = false): Promise<void> {
  if (isOnline(t.designId)) { await send(t.designId, 'DELETE', `/${id}${whole ? '?thread=1' : ''}`); return load(t.designId) }
  if (id !== t.id) return write({ ...t, replies: t.replies.filter((r) => r.id !== id) })
  await storage.remove('comments', id)
  set((s) => ({ threads: s.threads.filter((x) => x.id !== id) }))
  channel?.postMessage('changed')
}

/** In a project that is only in this browser, everything was written by the person using it. */
export const isMine = (c: CommentReply): boolean => !c.person || (!!c.person.id && c.person.id === useWorkspace.getState().me?.id)
