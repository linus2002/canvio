import { plain } from '@shared/words.mjs'
import type { Found } from './types'

/* Favourites, lists and what was used lately, and how two copies of them become one. */

export interface PastSearch { q: string; at: number; times: number }
/** Something kept, with the time it was put there. */
export type Kept = Found & { savedAt?: number; times?: number }
export interface SavedList { id: string; name: string; /** When it was made or last renamed. */ at: number; items: Kept[] }
export interface Saved { searches: PastSearch[]; favourites: Kept[]; lists: SavedList[]; recent: Kept[]; /** What was taken away, and when, so another computer does not bring it back. */ gone: Record<string, number> }
export const MOST = { searches: 30, favourites: 500, lists: 60, inList: 300, recent: 60 }
export const NOTHING: Saved = { searches: [], favourites: [], lists: [], recent: [], gone: {} }

const newest = (a: Kept, b: Kept) => (b.savedAt ?? 0) - (a.savedAt ?? 0)
function join<T>(a: T[], b: T[], key: (x: T) => string, at: (x: T) => number, gone: (x: T) => number, both: (x: T, y: T) => T = (x, y) => (at(y) > at(x) ? y : x)): T[] {
  const out = new Map<string, T>()
  for (const x of [...a, ...b]) { const k = key(x), have = out.get(k); out.set(k, have ? both(have, x) : x) }
  return [...out.values()].filter((x) => at(x) > gone(x))
}
/** Both sides count. For the same thing the later change wins, also when that was taking it away. */
export function merge(a: Saved, b: Saved): Saved {
  const gone: Record<string, number> = { ...a.gone }
  for (const [k, v] of Object.entries(b.gone)) gone[k] = Math.max(gone[k] ?? 0, v)
  const kept = (x: Kept[], y: Kept[], where: string, most: number) => join(x, y, (f) => f.id, (f) => f.savedAt ?? 1, (f) => gone[`${where}:${f.id}`] ?? 0, (p, q) => ({ ...((q.savedAt ?? 1) > (p.savedAt ?? 1) ? q : p), ...(p.times || q.times ? { times: Math.max(p.times ?? 0, q.times ?? 0) } : {}) })).sort(newest).slice(0, most)
  const old = Object.entries(gone).sort((x, y) => y[1] - x[1]).slice(0, 600)
  return {
    searches: join(a.searches, b.searches, (s) => plain(s.q), (s) => s.at, (s) => Math.max(gone.searches ?? 0, gone[`search:${plain(s.q)}`] ?? 0), (x, y) => ({ ...(y.at > x.at ? y : x), times: Math.max(x.times, y.times) })).sort((x, y) => y.at - x.at).slice(0, MOST.searches),
    favourites: kept(a.favourites, b.favourites, 'fav', MOST.favourites), recent: kept(a.recent, b.recent, 'recent', MOST.recent),
    lists: join(a.lists, b.lists, (l) => l.id, (l) => l.at, (l) => gone[`list:${l.id}`] ?? 0, (x, y) => ({ ...(y.at > x.at ? y : x), items: kept(x.items, y.items, `in:${x.id}`, MOST.inList) })).sort((x, y) => x.name.localeCompare(y.name)).slice(0, MOST.lists),
    gone: Object.fromEntries(old),
  }
}
/** Work and answers from elsewhere can hold anything, so only what has the right shape is taken. */
export function readSaved(v: unknown): Saved {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Saved>, arr = <T>(x: unknown, ok: (i: T) => boolean): T[] => (Array.isArray(x) ? (x as T[]).filter((i) => !!i && typeof i === 'object' && ok(i)) : [])
  const good = (f: Kept) => typeof f.id === 'string' && typeof f.name === 'string' && typeof f.type === 'string' && typeof f.provider === 'string' && typeof f.licence?.name === 'string'
  return {
    searches: arr<PastSearch>(o.searches, (s) => typeof s.q === 'string' && Number.isFinite(s.at)), favourites: arr<Kept>(o.favourites, good), recent: arr<Kept>(o.recent, good),
    lists: arr<SavedList>(o.lists, (l) => typeof l.id === 'string' && typeof l.name === 'string' && Number.isFinite(l.at)).map((l) => ({ ...l, items: arr<Kept>(l.items, good) })),
    gone: Object.fromEntries(Object.entries(o.gone && typeof o.gone === 'object' ? o.gone : {}).filter(([, t]) => Number.isFinite(t))),
  }
}
