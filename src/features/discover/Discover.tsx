import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Segmented } from '@/components/ui'
import { useNear } from '@/hooks'
import { cx } from '@/utils'
import { CATEGORIES, askFor, categoryOf, features, type Category, type Feature, type Topic } from './categories'
import { Details } from './Details'
import { sortsFor, type FeedState } from './feed'
import { countFilters, filtersFor } from './filtering'
import { FilterMenu } from './FilterMenu'
import { Mixed, Saved, Shelf as Pieces } from './Lists'
import { clearRecent, useMemory } from './memory'
import { stopSound } from './player'
import { Preview } from './Preview'
import { chosen, sells, sources, topIds } from './providers/server'
import { Endless, Items, Problems, Waiting } from './Results'
import { SearchBar } from './SearchBar'
import { browse, setFilters, setSort, settled, takeLiterally, useDiscover, useFeed, type View } from './state'
import { piecesOf } from './top'
import { gist, truly } from './gist'
import type { Reading } from './understand'
import type { Ask, Filters, Found, FoundType, Sort } from './types'

/** In the order of the tabs. */
const TABS: FoundType[] = ['graphic', 'illustration', 'photo', 'icon', 'video', 'audio', 'shape', 'sticker', 'frame', 'background', 'chart', 'diagram', 'mockup']
const PEEK: Record<FoundType, number> = { graphic: 6, illustration: 6, photo: 6, icon: 10, video: 4, audio: 3, shape: 10, sticker: 6, frame: 8, background: 6, chart: 6, diagram: 4, mockup: 6 }
const many = (s: FeedState) => (s.total > 999 || s.atLeast ? `${Math.min(s.total, 999)}+` : String(s.total))
const chip = (on: boolean) => cx('h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px]', on ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')
type Info = (f: Found) => void
/** These ask other libraries, so they wait until they are looked at. */
const OUTSIDE: FoundType[] = ['photo', 'video', 'icon', 'illustration', 'graphic', 'sticker', 'background', 'audio']

function Nothing({ q, type = null }: { q?: string; type?: FoundType | null }) {
  const filters = useDiscover((s) => s.filters), sort = useDiscover((s) => s.sort), on = countFilters(filters, type)
  if (sort === 'used') return <p className="py-8 text-center text-[13px] text-soft">You have not used any of these yet.</p>
  return <div className="py-8 text-center text-[13px] text-soft"><p>{q ? `Nothing found for "${q}"${on ? ' with these filters' : ''}.` : 'Nothing here fits these filters.'}{!on && ' Try a plain word such as leaf, arrow or chart.'}</p>{on > 0 && <button type="button" className="mt-2 rounded text-brand-deep hover:underline" onClick={() => setFilters({})}>Clear the filters</button>}</div>
}

const SORTS: Record<Sort, string> = { best: 'Best match', popular: 'Popular', new: 'Newest', used: 'Used by you', name: 'Name, A to Z' }
/** Only orders that a connected library can really give. */
function SortMenu({ type, feed }: { type: FoundType; feed: FeedState }) {
  const sort = useDiscover((s) => s.sort), list = sortsFor(type)
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2 text-xs text-soft"><span>{feed.done || feed.items.length ? `${many(feed)} ${feed.total === 1 ? 'result' : 'results'}` : 'Searching'}</span>
      <label className="flex items-center gap-1.5">Sort by<select className="rounded-md border border-field bg-card py-1 pl-2 pr-1 text-xs text-ink" value={list.includes(sort) ? sort : 'best'} onChange={(e) => setSort(e.target.value as Sort)}>{list.map((s) => <option key={s} value={s}>{SORTS[s]}</option>)}</select></label>
    </div>
  )
}

/* The first page: every category, with a taste of what is in it. */

