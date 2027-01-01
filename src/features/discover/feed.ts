import { commons } from './providers/commons'
import { local } from './providers/local'
import { lucide } from './providers/lucide'
import { ambientcg, dicebear, fluent, iconify, nasa, openverse, own, pexels, pixabay, sources, unsplash } from './providers/server'
import { uploads } from './providers/uploads'
import { stem } from '@shared/words.mjs'
import type { Ask, Found, FoundType, Provider, ProviderId, Sort } from './types'

/** In the order their results are shown. To add a library, write a provider and name it here. */
export const PROVIDERS: Provider[] = [uploads, own, local, lucide, unsplash, pexels, pixabay, openverse, fluent, ambientcg, iconify, dicebear, nasa, commons]
export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? local
const ORDER: Sort[] = ['best', 'popular', 'new', 'used', 'name']
/** Orders that at least one connected library can give for this type. Your own use can always be counted. */
export const sortsFor = (type: FoundType): Sort[] => ORDER.filter((s) => s === 'best' || s === 'used' || PROVIDERS.some((p) => p.id !== 'uploads' && p.types().includes(type) && p.sorts?.().includes(s)))

export interface FeedState { items: Found[]; loading: boolean; done: boolean; total: number; atLeast: boolean; problems: { provider: Provider; message: string }[] }
const looksLike = (f: Found) => (f.svg ? f.svg.replace(/^<svg[^>]*>/, '') : f.file ?? f.id)

/**
 * One list of results from every library that has something of this type. Each library is asked page by
 * page. What one of them cannot answer never holds up the others.
 */
export class Feed {
  state: FeedState = { items: [], loading: false, done: false, total: 0, atLeast: false, problems: [] }
  private stop = new AbortController()
  private cursors: { p: Provider; page: number; more: boolean; total: number; held: Found[]; failed: boolean }[] | null = null
  private seen = new Set<string>()

  constructor(readonly ask: Ask, private changed: (s: FeedState) => void, private pool: Provider[] = PROVIDERS, private ready: () => Promise<unknown> = sources) {}
  private set(patch: Partial<FeedState>) { if (this.stop.signal.aborted) return; this.state = { ...this.state, ...patch }; this.changed(this.state) }

  /** Asks for the next page. `least` keeps asking while filters let too little through, within reason. */
  async more(least = 1): Promise<void> {
    if (this.state.loading || this.state.done || this.stop.signal.aborted) return
    this.set({ loading: true, problems: [] })
    if (!this.cursors) {
      await this.ready()
      const want = this.ask.filters.provider
      this.cursors = this.pool.filter((p) => p.types().includes(this.ask.type) && (!want || p.id === want) && (!this.ask.sort || this.ask.sort === 'best' || p.sorts?.().includes(this.ask.sort))).map((p) => ({ p, page: 0, more: true, total: 0, held: [], failed: false }))
    }
    const before = this.state.items.length
    for (let turn = 0; turn < 4; turn++) {
      // In an order, only the libraries whose next piece is not known yet have to be asked.
      await Promise.all(this.cursors.filter((c) => c.more && !(this.ordered && c.held.length)).map((c) => this.turn(c)))
      if (this.stop.signal.aborted) return
      if (this.state.items.length - before >= least || !this.cursors.some((c) => c.more || c.held.length) || this.state.problems.length) break
    }
    this.set({ loading: false, done: !this.cursors.some((c) => c.more || c.held.length) })
  }

  /** By name or date, lists from several libraries are joined into one that is still in order. */
  private get ordered(): boolean { return this.ask.sort === 'name' || this.ask.sort === 'new' }
  private release(): Found[] {
    const all = this.cursors!, out: Found[] = [], first = (a: Found, b: Found) => (this.ask.sort === 'name' ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : (b.added ?? 0) - (a.added ?? 0))
    while (all.every((c) => c.held.length || !c.more || c.failed)) { const next = all.filter((c) => c.held.length).sort((a, b) => first(a.held[0], b.held[0]))[0]; if (!next) break; out.push(next.held.shift()!) }
    return out
  }

  private async turn(c: NonNullable<Feed['cursors']>[number]): Promise<void> {
    try {
      const r = await c.p.search(this.ask, c.page + 1, this.stop.signal)
      c.page++
      c.failed = false
      c.more = r.more
      const fresh = r.items.filter((f) => { const k = looksLike(f); if (this.seen.has(f.id) || this.seen.has(k)) return false; this.seen.add(f.id); this.seen.add(k); return true })
      fresh.forEach(remember)
      c.total = r.total ?? c.total
      if (this.ordered) c.held.push(...fresh)
      const show = this.ordered ? this.release() : fresh
      this.set({ items: [...this.state.items, ...show], total: Math.max(this.cursors!.reduce((n, x) => n + x.total, 0), this.state.items.length + show.length), atLeast: this.state.atLeast || !!r.atLeast || (r.total === undefined && r.more) })
    } catch (e) {
      if (this.stop.signal.aborted) return
      c.failed = true
      if (this.ordered) this.set({ items: [...this.state.items, ...this.release()] })
      // It stays in the list, so "Try again" asks for the same page.
      this.set({ problems: [...this.state.problems, { provider: c.p, message: e instanceof Error ? e.message : 'This library cannot be reached.' }] })
    }
  }
  close(): void { this.stop.abort() }
}

/* Things that were on screen, for dragging them and for suggestions. */

const shown = new Map<string, Found>()
export function remember(f: Found): void { shown.delete(f.id); shown.set(f.id, f); if (shown.size > 3000) shown.delete(shown.keys().next().value!) }
export const recall = (id: string): Found | undefined => shown.get(id)
/** Short names of recent results, which make good suggestions. */
export const shownNames = (): string[] => [...shown.values()].filter((f) => f.type !== 'audio' && f.name.split(' ').length <= 3 && /^[a-z ]+$/i.test(f.name)).map((f) => f.name.toLowerCase())
export const sameWord = (a: string, b: string): boolean => stem(a) === stem(b)
