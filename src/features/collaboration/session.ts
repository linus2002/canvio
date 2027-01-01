import type { PageDoc } from '@/types'
import type { Peer } from '@/stores/editor'
import { useEditor } from '@/stores/editor'
import type { EditorController } from '@/editor/canvas/EditorController'
import { storage } from '@/services/storage'
import { getAsset, saveAsset } from '@/services/assets'
import { addAssets, useLibrary } from '@/stores/library'
import { displayName } from '@/stores/profile'
import type { Asset } from '@/types'
import { blobToDataUrl, uid } from '@/utils'

/* Realtime editing is split in two: a session that knows the protocol, and a transport that moves messages. */

export type Message =
  | { type: 'hello'; from: string }
  | { type: 'pages'; from: string; at: number; pages: PageDoc[]; order: string[]; size: { width: number; height: number } }
  | { type: 'presence'; from: string; name: string; color: string; pageId: string; x: number; y: number }
  | { type: 'need'; from: string; ids: string[] }
  | { type: 'asset'; from: string; asset: Asset; data: string }
  | { type: 'bye'; from: string }

export interface Transport {
  send(m: Message): void
  subscribe(fn: (m: Message) => void): void
  close(): void
}

/** Tabs and windows of one browser. Needs no server. */
class LocalTransport implements Transport {
  private channel: BroadcastChannel
  constructor(room: string) { this.channel = new BroadcastChannel(`canvio-room-${room}`) }
  send(m: Message) { this.channel.postMessage(m) }
  subscribe(fn: (m: Message) => void) { this.channel.onmessage = (e) => fn(e.data as Message) }
  close() { this.channel.close() }
}

/** Different people and devices, through the relay in server/collab.mjs or anything that behaves like it. */
class SocketTransport implements Transport {
  private socket?: WebSocket
  private fn: (m: Message) => void = () => undefined
  private retry = 0
  private closed = false
  constructor(private url: string, private room: string) { this.connect() }
  private connect() {
    const s = new WebSocket(`${this.url}?room=${encodeURIComponent(this.room)}`)
    this.socket = s
    s.onopen = () => { this.retry = 0 }
    s.onmessage = (e) => { try { this.fn(JSON.parse(String(e.data)) as Message) } catch { /* Ignore anything that is not ours. */ } }
    s.onclose = () => { if (!this.closed) setTimeout(() => !this.closed && this.connect(), Math.min(30_000, 1000 * 2 ** this.retry++)) }
  }
  send(m: Message) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)) }
  subscribe(fn: (m: Message) => void) { this.fn = fn }
  close() { this.closed = true; this.socket?.close() }
}

export const collabServer: string | undefined = import.meta.env.VITE_COLLAB_WS_URL

const COLORS = ['#D8343F', '#2F6F9F', '#8B6FE0', '#D96A22', '#7100D6', '#B23A8E']

