import { SearchX, Store, X } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LICENCES, LICENCE_IDS } from '@shared/market.mjs'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { Notice, useOnline } from '@/features/online/parts'
import { Pick } from '@/features/social/parts'
import { EMPTY_QUERY, searchTemplates } from '@/features/templates'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { useTitle } from '@/hooks'
import { useWorkspace } from '@/stores/workspace'
import { cx } from '@/utils'
import { CollectionRow, CreatorCard, ItemGrid, ItemRow, Pages } from './parts'
import { SearchBox } from './SearchBox'
import type { Found, Front, Shelf } from './types'

const FILTERS = ['q', 'category', 'price', 'licence', 'rating', 'max', 'sort', 'creator', 'following', 'page'] as const
/** CANVIO's own templates that belong in a category of the marketplace. They come with the app, so they have no maker, price or count. */
const OWN: Record<string, (c: string) => boolean> = {
  templates: () => true, presentations: (c) => c === 'presentation', social: (c) => /^(social|instagram|facebook|youtube|tiktok|reel|linkedin|pinterest)/.test(c), posters: (c) => c === 'poster' || c === 'flyer', infographics: (c) => c === 'infographic',
  business: (c) => ['business-card', 'logo', 'letterhead', 'envelope', 'brochure', 'id-card'].includes(c), print: (c) => ['flyer', 'brochure', 'business-card', 'menu', 'label', 'packaging', 'sticker', 'book-cover', 'booklet', 'magazine', 'catalog', 'calendar', 'greeting-card', 'letterhead', 'envelope', 'id-card', 'ticket', 'postcard', 'signage', 'merch', 'tshirt', 'banner', 'certificate', 'invitation'].includes(c),
}

const Chips = ({ shelves, now, onPick }: { shelves: Shelf[]; now: string; onPick: (id: string) => void }) => (
  <ul aria-label="Categories" className="mt-4 flex flex-wrap gap-1.5">{[{ id: '', name: 'Everything', n: 0 }, ...shelves].map((c) => <li key={c.id}><button type="button" aria-pressed={now === c.id} onClick={() => onPick(c.id)} className={cx('h-8 rounded-full border px-3 text-[13px]', now === c.id ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{c.name}{c.n > 0 && <span className="ml-1.5 text-xs text-soft">{c.n.toLocaleString()}</span>}</button></li>)}</ul>
)

function Results({ front }: { front: Front }) {
  const [p, setP] = useSearchParams(), g = (k: string) => p.get(k) ?? '', q = g('q'), shelf = front.categories.find((c) => c.id === g('category'))
  const ask = new URLSearchParams(FILTERS.flatMap((k) => (g(k) ? [[k, g(k)]] : []))), { data: d, error } = useOnline<Found>(`/market/search?${ask}`), page = Number(g('page')) || 1
  const set = (patch: Record<string, string>) => setP((was) => { const n = new URLSearchParams(was); if (!('page' in patch)) n.delete('page'); for (const [k, v] of Object.entries(patch)) if (v) n.set(k, v); else n.delete(k); return n }, { replace: !('page' in patch) })
  const plainAsk = !['price', 'licence', 'rating', 'max', 'creator', 'following'].some((k) => g(k) && !(k === 'price' && g(k) === 'free')) && page === 1, own = OWN[g('category') || 'templates']
  const built = useMemo(() => (plainAsk && own ? searchTemplates({ ...EMPTY_QUERY, text: q }).filter((t) => own(t.categoryId)).slice(0, q || g('category') ? 15 : 10) : []), [plainAsk, own, q, p]) // eslint-disable-line react-hooks/exhaustive-deps
  const narrowed = ['price', 'licence', 'rating', 'max', 'creator', 'following'].some((k) => g(k)), sort = g('sort') || (q ? 'best' : 'popular')
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Pick label="Price" value={g('price')} onChange={(v) => set({ price: v, ...(v === 'free' ? { max: '' } : {}) })} options={[['', 'Any price'], ['free', 'Free'], ['paid', 'With a price'], ['offer', 'On offer']]} />
        {g('price') !== 'free' && <label className="text-[13px]"><span className="sr-only">Highest price</span><input className="field h-9 !w-28" type="number" min={0} step="any" placeholder="Up to" defaultValue={g('max')} key={g('max')} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => { if (e.target.value !== g('max')) set({ max: Number(e.target.value) >= 0 ? e.target.value : '' }) }} /></label>}
        <Pick label="Licence" value={g('licence')} onChange={(v) => set({ licence: v })} options={[['', 'Any licence'], ...LICENCE_IDS.map((l): [string, string] => [l, LICENCES[l].name])]} />
        <Pick label="Rating" value={g('rating')} onChange={(v) => set({ rating: v })} options={[['', 'Any rating'], ['4', '4 stars and more'], ['3', '3 stars and more']]} />
        {g('creator') && <Button size="sm" className="h-9" icon={X} onClick={() => set({ creator: '' })}>By @{g('creator')}</Button>}
        {narrowed && <Button size="sm" variant="ghost" className="h-9" onClick={() => set({ price: '', licence: '', rating: '', max: '', creator: '', following: '' })}>Clear filters</Button>}
        <span className="ml-auto"><Pick label="Order" value={sort} onChange={(v) => set({ sort: v })} options={[...(q ? [['best', 'Best match'] as [string, string]] : []), ['popular', 'Most popular'], ['new', 'Newest'], ['rating', 'Best rated'], ['cheap', 'Lowest price'], ['name', 'Name']]} /></span>
      </div>
      <h1 className="mt-6 text-base font-semibold">{q ? `Results for "${q}"` : shelf?.name ?? 'All resources'}{shelf && q && <span className="font-normal text-soft"> in {shelf.name}</span>}</h1>
      <p role="status" className="mb-4 mt-0.5 text-[13px] text-soft">{d ? `${d.total.toLocaleString()} ${d.total === 1 ? 'resource' : 'resources'} from creators${d.guessed && d.total ? '. Nothing matched exactly, so these are close to it' : ''}` : 'Searching'}</p>
      {error && <Notice tone="error">{error.message}</Notice>}
      {!d ? !error && <Spinner /> : d.items.length ? <ItemGrid items={d.items} /> : !built.length && <EmptyState icon={SearchX} title="Nothing found" body={narrowed ? 'Try it with fewer filters.' : 'Try another word, or look in another category.'} />}
      {d && <Pages page={d.page} pages={d.pages} onPage={(n) => { set({ page: String(n) }); scrollTo({ top: 0 }) }} />}
      {built.length > 0 && <section className="mt-10"><h2 className="text-base font-semibold">Made by CANVIO</h2><p className="mb-4 mt-0.5 text-[13px] text-soft">These templates come with CANVIO and are free to use. <Link to="/templates" className="rounded font-medium text-brand-deep hover:underline">See all templates</Link></p><TemplateGrid templates={built} /></section>}
    </>
  )
}

