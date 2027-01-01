import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { create } from 'zustand'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { emptyDocument, loadContent, logActivity, patchDesign, saveContent, useLibrary } from '@/stores/library'
import { uploadFiles } from '@/stores/uploads'
import { droppedAssets, hasAssets } from '@/features/assets/workspace'
import { toast } from '@/stores/ui'
import type { SaveStatus } from '@/stores/editor'
import type { Asset, DocumentDoc, DocumentSettings } from '@/types'
import { canvasToBlob, debounce, errorMessage } from '@/utils'
import { cardSize, paperFor, sheetOf, untouched } from './geometry'
import { editingExtensions, settingsOf } from './editing'
import { paintPage, readPages } from './ops'
import { contentJson, toDocument, type Json, type PictureLink } from './schema'

export type Panel = 'setup' | 'images' | 'designs' | 'brand'
interface DocState {
  id: string
  title: string
  status: SaveStatus
  settings: DocumentSettings
  pages: number
  zoom: number
  /** Follows the width of the window until someone picks a zoom. */
  fit: boolean
  panel: Panel | null
}
const START: DocState = { id: '', title: '', status: 'saved', settings: emptyDocument().settings, pages: 1, zoom: 1, fit: true, panel: null }
export const useDoc = create<DocState>(() => START)
const { getState: get, setState: set } = useDoc

let editor: Editor | null = null
/** The element the text lives in. The page places it between the sheets and the headers. */
let host: HTMLElement | null = null
export const getEditor = (): Editor | null => editor
export const getHost = (): HTMLElement | null => host
export const DRAG_TYPE = 'application/x-canvio-picture'

const read = (): DocumentDoc | null => (editor ? toDocument(editor.getJSON() as Json, get().settings) : null)
export const currentDocument = (): DocumentDoc => read() ?? emptyDocument()

/** Counts openings, so one that was overtaken by the next, or by leaving the page, does nothing. */
let turn = 0
/** Counts edits, so a save knows whether something newer was typed while it ran. */
let edits = 0
/** The save that is still running. Saves wait for each other, or an older one could land last. */
let writing: Promise<void> = Promise.resolve()

export async function openDocument(id: string): Promise<boolean> {
  const mine = ++turn
  // Coming straight back to a document must not read the copy from before its last save.
  await writing
  const content = await loadContent(id)
  if (mine !== turn) return true
  const meta = useLibrary.getState().designs.find((d) => d.id === id)
  if (!meta || !content) return false
  const draft = readDraft<{ document: DocumentDoc; title: string }>(id)
  let document_ = draft?.document ?? content.document ?? emptyDocument()
  // A blank document only knows the size that was picked on the start screen.
  if (untouched(document_)) document_ = { ...document_, settings: { ...document_.settings, ...paperFor(meta.width, meta.height) } }
  const settings: DocumentSettings = { ...emptyDocument().settings, ...document_.settings }
  closeEditor()
  host = document.createElement('div')
  const json = contentJson(document_)
  editor = new Editor({
    element: host,
    extensions: editingExtensions((pages) => { if (get().pages !== pages) set({ pages }) }),
    content: { ...json, attrs: { ...json.attrs, settings } },
    editorProps: {
      attributes: (state) => ({
        class: 'doc', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document text', spellcheck: 'true',
        'data-empty': String(state.doc.childCount === 1 && state.doc.firstChild!.type.name === 'paragraph' && !state.doc.firstChild!.content.size && !state.doc.firstChild!.attrs.variant),
      }),
      handlePaste: (_view, e) => {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        // Office apps add a picture of the text next to the text itself.
        if (!files.length || e.clipboardData?.getData('text/html')) return false
        void uploadFiles(files).then(insertPictures)
        return true
      },
      handleDrop: (view, e) => {
        const id = e.dataTransfer?.getData(DRAG_TYPE)
        const pos0 = () => view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
        if (hasAssets(e)) { e.preventDefault(); void insertAssets(droppedAssets(e, useLibrary.getState().assets), pos0()); return true }
        const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (!id && !files.length) return false
        e.preventDefault()
        const pos = pos0()
        if (id) { const a = useLibrary.getState().assets.find((x) => x.id === id); if (a) insertPictures([a], pos) } else void uploadFiles(files).then((a) => insertPictures(a, pos))
        return true
      },
      handleClick: (_view, _pos, e) => {
        const a = (e.target as HTMLElement).closest('a')
        if (a && (e.ctrlKey || e.metaKey)) { open(a.href, '_blank', 'noopener'); return true }
        return false
      },
    },
  })
  editor.on('update', () => {
    const settings = settingsOf(editor!.state)
    if (settings !== get().settings) set({ settings })
    mark()
  })
  void refreshCharts()
  set({ ...START, id, title: draft?.title ?? meta.title, settings, zoom: get().zoom, panel: get().panel })
  if (draft) mark()
  else {
    const size = cardSize(settings)
    if (size.width !== meta.width || size.height !== meta.height) void patchDesign(id, size)
    // New documents have no picture for their project card yet. Fonts and pictures need a moment first.
    if (!meta.thumbnail) setTimeout(() => void document.fonts.ready.then(async () => {
      if (get().id !== id || get().status !== 'saved') return
      const thumbnail = await cover()?.catch(() => undefined)
      if (thumbnail) await patchDesign(id, { thumbnail, pageCount: get().pages })
    }), 900)
  }
  return true
}

