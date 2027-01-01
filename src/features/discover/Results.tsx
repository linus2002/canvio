import { Info, Loader2, Pause, Play } from 'lucide-react'
import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { dragProps } from '@/editor/elements/insert'
import { cx } from '@/utils'
import type { Feed } from './feed'
import { MANY, rowsNear, useWindowed } from './near'
import { Preview } from './Preview'
import { putToUse } from './place'
import { clock, playSound, usePlaying } from './player'
import type { Found, FoundType } from './types'

/** The smallest a tile gets. As many as fit are put side by side, so a wider panel shows more. */
const CELL: Record<FoundType, number> = { icon: 58, shape: 62, sticker: 84, frame: 76, graphic: 96, illustration: 96, background: 96, chart: 96, mockup: 96, diagram: 136, photo: 140, video: 140, audio: 0 }
const canDrag = (f: Found) => (f.insert ? dragProps(f.insert) : dragProps({ type: 'found', id: f.id }))

export const TIER = { free: 'Free', premium: 'Premium', subscription: 'Subscription', licensed: 'Own licence' } as const

export const Tile = memo(function Tile({ f, onInfo, style, className }: { f: Found; onInfo: (f: Found) => void; style?: React.CSSProperties; className?: string }) {
  const [busy, setBusy] = useState(false), picture = f.type === 'photo' || f.type === 'video'
  const add = async () => { if (busy) return; setBusy(true); await putToUse(f); setBusy(false) }
  return (
    <div className={cx('group relative min-w-0', className)} style={style}>
      <button type="button" aria-label={`Add ${f.name}`} aria-busy={busy} title={f.name} onClick={() => void add()} {...canDrag(f)} className={cx('block size-full overflow-hidden rounded-lg', !picture && 'paper tile p-2', picture || ['graphic', 'illustration', 'sticker', 'chart', 'diagram', 'mockup', 'background'].includes(f.type) ? 'bg-ground hover:bg-stage' : 'hover:bg-ground')}>
        <Preview f={f} className={picture ? 'transition-opacity group-hover:opacity-90' : ''} />
        {busy && <span className="absolute inset-0 grid place-items-center rounded-lg bg-card/70"><Loader2 size={18} className="animate-spin text-brand" /></span>}
      </button>
      {f.duration !== undefined && <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-shade/75 px-1.5 text-[11px] text-white">{clock(f.duration)}</span>}
      {f.moving && <span title="Moves" className="pointer-events-none absolute bottom-1 left-1 grid size-[18px] place-items-center rounded bg-card/95 text-soft shadow-sm ring-1 ring-ink/10"><Play size={10} aria-hidden /><span className="sr-only">Moves</span></span>}
      {f.tier && f.tier !== 'free' && <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-shade/75 px-1.5 text-[11px] text-white">{TIER[f.tier]}</span>}
      <button type="button" aria-label={`About ${f.name}`} title="Details" onClick={() => onInfo(f)} className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded-md bg-card/95 text-soft opacity-0 shadow-sm ring-1 ring-ink/10 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><Info size={13} /></button>
    </div>
  )
})

const Sound = memo(function Sound({ f, onInfo }: { f: Found; onInfo: (f: Found) => void }) {
  const on = usePlaying() === f.id, [busy, setBusy] = useState(false), more = useId()
  return (
    <li className="group flex h-[50px] items-center gap-2 rounded-lg p-1 hover:bg-ground">
      <button type="button" aria-label={`${on ? 'Stop' : 'Play'} ${f.name}`} onClick={() => void playSound(f)} className={cx('grid size-9 shrink-0 place-items-center rounded-full', on ? 'bg-brand text-white' : 'bg-brand-tint text-brand-deep')}>{on ? <Pause size={15} /> : <Play size={15} />}</button>
      <div className="relative min-w-0 flex-1 py-1">
        <button type="button" aria-label={`Add ${f.name}`} aria-describedby={more} aria-busy={busy} onClick={() => { setBusy(true); void putToUse(f).finally(() => setBusy(false)) }} className="block w-full truncate rounded text-left text-[13px] after:absolute after:inset-0">{f.name}</button>
        <span id={more} className="block truncate text-xs text-soft">{[busy ? 'Adding' : clock(f.duration), f.author].filter(Boolean).join(' · ')}</span>
      </div>
      <button type="button" aria-label={`About ${f.name}`} title="Details" onClick={() => onInfo(f)} className="grid size-8 shrink-0 place-items-center rounded-md text-soft hover:bg-raise hover:text-ink"><Info size={15} /></button>
    </li>
  )
})

const GAP = 8
/** Pictures keep their own shape. Each goes to the shortest column, so what is already there stays put when more arrives. */
function Wall({ items, onInfo }: { items: Found[]; onInfo: (f: Found) => void }) {
  const ref = useRef<HTMLDivElement>(null), long = items.length > MANY, { width, from, to } = useWindowed(ref, long), n = Math.max(2, Math.floor((width + GAP) / 148)), wide = (width - GAP * (n - 1)) / n
  const columns = useMemo(() => {
    const cols = Array.from({ length: n }, () => ({ h: 0, list: [] as { f: Found; top: number; high: number }[] }))
    if (wide > 0) for (const f of items) { const c = cols.reduce((a, b) => (b.h < a.h - 1 ? b : a)), high = wide / ratio(f); c.list.push({ f, top: c.h, high }); c.h += high + GAP }
    return cols
  }, [items, n, wide])
  return (
    <div ref={ref} className="flex min-h-px items-start gap-2">{columns.map((c, i) => {
      const some = long ? c.list.filter((x) => x.top < to && x.top + x.high > from) : c.list
      return <div key={i} className="relative min-w-0 flex-1" style={{ height: Math.max(0, c.h - GAP) }}>{some.map((x) => <Tile key={x.f.id} f={x.f} onInfo={onInfo} className="!absolute inset-x-0" style={{ top: x.top, height: x.high }} />)}</div>
    })}</div>
  )
}
const ratio = (f: Found) => Math.min(2.2, Math.max(0.55, (f.width ?? 4) / (f.height ?? 3)))

function Sounds({ items, onInfo }: { items: Found[]; onInfo: (f: Found) => void }) {
  const ref = useRef<HTMLUListElement>(null), { from, to } = useWindowed(ref, items.length > MANY), { first, last, above, below } = items.length > MANY ? rowsNear(items.length, 50, from, to) : { first: 0, last: items.length, above: 0, below: 0 }
  return <ul ref={ref} className="-mx-1" style={{ paddingTop: above, paddingBottom: below }}>{items.slice(first, last).map((f) => <Sound key={f.id} f={f} onInfo={onInfo} />)}</ul>
}

/** Squares in rows. */
function Squares({ items, type, onInfo }: { items: Found[]; type: FoundType; onInfo: (f: Found) => void }) {
  const ref = useRef<HTMLDivElement>(null), long = items.length > MANY, { width, from, to } = useWindowed(ref, long)
  const across = Math.max(1, Math.floor((width + 6) / (CELL[type] + 6))), high = (width - 6 * (across - 1)) / across + 6
  const near = long && width ? rowsNear(Math.ceil(items.length / across), high, from, to) : null
  return (
    <div ref={ref} style={near ? { paddingTop: near.above, paddingBottom: near.below } : undefined}>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${CELL[type]}px, 1fr))` }}>{(near ? items.slice(near.first * across, near.last * across) : items).map((f) => <Tile key={f.id} f={f} onInfo={onInfo} className="aspect-square" />)}</div>
    </div>
  )
}

export function Items({ items, type, onInfo }: { items: Found[]; type: FoundType; onInfo: (f: Found) => void }) {
  if (type === 'audio') return <Sounds items={items} onInfo={onInfo} />
  if (type === 'photo' || type === 'video') return <Wall items={items} onInfo={onInfo} />
  return <Squares items={items} type={type} onInfo={onInfo} />
}

/** What a library could not do, in its own words, with a way to ask again. */
export function Problems({ feed }: { feed: Feed }) {
  return feed.state.problems.map(({ provider, message }) => (
    <div key={provider.id} role="status" className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-ground px-3 py-2 text-[13px]"><span>{message}</span><button type="button" className="shrink-0 rounded text-brand-deep hover:underline" onClick={() => void feed.more(12)}>Try again</button></div>
  ))
}

export const Waiting = ({ type, many = 6 }: { type: FoundType; many?: number }) => (
  <div aria-hidden className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${CELL[type] || 200}px, 1fr))` }}>{Array.from({ length: many }, (_, i) => <div key={i} className={cx('animate-pulse rounded-lg bg-ground', type === 'audio' ? 'h-11' : 'aspect-square')} />)}</div>
)

/** A list that goes on as long as there is more and somebody scrolls. */
export function Endless({ feed, type, onInfo }: { feed: Feed; type: FoundType; onInfo: (f: Found) => void }) {
  const end = useRef<HTMLDivElement>(null), { items, loading, done, problems } = feed.state, stuck = problems.length > 0
  useEffect(() => {
    if (done || loading || stuck || !items.length || !end.current) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void feed.more(12) }, { root: end.current.closest('[data-scroll]'), rootMargin: '700px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [feed, items.length, done, loading, stuck])
  return (
    <>
      <Items items={items} type={type} onInfo={onInfo} />
      {loading && <div className={items.length ? 'mt-2' : ''}><Waiting type={type} many={items.length ? 3 : 9} /></div>}
      <Problems feed={feed} />
      <div ref={end} className="h-px" />
      {done && items.length > 24 && <p className="pt-4 text-center text-xs text-soft">That is everything</p>}
    </>
  )
}
