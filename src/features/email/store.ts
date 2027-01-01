import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { Editor } from '@tiptap/core'
import { clearDraft, readDraft, writeDraft } from '@/services/draft'
import { saveFailed, saveWorked, stopTrying } from '@/services/saving'
import { loadContent, logActivity, patchDesign, saveContent, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { SaveStatus } from '@/stores/editor'
import type { Asset, EmailBlock, EmailDoc, EmailStyle } from '@/types'
import { debounce } from '@/utils'
import { block, box, change, cleanBlock, cleanEmail, emptyEmail, find, fresh, insert, isSection, mayGo, move, nameOf, spotOf, type Spot } from './model'
import { picOf } from './pictures'

export type Panel = 'blocks' | 'order' | 'images' | 'designs' | 'brand' | 'fields' | 'check'
interface State {
  id: string
  title: string
  status: SaveStatus
  doc: EmailDoc
  selected: string | null
  /** The text being typed in. */
  typing: string | null
  panel: Panel | null
  /** On small screens the settings of a block open over the email. */
  settings: boolean
  device: 'computer' | 'phone'
  past: EmailDoc[]
  future: EmailDoc[]
}
const START: State = { id: '', title: '', status: 'saved', doc: emptyEmail(), selected: null, typing: null, panel: null, settings: false, device: 'computer', past: [], future: [] }
export const useMail = create<State>(() => START)
const { getState: get, setState: set } = useMail
export const usePick = <T extends object>(fn: (s: State) => T): T => useMail(useShallow(fn))
export const useSelected = (): EmailBlock | undefined => useMail((s) => find(s.doc.blocks, s.selected))

/** The text editor of the block being typed in, for the tools above the email. */
export const useTyping = create<{ editor: Editor | null }>(() => ({ editor: null }))

/* Changes. Undo covers everything, also typing, because text is part of the same email. */

const DEPTH = 120
let last = { key: '', at: 0 }
/** One step for undo. Steps with the same key that follow each other quickly count as one, such as letters of a word. */
export function commit(doc: EmailDoc, key = ''): void {
  const s = get(), now = Date.now(), joins = key !== '' && key === last.key && now - last.at < 1200 && s.past.length > 0
  if (doc === s.doc) return
  last = { key, at: now }
  set({ doc, past: joins ? s.past : [...s.past, s.doc].slice(-DEPTH), future: [] })
  mark()
}
function jump(from: 'past' | 'future'): void {
  const s = get(), doc = s[from].at(-1)
  if (!doc) return
  last = { key: '', at: 0 }
  const typing = s.typing && find(doc.blocks, s.typing) ? s.typing : null
  set({ doc, typing, selected: s.selected && find(doc.blocks, s.selected) ? s.selected : null, past: from === 'past' ? s.past.slice(0, -1) : [...s.past, s.doc], future: from === 'past' ? [...s.future, s.doc] : s.future.slice(0, -1) })
  mark()
}
export const undo = (): void => jump('past')
export const redo = (): void => jump('future')

export const setDoc = (patch: Partial<EmailDoc>, key?: string): void => commit({ ...get().doc, ...patch }, key)
export const setStyle = (patch: Partial<EmailStyle>, key = `style:${Object.keys(patch).join()}`): void => setDoc({ style: { ...get().doc.style, ...patch } }, key)
const setBlocks = (blocks: EmailBlock[], key?: string): void => { if (blocks !== get().doc.blocks) setDoc({ blocks }, key) }
export const edit = (id: string, fn: (b: EmailBlock) => EmailBlock, key?: string): void => setBlocks(change(get().doc.blocks, id, fn), key)
/** Changes some settings of a block. */
export const patch = (id: string, p: object, key = `${id}:${Object.keys(p).join()}`): void => edit(id, (b) => ({ ...b, ...p }) as EmailBlock, key)

export const select = (id: string | null, typing = false): void => { const s = get(); if (s.selected !== id || s.typing !== (typing ? id : null)) set({ selected: id, typing: typing ? id : null, ...(id ? {} : { settings: false }) }) }

/** Where something new goes: after what is selected, inside the same column, or at the end. */
export function nextSpot(b?: EmailBlock): Spot {
  const { doc, selected } = get(), at = selected ? spotOf(doc.blocks, selected) : null
  if (!at) return { parent: null, col: 0, index: doc.blocks.length }
  const target = find(doc.blocks, selected)
  // An empty column is what someone wants to fill.
  if (target && isSection(target) && b && !isSection(b)) { const empty = target.cols.findIndex((c) => !c.length); if (empty >= 0) return { parent: target.id, col: empty, index: 0 } }
  if (at.parent && b && !mayGo(b, at)) { const p = spotOf(doc.blocks, at.parent)!; return { ...p, index: p.index + 1 } }
  return { ...at, index: at.index + 1 }
}
export function add(b: EmailBlock, at: Spot = nextSpot(b)): void {
  const to = mayGo(b, at) ? at : (() => { const p = spotOf(get().doc.blocks, at.parent!)!; return { ...p, index: p.index + 1 } })()
  // Inside a column the sides belong to the section.
  const fitted = to.parent && b.box.left === 32 && b.box.right === 32 ? ({ ...b, box: { ...b.box, left: 0, right: 0 } } as EmailBlock) : b
  setBlocks(insert(get().doc.blocks, [fitted], to))
  select(b.id)
  requestAnimationFrame(() => document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
}
export const moveTo = (id: string, to: Spot): void => { setBlocks(move(get().doc.blocks, id, to)); select(id) }
export function step(id: string, by: 1 | -1): void {
  const at = spotOf(get().doc.blocks, id)
  if (at && at.index + by >= 0) moveTo(id, { ...at, index: by > 0 ? at.index + 2 : at.index - 1 })
}
export function remove(id: string): void {
  const s = get(), at = spotOf(s.doc.blocks, id)
  if (!at) return
  setBlocks(change(s.doc.blocks, id, () => null))
  set({ selected: at.parent, typing: null })
}
export function duplicate(id: string): void {
  const at = spotOf(get().doc.blocks, id), b = find(get().doc.blocks, id)
  if (!at || !b) return
  const copy = fresh(b)
  setBlocks(insert(get().doc.blocks, [copy], { ...at, index: at.index + 1 }))
  select(copy.id)
}
/* Copying also works between two emails, and two tabs. */
const CLIP = 'canvio-mail-block'
export function copyBlock(id: string): void { const b = find(get().doc.blocks, id); if (b) try { localStorage.setItem(CLIP, JSON.stringify(b)); toast(`${nameOf(b)} copied`) } catch { toast('This block is too large to copy', 'error') } }
export function pasteBlock(): void { try { const b = cleanBlock(JSON.parse(localStorage.getItem(CLIP) ?? 'null')); if (b) add(fresh(b)) } catch { /* Nothing was copied. */ } }

const pictures = (list: Asset[]) => list.filter((a) => a.type === 'image' || a.type === 'svg' || a.type === 'gif')
/** Puts pictures where they belong: in the selected block when it shows one, otherwise as new blocks.
 *  The old description goes with the old picture, so a new one is never described as something else. */
export function putPictures(list: Asset[], at?: Spot, into?: string): void {
  const good = pictures(list), target = find(get().doc.blocks, into ?? (at ? null : get().selected))
  if (good.length < list.length) toast('Only pictures can go in an email. For a video, add a Video block with a link.', 'error')
  if (!good.length) return
  if (target?.type === 'gallery') { patch(target.id, { pics: [...target.pics, ...good.map(picOf)].slice(0, 24) }, ''); return }
  if (target && 'pic' in target) { patch(target.id, { pic: picOf(good[0]) }, ''); good.shift(); if (!good.length) return }
  if (good.length > 1) { add(block('gallery', { pics: good.map(picOf).slice(0, 24), columns: good.length === 2 || good.length === 4 ? 2 : 3, gap: 10 }), at); return }
  const a = good[0], small = a.role === 'icon' || /\blogo\b/i.test(a.name) || (a.width ?? 600) < 200
  add(block('image', { pic: picOf(a), width: small ? 30 : 100, align: 'center', href: '', box: box(12) }), at)
}

/* Opening and saving, the same way documents do it. */

let turn = 0, edits = 0
let writing: Promise<void> = Promise.resolve()

export async function openEmail(id: string): Promise<boolean> {
  const mine = ++turn
  await writing
  const content = await loadContent(id)
  if (mine !== turn) return true
  const meta = useLibrary.getState().designs.find((d) => d.id === id)
  if (!meta || !content) return false
  const draft = readDraft<{ email: EmailDoc; title: string }>(id)
  last = { key: '', at: 0 }
  const wide = innerWidth >= 1024
  set({ ...START, id, title: draft?.title ?? meta.title, doc: cleanEmail(draft?.email ?? content.email ?? emptyEmail()), panel: wide ? get().panel ?? 'blocks' : null })
  if (draft) mark()
  else if (!meta.thumbnail) setTimeout(() => void document.fonts.ready.then(async () => { if (get().id !== id || get().status !== 'saved') return; const thumbnail = await cover(get().doc); if (thumbnail) await patchDesign(id, { thumbnail }) }), 700)
  return true
}
function mark(): void { edits++; set({ status: 'dirty' }); saveSoon() }
const cover = async (doc: EmailDoc): Promise<Blob | undefined> => (await import('./cover')).emailCover(doc).catch(() => undefined)

function save(): Promise<void> {
  const { id, title, doc } = get()
  if (!id) return writing
  set({ status: 'saving' })
  const at = edits
  return (writing = writing.then(() => write(id, doc, title, at)))
}
const isOnline = (id: string) => !!useLibrary.getState().designs.find((d) => d.id === id)?.online
async function write(id: string, doc: EmailDoc, title: string, at: number): Promise<void> {
  try {
    const thumbnail = await cover(doc), facts = { title, width: doc.style.width, height: Math.round(doc.style.width * 1.25), pageCount: 1, ...(thumbnail ? { thumbnail } : {}) }
    await saveContent(id, { pages: [], email: doc }, facts)
    const sent = isOnline(id) ? await (await import('@/features/online/whole')).pushWhole(id, { email: doc }, facts) : 'saved'
    if (at === edits) clearDraft(id)
    saveWorked(id)
    if (get().id === id && get().status === 'saving' && at === edits) set({ status: sent })
    void logActivity({ id, title }, 'Edited')
  } catch (e) {
    if (at === edits) writeDraft(id, { email: doc, title })
    if (get().id !== id) return
    set({ status: 'error' })
    saveFailed(id, e, () => { if (get().id === id) void save() })
  }
}
const saveSoon = debounce(() => void save(), 800)
export async function saveNow(): Promise<void> { saveSoon.cancel(); if (get().status !== 'saved') await save(); await writing }
/** The tab is closing. A database write may not finish, so the email is also written down at once. */
export function leaveEmail(): void {
  const { id, status, title, doc } = get()
  if (id && status !== 'saved') writeDraft(id, { email: doc, title })
  saveSoon.flush()
}
export function closeEmail(): void { stopTrying(get().id); turn++; saveSoon.flush(); set({ id: '', typing: null, selected: null, past: [], future: [] }) }
export function rename(title: string): void { set({ title }); mark() }
