import * as Y from 'yjs'
import { create } from 'zustand'
import { cleanSheets, isSheetDoc, readMeta, readSheets, seedSheets } from '@shared/sheets.mjs'
import { setLevel } from '@/features/online/live'
import { clearUnsent, dropCopy, find, getFiles, putFiles, readUnsent, writeUnsent } from '@/features/online/projects'
import { openRoom, type Room } from '@/features/online/room'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { emptyWorkbook, loadContent, logActivity, mediaIn, saveContent, useLibrary } from '@/stores/library'
import type { Peer, SaveStatus } from '@/stores/editor'
import { toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { WorkbookDoc } from '@/types'
import { canvasToBlob, debounce } from '@/utils'
import { desk, rename as renameBook } from './commands'
import { Model } from './model'
import { paintBox } from './paint'
import { Session } from './session'
import { ensureSheetFonts } from './fonts'

/* The spreadsheet that is open. On one computer it is saved as plain data. Online, everyone holds the same
   shared document, and every change goes straight to the others. */

interface BookState { id: string; session: Session | null; peers: Peer[]; link: 'joining' | 'live' | 'offline' | null }
export const useBook = create<BookState>(() => ({ id: '', session: null, peers: [], link: null }))
const { getState: get, setState: set } = useBook

const pack = (u: Uint8Array): string => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s) }
const unpack = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const draftKey = (id: string) => `live-${id}`

/** Counts openings, so one that was overtaken by the next does nothing. */
let turn = 0
let close: (() => void) | null = null
let writing: Promise<unknown> = Promise.resolve()
export let saveNow: () => Promise<void> = async () => undefined
export let leaveWorkbook: () => void = () => undefined

export const workbookOf = (m: Model): WorkbookDoc => ({ sheets: readSheets(m.doc) })

/** The top left of the first sheet, for the project card. */
export function cover(m: Model): Promise<Blob> | undefined {
  const v = m.shown[0]
  if (!v) return undefined
  const wide = 720, high = 450
  const c = document.createElement('canvas'); c.width = wide; c.height = high
  const g = c.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, wide, high)
  const right = Math.min(v.colCount - 1, v.cols.at(wide - 1)), low = Math.min(v.rowCount - 1, v.rows.at(high - 1))
  g.drawImage(paintBox(v, { r1: 0, c1: 0, r2: low, c2: right }, 1), 0, 0)
  return drawCharts(g, v).then(() => canvasToBlob(c, 'image/webp', 0.88))
}
async function drawCharts(g: CanvasRenderingContext2D, v: NonNullable<Model['shown'][0]>): Promise<void> {
  if (!v.charts.size) return
  const [{ drawPlot, readChart }, { chartImage }] = await Promise.all([import('./plot'), import('./picture')])
  for (const c of v.charts.values()) {
    if (c.x > g.canvas.width || c.y > g.canvas.height) continue
    const img = await chartImage(drawPlot(readChart(v, c), c.w, c.h, { back: '#ffffff' }).svg).catch(() => null)
    if (!img) continue
    g.drawImage(img, c.x, c.y); g.strokeStyle = '#e2dcea'; g.strokeRect(c.x + 0.5, c.y + 0.5, c.w, c.h)
  }
}

/** A bigger spreadsheet takes longer to write, so it waits a little longer for the next change. */
const pause = (m: Model) => { let n = 0; for (const s of m.book.sheets.values()) for (const c of s.columns.values()) n += c.size; return n > 50_000 ? 4000 : n > 10_000 ? 1800 : 700 }