function Home({ front: f }: { front: Front }) {
  const phase = useWorkspace((s) => s.phase), built = useMemo(() => searchTemplates(EMPTY_QUERY).slice(0, 10), []), by = (sort: string) => `/market?sort=${sort}`
  return (
    <>
      {!f.total && <div className="mt-8 rounded-2xl border border-line bg-ground px-6 py-8 text-center"><Store size={24} aria-hidden className="mx-auto text-brand" /><h1 className="mt-3 text-base font-semibold">Nobody has shared anything here yet</h1><p className="mx-auto mt-1.5 max-w-lg text-[13px] text-soft">Publish one of your projects, pictures or sounds, and it appears here once a reviewer of this CANVIO has approved it. Until then you can start from the templates that come with CANVIO.</p><Link to="/market/publish" className="brand-action mt-4 inline-flex h-9 items-center rounded-lg px-4 text-[13px] font-medium text-white">{phase === 'out' ? 'Sign in and publish' : 'Publish your first resource'}</Link></div>}
      {f.season.length > 0 && <CollectionRow title="In season" list={f.season} />}
      <ItemRow title="Featured" items={f.featured} />
      <ItemRow title="Recommended for you" items={f.recommended} />
      <ItemRow title="Trending this week" items={f.trending} />
      <ItemRow title="Editor's picks" items={f.picks} />
      <CollectionRow title="Collections by our editors" list={f.editor} />
      <ItemRow title="Most popular" items={f.popular} to={by('popular')} />
      <ItemRow title="New" items={f.recent} to={by('new')} />
      <ItemRow title="Special offers" items={f.offers} to="/market?price=offer" />
      {f.creators.length > 0 && <section className="mt-8"><h2 className="mb-3 text-base font-semibold">Featured creators</h2><ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{f.creators.map((c) => <li key={c.id}><CreatorCard c={c} /></li>)}</ul></section>}
      <CollectionRow title="New collections by creators" list={f.collections} />
      <ItemRow title="Free" items={f.free} to="/market?price=free" />
      <ItemRow title="Premium" items={f.paid} to="/market?price=paid" />
      <section className="mt-10"><div className="mb-4 flex items-baseline justify-between"><h2 className="text-base font-semibold">Made by CANVIO</h2><Link to="/templates" className="rounded text-[13px] font-medium text-brand-deep hover:underline">See all templates</Link></div><TemplateGrid templates={built} /></section>
    </>
  )
}

export default function Discover() {
  const [p, setP] = useSearchParams(), { data: f, error, reload } = useOnline<Front>('/market/home'), asked = FILTERS.some((k) => p.has(k))
  useTitle(p.get('q') ? `${p.get('q')} in the marketplace` : 'Marketplace')
  if (!f) return error ? <EmptyState icon={Store} title="The marketplace could not be opened" body={error.message} action={<Button onClick={reload}>Try again</Button>} /> : <Spinner label="Opening the marketplace" />
  const pick = (category: string) => setP((was) => { const n = new URLSearchParams(was); n.delete('page'); if (category) n.set('category', category); else n.delete('category'); return n })
  return (
    <>
      <SearchBox value={p.get('q') ?? ''} onSearch={(q) => setP((was) => { const n = new URLSearchParams(was); n.delete('page'); n.delete('sort'); if (q) n.set('q', q); else n.delete('q'); return n })} />
      <Chips shelves={f.categories} now={p.get('category') ?? ''} onPick={pick} />
      {asked ? <Results front={f} /> : <Home front={f} />}
    </>
  )
}