function mark(): void {
  edits++
  set({ status: 'dirty' })
  saveSoon()
}

function cover(): Promise<Blob> | undefined {
  const frame = host?.closest<HTMLElement>('.doc-frame')
  if (!frame?.isConnected) return undefined
  const sheet = sheetOf(get().settings)
  return canvasToBlob(paintPage(readPages(frame, sheet, get().pages, 0)[0], sheet, 420), 'image/webp', 0.88)
}

function save(): Promise<void> {
  const { id, title, settings, pages } = get()
  const doc = read()
  if (!id || !doc) return writing
  set({ status: 'saving' })
  // Text and picture are read now, because the page may be gone by the time an earlier save is done.
  const at = edits, picture = cover()?.catch(() => undefined)
  return (writing = writing.then(() => write(id, doc, { title, settings, pages }, picture, at)))
}

async function write(id: string, doc: DocumentDoc, { title, settings, pages }: Pick<DocState, 'title' | 'settings' | 'pages'>, picture: Promise<Blob | undefined> | undefined, at: number): Promise<void> {
  try {
    const thumbnail = await picture
    const facts = { title, ...cardSize(settings), pageCount: pages, ...(thumbnail ? { thumbnail } : {}) }
    await saveContent(id, { pages: [], document: doc }, facts)
    const sent = isOnline(id) ? await (await import('@/features/online/whole')).pushWhole(id, { document: doc }, facts) : 'saved'
    // A draft written while this ran holds newer text than what was just stored.
    if (at === edits) clearDraft(id)
    saveWorked(id)
    if (get().id === id && get().status === 'saving' && at === edits) set({ status: sent })
    void logActivity({ id, title }, 'Edited')
  } catch (e) {
    if (at === edits) writeDraft(id, { document: doc, title })
    if (get().id !== id) return
    set({ status: 'error' })
    saveFailed(id, e, () => { if (get().id === id) void save() })
  }
}
const isOnline = (id: string) => !!useLibrary.getState().designs.find((d) => d.id === id)?.online
const saveSoon = debounce(() => void save(), 700)
export const flushDocument = (): void => saveSoon.flush()
/** Saves right away and waits for it, before something reads the stored copy. */
export async function saveNow(): Promise<void> { saveSoon.cancel(); if (get().status !== 'saved') await save() }

/** The tab is closing: write the text down at once, because a database write may not finish. */
export function leaveDocument(): void {
  const { id, status, title } = get()
  if (id && status !== 'saved') writeDraft(id, { document: read(), title })
  saveSoon.flush()
}
function closeEditor(): void { editor?.destroy(); editor = null; host = null }
export function closeDocument(): void {
  stopTrying(get().id)
  turn++
  saveSoon.flush()
  closeEditor()
  set({ id: '' })
}

