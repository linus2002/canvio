import { Strip } from '@/components/Strip'
import { useWork } from '@/stores/work'
import { useTeam } from '@/stores/workspace'
import { Heart, Search, SearchX, X } from 'lucide-react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { COLOR_FAMILIES, SOCIAL_COLLECTIONS, searchTemplates, type ColorFamily, type Orientation, type TemplateSort } from '@/features/templates'
import { CATEGORIES, STUDIO_CATEGORIES, category } from '@/features/templates/categories'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { DesignGrid } from '@/features/projects/DesignCard'
import { STYLES, type TemplateStyle } from '@/features/templates/types'
import { useTitle } from '@/hooks'
import { useProfile } from '@/stores/profile'
import { cx } from '@/utils'

const Select = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <label>
    <span className="sr-only">{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cx('h-9 rounded-lg border bg-card px-2.5 text-[13px]', value ? 'border-brand text-brand-deep' : 'border-field')}>
      <option value="">{label}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  </label>
)

/** Filters live in the address, so a search can be bookmarked and Back works. */
export default function Templates() {
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? ''
  // Read from the address itself: the hook's copy can lag behind when two filters change quickly.
  const put = (k: string, v: string) => {
    const p = new URLSearchParams(location.search)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: k === 'q' })
  }
  const { favorites, templateUses } = useProfile()
  const { designs } = useWork(), team = useTeam()
  const social = get('social'), cat = social ? '' : get('category'), group = social ? SOCIAL_COLLECTIONS.find((c) => c.id === social) ?? SOCIAL_COLLECTIONS[0] : null
  const pick = (k: 'category' | 'social', v: string) => { const p = new URLSearchParams(location.search); p.delete('category'); p.delete('social'); if (v) p.set(k, v); setParams(p) }
  useTitle(group ? `${group.id === 'all' ? 'Social media' : group.name} templates` : cat ? `${category(cat).singular} templates` : 'Templates')

  const results = useMemo(() => searchTemplates({
    text: get('q'), categoryId: cat || null, social: social || null, style: (get('style') || null) as TemplateStyle | null, color: (get('color') || null) as ColorFamily | null,
    orientation: (get('shape') || null) as Orientation | null, tier: (get('price') || null) as 'free' | 'premium' | null, favorites: get('saved') ? favorites : null, sort: (get('sort') || 'recommended') as TemplateSort,
  }, templateUses, [...new Set(designs.map((d) => d.categoryId))].slice(0, 3)), [params, favorites, templateUses, designs])
  const own = get('style') || get('color') || get('price') || get('saved') ? [] : designs.filter((d) => d.isBrandTemplate && !d.trashedAt && !group && (!cat || d.categoryId === cat) && d.title.toLowerCase().includes(get('q').trim().toLowerCase()))
  const filtered = [...params.keys()].some((k) => k !== 'sort')

  return (
    <>
      <h1 className="text-xl font-semibold">{group ? group.id === 'all' ? 'Templates for social media' : group.name : cat ? `${category(cat).singular} templates` : 'Templates'}</h1>
      <p className="mt-1 text-[13px] text-soft">{group ? 'Open one, make it yours, then post it from the File menu.' : cat ? category(cat).hint : 'Original designs, every part editable.'}</p>

      <label className="relative mt-5 block max-w-xl">
        <span className="sr-only">Search templates</span>
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
        <input className="field h-9 pl-9" placeholder="Try coffee, birthday or chart" value={get('q')} onChange={(e) => put('q', e.target.value)} />
      </label>

      <Strip as="nav" aria-label="Template categories" className="-mx-4 mt-5 flex gap-2 px-4 pb-2 sm:-mx-8 sm:px-8">
        {[{ id: '', name: 'All' }, ...CATEGORIES.filter((c) => c.id !== 'custom' && c.id !== 'tiktok'), ...STUDIO_CATEGORIES.filter((c) => c.id === 'animation' || c.id === 'whiteboard')].map((c) => (
          <button key={c.id} type="button" aria-pressed={!group && cat === c.id} onClick={() => pick('category', c.id)} className={cx('h-8 shrink-0 rounded-full border px-3 text-xs', !group && cat === c.id ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{c.name}</button>
        ))}
        <button type="button" aria-pressed={!!group} onClick={() => pick('social', 'all')} className={cx('order-first h-8 shrink-0 rounded-full border px-3 text-xs', group ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>For social media</button>
      </Strip>
      {group && (
        <Strip as="nav" aria-label="Social media templates" className="-mx-4 mt-2 flex gap-1 px-4 pb-2 sm:-mx-8 sm:px-8">
          {SOCIAL_COLLECTIONS.map((c) => <button key={c.id} type="button" aria-pressed={group.id === c.id} onClick={() => pick('social', c.id)} className={cx('h-8 shrink-0 rounded-lg px-3 text-[13px]', group.id === c.id ? 'bg-brand-tint font-medium text-brand-deep' : 'text-soft hover:bg-ground')}>{c.name}</button>)}
        </Strip>
      )}

      <div className="mb-6 mt-3 flex flex-wrap items-center gap-2">
        <Select label="Any style" value={get('style')} onChange={(v) => put('style', v)} options={STYLES.map((s) => [s, s])} />
        <Select label="Any shape" value={get('shape')} onChange={(v) => put('shape', v)} options={[['landscape', 'Landscape'], ['portrait', 'Portrait'], ['square', 'Square']]} />
        <Select label="Free and premium" value={get('price')} onChange={(v) => put('price', v)} options={[['free', 'Free'], ['premium', 'Premium']]} />
        <div role="group" aria-label="Colour" className="flex items-center gap-1 px-1">
          {COLOR_FAMILIES.map((c) => (
            <button key={c.id} type="button" aria-label={c.name} title={c.name} aria-pressed={get('color') === c.id} onClick={() => put('color', get('color') === c.id ? '' : c.id)} className={cx('size-6 rounded-full ring-1 ring-ink/15', get('color') === c.id && 'outline-2 outline-offset-2 outline-brand')} style={{ background: c.swatch }} />
          ))}
        </div>
        <Button size="sm" variant={get('saved') ? 'soft' : 'outline'} icon={Heart} aria-pressed={!!get('saved')} className="h-9" onClick={() => put('saved', get('saved') ? '' : '1')}>Favourites</Button>
        {filtered && <Button size="sm" variant="ghost" icon={X} className="h-9" onClick={() => setParams({})}>Clear</Button>}
        <div className="ml-auto"><Select label="Recommended" value={get('sort')} onChange={(v) => put('sort', v)} options={[['popular', 'Popular'], ['recent', 'Recently added']]} /></div>
      </div>

      {own.length > 0 && <section className="mb-8"><h2 className="mb-3 text-base font-semibold">{team ? 'Team templates' : 'Your templates'}</h2><DesignGrid designs={own} asTemplates /></section>}
      <p className="sr-only" role="status">{results.length} templates</p>
      {results.length ? <TemplateGrid templates={results} /> : (
        <EmptyState icon={SearchX} title={get('saved') && !favorites.length ? 'No favourites yet' : 'No templates match'} body={get('saved') && !favorites.length ? 'Select the heart on any template to keep it here.' : 'Try a shorter word, or remove a filter.'} action={<Button onClick={() => setParams({})}>Show all templates</Button>} />
      )}
    </>
  )
}
