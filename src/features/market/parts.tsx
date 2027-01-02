import { BadgeCheck, Check, Download, Flag, Heart, Package, Star, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { LICENCES, REASONS, priceOf, type LicenceId } from '@shared/market.mjs'
import { Shelf } from '@/components/Shelf'
import { Button, Modal } from '@/components/ui'
import { Avatar, useAct } from '@/features/online/parts'
import { Label } from '@/features/social/parts'
import { ApiError, BASE, api } from '@/services/workspace/api'
import { toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { cx, errorMessage } from '@/utils'
import { isGone, type Collection, type Creator, type Gone, type ItemCard, type Maker, type Pic } from './types'

/* Small things every marketplace screen uses. */

export const picUrl = (p: Pick<Pic, 'url'>): string => `${BASE}${p.url}`
export const money = (cents: number, currency: string): string => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100)
export const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : more}`
export const day = (at: number): string => new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' })

export function Price({ item: i, className }: { item: Pick<ItemCard, 'plan' | 'price' | 'sale' | 'saleUntil' | 'currency'>; className?: string }) {
  if (i.plan === 'free') return <span className={cx('font-medium text-good', className)}>Free</span>
  if (i.plan === 'premium') return <span className={cx('font-medium text-brand-deep', className)}>For members</span>
  const now = priceOf(i)
  return <span className={className}><span className="font-medium">{money(now, i.currency)}</span>{now < i.price && <> <s className="text-soft"><span className="sr-only">Was </span>{money(i.price, i.currency)}</s></>}</span>
}

export const Stars = ({ value, count, size = 13 }: { value: number | null; count?: number; size?: number }) => (value === null ? null : (
  <span className="inline-flex items-center gap-1" role="img" aria-label={`${value} out of 5 stars${count === undefined ? '' : `, ${many(count, 'review')}`}`}><Star size={size} aria-hidden className="fill-[#c77700] text-[#c77700]" /><span aria-hidden className="tabular-nums">{value.toFixed(1)}{count !== undefined && <span className="text-soft"> ({count})</span>}</span></span>
))
export const FiveStars = ({ value, size = 14 }: { value: number; size?: number }) => <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} aria-hidden className={n <= value ? 'fill-[#c77700] text-[#c77700]' : 'text-field'} />)}</span>
export function PickStars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <div role="radiogroup" aria-label="Stars" className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="cursor-pointer rounded p-0.5 focus-within:outline-2 focus-within:outline-brand"><input type="radio" name="stars" className="sr-only" checked={value === n} onChange={() => onChange(n)} aria-label={many(n, 'star')} /><Star size={24} aria-hidden className={n <= value ? 'fill-[#c77700] text-[#c77700]' : 'text-field'} /></label>)}</div>
}

export const MakerName = ({ maker: m, size = 18, link = true }: { maker: Maker; size?: number; link?: boolean }) => {
  const inside = <><Avatar person={m} size={size} /><span className="truncate">{m.name}</span>{m.verified && <BadgeCheck size={13} role="img" aria-label="Verified creator" className="shrink-0 text-brand" />}</>
  return link ? <Link to={`/market/creator/${m.username}`} className="inline-flex min-w-0 items-center gap-1.5 rounded hover:underline">{inside}</Link> : <span className="inline-flex min-w-0 items-center gap-1.5">{inside}</span>
}

/** Sends somebody without an account to sign in, and back to where they were. */
export function useAccount(): () => boolean {
  const me = useWorkspace((s) => s.me), go = useNavigate(), at = useLocation()
  return () => { if (me) return true; toast('Sign in to do this. You come back here afterwards.'); void go(`/signin?next=${encodeURIComponent(at.pathname + at.search)}`); return false }
}

export const Picture = ({ pic, name, fill, className }: { pic: Pic | null; name: string; fill?: boolean; className?: string }) => (pic
  ? <img src={picUrl(pic)} alt={name} loading="lazy" decoding="async" draggable={false} width={pic.w ?? undefined} height={pic.h ?? undefined} className={cx('size-full', fill ? 'object-cover object-top' : 'object-contain p-3', className)} />
  : <span className="grid size-full place-items-center text-soft"><Package size={22} aria-hidden /></span>)

export function SaveButton({ id, name, saved, onChange, className }: { id: string; name: string; saved: boolean; onChange: (on: boolean) => void; className?: string }) {
  const signed = useAccount(), [busy, act] = useAct()
  const toggle = () => { if (signed()) void act(async () => { await api(saved ? 'DELETE' : 'PUT', `/market/items/${id}/save`, saved ? undefined : {}); onChange(!saved) }, saved ? 'Taken off your saved resources' : 'Saved') }
  return <button type="button" disabled={busy} aria-pressed={saved} aria-label={saved ? `Remove ${name} from saved` : `Save ${name}`} title={saved ? 'Saved' : 'Save'} onClick={toggle} className={cx('grid size-8 place-items-center rounded-full bg-card shadow-sm hover:bg-ground', className)}><Heart size={15} className={saved ? 'fill-danger text-danger' : ''} /></button>
}

export function ItemTile({ item: i, saved, onSaved, children }: { item: ItemCard; saved?: boolean; onSaved?: (on: boolean) => void; children?: ReactNode }) {
  return (
    <article className="group relative min-w-0">
      <Link to={`/market/item/${i.id}`} aria-label={`${i.name} by ${i.creator.name}`} className="block aspect-[4/3] overflow-hidden rounded-xl border border-line bg-ground transition-shadow hover:shadow-lift"><Picture pic={i.pic} name="" fill={(i.kind === 'template' && (i.width ?? 0) > (i.height ?? 0)) || i.category === 'photos' || i.category === 'backgrounds' || i.category === 'videos'} /></Link>
      {onSaved && <SaveButton id={i.id} name={i.name} saved={!!saved} onChange={onSaved} className={cx('absolute right-2 top-2', !saved && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')} />}
      <div className="mt-2 px-0.5"><h3 className="truncate text-[13px] font-medium"><Link to={`/market/item/${i.id}`} className="rounded hover:underline">{i.name}</Link></h3>
        <p className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-xs text-soft"><MakerName maker={i.creator} size={16} /><Price item={i} className="shrink-0 text-ink" /></p>
        {(i.stars !== null || i.got > 0) && <p className="mt-1 flex items-center gap-2.5 text-xs text-soft"><Stars value={i.stars} count={i.reviews} />{i.got > 0 && <span className="inline-flex items-center gap-1" title={`${many(i.got, 'person', 'people')} got this`}><Download size={12} aria-hidden />{i.got.toLocaleString()}<span className="sr-only"> people got this</span></span>}</p>}
        {children}</div>
    </article>
  )
}
export const GoneTile = ({ item: i, onRemove }: { item: Gone; onRemove?: () => void }) => <div className="min-w-0"><div className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-field text-xs text-soft">No longer offered</div><p className="mt-2 truncate px-0.5 text-[13px]">{i.name}</p>{onRemove && <Button size="sm" variant="ghost" onClick={onRemove}>Remove</Button>}</div>

const GRID = 'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 2xl:grid-cols-5'
/** Cards with a heart each. Which ones are saved is asked once per screen. */
export function ItemGrid({ items, className = GRID }: { items: (ItemCard | Gone)[]; className?: string }) {
  const [saved, change] = useSaved()
  return <ul className={className}>{items.map((i) => <li key={i.id}>{isGone(i) ? <GoneTile item={i} /> : <ItemTile item={i} saved={saved.has(i.id)} onSaved={(on) => change(i.id, on)} />}</li>)}</ul>
}
let known: { who: string; ids: Set<string> } | undefined
const heard = new Set<() => void>()
export function useSaved(): [Set<string>, (id: string, on: boolean) => void] {
  const me = useWorkspace((s) => s.me?.id ?? ''), [, turn] = useState(0)
  useEffect(() => {
    const look = () => turn((n) => n + 1)
    heard.add(look)
    if (me && known?.who !== me) { const mine = (known = { who: me, ids: new Set<string>() }); void api<{ items: { id: string }[] }>('GET', '/market/me/saved').then((r) => { for (const i of r.items) mine.ids.add(i.id); heard.forEach((f) => f()) }, () => { if (known === mine) known = undefined }) }
    return () => { heard.delete(look) }
  }, [me])
  return [known && known.who === me ? known.ids : new Set(), (id, on) => { if (on) known?.ids.add(id); else known?.ids.delete(id); heard.forEach((f) => f()) }]
}

export function ItemRow({ title, items, to, what = 'resources' }: { title: string; items: ItemCard[]; to?: string; what?: string }) {
  const [saved, change] = useSaved()
  if (!items.length) return null
  return <section className="-mx-4 mt-8 sm:-mx-8"><Shelf title={title} what={what} className="flex" more={to && <Link to={to} className="mr-1 rounded text-[13px] font-medium text-brand-deep hover:underline">See all</Link>}>{items.map((i) => <li key={i.id} className="w-44 shrink-0 sm:w-52"><ItemTile item={i} saved={saved.has(i.id)} onSaved={(on) => change(i.id, on)} /></li>)}</Shelf></section>
}

/** Up to four pictures as one tile. */
export const CollectionCard = ({ c }: { c: Collection }) => (
  <Link to={`/market/collection/${c.id}`} className="group block min-w-0 rounded-xl border border-line bg-card p-2.5 transition-shadow hover:shadow-lift">
    <span className="grid h-32 grid-cols-2 gap-1.5 overflow-hidden rounded-lg">{[0, 1, 2, 3].map((k) => <span key={k} className={cx('min-h-0 overflow-hidden bg-ground', c.items.length === 1 && (k === 0 ? 'col-span-2 row-span-2' : 'hidden'))}>{c.items[k] && <Picture pic={c.items[k].pic} name="" fill={c.items[k].kind === 'template'} className={c.items[k].kind === 'template' ? '' : '!p-1.5'} />}</span>)}</span>
    <span className="mt-2 block truncate px-0.5 text-[13px] font-medium">{c.title}</span><span className="block truncate px-0.5 text-xs text-soft">{many(c.total, 'resource')}{c.kind === 'creator' && `, by ${c.by.name}`}</span>
  </Link>
)
export const CollectionRow = ({ title, list }: { title: string; list: Collection[] }) => (list.length ? <section className="mt-8"><h2 className="mb-3 text-base font-semibold">{title}</h2><ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{list.map((c) => <li key={c.id}><CollectionCard c={c} /></li>)}</ul></section> : null)

export const CreatorCard = ({ c }: { c: Creator }) => (
  <Link to={`/market/creator/${c.username}`} className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-card p-3 hover:shadow-lift">
    <Avatar person={c} size={42} /><span className="min-w-0"><span className="flex items-center gap-1 text-[13px] font-medium"><span className="truncate">{c.name}</span>{c.verified && <BadgeCheck size={13} role="img" aria-label="Verified creator" className="shrink-0 text-brand" />}</span><span className="block truncate text-xs text-soft">{many(c.resources, 'resource')}, {many(c.followers, 'follower')}</span></span>
  </Link>
)

/** What may and may not be done with it, next to the button that accepts it. */
export function LicenceBox({ licence, terms, credit, short }: { licence: LicenceId; terms?: string; credit?: string; short?: boolean }) {
  const l = LICENCES[licence]
  return (
    <div className="text-[13px]"><p className="font-medium">{l.name}</p>
      {l.can.length > 0 && <ul className="mt-2 space-y-1">{l.can.map((x) => <li key={x} className="flex gap-2"><Check size={14} aria-hidden className="mt-0.5 shrink-0 text-good" /><span><span className="sr-only">Allowed: </span>{x}</span></li>)}</ul>}
      {l.not.length > 0 && <ul className="mt-1 space-y-1">{l.not.map((x) => <li key={x} className="flex gap-2"><X size={14} aria-hidden className="mt-0.5 shrink-0 text-danger" /><span><span className="sr-only">Not allowed: </span>{x}</span></li>)}</ul>}
      {l.terms && terms && <p className={cx('mt-2 whitespace-pre-wrap break-words', short && 'line-clamp-6')}>{terms}</p>}
      {l.credit && credit && <p className="mt-2 rounded-lg bg-ground p-2.5"><span className="block text-xs text-soft">Name the maker like this</span><span className="break-words">{credit}</span></p>}
    </div>
  )
}

export function ReportDialog({ about, id, name, onClose }: { about: 'item' | 'review' | 'creator'; id: string; name: string; onClose: () => void }) {
  const me = useWorkspace((s) => s.me), reasons = Object.entries(REASONS).filter(([, r]) => r.on.includes(about)), [reason, setReason] = useState(''), rights = !!REASONS[reason]?.rights
  const [f, setF] = useState({ text: '', original: '', name: me?.name ?? '', email: me?.email ?? '' }), [honest, setHonest] = useState(false), [owner, setOwner] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false)
  const field = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const send = () => { setBusy(true); setError(''); void api('POST', '/market/reports', { about, id, reason, ...f, honest, owner }).then(() => setDone(true), (e) => setError(e instanceof ApiError && e.code === 'sign-in' ? 'Sign in to report this. Only complaints about your own rights can be sent without an account.' : errorMessage(e))).finally(() => setBusy(false)) }
  if (done) return <Modal title="Report sent" width={440} onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Close</Button>}><p className="text-sm">A reviewer of this CANVIO will look at it. Nothing is taken down before that.{me && ' You get a notification when it is decided.'}</p></Modal>
  return (
    <Modal title={`Report ${name}`} width={520} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !reason || !f.text.trim() || (rights && (!honest || !owner))} onClick={send}>{busy ? 'Sending' : 'Send report'}</Button></>}>
      <div className="space-y-4">
        <fieldset><legend className="mb-1.5 text-[13px] font-medium">What is wrong?</legend><div className="space-y-1">{reasons.map(([k, r]) => <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-ground"><input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} className="accent-brand" />{r.name}</label>)}</div></fieldset>
        <Label text={rights ? 'What belongs to you, and what was done with it?' : 'Explain it'}><textarea className="field min-h-24" maxLength={4000} {...field('text')} /></Label>
        {rights && <>
          <Label text="Where can your original be seen?" hint="A web address, or a description that lets somebody find it"><textarea className="field min-h-16" maxLength={1000} {...field('original')} /></Label>
          <div className="grid gap-3 sm:grid-cols-2"><Label text="Your name"><input className="field" autoComplete="name" maxLength={120} {...field('name')} /></Label><Label text="Your email address"><input className="field" type="email" autoComplete="email" maxLength={254} {...field('email')} /></Label></div>
          <p className="text-xs text-soft">Your name and address are kept encrypted. Only reviewers see them, and the creator does not.</p>
          <label className="flex gap-2 text-[13px]"><input type="checkbox" className="mt-0.5 accent-brand" checked={owner} onChange={(e) => setOwner(e.target.checked)} />I own these rights, or I act for the person who does.</label>
          <label className="flex gap-2 text-[13px]"><input type="checkbox" className="mt-0.5 accent-brand" checked={honest} onChange={(e) => setHonest(e.target.checked)} />What I wrote is true, as far as I know.</label>
        </>}
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>
    </Modal>
  )
}
export const ReportButton = ({ onClick, children = 'Report' }: { onClick: () => void; children?: ReactNode }) => <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded text-xs text-soft hover:text-ink hover:underline"><Flag size={12} aria-hidden />{children}</button>

/** Words of somebody else, with a button when there are a lot of them. */
export function Long({ text, lines = 'line-clamp-6' }: { text: string; lines?: string }) {
  const [all, setAll] = useState(false), [cut, setCut] = useState(false), ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => { const el = ref.current; if (el && !all) setCut(el.scrollHeight > el.clientHeight + 2) }, [text, all])
  return <div><p ref={ref} className={cx('whitespace-pre-wrap break-words text-[13px] leading-relaxed', !all && lines)}>{text}</p>{(cut || all) && <button type="button" className="mt-1 rounded text-[13px] font-medium text-brand-deep hover:underline" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show more'}</button>}</div>
}
export const Pages = ({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) => (pages > 1 ? <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3 text-[13px]"><Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>Page {page} of {pages}<Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></nav> : null)