function Peek({ c, onInfo }: { c: Category; onInfo: Info }) {
  const filters = useDiscover((s) => s.filters), [ref, near] = useNear<HTMLDivElement>()
  const ask = useMemo((): Ask => askFor(c, c.peek, filtersFor(c.type, filters)), [c, filters])
  const feed = useFeed(ask, near || !OUTSIDE.includes(c.type), PEEK[c.type]), { items, done, loading } = feed.state
  return <div ref={ref}>{items.length ? <Items items={items.slice(0, PEEK[c.type])} type={c.type} onInfo={onInfo} /> : done ? <p className="text-[13px] text-soft">Nothing here fits these filters.</p> : (loading || !feed.state.problems.length) && <Waiting type={c.type} many={PEEK[c.type]} />}<Problems feed={feed} /></div>
}
function Shelf({ c, onInfo }: { c: Category; onInfo: Info }) {
  const open = useMemory((s) => s.open.includes(c.id)), id = `shelf-${c.id}`
  const flip = () => useMemory.setState((s) => ({ open: open ? s.open.filter((x) => x !== c.id) : [...s.open, c.id] }))
  return (
    <section aria-label={c.title} className="border-t border-line py-2.5 first:border-t-0">
      <div className="flex items-center justify-between">
        <h3 className="min-w-0 flex-1"><button type="button" aria-expanded={open} aria-controls={id} onClick={flip} className="flex w-full items-center gap-1.5 rounded py-1 text-left text-[13px] font-medium"><ChevronDown size={15} className={cx('text-soft transition-transform', !open && '-rotate-90')} />{c.title}</button></h3>
        <button type="button" aria-label={`See all ${c.title.toLowerCase()}`} className="rounded px-1 py-1 text-xs text-brand-deep hover:underline" onClick={() => browse(c.type, c.peek)}>See all</button>
      </div>
      {open && <div id={id} className="pt-1.5">
        {c.topics.length > 1 && <Topics c={c} topic={null} />}
        <Peek c={c} onInfo={onInfo} />
      </div>}
    </section>
  )
}
const Topics = ({ c, topic }: { c: Category; topic: Topic | null }) => (
  <div role="group" aria-label={`${c.title} topics`} className="thin-scroll -mx-4 mb-2.5 flex gap-1.5 overflow-x-auto px-4 pb-1.5">{c.topics.map((t) => <button key={t.id} type="button" aria-pressed={topic?.id === t.id} onClick={() => browse(c.type, t)} className={chip(topic?.id === t.id)}>{t.label}</button>)}</div>
)
/* Collections, for a season or a style */

function Feature({ f }: { f: Feature }) {
  const [ref, near] = useNear<HTMLButtonElement>('100px'), ask = useMemo(() => askFor(f, f.topic), [f]), { items } = useFeed(ask, near, 3).state
  return (
    <button ref={ref} type="button" onClick={() => browse(f.type, f.topic)} className="group w-[148px] shrink-0 overflow-hidden rounded-xl border border-line bg-card text-left hover:border-field">
      <span aria-hidden className="paper grid h-[72px] grid-cols-3 gap-1 bg-ground p-2">{[0, 1, 2].map((i) => <span key={i} className="grid min-w-0 place-items-center overflow-hidden rounded-md">{items[i] && <Preview f={items[i]} />}</span>)}</span>
      <span className="block px-2.5 py-2"><span className="block truncate text-[13px] font-medium group-hover:text-brand-deep">{f.title}</span><span className="block truncate text-xs text-soft">{f.about}</span></span>
    </button>
  )
}
const Featured = () => <section aria-label="Collections" className="pb-3"><h3 className="mb-2 text-[13px] font-medium">Collections</h3><div className="thin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 pb-1.5">{features().map((f) => <Feature key={f.id} f={f} />)}</div></section>

