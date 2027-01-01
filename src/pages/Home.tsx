import { useWork } from '@/stores/work'
import { useTeam } from '@/stores/workspace'
import { ActivityList } from '@/features/online/happenings'
import { ArrowRight, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, IconButton } from '@/components/ui'
import { brandArtUrl } from '@/editor/elements/art'
import { startBlank } from '@/features/projects/actions'
import { DesignGrid } from '@/features/projects/DesignCard'
import { EMPTY_QUERY, searchTemplates } from '@/features/templates'
import { CATEGORIES } from '@/features/templates/categories'
import { STUDIOS, studioPicture } from '@/features/studios/studios'
import { TemplateGrid } from '@/features/templates/TemplateCard'
import { useTitle } from '@/hooks'
import { useActiveBrandKit } from '@/stores/library'
import { useProfile } from '@/stores/profile'
import { useUi } from '@/stores/ui'
import { timeAgo } from '@/utils'

function Section({ title, to, link, children }: { title: string; to?: string; link?: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {to && <Link to={to} className="inline-flex items-center gap-1 rounded text-[13px] font-medium text-brand-deep hover:underline">{link ?? 'See all'}<ArrowRight size={14} /></Link>}
      </div>
      {children}
    </section>
  )
}

/** Each opens a studio's start page, with blank sizes, templates, earlier projects and import. */
function StudioGrid() {
  return (
    <nav aria-label="Studios" className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 xl:grid-cols-6">
      {STUDIOS.map((s) => (
        <Link key={s.id} to={`/studio/${s.id}`} className="group flex flex-col rounded-2xl bg-ground px-3.5 pb-4 pt-4 transition-shadow duration-200 hover:shadow-lift">
          <img src={studioPicture(s)} alt="" width={88} height={88} loading="lazy" decoding="async" className="mx-auto size-20 transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:transform-none sm:size-22" />
          <span className="mt-3 text-[11px] font-medium" style={{ color: s.ink }}>{s.name}</span>
          <span className="mt-0.5 text-balance text-[13px] font-semibold leading-snug">{s.title}</span>
          <span className="mt-1 text-[11px] leading-normal text-soft">{s.line}</span>
        </Link>
      ))}
    </nav>
  )
}