export async function openWorkbook(id: string): Promise<boolean> {
  closeWorkbook()
  const mine = ++turn
  // Coming straight back must not read the copy from before its last save.
  await writing
  const meta = useLibrary.getState().designs.find((d) => d.id === id)
  if (!meta) return false
  if (meta.online) { joinWorkbook(id, mine); return true }
  const content = await loadContent(id)
  if (mine !== turn) return true
  if (!content) return false
  const draft = readDraft<{ sheet: WorkbookDoc; title: string }>(id), book = draft?.sheet ?? content.sheet ?? emptyWorkbook()
  await ensureSheetFonts(book).catch(() => undefined)
  if (mine !== turn) return true
  const sheets = cleanSheets(book.sheets), title = draft?.title ?? meta.title
  desk.me = useWorkspace.getState().me?.id; desk.owner = true; desk.readOnly = false
  const doc = seedSheets({ sheets, title, width: meta.width, height: meta.height }), model = new Model(doc), session = new Session(model, false, title)
  let edits = 0, timer: ReturnType<typeof setTimeout> | undefined
  const status = (s: SaveStatus) => session.set({ status: s })
  const save = (): Promise<void> => {
    clearTimeout(timer); timer = undefined
    status('saving')
    // Read now, because the page may be gone by the time an earlier save is done.
    const at = edits, sheet = workbookOf(model), now = session.get().title, picture = cover(model)?.catch(() => undefined)
    return (writing = writing.then(async () => {
      try {
        const thumbnail = await picture
        await saveContent(id, { pages: [], sheet }, { title: now, pageCount: sheet.sheets.length, ...(thumbnail ? { thumbnail } : {}) })
        if (at === edits) { clearDraft(id); if (session.get().status === 'saving') status('saved') }
        saveWorked(id)
        void logActivity({ id, title: now }, 'Edited')
      } catch (e) {
        if (at === edits) keepDraft()
        status('error')
        saveFailed(id, e, () => { if (get().id === id) void save() })
      }
    }) as Promise<void>)
  }
  const keepDraft = () => { try { writeDraft(id, { sheet: workbookOf(model), title: session.get().title }) } catch { /* Too big for the quick store. The normal save has it. */ } }
  const mark = () => { edits++; status('dirty'); clearTimeout(timer); timer = setTimeout(() => void save(), pause(model)) }
  doc.on('update', mark)
  saveNow = async () => { if (session.get().status !== 'saved') await save(); else await writing }
  leaveWorkbook = () => { if (session.get().status !== 'saved') { keepDraft(); void save() } }
  close = () => { stopTrying(id); if (timer || session.get().status === 'dirty') void save(); clearTimeout(timer); session.destroy(); model.destroy() }
  set({ id, session, peers: [], link: null })
  if (draft) mark()
  else if (!meta.thumbnail) void cover(model)?.then((thumbnail) => { if (get().id === id && !useLibrary.getState().designs.find((d) => d.id === id)?.thumbnail) return import('@/stores/library').then((m) => m.patchDesign(id, { thumbnail })) }).catch(() => undefined)
  return true
}

/* Together with others */