function useServer(): boolean { const [ok, set] = useState(false); useEffect(() => { let live = true; void sources().then(() => live && set(true)); return () => { live = false } }, []); return ok }
/** Pieces by their ids, once they are known. */
function useIds(ids: string[]): Found[] {
  const key = ids.join(' '), [list, set] = useState<Found[]>([])
  useEffect(() => { let live = true; if (!key) set([]); else void piecesOf(key.split(' ')).then((l) => { if (live) set(l) }); return () => { live = false } }, [key])
  return list
}
/** Put forward by the people who run this CANVIO. Without any there is no empty heading. */
function Chosen({ onInfo }: { onInfo: Info }) {
  const list = useIds(useServer() ? chosen().featured : [])
  return <Pieces title="Featured" items={list} onInfo={onInfo} few={9} />
}
/** Only there when something is sold here. */
function Prices() {
  const tier = useDiscover((s) => s.filters.tier), on = useServer() && sells()
  if (!on) return null
  return <div className="mb-3"><Segmented label="Price" value={tier ?? 'all'} options={[{ value: 'all', label: 'All' }, { value: 'free', label: 'Free' }, { value: 'paid', label: 'Premium' }]} onChange={(v) => setFilters({ ...useDiscover.getState().filters, tier: v === 'all' ? undefined : v })} /></div>
}

/* For you */

function Recommended({ from, onInfo }: { from: Found; onInfo: Info }) {
  const [word = ''] = useMemo(() => gist(from), [from]), used = useMemory((s) => s.recent)
  const asks = useMemo(() => [{ q: word, type: from.type, filters: {} }, { q: word, type: from.type === 'illustration' ? 'graphic' : 'illustration', filters: {} }] as Ask[], [word, from.type])
  const a = useFeed(asks[0], !!word, 6).state, b = useFeed(asks[1], !!word, 6).state
  const fresh = (l: Found[]) => l.filter((f) => !used.some((u) => u.id === f.id)).slice(0, 6), items = word ? [...fresh(truly(word, a.items)), ...fresh(truly(word, b.items))] : []
  if (!items.length) return word && (a.loading || b.loading) ? <Waiting type="graphic" /> : null
  return <section aria-label="Recommended" className="pb-3"><h3 className="text-[13px] font-medium">Recommended</h3><p className="mb-2 text-xs text-soft">Because you used {from.name}</p><Mixed items={items} onInfo={onInfo} /></section>
}
/** The newest photos, from the libraries that can sort by date. */
function Newest({ onInfo }: { onInfo: Info }) {
  const ask = useMemo((): Ask => ({ q: 'landscape', type: 'photo', topic: 'newest', sort: 'new', filters: {} }), []), feed = useFeed(ask, true, 6)
  return feed.state.items.length ? <Pieces title="New nature photos" items={feed.state.items.slice(0, 6)} onInfo={onInfo} /> : null
}
function ForYou({ onInfo }: { onInfo: Info }) {
  const recent = useMemory((s) => s.recent), ready = useServer(), [top, setTop] = useState<{ popular: string[]; trending: string[] }>({ popular: [], trending: [] })
  useEffect(() => { let live = true; void topIds().then((t) => { if (live) setTop(t) }); return () => { live = false } }, [])
  const popular = useIds(top.popular.slice(0, 24)), trending = useIds(top.trending.slice(0, 24)), added = useIds(ready ? chosen().newest : [])
  // The first one stays while this page is open, so using something does not swap what is being looked at.
  const [first] = useState(() => recent.find((f) => !f.asset))
  return (
    <>
      {first && <Recommended from={first} onInfo={onInfo} />}
      <Pieces title="Recently used" items={recent} onInfo={onInfo} few={12} empty="What you add to your projects shows up here." extra={recent.length > 0 && <button type="button" className="rounded px-1 text-xs text-brand-deep hover:underline" onClick={clearRecent}>Clear</button>} />
      <Pieces title="Trending this week" items={trending} onInfo={onInfo} few={12} />
      <Pieces title="Popular on this CANVIO" items={popular} onInfo={onInfo} few={12} />
      <Pieces title="Recently added" items={added} onInfo={onInfo} few={12} />
      <Newest onInfo={onInfo} />
    </>
  )
}

/* One topic of one category */

