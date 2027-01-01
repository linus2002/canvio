import { create } from 'zustand'
import { ApiError, api, liveUrl, type Me, type Notification, type ProjectCard, type Session, type Team } from '@/services/workspace/api'
import { local } from '@/services/storage'
import { useProfile } from './profile'

/* Who is signed in, their teams, and the connection that says when something changes. */

interface WorkspaceState {
  /** `off`: this copy of CANVIO has no workspace server. `away`: signed in, but the server cannot be reached. */
  phase: 'checking' | 'off' | 'out' | 'in' | 'away'
  me: Me | null
  providers: Session['providers']
  mail: boolean
  teams: Team[]
  /** The team whose work is shown, or null for the personal workspace. */
  active: string | null
  unread: number
}
export const useWorkspace = create<WorkspaceState>(() => ({ phase: 'checking', me: null, providers: [], mail: false, teams: [], active: null, unread: 0 }))
const set = useWorkspace.setState, get = useWorkspace.getState

export const signedIn = (): boolean => !!get().me
/** The team something belongs to, or null for this person's own things. What someone shared from a team you are not in counts as yours to see, not as a workspace. */
export const homeOf = (x: { online?: { teamId: string | null }; team?: { id: string } }, teams = get().teams): string | null => { const id = x.team?.id ?? x.online?.teamId ?? null; return id && teams.some((t) => t.id === id) ? id : null }
export const useTeam = (): Team | undefined => useWorkspace((s) => s.teams.find((t) => t.id === s.active))

/** What the server says as it happens. */
export type News =
  | { type: 'ready' }
  | { type: 'notification'; notification: Notification }
  | { type: 'notifications' }
  | { type: 'project'; project: ProjectCard }
  | { type: 'project-gone'; id: string }
  | { type: 'team' | 'team-gone' | 'library' | 'activity'; teamId: string }
  | { type: 'social'; teamId: string | null; postId?: string }
const listeners = new Set<(n: News) => void>()
export function onNews(fn: (n: News) => void): () => void { listeners.add(fn); return () => { listeners.delete(fn) } }

/* Other parts of the app follow the account without this file knowing them. */
interface Follower { arrived: (me: Me) => Promise<void>; left: (userId: string, o: { forget: boolean }) => Promise<void> }
const followers: Follower[] = []
export const followAccount = (f: Follower): void => { followers.push(f) }

/** Kept so that projects open without a connection. It holds no password or key. */
interface Known { id: 'workspace'; me: Me; teams: Team[]; active: string | null }
const remember = async (): Promise<void> => { const { me, teams, active } = get(); if (me) await local.put('settings', { id: 'workspace', me, teams, active } satisfies Known) }

/** The workspace chosen in this tab. It is noted at once, so it survives leaving the page right after the choice, and another tab cannot change it. */
const NOTE = 'canvio-workspace'
const noteChoice = (user: string, active: string | null): void => { try { sessionStorage.setItem(NOTE, JSON.stringify([user, active])) } catch { /* the stored copy still has it */ } }
const chosen = (user: string, otherwise: string | null): string | null => {
  try { const [who, active] = JSON.parse(sessionStorage.getItem(NOTE) ?? '[]') as [string?, (string | null)?]; if (who === user && active !== undefined) return active } catch { /* nothing noted */ }
  return otherwise
}