function joinWorkbook(id: string, mine: number): void {
  let doc = new Y.Doc(), room: Room | null = null, session: Session | null = null, model: Model | null = null
  let left = false, asked = false, ready = false
  /** Changes the server has not confirmed yet, and how many of them each message on its way carries. */
  let unkept: Uint8Array[] = [], flying: number[] = []
  const status = (): SaveStatus => (unkept.length ? (room?.open ? 'saving' : 'offline') : 'saved'), showStatus = () => session?.set({ status: status() })
  let doubt: ReturnType<typeof setTimeout> | undefined
  const expectAnswer = () => { doubt ??= setTimeout(() => { doubt = undefined; if (unkept.length && room?.open && !left) room.again() }, 12_000) }
  const answered = () => { clearTimeout(doubt); doubt = undefined; if (unkept.length) expectAnswer() }
  const allow = () => { const o = find(id)?.online; desk.me = useWorkspace.getState().me?.id; desk.owner = o?.level === 'manage'; desk.readOnly = false }
  function hold(next: Y.Doc): void {
    doc = next
    doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin !== 'server' && origin !== 'stored') { unkept.push(u); if (room?.open && asked) { room.change(u); flying.push(1); expectAnswer() } showStatus() }
      if (ready) cacheSoon()
    })
  }
  /** Shows the document. Whoever starts over keeps the place they were at. */
  function show(): void {
    if (ready || left || !isSheetDoc(doc)) return
    ready = true; allow()
    const was = session?.get()
    session?.destroy(); model?.destroy()
    model = new Model(doc); session = new Session(model, false, readMeta(doc).title)
    if (was && model.views.has(was.sheet)) { session.open(was.sheet); session.select(was.ranges[0], was.active); session.set({ zoom: was.zoom, panel: was.panel }) }
    session.store.subscribe(tell)
    set({ id, session })
    void ensureSheetFonts(workbookOf(model)).then(() => { if (!left) model?.views.forEach((v) => v.remeasure()) }).catch(() => undefined)
    showStatus(); tell()
  }

  async function keep(): Promise<void> {
    const user = useWorkspace.getState().me?.id
    if (!ready || !user) return
    await writeUnsent(id, { user, state: Y.encodeStateAsUpdate(doc), dirty: unkept.length > 0 })
    if (!unkept.length) clearDraft(draftKey(id))
  }
  /** Copies what others did, so the project opens as it is now even without a connection. */
  async function cache(): Promise<void> {
    if (!model || !find(id)?.online) return
    const sheet = workbookOf(model), thumbnail = await cover(model)?.catch(() => undefined)
    await saveContent(id, { pages: [], sheet }, { title: readMeta(doc).title, pageCount: sheet.sheets.length, ...(thumbnail ? { thumbnail } : {}) })
    await keep()
  }
  const cacheSoon = debounce(() => { if (!left) void cache().catch(() => undefined) }, 1800), keepSoon = debounce(() => void keep().catch(() => undefined), 400)
  const sendFiles = debounce(() => { if (model) void putFiles(id, mediaIn({ pages: [], sheet: workbookOf(model) })).catch(() => undefined) }, 1200)

  hold(doc)
  room = openRoom(id, {
    binary(kind, data) {
      if (kind === 'ask') {
        room!.change(Y.encodeStateAsUpdate(doc, data)); flying = [unkept.length]; asked = true
        room!.ask(Y.encodeStateVector(doc))
      } else Y.applyUpdate(doc, data, 'server')
    },
    message(m) {
      if (m.type === 'synced') { show(); set({ link: 'live' }); showStatus(); void getFiles(id).catch(() => undefined); sendFiles() }
      else if (m.type === 'kept') { unkept.splice(0, flying.shift() ?? 0); answered(); showStatus(); if (!unkept.length) { keepSoon(); saveWorked(id) } }
      else if (m.type === 'refused') void startOver(m.why)
      else if (m.type === 'level') { setLevel(id, m.level); allow() }
      else if (m.type === 'removed') { left = true; toast('You no longer have access to this project'); void dropCopy(id) }
      else if (m.type === 'assets') void getFiles(id).then(() => model?.views.forEach((v) => v.remeasure())).catch(() => undefined)
    },
    people: (peers) => set({ peers: peers.map((p) => ({ ...p, seen: Date.now() })) }),
    state(open) { if (!open) { asked = false; flying = [] } set({ link: open ? get().link : ready ? 'offline' : 'joining' }); showStatus() },
  })
  /** The server did not accept an edit, so what it has is taken instead. */
  async function startOver(why?: string): Promise<void> {
    toast(why === 'full' ? 'This spreadsheet has reached the largest size for editing together. Your last change was not kept.' : why === 'locked' ? 'Those cells are protected. Your last change was not kept.' : 'You can no longer edit this project. Your last change was not kept.', 'error')
    unkept = []; flying = []; asked = false; ready = false
    clearDraft(draftKey(id)); await clearUnsent(id)
    if (left) return
    hold(new Y.Doc()); room?.again()
  }

  let last = '', waiting: ReturnType<typeof setTimeout> | undefined
  function tell(): void {
    waiting ??= setTimeout(() => {
      waiting = undefined
      if (!session || !model || left) return
      const { sheet, active: a, editing } = session.get(), v = model.views.get(sheet)
      if (!v) return
      const cell = `cell_${v.key(Math.min(a.r, v.rowCount - 1), Math.min(a.c, v.colCount - 1))}`, at = { pageId: sheet, x: 0, y: 0, pointer: false, selected: [cell], editing: editing ? cell : null }, key = JSON.stringify(at)
      if (key !== last && room?.open) { last = key; room.at(at) }
    }, 60)
  }
  saveNow = async () => { if (ready) { await cache().catch(() => undefined) } }
  leaveWorkbook = () => { if (unkept.length) try { writeDraft(draftKey(id), pack(Y.mergeUpdates(unkept))) } catch { /* Too big. The browser's own store has it from the last change. */ } }
  close = () => {
    leaveWorkbook(); left = true
    cacheSoon.cancel(); sendFiles.cancel(); keepSoon.cancel(); clearTimeout(waiting); clearTimeout(doubt)
    if (ready && find(id)?.online) writing = keep().catch(() => undefined)
    room?.close(); session?.destroy(); model?.destroy()
  }
  set({ id, session: null, peers: [], link: 'joining' })
  void (async () => {
    const was = await readUnsent(id), draft = readDraft<string>(draftKey(id))
    if (left || mine !== turn) return
    if (was?.state) {
      Y.applyUpdate(doc, was.state, 'stored')
      if (draft) Y.applyUpdate(doc, unpack(draft), 'stored')
      if (was.dirty || draft) unkept.push(new Uint8Array())
      show()
    }
    room?.start()
  })()
}

export function closeWorkbook(): void {
  turn++
  const c = close
  close = null; saveNow = async () => undefined; leaveWorkbook = () => undefined
  c?.()
  set({ id: '', session: null, peers: [], link: null })
}
export function rename(title: string): void { const s = get().session; if (!s) return; s.set({ title }); s.run(() => renameBook(s.model, title)) }