function Browse({ c, topic, onInfo }: { c: Category; topic: Topic; onInfo: Info }) {
  const filters = useDiscover((s) => s.filters), sort = useDiscover((s) => s.sort), type = topic.type ?? c.type, ask = useMemo((): Ask => askFor(c, topic, filtersFor(type, filters), sort), [c, topic, type, filters, sort])
  const feed = useFeed(ask, true, 18), listed = c.topics.some((t) => t.id === topic.id)
  return (
    <section aria-label={`${c.title}: ${topic.label}`}>
      <div className="mb-2 flex items-center gap-1"><button type="button" aria-label="Back to all categories" onClick={() => browse(null)} className="-ml-1.5 grid size-8 place-items-center rounded-lg text-soft hover:bg-ground hover:text-ink"><ArrowLeft size={17} /></button><h3 className="font-medium">{listed ? c.title : topic.label}</h3></div>
      {listed && c.topics.length > 1 && <Topics c={c} topic={topic} />}
      {type === c.type && c.hint && <p className="mb-2.5 text-xs text-soft">{c.hint}</p>}
      <SortMenu type={type} feed={feed.state} />
      <Endless feed={feed} type={type} onInfo={onInfo} />
      {feed.state.done && !feed.state.items.length && <Nothing type={type} />}
    </section>
  )
}

/* Search results, by kind */

const STYLED: FoundType[] = ['graphic', 'illustration', 'sticker']
/** The question for one kind. What the person set by hand goes before what was read from their words. */
function askIn(t: FoundType, q: string, read: Reading | null, filters: Filters, sort: Sort): Ask {
  const { look, ...rest } = read?.filters ?? {}, mine = filtersFor(t, { ...rest, ...(look && STYLED.includes(t) ? { look } : {}), ...filters })
  // "Icons" alone: a look around that category.
  if (read && !read.q) return t === read.type ? askFor(categoryOf(t), { ...categoryOf(t).peek, look: undefined }, mine, sort) : { type: t, q, filters: filtersFor(t, filters) }
  return { type: t, q: read ? read.q : q, ...(sort === 'best' ? {} : { sort }), filters: mine }
}
/** Says how a phrase was understood, with a way back to the exact words. */
function HowRead({ read }: { read: Reading }) {
  const kind = read.type && categoryOf(read.type).title.toLowerCase(), traits = [read.filters.color, read.filters.look && (LOOK[read.filters.look] ?? read.filters.look)].filter(Boolean).join(', ')
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft"><span>Showing {traits && <b className="font-medium text-ink">{traits} </b>}<b className="font-medium text-ink">{kind ?? 'results'}</b>{read.q && <> for <b className="font-medium text-ink">{read.q}</b></>}</span>
      <button type="button" className="rounded text-brand-deep hover:underline" onClick={takeLiterally}>Search the exact words</button></p>
  )
}
const LOOK: Record<string, string> = { hand: 'hand drawn', minimal: 'minimalist', '3d': '3D' }