const assetIds = (pages: PageDoc[]): string[] => [...new Set([...JSON.stringify(pages).matchAll(/"assetId":"([^"]+)"/g)].map((m) => m[1]))]

/** Keeps open copies of one design in step. Whole pages are sent and the latest edit wins. */
export function joinSession(designId: string, ed: EditorController): () => void {
  const me = uid()
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]
  const room = useLibrary.getState().designs.find((d) => d.id === designId)?.room ?? designId
  const transport: Transport = collabServer ? new SocketTransport(collabServer, room) : new LocalTransport(room)
  const latest = new Map<string, number>()
  let known = new Map(useEditor.getState().pages.map((p) => [p.id, p]))
  let lastSent = 0
  let joined = true

  /** Photos added on another computer are not here yet. The page shows a placeholder until they come. */
  const fetchMissing = async (pages: PageDoc[]) => {
    const ids = assetIds(pages)
    const found = await Promise.all(ids.map((id) => storage.get<Asset>('assets', id)))
    const missing = ids.filter((_, i) => !found[i])
    if (missing.length && joined) transport.send({ type: 'need', from: me, ids: missing })
  }
  const sendAssets = async (ids: string[]) => {
    for (const id of ids) {
      const a = await getAsset(id)
      if (!a || !joined) continue
      // Folders, tags and storage references mean nothing in another library.
      const { blob } = a, asset: Asset = { id: a.id, name: a.name, type: a.type, mime: a.mime, size: a.size, width: a.width, height: a.height, alpha: a.alpha, role: a.role, createdAt: a.createdAt }
      transport.send({ type: 'asset', from: me, asset, data: await blobToDataUrl(blob) })
    }
  }
  const receiveAsset = async ({ asset, data }: Extract<Message, { type: 'asset' }>) => {
    if (!['image', 'svg', 'gif'].includes(asset.type) || !data.startsWith('data:image/') || (await storage.get('assets', asset.id))) return
    const saved = await saveAsset({ ...asset, fileRef: undefined, thumbRef: undefined, source: 'shared', blob: await (await fetch(data)).blob() })
    addAssets([saved])
    if (joined && assetIds(useEditor.getState().pages).includes(asset.id)) ed.redraw()
  }

  ed.onLocalChange = (pages) => {
    const changed = pages.filter((p) => known.get(p.id) !== p)
    known = new Map(pages.map((p) => [p.id, p]))
    const at = Date.now()
    changed.forEach((p) => latest.set(p.id, at))
    const { width, height } = useEditor.getState().base
    transport.send({ type: 'pages', from: me, at, pages: changed, order: pages.map((p) => p.id), size: { width, height } })
  }

  transport.subscribe((m) => {
    if (m.from === me) return
    if (m.type === 'pages') {
      const incoming = new Map(m.pages.filter((p) => m.at >= (latest.get(p.id) ?? 0)).map((p) => [p.id, p]))
      incoming.forEach((_, id) => latest.set(id, m.at))
      const mine = new Map(useEditor.getState().pages.map((p) => [p.id, p]))
      const next = m.order.map((id) => incoming.get(id) ?? mine.get(id)).filter((p): p is PageDoc => !!p)
      if (!next.length) return
      known = new Map(next.map((p) => [p.id, p]))
      ed.applyRemote(next, m.size)
      void fetchMissing(m.pages)
    } else if (m.type === 'presence') {
      const peer: Peer = { id: m.from, name: m.name, color: m.color, pageId: m.pageId, x: m.x, y: m.y, seen: Date.now() }
      useEditor.setState((s) => ({ peers: [...s.peers.filter((p) => p.id !== m.from), peer] }))
    } else if (m.type === 'bye') useEditor.setState((s) => ({ peers: s.peers.filter((p) => p.id !== m.from) }))
    else if (m.type === 'need') void sendAssets(m.ids)
    else if (m.type === 'asset') void receiveAsset(m).catch(() => undefined)
    else if (m.type === 'hello') announce(0, 0)
  })

  const announce = (x: number, y: number) => transport.send({ type: 'presence', from: me, name: displayName(), color, pageId: useEditor.getState().pageId, x, y })
  const off = ed.canvas.on('mouse:move', ({ scenePoint }) => {
    if (Date.now() - lastSent < 60) return
    lastSent = Date.now()
    announce(scenePoint.x, scenePoint.y)
  })
  const sweep = setInterval(() => {
    const { peers } = useEditor.getState()
    const live = peers.filter((p) => Date.now() - p.seen < 60_000)
    if (live.length !== peers.length) useEditor.setState({ peers: live })
  }, 10_000)
  const bye = () => transport.send({ type: 'bye', from: me })
  addEventListener('pagehide', bye)
  transport.send({ type: 'hello', from: me })

  return () => {
    joined = false
    bye()
    removeEventListener('pagehide', bye)
    clearInterval(sweep)
    off()
    ed.onLocalChange = undefined
    transport.close()
    useEditor.setState({ peers: [] })
  }
}
