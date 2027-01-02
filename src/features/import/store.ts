import { create } from 'zustand'
import { report } from '@/services/problems'
import { addHistory } from '@/stores/uploads'
import { errorMessage, uid } from '@/utils'
import { CHOICES, pagesOf, type Choice } from './formats'
import { lookAt, type Look } from './look'
import { take } from './take'

/* The files on the import page. They stay here while somebody looks at another page, and work goes on. */

export interface Item {
  id: string
  file: File
  /** The folder it came in with. */
  path?: string
  state: 'checking' | 'ready' | 'refused' | 'waiting' | 'working' | 'done' | 'failed'
  look?: Look
  as?: Choice
  /** As typed, such as "1-3, 5". Empty is every page. */
  pages: string
  fonts: Record<string, string>
  share: number
  step: string
  note?: string
  notes: string[]
  designId?: string
  assetId?: string
  /** How many pictures it became. */
  made?: number
}
export const useImports = create<{ items: Item[] }>(() => ({ items: [] }))
const { getState: get, setState: set } = useImports
export const patchItem = (id: string, p: Partial<Item>): void => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }))
const stops = new Map<string, AbortController>()

/** More files at a time than this is mostly somebody's whole disk by mistake. */
export const MOST = 200
/** A long PDF is hundreds of large pictures. */
export const MOST_PAGES = 100

/** One line for everything heavy, so a folder full of files does not open all at once. */
let line: Promise<unknown> = Promise.resolve()
const inLine = <T,>(fn: () => Promise<T>): Promise<T> => { const next = line.then(fn); line = next.catch(() => undefined); return next }

async function check(id: string, file: File): Promise<void> {
  const look = await lookAt(file).catch((e): Look => ({ size: file.size, warnings: [], fonts: {}, choices: [], stop: errorMessage(e) }))
  if (!get().items.some((i) => i.id === id)) return
  patchItem(id, { look, state: look.stop ? 'refused' : 'ready', as: look.choices[0], fonts: look.fonts })
  if (look.stop) await addHistory({ name: file.name, size: file.size, status: 'failed', note: look.stop, import: { format: look.format?.id ?? '' } })
}

/** Puts files on the page and looks at each. Returns how many were left out because there were too many. */
export function addFiles(list: { file: File; path?: string }[]): number {
  // Files the system keeps for itself, which come along with a folder.
  const real = list.filter((f) => !/^(\.|thumbs\.db$|desktop\.ini$)/i.test(f.file.name)), some = real.slice(0, MOST)
  const items = some.map(({ file, path }): Item => ({ id: uid(), file, path, state: 'checking', pages: '', fonts: {}, share: 0, step: '', notes: [] }))
  set((s) => ({ items: [...items, ...s.items] }))
  // Two at a time: a film that loads slowly does not hold up the rest.
  let next = 0
  const run = async () => { for (let i = next++; i < items.length; i = next++) await check(items[i].id, items[i].file) }
  void run()
  void run()
  return real.length - some.length
}

/** What is wrong with the page numbers, if anything. */
export function pagesTrouble(i: Item): string | undefined {
  const total = i.look?.pages
  if (!total || !usesPages(i)) return undefined
  const p = pagesOf(i.pages, total)
  if (!p) return `Write pages from 1 to ${total}, such as 1-3, 5`
  return p.length > MOST_PAGES ? `That is ${p.length} pages. Import at most ${MOST_PAGES} at a time` : undefined
}
export const usesPages = (i: Item): boolean => (i.look?.format?.id === 'pdf' || i.look?.format?.id === 'pptx') && !!i.as && ['project', 'flat', 'pages'].includes(i.as)

export function importItem(id: string): Promise<void> {
  const i = get().items.find((x) => x.id === id)
  if (!i?.look || !i.as || !['ready', 'failed'].includes(i.state) || pagesTrouble(i)) return Promise.resolve()
  const stop = new AbortController(), as = i.as, look = i.look
  stops.set(id, stop)
  patchItem(id, { state: 'waiting', share: 0, step: 'Waiting', note: undefined })
  return inLine(async () => {
    const entry = { name: i.file.name, size: i.file.size }, made = { format: look.format!.id, as }
    try {
      stop.signal.throwIfAborted()
      patchItem(id, { state: 'working', step: 'Opening' })
      const r = await take(i.file, look, as, { pages: usesPages(i) && i.pages.trim() ? pagesOf(i.pages, look.pages!)! : undefined, fonts: i.fonts, signal: stop.signal, onStep: (share, step) => patchItem(id, { share, step }) })
      const notes = [...look.warnings, ...r.notes]
      patchItem(id, { state: 'done', share: 1, notes, designId: r.design?.id, assetId: r.assets[0]?.id, made: r.assets.length })
      await addHistory({ ...entry, status: 'done', type: r.assets[0]?.type, assetId: r.assets[0]?.id, import: { ...made, designId: r.design?.id, notes } })
    } catch (e) {
      if (stop.signal.aborted) { patchItem(id, { state: 'ready', note: 'Stopped' }); await addHistory({ ...entry, status: 'cancelled', note: 'Stopped', import: made }); return }
      report('upload', e)
      const note = errorMessage(e)
      patchItem(id, { state: 'failed', note })
      await addHistory({ ...entry, status: 'failed', note, import: made })
    } finally { stops.delete(id) }
  })
}
export const importAll = (): void => { for (const i of [...get().items].reverse()) if (i.state === 'ready') void importItem(i.id) }
export const stopItem = (id: string): void => stops.get(id)?.abort(new DOMException('Stopped', 'AbortError'))
export const removeItem = (id: string): void => { stopItem(id); set((s) => ({ items: s.items.filter((i) => i.id !== id) })) }
export const clearDone = (): void => set((s) => ({ items: s.items.filter((i) => !['done', 'refused'].includes(i.state)) }))
export const choiceName = (as: string | undefined): string => CHOICES[as as Choice]?.name ?? ''

/** Every file that was dropped, also those inside folders. */
export async function droppedFiles(t: DataTransfer): Promise<{ file: File; path?: string }[]> {
  const roots = [...t.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!roots.some((e) => e.isDirectory)) return [...t.files].map((file) => ({ file }))
  const out: { file: File; path?: string }[] = []
  const walk = async (e: FileSystemEntry, path: string): Promise<void> => {
    if (out.length > MOST * 5) return
    if (e.isFile) { const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)).catch(() => undefined); if (file) out.push({ file, path: path || undefined }); return }
    const reader = (e as FileSystemDirectoryEntry).createReader()
    // A folder hands over its files in portions, and an empty one is the end.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no)).catch(() => [])
      if (!some.length) break
      for (const x of some) await walk(x, path ? `${path}/${e.name}` : e.name)
    }
  }
  for (const r of roots) await walk(r, '')
  return out
}
