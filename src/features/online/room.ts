import { liveUrl, linkInUse } from '@/services/workspace/api'
import type { Peer } from '@/stores/editor'
import type { OnlineLevel } from '@/types'

/* The connection to one open project: who else is there, and what the server has to say about it. */

export interface At { pageId: string; x: number; y: number; pointer: boolean; selected: string[]; editing: string | null }
export type RoomMessage =
  | { type: 'synced' | 'kept' | 'removed' | 'comments' | 'versions' | 'assets' | 'activity' | 'review' }
  | { type: 'refused'; why?: string }
  | { type: 'level'; level: OnlineLevel }
  | { type: 'turn'; holder: Person | null; yours: boolean }
  | { type: 'content'; rev: number; by: string | null }
export interface Person { id: string; userId: string | null; name: string; username: string; picture: string | null; color: string; level: OnlineLevel; at: At | null }

interface Handlers {
  message: (m: RoomMessage) => void
  binary?: (kind: 'ask' | 'change', data: Uint8Array) => void
  people?: (peers: Peer[]) => void
  state?: (open: boolean) => void
}
export interface Room {
  readonly open: boolean
  start(): void
  change(u: Uint8Array): void
  ask(vector: Uint8Array): void
  at(a: At): void
  wantTurn(on: boolean): void
  /** Drops the connection and joins afresh. */
  again(): void
  close(): void
}

/** Panels that show comments, versions or activity listen here, whichever editor is open. */
const ears = new Map<string, Set<(m: RoomMessage) => void>>()
export function onRoom(project: string, fn: (m: RoomMessage) => void): () => void {
  const set = ears.get(project) ?? new Set()
  ears.set(project, set.add(fn))
  return () => { set.delete(fn) }
}

const peerOf = (p: Person): Peer => ({ id: p.id, userId: p.userId, name: p.name, picture: p.picture, color: p.color, level: p.level, pageId: p.at?.pageId ?? '', x: p.at?.x ?? 0, y: p.at?.y ?? 0, pointer: p.at?.pointer ?? false, selected: p.at?.selected ?? [], editing: p.at?.editing ?? null, seen: Date.now() })

export function openRoom(project: string, h: Handlers): Room {
  let ws: WebSocket | null = null, closed = false, tries = 0, timer: ReturnType<typeof setTimeout> | undefined, open = false, wants = false
  let people = new Map<string, Person>(), here: At | null = null
  const tell = () => h.people?.([...people.values()].map(peerOf))

  function connect(): void {
    clearTimeout(timer)
    if (closed || ws) return
    const s = (ws = new WebSocket(liveUrl({ project, link: linkInUse() })))
    s.binaryType = 'arraybuffer'
    s.onmessage = (e) => {
      if (s !== ws) return
      if (typeof e.data !== 'string') { const b = new Uint8Array(e.data as ArrayBuffer); h.binary?.(b[0] === 0 ? 'ask' : 'change', b.subarray(1)); return }
      const m = JSON.parse(e.data) as RoomMessage | { type: 'welcome'; you: Person; people: Person[] } | { type: 'join'; person: Person } | { type: 'leave'; id: string } | { type: 'at'; id: string; at: At }
      switch (m.type) {
        case 'welcome':
          tries = 0; open = true
          people = new Map(m.people.map((p) => [p.id, p]))
          h.state?.(true)
          h.message({ type: 'level', level: m.you.level })
          if (wants) send({ type: 'want-turn', on: true })
          if (here) send({ type: 'at', ...here })
          return tell()
        case 'join': people.set(m.person.id, { ...m.person, at: m.person.at ?? people.get(m.person.id)?.at ?? null }); return tell()
        case 'leave': people.delete(m.id); return tell()
        case 'at': { const p = people.get(m.id); if (p) { people.set(m.id, { ...p, at: m.at }); tell() } return }
        default:
          h.message(m)
          for (const fn of ears.get(project) ?? []) fn(m)
      }
    }
    s.onclose = (e) => {
      if (s !== ws) return
      ws = null; open = false
      if (people.size) { people = new Map(); tell() }
      h.state?.(false)
      // Signed out, no access or gone: trying again would get the same answer.
      if (closed || [4401, 4403, 4404].includes(e.code)) { if (e.code === 4404) h.message({ type: 'removed' }); return }
      timer = setTimeout(connect, Math.min(20_000, 400 * 2 ** Math.min(tries++, 6)) * (0.7 + Math.random() * 0.6))
    }
  }
  const send = (m: object) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)) }
  const bytes = (kind: number, d: Uint8Array) => { if (ws?.readyState !== 1) return; const b = new Uint8Array(d.length + 1); b[0] = kind; b.set(d, 1); ws.send(b) }
  const back = () => { tries = 0; if (!ws) connect() }
  addEventListener('online', back)
  /** A socket can look open for minutes after the network is gone, so it is dropped as soon as that is known. */
  const cut = () => { if (ws) { const s = ws; s.onclose?.(new CloseEvent('close', { code: 4000 })); s.close() } }
  addEventListener('offline', cut)

  return {
    get open() { return open },
    start: connect,
    change: (u) => bytes(1, u),
    ask: (v) => bytes(0, v),
    at: (a) => { here = a; send({ type: 'at', ...a }) },
    wantTurn: (on) => { wants = on; send({ type: 'want-turn', on }) },
    again: () => { const s = ws; ws = null; open = false; s?.close(); h.state?.(false); connect() },
    close: () => { closed = true; clearTimeout(timer); removeEventListener('online', back); removeEventListener('offline', cut); const s = ws; ws = null; s?.close() },
  }
}