function Search({ q, type, onInfo }: { q: string; type: FoundType | null; onInfo: Info }) {
  const filters = useDiscover((s) => s.filters), read = useDiscover((s) => s.read), sort = useDiscover((s) => s.sort)
  const asks = useMemo(() => TABS.map((t): Ask => askIn(t, q, read, filters, t === type ? sort : 'best')), [q, read, filters, sort, type])
  // The open tab goes first. The others follow for their counts, since some libraries take one question at a time.
  const free = !type || settled(asks[TABS.indexOf(type)])
  // The list of kinds never changes, so the hooks always run in the same order.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const feeds = asks.map((a) => ({ type: a.type, feed: useFeed(a, free || a.type === type, PEEK[a.type]) }))
  const some = feeds.filter(({ feed }) => feed.state.items.length), waiting = feeds.some(({ feed }) => feed.state.loading || (!feed.state.done && !feed.state.problems.length && !feed.state.items.length))
  const current = feeds.find((f) => f.type === type)
  const tabs = feeds.filter(({ type: t, feed }) => ['graphic', 'illustration', 'photo', 'icon', 'video', 'audio'].includes(t) || feed.state.items.length || t === type)
  const strip = useRef<HTMLDivElement>(null)
  const arrows = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault(); e.stopPropagation()
    const list = [...strip.current!.querySelectorAll<HTMLButtonElement>('[role=tab]')], next = list[(list.indexOf(document.activeElement as HTMLButtonElement) + step + list.length) % list.length]
    next.focus(); next.click()
  }
  const total = feeds.reduce((n, { feed }) => n + feed.state.total, 0)
  return (
    <>
      {read && <HowRead read={read} />}
      <div ref={strip} role="tablist" aria-label="Kinds of results" onKeyDown={arrows} className="thin-scroll -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1.5">
        <button type="button" role="tab" aria-selected={!type} tabIndex={type ? -1 : 0} onClick={() => useDiscover.setState({ type: null })} className={chip(!type)}>All</button>
        {tabs.map(({ type: t, feed }) => <button key={t} type="button" role="tab" aria-selected={type === t} tabIndex={type === t ? 0 : -1} onClick={() => useDiscover.setState({ type: t })} className={chip(type === t)}>{categoryOf(t).title}{(feed.state.done || feed.state.items.length > 0) && <span className="ml-1.5 text-xs font-normal text-soft">{many(feed.state)}</span>}</button>)}
      </div>
      <p role="status" className="sr-only">{waiting ? 'Searching' : `${total} results for ${q}`}</p>
      <div role="tabpanel" aria-label={type ? categoryOf(type).title : 'All results'}>
        {current ? <><SortMenu type={current.type} feed={current.feed.state} /><Endless key={type} feed={current.feed} type={current.type} onInfo={onInfo} />{current.feed.state.done && !current.feed.state.items.length && <Nothing q={q} type={current.type} />}</> : <>
          {feeds.map(({ type: t, feed }) => (feed.state.items.length > 0 || feed.state.problems.length > 0) && (
            <section key={t} aria-label={categoryOf(t).title} className="mb-5">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-medium">{categoryOf(t).title}</h3>{(feed.state.items.length > PEEK[t] || !feed.state.done) && <button type="button" aria-label={`See all ${categoryOf(t).title.toLowerCase()}`} className="rounded text-xs text-brand-deep hover:underline" onClick={() => useDiscover.setState({ type: t })}>See all</button>}</div>
              <Items items={feed.state.items.slice(0, PEEK[t])} type={t} onInfo={onInfo} /><Problems feed={feed} />
            </section>
          ))}
          {waiting && <Waiting type="graphic" />}
          {!waiting && !some.length && !feeds.some(({ feed }) => feed.state.problems.length) && <Nothing q={q} />}
        </>}
      </div>
    </>
  )
}

/** The whole library: search, categories, results and details. Used by every studio. */
export default function Discover() {
  const { q, type, topic, view } = useDiscover(), [info, setInfo] = useState<Found | null>(null), top = useRef<HTMLDivElement>(null)
  const about = useCallback((f: Found) => { stopSound(); setInfo(f) }, [])
  useEffect(() => stopSound, [])
  useEffect(() => { top.current?.closest('[data-scroll]')?.scrollTo({ top: 0 }) }, [q, type, topic, view])
  const c = !q && type ? categoryOf(type) : null
  return (
    <div ref={top}>
      <div className="sticky -top-2 z-20 -mx-4 bg-card px-4 pb-3 pt-2"><SearchBar filter={<FilterMenu />} /></div>
      {q ? <Search q={q} type={type} onInfo={about} /> : c ? <Browse c={c} topic={topic ?? c.peek} onInfo={about} /> : <>
        <div className="mb-3"><Segmented<View> label="Library" value={view} options={[{ value: 'browse', label: 'Browse' }, { value: 'you', label: 'For you' }, { value: 'saved', label: 'Saved' }]} onChange={(v) => useDiscover.setState({ view: v })} /></div>
        {view === 'saved' ? <Saved onInfo={about} /> : view === 'you' ? <ForYou onInfo={about} /> : <><Prices /><Featured /><Chosen onInfo={about} />{CATEGORIES.map((x) => <Shelf key={x.id} c={x} onInfo={about} />)}</>}
      </>}
      {info && <Details key={info.id} f={info} onClose={() => setInfo(null)} onOther={about} />}
    </div>
  )
}
