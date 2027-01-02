import { ChevronLeft, ChevronRight, Ellipsis, Plus, Repeat as RepeatIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PLATFORMS, PLATFORM_IDS, clock, type PlatformId } from '../../../shared/social.mjs'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Menu, MenuItem, Modal, Popover, Segmented } from '@/components/ui'
import { useAct } from '@/features/online/parts'
import { useSocial, usePostActions, usePosts } from './store'
import { toast } from '@/stores/ui'
import { cx } from '@/utils'
import { MediaThumb, Pick, PlatformMark, STATUS, StatusBadge, nameOf, Stale } from './parts'
import { Marks } from './PostRow'
import { addDays, addMonths, coming, dayKey, dayName, dayOf, firstWeekday, showCalendarDay, showMoment, showShort, startOf, weekStart, weekday, zoneName, type Day } from './time'
import { WhenFields, type Timing } from './When'
import type { Post, PostStatus } from './types'

type View = 'month' | 'week' | 'day'
interface Item { post: Post; at: number; ghost?: boolean }
const timeOf = (p: Post): number => p.publishedAt ?? p.publishAt ?? 0
const canMove = (p: Post): boolean => p.status === 'draft' || p.status === 'scheduled'

function Chip({ item, zone, wide, drag, onHold, onMove }: { item: Item; zone: string; wide?: boolean; drag: boolean; onHold: (p: Post | null) => void; onMove: (p: Post) => void }) {
  const { post, at, ghost } = item, s = STATUS[post.status], free = drag && !ghost && canMove(post)
  const body = <><s.icon size={13} className="shrink-0" style={{ color: s.ink }} /><span className="shrink-0 tabular-nums text-soft">{showShort(at, zone)}</span><span className="min-w-0 flex-1 truncate">{nameOf(post)}</span>{post.repeat && <RepeatIcon size={12} className="shrink-0 text-soft" aria-label="Repeats" />}{wide && <Marks post={post} size={16} />}</>
  return (
    <div className="group relative" data-chip={post.id} data-ghost={ghost || undefined}>
      <Link to={`/social/post/${post.id}`} draggable={free} title={`${s.label}: ${nameOf(post)}, ${showMoment(at, zone)}${ghost ? ' (repeats)' : ''}`} aria-label={`${ghost ? 'Coming repeat' : s.label}: ${showShort(at, zone)} ${nameOf(post)}, ${showMoment(at, zone)}`}
        onDragStart={(e) => { e.dataTransfer.setData('text/plain', nameOf(post)); e.dataTransfer.effectAllowed = 'move'; onHold(post) }} onDragEnd={() => onHold(null)} onClick={(e) => e.stopPropagation()}
        className={cx('flex items-center gap-1.5 rounded-md border-l-[3px] py-1 pl-1.5 pr-1.5 text-xs', free && 'cursor-grab group-focus-within:pr-6 group-hover:pr-6', ghost && 'border-dashed opacity-65')} style={{ background: s.tint, borderColor: s.line }}>{body}</Link>
      {free && <button type="button" aria-label={`Move ${nameOf(post)}`} title="Move to another time" onClick={(e) => { e.stopPropagation(); onMove(post) }} className="absolute right-0.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-soft opacity-0 hover:bg-raise focus-visible:opacity-100 group-hover:opacity-100"><Ellipsis size={13} /></button>}
    </div>
  )
}

function MoveDialog({ post, zone, onClose, onDone }: { post: Post; zone: string; onClose: () => void; onDone: (t: Timing) => Promise<boolean> }) {
  const [t, setT] = useState<Timing>({ publishAt: post.publishAt, zone: post.publishAt ? post.zone : zone, repeat: post.repeat }), [busy, setBusy] = useState(false)
  return <Modal title={`Move "${nameOf(post)}"`} width={540} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !t.publishAt} onClick={() => { setBusy(true); void onDone(t).then((ok) => { setBusy(false); if (ok) onClose() }) }}>Move</Button></>}><WhenFields value={t} onChange={setT} repeats={false} /></Modal>
}

