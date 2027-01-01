import { plain } from '@shared/words.mjs'
import { openDB, type IDBPDatabase } from 'idb'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/utils'
import { MOST, NOTHING, merge, readSaved, type Kept, type PastSearch, type Saved, type SavedList } from './saved'
import type { Found } from './types'

export type { PastSearch } from './saved'

/*
 * What is remembered about using the library. Searches and the look of the panel are small and stay in
 * local storage. Favourites, lists and recent pieces hold drawings, so they live in the browser's database.
 * `sync.ts` keeps a copy with the account of somebody who signed in.
 */
interface Memory extends Saved { open: string[]; width: number; /** The database holds everything. Until then local storage does. */ ready: boolean }

export const useMemory = create<Memory>()(persist((): Memory => ({ ...NOTHING, open: ['graphics', 'illustrations', 'photos', 'icons', 'shapes', 'stickers', 'frames'], width: 340, ready: false }), {
  name: 'canvio-discover', version: 2, migrate: (old) => ({ ...NOTHING, ...(old as Partial<Memory>), open: [...((old as Partial<Memory>).open ?? []), 'illustrations'], ready: false }) as Memory,
  partialize: (s) => ({ searches: s.searches, gone: s.gone, open: s.open, width: s.width, ...(s.ready ? {} : { favourites: s.favourites, lists: s.lists, recent: s.recent }) }) as Memory,
}))
export const savedNow = (): Saved => { const { searches, favourites, lists, recent, gone } = useMemory.getState(); return { searches, favourites, lists, recent, gone } }

let base: Promise<IDBPDatabase> | undefined
const store = () => (base ??= openDB('canvio-library', 1, { upgrade: (d) => { d.createObjectStore('saved') } }))
const put = async (): Promise<void> => { const { favourites, lists, recent } = useMemory.getState(); await (await store()).put('saved', JSON.parse(JSON.stringify({ favourites, lists, recent })), 'all') }
/** Another tab may have saved something since, so what is there is joined with what is here. */
export const loadSaved: Promise<void> = typeof indexedDB === 'undefined' ? Promise.resolve() : (async () => {
  const there = readSaved(await (await store()).get('saved', 'all')), here = savedNow()
  useMemory.setState(merge(here, { ...there, searches: [], gone: {} }))
  await put()
  useMemory.setState({ ready: true })
})().catch(() => undefined)

let later: ReturnType<typeof setTimeout> | undefined
useMemory.subscribe((s, was) => {
  if (!s.ready || (s.favourites === was.favourites && s.lists === was.lists && s.recent === was.recent)) return
  clearTimeout(later)
  later = setTimeout(() => void put().catch(() => useMemory.setState({ ready: false })), 150)
})

/* Searches */

/** The newest first. A search that was done before moves to the top. */
export function withSearch(list: PastSearch[], q: string, at = Date.now()): PastSearch[] {
  const clean = q.replace(/\s+/g, ' ').trim().slice(0, 80), key = plain(clean)
  if (!key) return list
  const old = list.find((s) => plain(s.q) === key)
  return [{ q: clean, at, times: (old?.times ?? 0) + 1 }, ...list.filter((s) => s !== old)].slice(0, MOST.searches)
}
export const noteSearch = (q: string): void => { useMemory.setState((s) => ({ searches: withSearch(s.searches, q) })) }
export const forgetSearch = (q: string): void => { useMemory.setState((s) => ({ searches: s.searches.filter((x) => x.q !== q), gone: { ...s.gone, [`search:${plain(q)}`]: Date.now() } })) }
export const forgetSearches = (): void => { useMemory.setState((s) => ({ searches: [], gone: { ...s.gone, searches: Date.now() } })) }

/* Pieces */

/** Only the facts and small drawings are kept, never a copy of somebody's photo. */
const keptOf = (f: Found): Kept => ({ ...f, svg: f.svg, savedAt: Date.now() })
export function toggleFavourite(f: Found): boolean {
  const on = !useMemory.getState().favourites.some((x) => x.id === f.id)
  useMemory.setState((s) => (on ? { favourites: [keptOf(f), ...s.favourites].slice(0, MOST.favourites) } : { favourites: s.favourites.filter((x) => x.id !== f.id), gone: { ...s.gone, [`fav:${f.id}`]: Date.now() } }))
  return on
}
export function noteUse(f: Found): void {
  useMemory.setState((s) => { const old = s.recent.find((x) => x.id === f.id); return { recent: [{ ...keptOf(f), times: (old?.times ?? 0) + 1 }, ...s.recent.filter((x) => x !== old)].slice(0, MOST.recent) } })
}
export const clearRecent = (): void => { useMemory.setState((s) => ({ recent: [], gone: { ...s.gone, ...Object.fromEntries(s.recent.map((f) => [`recent:${f.id}`, Date.now()])) } })) }

/* Lists with a name */

const change = (id: string, fn: (l: SavedList) => SavedList) => (s: Memory) => ({ lists: s.lists.map((l) => (l.id === id ? fn(l) : l)) })
export function makeList(name: string): string | null {
  if (useMemory.getState().lists.length >= MOST.lists) return null
  const id = uid()
  useMemory.setState((s) => ({ lists: [...s.lists, { id, name: name.trim().slice(0, 60), at: Date.now(), items: [] }].sort((a, b) => a.name.localeCompare(b.name)) }))
  return id
}
export const renameList = (id: string, name: string): void => { useMemory.setState(change(id, (l) => ({ ...l, name: name.trim().slice(0, 60), at: Date.now() }))) }
export const deleteList = (id: string): void => { useMemory.setState((s) => ({ lists: s.lists.filter((l) => l.id !== id), gone: { ...s.gone, [`list:${id}`]: Date.now() } })) }
export const addToList = (id: string, f: Found): void => { useMemory.setState(change(id, (l) => ({ ...l, items: [keptOf(f), ...l.items.filter((x) => x.id !== f.id)].slice(0, MOST.inList) }))) }
export const removeFromList = (id: string, item: string): void => { useMemory.setState((s) => ({ ...change(id, (l) => ({ ...l, items: l.items.filter((x) => x.id !== item) }))(s), gone: { ...s.gone, [`in:${id}:${item}`]: Date.now() } })) }
export const moveToList = (from: string, to: string, f: Found): void => { addToList(to, f); removeFromList(from, f.id) }
/** Kept somewhere, so it can be found again by its id. */
export const inMemory = (id: string): Found | undefined => { const s = useMemory.getState(); return [s.favourites, s.recent, ...s.lists.map((l) => l.items)].flat().find((f) => f.id === id) }
