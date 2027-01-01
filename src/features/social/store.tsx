import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, api, type Member } from '@/services/workspace/api'
import { useOnline } from '@/features/online/parts'
import { onNews, useTeam } from '@/stores/workspace'
import type { Post, Social, SocialRight } from './types'

/* What every social screen needs: accounts, campaigns, what is saved and what this person may do. */

export interface SocialContext extends Social { teamId: string | null; zone: string; members: Member[]; reload: () => void; may: (right: SocialRight) => boolean }
const Context = createContext<SocialContext | null>(null)
export const useSocial = (): SocialContext => { const s = useContext(Context); if (!s) throw new Error('This screen needs the social workspace'); return s }

export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
/** Adds the team to an address, as the server expects it. */
export const withTeam = (path: string, teamId: string | null, more: Record<string, string | number | null | undefined> = {}): string => {
  const q = new URLSearchParams()
  if (teamId) q.set('team', teamId)
  for (const [k, v] of Object.entries(more)) if (v !== null && v !== undefined && v !== '') q.set(k, String(v))
  return `${path}${q.size ? `?${q}` : ''}`
}

/* What this window changed itself. Its lists follow at once, also while the live connection is away. */
const own = new Set<(postId?: string) => void>()
/** Sends a change and lets every list in this window know. */
export async function send<T = void>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const r = await api<T>(method, path, body), id = path.match(/^\/social\/posts\/([^/]+)/)?.[1]
  for (const fn of own) fn(id)
  return r
}

/** Runs after news about this workspace, a moment later so that several changes count as one. */
export function useSocialNews(teamId: string | null, fn: (postId?: string) => void): void {
  const latest = useRef(fn)
  useEffect(() => { latest.current = fn })
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined
    const soon = (id?: string) => { clearTimeout(wait); wait = setTimeout(() => latest.current(id), 250) }
    const off = onNews((n) => { if (n.type === 'ready') soon(); else if (n.type === 'social' && n.teamId === teamId) soon(n.postId) })
    own.add(soon)
    return () => { off(); own.delete(soon); clearTimeout(wait) }
  }, [teamId])
}

export function SocialProvider({ children, fallback }: { children: React.ReactNode; fallback: (error: ApiError | undefined, again: () => void) => React.ReactNode }) {
  const team = useTeam(), teamId = team?.id ?? null
  const { data, error, reload } = useOnline<Social>(withTeam('/social', teamId)), people = useOnline<Member[]>(teamId ? `/teams/${teamId}/members` : null)
  useSocialNews(teamId, reload)
  const members = people.data
  const value = useMemo<SocialContext | null>(() => (data ? { ...data, teamId, zone: data.settings.zone || browserZone(), members: members ?? [], reload, may: (r) => data.can.includes(r) } : null), [data, teamId, members, reload])
  return value ? <Context.Provider value={value}>{children}</Context.Provider> : <>{fallback(error, reload)}</>
}

/** A list of posts that stays up to date. */
export function usePosts(query: Record<string, string | number | null | undefined>, on = true): { posts: Post[] | undefined; total: number; error: ApiError | undefined; reload: () => void } {
  const { teamId } = useSocial(), path = withTeam('/social/posts', teamId, query)
  const { data, error, reload } = useOnline<{ total: number; posts: Post[] }>(on ? path : null)
  useSocialNews(teamId, reload)
  // The last list stays on screen while another page of it is on its way.
  const [kept, setKept] = useState<typeof data>()
  useEffect(() => { if (data) setKept(data) }, [data])
  const shown = data ?? kept
  return { posts: shown?.posts, total: shown?.total ?? 0, error, reload }
}

export function usePostActions() {
  const { teamId } = useSocial()
  return useMemo(() => ({
    create: (body: object) => api<import('./types').FullPost>('POST', '/social/posts', { team: teamId, ...body }),
    act: (id: string, what: 'copy' | 'schedule' | 'publish' | 'cancel' | 'review' | 'notes', body: object = {}) => api<import('./types').FullPost>('POST', `/social/posts/${id}/${what}`, body),
    change: (id: string, body: object) => api<import('./types').FullPost>('PATCH', `/social/posts/${id}`, body),
    remove: (id: string) => send('DELETE', `/social/posts/${id}`),
  }), [teamId])
}

/** Runs a function once its input has been quiet for a moment. */
export const useLater = <T,>(fn: (v: T) => void, ms: number): ((v: T) => void) => {
  const t = useRef<ReturnType<typeof setTimeout>>(undefined), latest = useRef(fn)
  useEffect(() => { latest.current = fn })
  useEffect(() => () => clearTimeout(t.current), [])
  return useCallback((v: T) => { clearTimeout(t.current); t.current = setTimeout(() => latest.current(v), ms) }, [ms])
}
