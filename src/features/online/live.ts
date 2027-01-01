import * as Y from 'yjs'
import { equal, readMeta, readPages, writeMeta, writePages } from '@shared/pages.mjs'
import type { EditorController } from '@/editor/canvas/EditorController'
import { materialize, needsMaterialize } from '@/editor/canvas/render'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { storage } from '@/services/storage'
import { useEditor, type Peer, type SaveStatus } from '@/stores/editor'
import { mediaIn, saveContent, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { OnlineLevel, PageDoc, PrintSpec } from '@/types'
import type { PlaySpec } from '@/types/play'
import { debounce, errorMessage, uid } from '@/utils'
import { clearUnsent, dropCopy, find, getFiles, putFiles, readUnsent, writeUnsent } from './projects'
import { openRoom, type Room } from './room'

/* A design, animation or whiteboard that several people have open at once. Everyone holds the same
   shared document; the canvas shows it, and every change on the canvas is written into it. */

const store = useEditor
const pack = (u: Uint8Array): string => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
const unpack = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const draftKey = (id: string) => `live-${id}`
const earlyKey = (id: string) => `live-early-${id}`

/** The pages and their size at one moment. */
interface Look { pages: PageDoc[]; width: number; height: number; print?: PrintSpec; play?: PlaySpec }
const look = (): Look => { const { pages, base } = store.getState(); return { pages, ...base } }

/** Notes a change of access where the rest of the app looks for it. */
export function setLevel(id: string, level: OnlineLevel): void {
  const d = find(id)
  if (!d?.online || d.online.level === level) return
  const next = { ...d, online: { ...d.online, level } }
  void storage.put('designs', next)
  useLibrary.setState((s) => ({ designs: s.designs.map((x) => (x.id === id ? next : x)) }))
}

export function joinOnline(id: string, ed: EditorController): () => void {
  let doc = new Y.Doc(), undo: Y.UndoManager, room: Room | null = null
  /** The pages as they were when canvas and document last agreed. Changes are measured from here. */
  let synced: PageDoc[] = store.getState().pages
  let ready = false, left = false, stale = false, pulling = false, tag: string | undefined
  /** Changes the server has not confirmed yet, and how many of them each message on its way carries. */
  let unkept: Uint8Array[] = [], flying: number[] = [], asked = false
  let raw: Promise<void> | null = null
  /** How it looked before the first edit that was made while the shared document was still on its way. */
  let early: Look | null = null, opened = look()
  /** Such edits from an earlier visit that ended before they could go anywhere. */
  const aside = readDraft<{ user?: string; was: Look; is: Look }>(earlyKey(id)), mine = () => (aside && aside.user === useWorkspace.getState().me?.id ? aside : null)
  let joined = false
  const setAside = () => { const is = look(); if (early && !is.pages.some((p) => needsMaterialize(p.objects))) writeDraft(earlyKey(id), { user: useWorkspace.getState().me?.id, was: mine()?.was ?? early, is }) }

  const status = (): SaveStatus => (unkept.length || early ? (room?.open ? 'saving' : 'offline') : 'saved')
  const showStatus = () => { if (store.getState().status !== 'dirty') store.setState({ status: status() }) }
  /** Without an answer for this long the connection is taken for dead, whatever the browser says about it. */
  let doubt: ReturnType<typeof setTimeout> | undefined
  const expectAnswer = () => { doubt ??= setTimeout(() => { doubt = undefined; if (unkept.length && room?.open && !left) room.again() }, 12_000) }
  const answered = () => { clearTimeout(doubt); doubt = undefined; if (unkept.length) expectAnswer() }
  const showUndo = () => store.setState({ canUndo: undo.undoStack.length > 0, canRedo: undo.redoStack.length > 0 })

  function hold(next: Y.Doc): void {
    doc = next
    doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === 'server' || origin === 'stored') return
      unkept.push(u)
      if (room?.open && asked) { room.change(u); flying.push(1); expectAnswer() }
    })
    undo = new Y.UndoManager([doc.getMap('pages'), doc.getMap('meta')], { trackedOrigins: new Set(['local']), captureTimeout: 1200 })
    undo.on('stack-item-added', ({ stackItem }: { stackItem: { meta: Map<unknown, unknown> } }) => { if (!stackItem.meta.has('page')) stackItem.meta.set('page', store.getState().pageId); showUndo() })
    undo.on('stack-item-popped', ({ stackItem }: { stackItem: { meta: Map<unknown, unknown> } }) => pull(String(stackItem.meta.get('page') ?? '')))
  }

  /* From the canvas to the document */

  function write(pages: PageDoc[], as?: string): void {
    if (!ready) { early ??= opened; showStatus(); return }
    // Only finished elements are shared. Template artwork becomes that first.
    const unmade = pages.filter((p) => needsMaterialize(p.objects))
    if (unmade.length) { raw ??= finish(unmade).finally(() => { raw = null; if (!left) write(store.getState().pages) }); return }
    if (raw) return
    if (as === undefined || as !== tag) undo.stopCapturing()
    tag = as
    const { width, height, print = null, play = null } = store.getState().base
    doc.transact(() => { writePages(doc, synced, pages, 'local'); writeMeta(doc, { width, height, print, play }, 'local') }, 'local')
    synced = pages
    showUndo()
    if (stale && !pulling) queueMicrotask(() => pull())
  }
  /** The shared document is here. Edits made while it was on its way go into it before it is shown. */
  function agree(): void {
    ready = true
    const now = look(), merge = (was: Look, is: Look) => doc.transact(() => {
      writePages(doc, was.pages, is.pages, 'local')
      if (was.width !== is.width || was.height !== is.height) writeMeta(doc, { width: is.width, height: is.height }, 'local')
      if (!equal(was.print, is.print)) writeMeta(doc, { print: is.print ?? null }, 'local')
      if (!equal(was.play, is.play)) writeMeta(doc, { play: is.play ?? null }, 'local')
    }, 'local')
    const before = joined ? null : mine()
    if (before) merge(before.was, before.is)
    joined = true
    clearDraft(earlyKey(id))
    const was = early
    early = null
    if (was && now.pages.some((p) => needsMaterialize(p.objects))) { synced = was.pages; write(now.pages) }
    else { if (was) merge(was, now); synced = now.pages }
    pull()
    begin()
  }
  async function finish(pages: PageDoc[]): Promise<void> {
    for (const p of pages) ed.finishPage(p, (await materialize(p.objects)).map((o) => (o.id ? o : { ...o, id: uid() })))
  }

  /* From the document to the canvas */

  /** Shows what is in the document. What this person is dragging or typing in right now waits until they are done. */
  function pull(page?: string): void {
    if (!ready || left || pulling) return
    if (raw) { stale = true; return }
    pulling = true
    try {
      ed.settleNow()
      const held = ed.held(), here = store.getState().pageId, size = readMeta(doc)
      let next = readPages(doc, synced)
      if (!next.length) return
      if (held.size) {
        const was = synced.find((p) => p.id === here)
        next = next.map((p) => {
          if (p.id !== here || !was) return p
          const mine = new Map(was.objects.filter((o) => held.has(String(o.id))).map((o) => [o.id, o]))
          const objects = p.objects.map((o) => mine.get(o.id) ?? o)
          for (const o of mine.values()) if (!objects.includes(o)) objects.splice(Math.min(was.objects.indexOf(o), objects.length), 0, o)
          return objects.length === was.objects.length && objects.every((o, i) => o === was.objects[i]) && p.background === was.background ? { ...p, objects: was.objects } : { ...p, objects }
        })
      }
      stale = held.size > 0
      const s = store.getState()
      if (size.title !== s.title) store.setState({ title: size.title })
      const same = next.length === synced.length && next.every((p, i) => p === synced[i])
      if (!same || size.width !== s.base.width || size.height !== s.base.height || !equal(size.print, s.base.print) || !equal(size.play, s.base.play) || (page && page !== s.pageId)) { synced = next; ed.applyRemote(next, { width: size.width, height: size.height, print: size.print, play: size.play }, page) }
    } finally { pulling = false; showUndo() }
    cacheSoon()
  }
  const pullSoon = debounce(() => pull(), 16)

  /* What is kept in this browser */

  async function keep(): Promise<void> {
    const user = useWorkspace.getState().me?.id
    if (!ready) return setAside()
    if (!user) return
    await writeUnsent(id, { user, state: Y.encodeStateAsUpdate(doc), dirty: unkept.length > 0 })
    if (!unkept.length) clearDraft(draftKey(id))
  }
  /** Copies what others did, so the project opens as it is now even without a connection. */
  const cacheSoon = debounce(() => { if (!left) void cache().catch(() => undefined) }, 1500)
  async function cache(): Promise<void> {
    const { pages, title, base: { width, height, print, play } } = store.getState()
    if (!find(id)?.online) return
    await saveContent(id, { pages, ...(print ? { print } : {}), ...(play ? { play } : {}) }, { title, width, height, pageCount: pages.length })
    await keep()
  }
  const sendFiles = debounce(() => void putFiles(id, mediaIn({ pages: store.getState().pages })).catch((e) => { if (room?.open) toast(errorMessage(e), 'error') }), 300)

  /* The connection */

  const asPeer = (p: Peer): Peer => ({ ...p, seen: Date.now() })
  room = openRoom(id, {
    binary(kind, data) {
      if (kind === 'ask') {
        // The server says what it has. Everything else that is here, such as edits made offline, goes there.
        room!.change(Y.encodeStateAsUpdate(doc, data))
        flying = [unkept.length]
        asked = true
        room!.ask(Y.encodeStateVector(doc))
      } else { Y.applyUpdate(doc, data, 'server'); if (ready) pullSoon() }
    },
    message(m) {
      if (m.type === 'synced') {
        if (!ready) agree()
        store.setState({ link: 'live' })
        showStatus()
        void refreshFiles()
        sendFiles()
      } else if (m.type === 'kept') { unkept.splice(0, flying.shift() ?? 0); answered(); showStatus(); if (!unkept.length) keepSoon() }
      else if (m.type === 'refused') void startOver(m.why === 'full')
      else if (m.type === 'level') { setLevel(id, m.level) }
      else if (m.type === 'removed') { left = true; toast('You no longer have access to this project'); void dropCopy(id) }
      else if (m.type === 'assets') void refreshFiles()
    },
    people: (peers) => store.setState({ peers: peers.map(asPeer) }),
    state(open) {
      if (!open) { asked = false; flying = [] }
      store.setState({ link: open ? store.getState().link : ready ? 'offline' : 'joining' })
      showStatus()
    },
  })
  const keepSoon = debounce(() => void keep().catch(() => undefined), 400)

  async function refreshFiles(): Promise<void> {
    const fresh = await getFiles(id).catch(() => [])
    // Pages that were drawn before their pictures arrived are drawn again.
    if (fresh.length && !left) ed.redraw()
  }
  /** The server did not accept an edit, so what it has is taken instead. */
  async function startOver(full: boolean): Promise<void> {
    toast(full ? 'This project has reached the largest size for editing together. Your last change was not kept.' : 'You can no longer edit this project. Your last change was not kept.', 'error')
    unkept = []; flying = []; asked = false; ready = false; early = null; opened = look()
    clearDraft(draftKey(id))
    await clearUnsent(id)
    undo.destroy(); doc.destroy()
    hold(new Y.Doc())
    room?.again()
  }

  /* Presence */

  let last = '', pointer = { x: 0, y: 0, pointer: false }, waiting: ReturnType<typeof setTimeout> | undefined
  const tell = () => {
    waiting ??= setTimeout(() => {
      waiting = undefined
      const s = store.getState(), ids = s.selection?.ids ?? []
      const at = { pageId: s.pageId, ...pointer, selected: ids, editing: s.editingText ? ids[0] ?? null : null }, key = JSON.stringify(at)
      if (key !== last && room?.open) { last = key; room.at(at) }
    }, 50)
  }
  const offs: (() => void)[] = []
  function begin(): void {
    if (offs.length) return
    offs.push(
      ed.canvas.on('mouse:move', ({ scenePoint }) => { pointer = { x: scenePoint.x, y: scenePoint.y, pointer: true }; tell() }),
      ed.canvas.on('mouse:out', ({ target }) => { if (!target) { pointer = { ...pointer, pointer: false }; tell() } }),
      ed.canvas.on('mouse:up', () => { if (stale) setTimeout(() => pull(), 0) }),
      ed.canvas.on('text:editing:exited', () => { if (stale) setTimeout(() => pull(), 0) }),
      store.subscribe((s, was) => { if (s.selection !== was.selection || s.pageId !== was.pageId || s.editingText !== was.editingText) tell() }),
    )
    tell()
  }

  ed.onLocalChange = (pages, _page, as) => { write(pages, as); if (ready) sendFiles() }
  ed.live = {
    undo: () => { undo.undo() },
    redo: () => { undo.redo() },
    status,
    keep,
    /** The tab is closing. Only text can be written in time, so what is not confirmed goes there. */
    leave: () => {
      if (unkept.length) writeDraft(draftKey(id), pack(Y.mergeUpdates(unkept)))
      setAside()
    },
  }

  hold(doc)
  store.setState({ link: 'joining' })
  void (async () => {
    const was = await readUnsent(id), draft = readDraft<string>(draftKey(id))
    if (left) return
    if (was?.state) {
      Y.applyUpdate(doc, was.state, 'stored')
      if (draft) Y.applyUpdate(doc, unpack(draft), 'stored')
      // Something was still on its way when this was last open. It goes along with the first sync.
      if (was.dirty || draft) unkept.push(new Uint8Array())
      if (doc.getMap('pages').size) { agree(); showStatus() }
    }
    room?.start()
  })()

  return () => {
    ed.live?.leave()
    left = true
    pullSoon.cancel(); cacheSoon.cancel(); sendFiles.flush()
    if (ready && find(id)?.online) void keep().catch(() => undefined)
    keepSoon.cancel()
    clearTimeout(waiting); clearTimeout(doubt)
    offs.forEach((f) => f())
    ed.onLocalChange = undefined
    ed.live = undefined
    room?.close()
    undo.destroy()
    store.setState({ peers: [], link: null })
  }
}