/** Each opens a blank page of that size. The objects have the shape of the format they stand for. */
function SizeShelf() {
  const go = useNavigate()
  const setCreateOpen = useUi((s) => s.setCreateOpen)
  // The row has no scrollbar, so the arrows are the way along it for a plain mouse.
  const row = useRef<HTMLUListElement>(null)
  const [ends, setEnds] = useState({ start: true, end: false })
  const look = () => {
    const el = row.current
    if (!el) return
    const start = el.scrollLeft < 2, end = el.scrollLeft + el.clientWidth > el.scrollWidth - 2
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }))
  }
  useEffect(() => { look(); window.addEventListener('resize', look); return () => window.removeEventListener('resize', look) }, [])
  const slide = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <div className="-mx-4 mt-10 border-b border-line sm:-mx-8">
      <div className="mb-3 flex items-center justify-between px-4 sm:px-8">
        <h2 className="text-base font-semibold">Start from a size</h2>
        <div className="flex gap-1">
          <IconButton icon={ChevronLeft} label="Earlier sizes" disabled={ends.start} onClick={() => slide(-1)} />
          <IconButton icon={ChevronRight} label="More sizes" disabled={ends.end} onClick={() => slide(1)} />
        </div>
      </div>
      <ul ref={row} onScroll={look} className="flex gap-2.5 overflow-x-auto px-4 pb-5 [scrollbar-width:none] sm:gap-3 sm:px-8 [&::-webkit-scrollbar]:hidden">
        {CATEGORIES.map((c) => (
          <li key={c.id} className="flex shrink-0">
            <button type="button" title={c.hint} onClick={() => (c.id === 'custom' ? setCreateOpen(true) : void startBlank(go, c.id))} className="group flex w-32 flex-col items-center rounded-2xl bg-ground px-2.5 pb-3.5 pt-3.5 text-center transition-shadow duration-200 hover:shadow-lift">
              <img src={`/brand/sizes/${c.id}.webp`} alt="" width={80} height={80} loading="lazy" decoding="async" className="size-20 transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:transform-none" />
              <span className="mt-2.5 text-balance text-[13px] font-semibold leading-snug">{c.name}</span>
              <span className="mt-0.5 text-[11px] text-soft">{c.size}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const greeting = () => {
  const h = new Date().getHours()
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function Home() {
  useTitle('')
  const go = useNavigate()
  const [q, setQ] = useState('')
  const { designs, folders, activity } = useWork(), team = useTeam()
  const kit = useActiveBrandKit()
  const name = useProfile((s) => s.name)
  const uses = useProfile((s) => s.templateUses)
  const setCreateOpen = useUi((s) => s.setCreateOpen)
  const live = designs.filter((d) => !d.trashedAt)
  const starred = live.filter((d) => d.starred)
  const recentCategories = useMemo(() => [...new Set(live.map((d) => d.categoryId))].slice(0, 3), [designs])
  const picks = useMemo(() => searchTemplates(EMPTY_QUERY, uses, recentCategories).slice(0, 10), [uses, recentCategories])

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight">{greeting()}{name && `, ${name.split(' ')[0]}`}</h1>
          <p className="mt-0.5 text-[13px] text-soft">Choose what to make, or search for a template.</p>
        </div>
        <form role="search" className="flex w-full max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); void go(`/templates?q=${encodeURIComponent(q.trim())}`) }}>
          <label className="relative flex-1">
            <span className="sr-only">Search templates</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
            <input className="field h-9 pl-9" placeholder="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <Button type="submit" variant="soft">Search</Button>
        </form>
      </div>

      <StudioGrid />
      <SizeShelf />

      {live.length > 0 ? (
        <Section title={team ? 'Recent team projects' : 'Recent designs'} to="/projects"><DesignGrid designs={live.slice(0, 8)} /></Section>
      ) : (
        <div className="mt-10 flex flex-wrap items-center gap-6 rounded-2xl bg-brand-tint px-6 py-6">
          <img src={brandArtUrl('palette')} alt="" className="h-20" />
          <div className="min-w-56 flex-1">
            <h2 className="font-semibold">{team ? `${team.name} has no projects yet` : 'Your first design is a click away'}</h2>
            <p className="mt-1 text-sm text-soft">{team ? 'What is made here is shared with everyone in the team.' : 'Everything you make is saved in this browser as you work. No account needed.'}</p>
          </div>
          {(!team || team.can.includes('create')) && <Button variant="primary" onClick={() => setCreateOpen(true)}>Create a design</Button>}
        </div>
      )}

      <Section title="Recommended templates" to="/templates" link="Browse all templates">
        <TemplateGrid templates={picks} />
      </Section>

      {starred.length > 0 && <Section title="Starred" to="/starred"><DesignGrid designs={starred.slice(0, 4)} /></Section>}

      <div className="grid gap-x-10 lg:grid-cols-2">
        <Section title="Folders" to="/projects" link="Open projects">
          {folders.length ? (
            <ul className="grid grid-cols-2 gap-3">
              {folders.slice(0, 6).map((f) => (
                <li key={f.id}><Link to={`/projects/${f.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-ground"><span className="size-9 shrink-0 rounded-lg" style={{ background: f.color }} /><span className="min-w-0"><span className="block truncate text-sm font-medium">{f.name}</span><span className="text-xs text-soft">{live.filter((d) => d.folderId === f.id).length} designs</span></span></Link></li>
              ))}
            </ul>
          ) : <p className="rounded-xl border border-dashed border-field p-5 text-sm text-soft">Folders keep related designs together. Make one from {team ? 'Team projects' : 'Your projects'}.</p>}
        </Section>
        <Section title="Brand kit" to="/brand" link="Edit brand kit">
          {kit && (
            <div className="rounded-xl border border-line p-4">
              <p className="text-sm font-medium">{kit.name}</p>
              <div className="mt-3 flex h-12 overflow-hidden rounded-lg ring-1 ring-ink/10">{kit.colors.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</div>
              <p className="mt-3 text-[13px] text-soft">Headings in {kit.fonts.heading}, body in {kit.fonts.body}</p>
            </div>
          )}
        </Section>
      </div>

      {team && <Section title="Team activity" to={`/team/${team.id}/activity`}><div className="rounded-xl border border-line px-4"><ActivityList key={team.id} path={`/teams/${team.id}/activity`} teamId={team.id} short /></div></Section>}
      {activity.length > 0 && (
        <Section title="Recent activity">
          <ul className="divide-y divide-line rounded-xl border border-line">
            {activity.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"><span className="min-w-0 truncate"><span className="text-soft">{a.action}</span> {a.title}</span><span className="shrink-0 text-xs text-soft">{timeAgo(a.at)}</span></li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