export default function CalendarPage({ campaign: only }: { campaign?: string }) {
  const { zone, campaigns, may } = useSocial(), actions = usePostActions(), go = useNavigate(), [q, setQ] = useSearchParams(), [, act] = useAct()
  const view = (['month', 'week', 'day'] as const).find((v) => v === q.get('view')) ?? 'month', today = dayOf(Date.now(), zone), given = /^(\d{4})-(\d\d)-(\d\d)$/.exec(q.get('day') ?? ''), day: Day = given ? { year: +given[1], month: +given[2], day: +given[3] } : today
  const [platform, setPlatform] = useState(''), [campaign, setCampaign] = useState(''), [status, setStatus] = useState(''), [held, setHeld] = useState<Post | null>(null), [over, setOver] = useState(''), [moving, setMoving] = useState<Post | null>(null)
  const set = (v: View, d: Day) => setQ((x) => { x.set('view', v); x.set('day', dayKey(d)); return x }, { replace: true })

  const first = view === 'month' ? weekStart({ ...day, day: 1 }) : view === 'week' ? weekStart(day) : day
  const rows = view === 'month' ? Math.ceil((((weekday({ ...day, day: 1 }) - firstWeekday() + 7) % 7) + new Date(Date.UTC(day.year, day.month, 0)).getUTCDate()) / 7) : 1, n = view === 'month' ? rows * 7 : view === 'week' ? 7 : 1
  const from = startOf(first, zone), to = startOf(addDays(first, n), zone), wanted = only ?? campaign
  const inRange = usePosts({ from, to, campaign: wanted, size: 500 }), repeating = usePosts({ status: 'scheduled', campaign: wanted, size: 500, sort: 'soon' }), drafts = usePosts({ status: 'draft', campaign: wanted, size: 100 }, may('create'))
  const fits = (p: Post) => (!platform || p.targets.some((t) => t.platform === platform)) && (!status || p.status === status)
  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>(), put = (i: Item) => { const k = dayKey(dayOf(i.at, zone)); m.set(k, [...(m.get(k) ?? []), i]) }
    for (const p of inRange.posts ?? []) if (fits(p)) put({ post: p, at: timeOf(p) })
    for (const p of repeating.posts ?? []) if (fits(p)) for (const at of coming(p, to)) if (at >= from) put({ post: p, at, ghost: true })
    for (const l of m.values()) l.sort((a, b) => a.at - b.at)
    return m
  }, [inRange.posts, repeating.posts, zone, from, to, platform, status]) // eslint-disable-line react-hooks/exhaustive-deps
  const loose = (drafts.posts ?? []).filter((p) => !p.publishAt && fits(p))

  const place = async (post: Post, t: Timing): Promise<boolean> => {
    if (!t.publishAt) return false
    if (t.publishAt < Date.now()) { toast('This time has passed. Choose a later one.', 'error'); return false }
    const draft = post.status === 'draft', body = { publishAt: t.publishAt, zone: t.zone }
    const ok = await act(() => (draft ? actions.change(post.id, body) : actions.act(post.id, 'schedule', body)))
    if (ok) {
      if (draft && may('publish') && post.targets.length) toast(`Date set to ${showMoment(t.publishAt, t.zone)}. It is still a draft`, 'info', { label: 'Schedule it', run: () => void act(() => actions.act(post.id, 'schedule'), 'Planned') })
      else toast(`${draft ? 'Date set to' : 'Moved to'} ${showMoment(t.publishAt, t.zone)}`, 'success')
      inRange.reload(); drafts.reload(); repeating.reload()
    }
    return ok
  }
  /** On another day a post keeps its time. In the week and day views the hour is the one it was dropped on. */
  const drop = (d: Day, hour?: number) => {
    const p = held
    setHeld(null); setOver('')
    if (!p) return
    const c = p.publishAt ? clock(p.publishAt, zone) : { hour: 9, minute: 0 }
    void place(p, { publishAt: startOf(d, zone, hour ?? c.hour, hour === undefined || hour === c.hour ? c.minute : 0), zone, repeat: p.repeat })
  }
  const create = (d: Day, hour?: number) => { const at = startOf(d, zone, hour ?? 9); if (may('create') && at + (hour === undefined ? 15 : 1) * 3_600_000 > Date.now()) void go(`/social/new?at=${Math.max(at, Math.ceil((Date.now() + 60_000) / 3_600_000) * 3_600_000)}${wanted ? `&campaign=${wanted}` : ''}`); else if (may('create')) toast('That time has passed. Choose a later one.') }
  const zoneProps = (key: string, d: Day, hour?: number) => ({ onDragOver: (e: React.DragEvent) => { if (held) { e.preventDefault(); setOver(key) } }, onDragLeave: () => setOver((o) => (o === key ? '' : o)), onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(d, hour) } })
  const chip = (i: Item, wide?: boolean) => <Chip key={`${i.post.id}${i.at}`} item={i} zone={zone} wide={wide} drag={i.post.status === 'draft' ? may('create') : may('publish')} onHold={setHeld} onMove={setMoving} />
  const title = view === 'month' ? showCalendarDay({ ...day, day: 1 }, { month: 'long', year: 'numeric' }) : view === 'week' ? `${showCalendarDay(first, { day: 'numeric', month: 'short' })} to ${showCalendarDay(addDays(first, 6), { day: 'numeric', month: 'short', year: 'numeric' })}` : showCalendarDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const step = (dir: number) => set(view, view === 'month' ? addMonths(day, dir) : addDays(day, dir * (view === 'week' ? 7 : 1))), days = Array.from({ length: n }, (_, i) => addDays(first, i))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <IconButton icon={ChevronLeft} label={`Previous ${view}`} onClick={() => step(-1)} /><IconButton icon={ChevronRight} label={`Next ${view}`} onClick={() => step(1)} />
        {only ? <h2 aria-live="polite" className="mr-2 font-semibold">{title}</h2> : <h1 aria-live="polite" className="mr-2 text-xl font-semibold">{title}</h1>}
        <Button size="sm" className="h-9" onClick={() => set(view, today)}>Today</Button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Pick label="Platform" value={platform} onChange={setPlatform} options={[['', 'Every platform'], ...PLATFORM_IDS.map((p: PlatformId): [string, string] => [p, PLATFORMS[p].name])]} />
          {!only && <Pick label="Campaign" value={campaign} onChange={setCampaign} options={[['', 'Every campaign'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} />}
          <Pick label="Status" value={status} onChange={setStatus} options={[['', 'Every status'], ...(Object.keys(STATUS) as PostStatus[]).map((s): [string, string] => [s, STATUS[s].label])]} />
          <Segmented label="View" value={view} onChange={(v) => set(v, day)} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }]} />
        </div>
      </div>
      <div className={cx('grid items-start gap-4', loose.length > 0 && 'xl:grid-cols-[minmax(0,1fr)_220px]')}>
        <Strip className="flex rounded-2xl border border-line bg-card"><div className="grow basis-full">
          {view === 'month' ? (
            <table className="w-full min-w-[760px] table-fixed border-collapse" aria-label={title}>
              <thead><tr>{days.slice(0, 7).map((d) => <th key={dayKey(d)} scope="col" className="border-b border-line px-2 py-2 text-left text-xs font-medium text-soft">{dayName(weekday(d)).slice(0, 3)}</th>)}</tr></thead>
              <tbody>{Array.from({ length: rows }, (_, r) => <tr key={r}>{days.slice(r * 7, r * 7 + 7).map((d) => {
                const k = dayKey(d), list = byDay.get(k) ?? [], now = k === dayKey(today), past = startOf(addDays(d, 1), zone) < Date.now()
                return (
                  <td key={k} data-day={k} {...zoneProps(k, d)} onClick={() => create(d)} className={cx('group/day h-32 border-b border-r border-line p-1.5 align-top last:border-r-0', d.month !== day.month && 'bg-ground/60', !past && may('create') && 'cursor-pointer', over === k && 'bg-brand-tint')}>
                    <div className="mb-1 flex items-center justify-between"><button type="button" aria-label={`Open ${showCalendarDay(d, { day: 'numeric', month: 'long' })}`} aria-current={now ? 'date' : undefined} onClick={(e) => { e.stopPropagation(); set('day', d) }} className={cx('grid size-6 place-items-center rounded-full text-xs tabular-nums hover:bg-ground', now ? 'bg-brand font-semibold text-white hover:bg-brand' : d.month !== day.month && 'text-soft')}>{d.day}</button>{!past && may('create') && <button type="button" aria-label={`Create a post on ${showCalendarDay(d, { day: 'numeric', month: 'long' })}`} onClick={(e) => { e.stopPropagation(); create(d) }} className="grid size-6 place-items-center rounded text-soft opacity-0 hover:bg-ground focus-visible:opacity-100 group-hover/day:opacity-100"><Plus size={14} /></button>}</div>
                    <div className="space-y-1">{list.slice(0, list.length > 3 ? 2 : 3).map((i) => chip(i))}{list.length > 3 && <Popover width={300} panelClass="p-3" trigger={({ open, toggle }) => <button type="button" aria-expanded={open} className="rounded px-1.5 text-xs font-medium text-brand-deep hover:underline" onClick={(e) => { e.stopPropagation(); toggle() }}>{list.length - 2} more</button>}><h3 className="mb-2 text-[13px] font-medium">{showCalendarDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3><div className="space-y-1" onClick={(e) => e.stopPropagation()}>{list.map((i) => chip(i, true))}</div></Popover>}</div>
                  </td>
                )
              })}</tr>)}</tbody>
            </table>
          ) : (
            <table className={cx('w-full table-fixed border-collapse', view === 'week' && 'min-w-[860px]')} aria-label={title}>
              <thead><tr><th className="w-16 border-b border-line"><span className="sr-only">Hour</span></th>{days.map((d) => <th key={dayKey(d)} scope="col" className="border-b border-l border-line px-2 py-2 text-left text-xs font-medium"><button type="button" className={cx('rounded px-1.5 py-0.5', dayKey(d) === dayKey(today) ? 'bg-brand text-white' : 'hover:bg-ground')} onClick={() => set('day', d)}>{showCalendarDay(d, { weekday: 'short', day: 'numeric' })}</button></th>)}</tr></thead>
              <tbody>{Array.from({ length: 24 }, (_, h) => <tr key={h}><th scope="row" className="border-b border-line px-2 pt-1 whitespace-nowrap text-right align-top text-xs font-normal text-soft">{showShort(startOf(days[0], zone, h), zone)}</th>{days.map((d) => { const k = `${dayKey(d)}-${h}`, list = (byDay.get(dayKey(d)) ?? []).filter((i) => clock(i.at, zone).hour === h); return <td key={k} data-slot={k} {...zoneProps(k, d, h)} onClick={() => create(d, h)} className={cx('h-11 border-b border-l border-line p-1 align-top', may('create') && 'cursor-pointer hover:bg-ground/70', over === k && 'bg-brand-tint')}><div className="space-y-1">{list.map((i) => chip(i, view === 'day'))}</div></td> })}</tr>)}</tbody>
            </table>
          )}
        </div></Strip>
        {loose.length > 0 && (
          <aside aria-label="Drafts without a date" className="rounded-2xl border border-line bg-card p-3.5"><h2 className="text-sm font-semibold">Drafts without a date</h2><p className="mb-3 mt-0.5 text-xs text-soft">Drag one onto a day, or use its menu.</p>
            <ul className="thin-scroll max-h-[70dvh] space-y-2 overflow-y-auto">{loose.map((p) => <li key={p.id} data-loose={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', nameOf(p)); e.dataTransfer.effectAllowed = 'move'; setHeld(p) }} onDragEnd={() => setHeld(null)} className="flex cursor-grab items-center gap-2 rounded-lg border border-line p-1.5">{p.media.length > 0 && <MediaThumb media={p.media[0]} className="size-9 rounded" />}<Link to={`/social/post/${p.id}`} draggable={false} className="line-clamp-2 min-w-0 flex-1 break-words text-xs hover:underline">{nameOf(p)}</Link><Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} size={14} className="size-7" tip="none" label={`More for ${nameOf(p)}`} aria-expanded={open} onClick={toggle} />}><MenuItem onSelect={() => setMoving(p)}>Set a date</MenuItem><MenuItem onSelect={() => void go(`/social/post/${p.id}`)}>Edit</MenuItem></Menu></li>)}</ul>
          </aside>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-soft"><span className="mr-1">Shown in {zoneName(zone)}.</span>{(Object.keys(STATUS) as PostStatus[]).map((s) => <StatusBadge key={s} status={s} />)}{platform && <span className="inline-flex items-center gap-1"><PlatformMark platform={platform as PlatformId} size={16} />only</span>}<span>Faded entries are coming repeats.</span></div>
      {inRange.error && <div className="mt-3"><Stale error={inRange.error} again={inRange.reload} /></div>}
      {moving && <MoveDialog post={moving} zone={zone} onClose={() => setMoving(null)} onDone={(t) => place(moving, t)} />}
    </div>
  )
}
