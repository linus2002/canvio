import { Heart } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Modal } from '@/components/ui'
import { startFromTemplate } from '@/features/projects/actions'
import { useTemplatePreview } from '@/hooks'
import { useProfile } from '@/stores/profile'
import { cx } from '@/utils'
import { category } from './categories'
import type { Template } from './types'

function Preview({ template: t, page = 0, className }: { template: Template; page?: number; className?: string }) {
  const { width, height } = category(t.categoryId)
  const { ref, url } = useTemplatePreview(t, page)
  return (
    <div ref={ref} className={cx('overflow-hidden rounded-lg bg-ground ring-1 ring-ink/8', className)} style={{ aspectRatio: `${width}/${height}` }}>
      {url ? <img src={url} alt="" className="size-full" /> : <div className="size-full animate-pulse" style={{ background: t.colors[0], opacity: 0.35 }} />}
    </div>
  )
}

const TierNote = ({ tier }: { tier: Template['tier'] }) =>
  tier === 'premium' ? <span className="rounded-md bg-[#ffd3f1] text-[#1b1226] px-1.5 py-0.5 text-[11px] font-medium">Premium</span> : null

export function TemplateDetails({ template: t, onClose }: { template: Template; onClose: () => void }) {
  const go = useNavigate()
  const fav = useProfile((s) => s.favorites.includes(t.id))
  const [pages] = useState(() => t.build())
  const [page, setPage] = useState(0)
  const c = category(t.categoryId)
  return (
    <Modal title={t.name} width={880} onClose={onClose}>
      <div className="grid gap-6 md:grid-cols-[1fr_240px]">
        <div>
          <div className="grid place-items-center rounded-xl bg-ground p-5">
            <Preview template={t} page={page} className={c.height > c.width ? 'h-[min(56dvh,520px)]' : 'w-full'} />
          </div>
          {pages.length > 1 && (
            <Strip className="mt-3 flex gap-2 p-1">
              {pages.map((p, i) => (
                <button key={p.id} type="button" aria-label={`Page ${i + 1}, ${p.name}`} aria-current={i === page} onClick={() => setPage(i)} className={cx('w-24 shrink-0 rounded-lg', i === page && 'outline-2 outline-offset-2 outline-brand')}>
                  <Preview template={t} page={i} />
                </button>
              ))}
            </Strip>
          )}
        </div>
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-soft">{c.singular}<TierNote tier={t.tier} /></div>
          <dl className="space-y-2">
            {[['Size', c.size], ['Pages', String(pages.length)], ['Style', t.style]].map(([a, b]) => <div key={a} className="flex justify-between"><dt className="text-soft">{a}</dt><dd>{b}</dd></div>)}
            <div className="flex items-center justify-between"><dt className="text-soft">Colours</dt><dd className="flex gap-1">{t.colors.map((x) => <span key={x} className="size-5 rounded-full ring-1 ring-ink/15" style={{ background: x }} />)}</dd></div>
          </dl>
          {t.tier === 'premium' && <p className="rounded-lg bg-ground p-3 text-[13px] text-soft">No billing is connected yet, so premium templates are open to everyone in this version.</p>}
          <div className="space-y-2">
            <Button variant="primary" className="w-full" onClick={() => void startFromTemplate(go, t)}>Use this template</Button>
            <Button className="w-full" icon={({ size }) => <Heart size={size} className={fav ? 'fill-danger text-danger' : ''} />} onClick={() => useProfile.getState().toggleFavorite(t.id)}>{fav ? 'Saved to favourites' : 'Save to favourites'}</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function TemplateCard({ template: t, onOpen }: { template: Template; onOpen: (t: Template) => void }) {
  const fav = useProfile((s) => s.favorites.includes(t.id))
  return (
    <article className="group relative mb-6 break-inside-avoid">
      <button type="button" onClick={() => onOpen(t)} aria-label={`${t.name}, ${category(t.categoryId).singular}`} className="block w-full rounded-lg text-left transition-shadow hover:shadow-lift">
        <Preview template={t} />
      </button>
      <div className={cx('absolute right-2 top-2', !fav && 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}><IconButton
        icon={({ size }) => <Heart size={size} className={fav ? 'fill-danger text-danger' : ''} />} size={16} tip="none" label={fav ? `Remove ${t.name} from favourites` : `Save ${t.name} to favourites`}
        className="size-8 bg-card shadow-sm"
        onClick={() => useProfile.getState().toggleFavorite(t.id)}
      /></div>
      <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0"><h3 className="truncate text-[13px] font-medium">{t.name}</h3><p className="truncate text-xs text-soft">{category(t.categoryId).singular}</p></div>
        <TierNote tier={t.tier} />
      </div>
    </article>
  )
}

export function TemplateGrid({ templates, columns = 'columns-2 sm:columns-3 lg:columns-4 2xl:columns-5' }: { templates: Template[]; columns?: string }) {
  const [open, setOpen] = useState<Template | null>(null)
  return (
    <>
      <div className={cx('gap-4', columns)}>{templates.map((t) => <TemplateCard key={t.id} template={t} onOpen={setOpen} />)}</div>
      {open && <TemplateDetails template={open} onClose={() => setOpen(null)} />}
    </>
  )
}
