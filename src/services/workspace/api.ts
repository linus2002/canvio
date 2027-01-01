import type { AccessLevel, OnlineLevel, ProjectKind, PublicUser, ReviewState } from '@/types'

/* The online workspace, as the browser sees it. Every request goes through `api`. */

export const BASE = '/api/workspace'

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code = '') { super(message) }
  /** The server could not be reached, as opposed to it saying no. */
  get offline(): boolean { return this.status === 0 }
}

export type Role = 'owner' | 'admin' | 'editor' | 'commenter' | 'viewer'
export type TeamRight = 'view' | 'create' | 'upload' | 'assets' | 'kits' | 'members' | 'settings' | 'billing' | 'delete' | 'transfer'

export interface Me extends PublicUser {
  email: string
  emailOk: boolean
  bio: string
  createdAt: number
  hasPassword: boolean
  settings: { email: boolean }
  providers: string[]
  /** May look after the shared element collection of this server. */
  admin?: boolean
}
export interface Session { user: Me | null; providers: { id: string; name: string }[]; mail: boolean }
export interface Team {
  id: string
  name: string
  description: string
  logo: string | null
  createdAt: number
  role: Role
  can: TeamRight[]
  members: number
  billing?: { name: string; email: string; address: string; taxId: string }
}
export interface Member extends PublicUser { bio: string; role: Role; joinedAt: number; online: boolean; projects: number; email?: string; manageable: boolean }
export interface Invitation { id: string; email: string | null; person: PublicUser | null; role: Role; createdAt: number; expiresAt: number; by: PublicUser | null; token?: string }

export interface ProjectCard {
  id: string
  title: string
  kind: ProjectKind
  categoryId: string
  width: number
  height: number
  pageCount: number
  createdAt: number
  updatedAt: number
  trashedAt: number | null
  teamId: string | null
  teamAccess: 'role' | 'none'
  folderId: string | null
  isTemplate: boolean
  thumbnail: string | null
  rev: number
  level: OnlineLevel
  expires: number | null
  owner: PublicUser | null
  media: string[]
  /** Emails only. */
  review?: ReviewState
  here: { userId: string; name: string; picture: string | null; color: string }[]
}
export interface AssetCard {
  id: string
  name: string
  mime: string
  size: number
  hash: string
  hasThumb: boolean
  ownerId: string
  owner?: PublicUser | null
  teamId: string | null
  editableBy: 'editors' | 'owner'
  createdAt: number
  updatedAt: number
  [fact: string]: unknown
}

export interface SharedPerson extends PublicUser { level: OnlineLevel | 'none'; owner: boolean; role: Role | null; direct: AccessLevel | 'none' | null; online: boolean }
export interface SharedLink { id: string; level: AccessLevel; token: string; createdAt: number; expiresAt: number | null; by: PublicUser | null; uses: number }
export interface Sharing {
  level: OnlineLevel
  teamId: string | null
  teamAccess: 'role' | 'none'
  team: { id: string; name: string } | null
  people: SharedPerson[]
  links: SharedLink[]
  invitations: { id: string; email: string; level: AccessLevel; expiresAt: number; token: string }[]
}

export interface Happening {
  id: string
  type: string
  at: number
  data: Record<string, string | number | undefined>
  teamId: string | null
  projectId: string | null
  actor: PublicUser | null
  project: { id: string; title: string; kind: ProjectKind } | null
  team: { id: string; name: string } | null
}
export interface Notification extends Happening { readAt: number | null }

export interface Said { id: string; text: string; deleted: boolean; createdAt: number; editedAt: number | null; author: { id: string | null; name: string; username: string; picture: string | null } }
export interface OnlineThread extends Said { pageId: string; objectId: string | null; x: number | null; y: number | null; resolved: boolean; resolvedAt: number | null; resolvedBy: PublicUser | null; replies: Said[] }

export interface Version { id: string; kind: 'auto' | 'manual' | 'restore'; name: string; description: string; pageCount: number; createdAt: number; author: PublicUser | null; authors: PublicUser[] }

/** The link a guest came in with. It is sent along with everything they ask for. */
let link: string | null = null
export const setLinkInUse = (token: string | null): void => { link = token }
export const linkInUse = (): string | null => link

interface Options { signal?: AbortSignal; headers?: Record<string, string>; blob?: Blob }

async function ask(method: string, path: string, body?: unknown, o: Options = {}): Promise<Response> {
  let r: Response
  try {
    r = await fetch(BASE + path, {
      method, signal: o.signal, credentials: 'same-origin',
      headers: { ...(method === 'GET' ? {} : { 'x-canvio': '1' }), ...(link ? { 'x-canvio-link': link } : {}), ...(o.blob ? { 'Content-Type': o.blob.type || 'application/octet-stream' } : body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
      body: o.blob ?? (body !== undefined ? JSON.stringify(body) : undefined),
    })
  } catch (e) {
    if (o.signal?.aborted) throw e
    throw new ApiError('The workspace cannot be reached. Check your connection and try again.', 0, 'offline')
  }
  if (r.ok) return r
  const said = (await r.json().catch(() => null)) as { error?: string; code?: string } | null
  throw new ApiError(said?.error ?? 'Something went wrong on the server.', r.status, said?.code)
}

export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, o?: Options): Promise<T> {
  const r = await ask(method, path, body, o)
  // A site without the server answers every address with the app itself.
  if (!r.headers.get('content-type')?.includes('application/json')) throw new ApiError('This address has no online workspace.', 404, 'absent')
  return (await r.json()) as T
}
export async function apiFile(path: string): Promise<Blob> { return (await ask('GET', path)).blob() }

export const pictureUrl = (hash: string | null | undefined): string | undefined => (hash ? `${BASE}/pictures/${hash}` : undefined)
export const liveUrl = (query: Record<string, string | null> = {}): string => {
  const u = new URL(`${BASE}/live`, location.href)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  for (const [k, v] of Object.entries(query)) if (v) u.searchParams.set(k, v)
  return u.href
}

const RANK: Record<OnlineLevel, number> = { view: 1, comment: 2, edit: 3, manage: 4 }
export const atLeast = (level: OnlineLevel | undefined, need: OnlineLevel): boolean => !!level && RANK[level] >= RANK[need]