export function rename(title: string): void { set({ title }); mark() }
export const setSettings = (patch: Partial<DocumentSettings>): void => { editor?.commands.setSettings(patch) }

/** Draws charts from spreadsheets again when their numbers changed. `asked` also says so when nothing did. */
export async function refreshCharts(asked = false): Promise<void> {
  const e = editor, wanted = new Map<string, PictureLink>()
  e?.state.doc.descendants((n) => { const l = n.type.name === 'picture' ? (n.attrs.link as PictureLink | null) : null; if (l) wanted.set(JSON.stringify(l), l) })
  if (!e || !wanted.size) return
  const { Sources, markOf, plotPicture } = await import('@/features/sheets/links'), from = new Sources()
  let changed = 0, gone = 0
  try {
    for (const [key, l] of wanted) {
      const plot = await from.plot(l)
      if (!plot) { gone++; continue }
      const mark = markOf(plot)
      if (mark === l.mark) continue
      const a = await plotPicture(plot)
      if (editor !== e) return
      const tr = e.state.tr
      e.state.doc.descendants((n, pos) => { if (n.type.name === 'picture' && JSON.stringify(n.attrs.link) === key) { tr.setNodeMarkup(pos, undefined, { ...n.attrs, assetId: a.id, ratio: a.width! / a.height!, link: { ...l, mark } }); changed++ } })
      if (tr.docChanged) e.view.dispatch(tr)
    }
  } catch (err) { if (asked) toast(errorMessage(err), 'error'); return } finally { await from.close() }
  if (changed) toast(changed === 1 ? 'One chart now shows the latest numbers' : `${changed} charts now show the latest numbers`, 'success')
  else if (asked) toast(gone ? 'The chart was deleted from its spreadsheet, or you cannot open that spreadsheet. The picture stays as it is.' : 'This chart already shows the latest numbers')
}

const isPicture = (a: Asset) => a.type === 'image' || a.type === 'svg' || a.type === 'gif'
/** Adds pictures after the paragraph with the cursor. */
export function insertPictures(assets: Asset[], at?: number): void {
  const e = editor
  if (!e) return
  const good = assets.filter(isPicture)
  if (good.length < assets.length) toast('Only pictures can go in a document', 'error')
  if (!good.length) return
  const nodes = good.map((a) => ({ type: 'picture', attrs: { assetId: a.id, ratio: (a.width || 3) / (a.height || 2), width: a.width ? Math.min(100, Math.max(15, Math.round((a.width / sheetOf(get().settings).textWidth) * 100))) : 100, align: 'center', alt: a.name.replace(/\.[^.]+$/, '') } }))
  const $at = e.state.doc.resolve(Math.min(at ?? e.state.selection.to, e.state.doc.content.size))
  let depth = $at.depth
  while (depth > 0 && !$at.node(depth).isTextblock) depth--
  const block = depth > 0 ? $at.node(depth) : null
  // An empty line makes way for the picture, unless a list needs it.
  const swap = block && !block.content.size && $at.node(depth - 1).type.name !== 'listItem'
  const from = swap ? $at.before(depth) : block ? $at.after(depth) : $at.pos
  e.chain().insertContentAt(swap ? { from, to: $at.after(depth) } : from, nodes, { updateSelection: false }).command(({ tr }) => {
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(from + nodes.length, tr.doc.content.size)))).scrollIntoView()
    return true
  }).run()
}

/** Library files in a document: pictures as they are, each PDF page as a picture, and the text of Word files. */
export async function insertAssets(list: Asset[], at?: number): Promise<void> {
  const pictures = list.filter(isPicture)
  if (pictures.length) insertPictures(pictures, at)
  for (const a of list) {
    try {
      if (a.type === 'pdf') insertPictures(await (await import('./importDocument')).pdfPictures(a), at)
      else if (a.type === 'docx') {
        const json = await (await import('./importDocument')).wordContent(a)
        editor?.chain().focus().insertContentAt(at ?? editor.state.selection.to, json).run()
      } else if (!isPicture(a)) toast(`${a.name} cannot go in a document`, 'error')
    } catch (e) { toast(errorMessage(e), 'error') }
  }
}