let socket: WebSocket | null = null, retry = 0, timer: ReturnType<typeof setTimeout> | undefined
function connect(): void {
  clearTimeout(timer)
  if (!get().me || socket) return
  const s = (socket = new WebSocket(liveUrl())), asked = Date.now()
  s.onmessage = (e) => {
    let n: News
    try { n = JSON.parse(String(e.data)) as News } catch { return }
    if (n.type === 'ready') {
      // What happened while the connection was still being made was never told, so it is asked for.
      const again = retry > 0 || get().phase === 'away' || Date.now() - asked > 1000
      retry = 0
      if (again) void checkSession()
    } else if (n.type === 'notification') set((x) => ({ unread: x.unread + 1 }))
    else if (n.type === 'notifications') void countUnread()
    else if (n.type === 'team') void loadTeams()
    else if (n.type === 'team-gone') { set((x) => ({ teams: x.teams.filter((t) => t.id !== n.teamId), active: x.active === n.teamId ? null : x.active })); void remember() }
    for (const fn of listeners) fn(n)
  }
  s.onclose = (e) => {
    if (socket !== s) return
    socket = null
    // 4401: this session was ended, here or somewhere else.
    if (e.code === 4401) return void checkSession()
    if (!get().me) return
    retry++
    timer = setTimeout(connect, Math.min(30_000, 700 * 2 ** Math.min(retry, 6)) * (0.7 + Math.random() * 0.6))
  }
}
function disconnect(): void { clearTimeout(timer); const s = socket; socket = null; s?.close() }

export async function loadTeams(): Promise<void> {
  const teams = await api<Team[]>('GET', '/teams').catch(() => null)
  if (!teams) return
  set((s) => ({ teams, active: teams.some((t) => t.id === s.active) ? s.active : null }))
  await remember()
}
export async function countUnread(): Promise<void> {
  const n = await api<{ unread: number }>('GET', '/notifications?unread=1').catch(() => null)
  if (n) set({ unread: n.unread })
}

async function arrive(s: Session): Promise<void> {
  const me = s.user!, before = get().me ?? (await local.get<Known>('settings', 'workspace'))?.me
  if (before && before.id !== me.id) await leave(before.id, false)
  const known = await local.get<Known>('settings', 'workspace')
  set({ phase: 'in', me, providers: s.providers, mail: s.mail, teams: known?.teams ?? get().teams, active: chosen(me.id, get().active ?? known?.active ?? null) })
  useProfile.getState().setName(me.name)
  await loadTeams()
  await remember()
  void countUnread()
  for (const f of followers) await f.arrived(me)
  connect()
}
async function leave(userId: string, forget: boolean): Promise<void> {
  disconnect()
  set({ me: null, teams: [], active: null, unread: 0 })
  for (const f of followers) await f.left(userId, { forget })
  await local.remove('settings', 'workspace')
}

/** Asks the server who this is. Without an answer, the last known account keeps working from what is stored here. */
export async function checkSession(): Promise<void> {
  try {
    const s = await api<Session>('GET', '/session')
    if (s.user) return await arrive(s)
    const known = get().me ?? (await local.get<Known>('settings', 'workspace'))?.me
    if (known) await leave(known.id, false)
    set({ phase: 'out', providers: s.providers, mail: s.mail })
  } catch (e) {
    const known = await local.get<Known>('settings', 'workspace').catch(() => undefined)
    if (e instanceof ApiError && e.status === 404) { set({ phase: 'off' }); return }
    if (!known) { set({ phase: 'off' }); return }
    set({ phase: 'away', me: known.me, teams: known.teams, active: chosen(known.me.id, known.active) })
    retry++
    connect()
  }
}

let started: Promise<void> | undefined
/** Runs once the local library is there, so opening the app never waits for the server. */
export const startWorkspace = (): Promise<void> => (started ??= checkSession().then(() => { addEventListener('online', () => { retry = Math.min(retry, 1); connect() }) }))

export const enter = async (path: '/auth/login' | '/auth/register' | '/auth/reset', body: object): Promise<void> => arrive(await api<Session>('POST', path, body))

/** Signing out takes the online projects off this computer. They stay in the workspace. */
export async function signOut(): Promise<void> {
  const { me } = get()
  if (!me) return
  await api('POST', '/auth/logout', {})
  await leave(me.id, true)
  set({ phase: 'out' })
}
export function setMe(me: Me): void { set({ me }); useProfile.getState().setName(me.name); void remember() }
export function setActive(active: string | null): void { const { me } = get(); set({ active }); if (me) noteChoice(me.id, active); void remember() }
