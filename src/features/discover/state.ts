import { useEffect, useReducer } from 'react'
import { create } from 'zustand'
import type { Topic } from './categories'
import { Feed } from './feed'
import { noteSearch, useMemory } from './memory'
import { answer } from './providers/answer'
import { countSearch } from './providers/server'
import type { Ask, Filters, FoundType, Provider, Sort } from './types'
import { understand, type Reading } from './understand'

/* What the search is showing. It stays when the panel is closed and opened again. */

export type View = 'browse' | 'you' | 'saved'
/** `read` is how the words were understood. It is null when they are taken exactly as typed. */
interface State { q: string; read: Reading | null; type: FoundType | null; topic: Topic | null; filters: Filters; sort: Sort; view: View }
export const useDiscover = create<State>(() => ({ q: '', read: null, type: null, topic: null, filters: {}, sort: 'best', view: 'browse' }))

export function runSearch(q: string, type?: FoundType): void {
  const clean = q.replace(/\s+/g, ' ').trim()
  if (!clean) return clearSearch()
  noteSearch(clean)
  countSearch(clean)
  const read = understand(clean), clear = read.taken.length > 0
  useDiscover.setState((s) => ({ q: clean, read: clear ? read : null, topic: null, sort: 'best', type: type ?? read.type ?? (s.q && !s.read?.type ? s.type : null) }))
}
/** The words exactly as they were typed. */
export const takeLiterally = (): void => { useDiscover.setState((s) => ({ read: null, type: s.read?.type ? null : s.type })) }
export const clearSearch = (): void => { useDiscover.setState({ q: '', read: null, type: null, topic: null, sort: 'best' }) }
export const browse = (type: FoundType | null, topic: Topic | null = null): void => { useDiscover.setState({ type, topic, q: '', read: null, sort: 'best', view: 'browse' }) }
export const setSort = (sort: Sort): void => { useDiscover.setState({ sort }) }
export const setFilters = (filters: Filters): void => { useDiscover.setState({ filters }) }

/** What this person used, most often first. It comes from their own memory, so no library is asked. */
const yours: Provider = {
  id: 'canvio', name: 'What you used', about: '', types: () => ['graphic', 'illustration', 'photo', 'icon', 'shape', 'sticker', 'frame', 'video', 'audio', 'background', 'chart', 'diagram', 'mockup'], sorts: () => ['used'],
  search: async (ask, page) => answer([...useMemory.getState().recent].sort((a, b) => (b.times ?? 0) - (a.times ?? 0)), { ...ask, group: undefined }, page),
}

/** Results are kept for a while, so going back to them does not ask for them again. */
const feeds = new Map<string, { feed: Feed; listeners: Set<() => void> }>()
const keyOf = (ask: Ask) => JSON.stringify([ask.type, ask.group ?? '', ask.topic ?? '', ask.set ?? '', ask.sort ?? 'best', ask.q.toLowerCase(), Object.entries(ask.filters).filter(([, v]) => v).sort()])
function feedFor(ask: Ask) {
  const key = keyOf(ask)
  let f = feeds.get(key)
  if (f) { feeds.delete(key); feeds.set(key, f); return f }
  const listeners = new Set<() => void>()
  f = { feed: ask.sort === 'used' ? new Feed(ask, () => listeners.forEach((l) => l()), [yours]) : new Feed(ask, () => listeners.forEach((l) => l())), listeners }
  feeds.set(key, f)
  // Lists nobody is looking at make room, oldest first.
  for (const [k, old] of feeds) { if (feeds.size <= 40) break; if (!old.listeners.size && k !== key) { old.feed.close(); feeds.delete(k) } }
  return f
}

/** True once a list has something to show, or never will. */
export const settled = (ask: Ask): boolean => { const s = feedFor(ask).feed.state; return s.items.length > 0 || s.done || s.problems.length > 0 }

/** Results for a request. `least` is how many are wanted to begin with. */
export function useFeed(ask: Ask, on = true, least = 12): Feed {
  const key = keyOf(ask), entry = feedFor(ask), [, redraw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    entry.listeners.add(redraw)
    if (on && !entry.feed.state.items.length && !entry.feed.state.done) void entry.feed.more(least)
    return () => {
      entry.listeners.delete(redraw)
      // A question nobody waits for any more must not hold up the next one.
      setTimeout(() => { if (!entry.listeners.size && entry.feed.state.loading && feeds.get(key) === entry) { entry.feed.close(); feeds.delete(key) } }, 50)
    }
  }, [entry, key, on, least])
  return entry.feed
}
