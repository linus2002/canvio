import { Heart, Play } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState, IconButton } from '@/components/ui'
import { PanelSearch } from '@/editor/sidebar/parts'
import { useNear, usePageThumb } from '@/hooks'
import { useProfile } from '@/stores/profile'
import type { PageDoc } from '@/types'
import { cx } from '@/utils'
import { startFromPlay } from './startFromPlay'
import { PLAY_GROUPS, PLAY_TEMPLATES, favoriteId, type PlayTemplate } from './templates'

const PlayDialog = lazy(() => import('./PlayDialog'))
/** One picture per template for as long as CANVIO is open: pages are remembered by what they are, not by what is on them. */
const firsts = new Map<string, PageDoc>()
const firstOf = (t: PlayTemplate): PageDoc => { let p = firsts.get(t.id); if (!p) { p = t.build()[0]; firsts.set(t.id, p) } return p }

function Face({ t }: { t: PlayTemplate }) {
  const [ref, near] = useNear<HTMLSpanElement>('200px'), url = usePageThumb(firstOf(t), t.width, t.height, 0, near)
  return <span ref={ref} aria-hidden className="grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-line bg-ground p-2 transition group-hover:border-brand group-hover:shadow-lift">{url ? <img src={url} alt="" className="max-h-full max-w-full rounded-md" style={{ aspectRatio: `${t.width}/${t.height}`, height: t.height > t.width ? '100%' : undefined }} /> : <span className="h-3/4 w-3/4 animate-pulse rounded-md bg-line" />}</span>
}

export function TemplateShelf() {
  const go = useNavigate(), [q, setQ] = useState(''), [group, setGroup] = useState(''), [busy, setBusy] = useState(''), [look, setLook] = useState<PlayTemplate | null>(null), favorites = useProfile((s) => s.favorites), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = PLAY_TEMPLATES.filter((t) => (!group || (group === 'saved' ? favorites.includes(favoriteId(t)) : t.group === group)) && words.every((w) => `${t.name} ${t.group} ${t.about} ${t.words}`.toLowerCase().includes(w)))
  const begin = (t: PlayTemplate) => { setLook(null); setBusy(t.id); void startFromPlay(go, t).finally(() => setBusy('')) }
  const sample = useMemo(() => look && { title: look.name, pages: look.build(), base: { width: look.width, height: look.height, play: look.play } }, [look])
  return (
    <section className="mt-9" aria-label="Templates">
      <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="mr-auto text-base font-semibold">Start from a template</h2>
        <label><span className="sr-only">Kind of template</span><select className="field w-auto max-w-full" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All kinds</option><option value="saved">Your favorites</option>{PLAY_GROUPS.map((g) => <option key={g}>{g}</option>)}</select></label>
        <div className="w-full sm:w-56 [&>*]:mb-0"><PanelSearch value={q} onChange={setQ} placeholder="Search templates" /></div>
      </div>
      {shown.length ? <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{shown.map((t) => { const fav = favorites.includes(favoriteId(t)); return (
        <li key={t.id} className="group relative">
          <button type="button" disabled={!!busy} onClick={() => begin(t)} className="block w-full rounded-xl text-left"><Face t={t} /><span className="mt-1.5 block truncate px-0.5 text-[13px] font-medium"><span className="sr-only">Use the template </span>{busy === t.id ? 'Opening' : t.name}</span><span className="block px-0.5 text-xs text-soft">{t.about}</span></button>
          <span className="absolute right-1.5 top-1.5 flex gap-1"><IconButton icon={Play} size={14} tip="none" label={`Try ${t.name}`} className="size-8 border border-line bg-card" onClick={() => setLook(t)} /><IconButton icon={({ size }) => <Heart size={size} className={cx(fav && 'fill-danger text-danger')} />} size={14} tip="none" label={fav ? `Remove ${t.name} from favorites` : `Save ${t.name}`} className="size-8 border border-line bg-card" onClick={() => useProfile.getState().toggleFavorite(favoriteId(t))} /></span>
        </li>) })}</ul>
        : <EmptyState icon={Heart} title={group === 'saved' && !q ? 'No favorites yet' : 'No template matches'} body={group === 'saved' && !q ? 'Use the heart on a template to find it here.' : 'Try another word or another kind.'} />}
      {look && sample && <Suspense fallback={null}><PlayDialog sample={{ ...sample, onUse: () => begin(look) }} onClose={() => setLook(null)} /></Suspense>}
    </section>
  )
}
