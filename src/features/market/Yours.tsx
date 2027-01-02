import { Heart, Package, ReceiptText, Users } from 'lucide-react'
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router'
import { LICENCES } from '@shared/market.mjs'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { Notice, useOnline } from '@/features/online/parts'
import { PageHead } from '@/features/social/parts'
import { cx } from '@/utils'
import { CreatorCard, ItemGrid, Picture, day, money } from './parts'
import { sayCredit, useTaking } from './ItemPage'
import { addToLibrary, openAsProject } from './take'
import { toast } from '@/stores/ui'
import { isGone, type Creator, type Gone, type Got, type ItemCard, type Order } from './types'

export const SubTabs = ({ name, tabs }: { name: string; tabs: [string, string][] }) => <nav aria-label={name} className="mb-5 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{tabs.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cx('h-8 shrink-0 rounded-full border px-3 text-[13px] leading-[30px]', isActive ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{l}</NavLink>)}</nav>

const Loading = ({ error }: { error?: Error }) => (error ? <Notice tone="error">{error.message}</Notice> : <Spinner />)
function Saved() {
  const { data, error } = useOnline<{ items: (ItemCard | Gone)[] }>('/market/me/saved')
  if (!data) return <Loading error={error} />
  return data.items.length ? <ItemGrid items={data.items} /> : <EmptyState icon={Heart} title="Nothing saved yet" body="Press the heart on a resource to find it here again." />
}
function GotRow({ g, again }: { g: Got; again: () => void }) {
  const go = useNavigate(), { work, error, run } = useTaking(), i = g.item, here = !isGone(i) || g.hidden === 'withdrawn', card = isGone(i) ? null : i, wanted = { id: i.id, licence: g.licence, pic: card?.pic }
  const use = async () => { const t = await run((step) => (card?.kind === 'file' ? addToLibrary(wanted, step) : openAsProject(go, wanted, step))); if (t) { if (card?.kind === 'file') toast('Added to your library', 'success'); sayCredit(t); again() } }
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-3"><span className="size-14 shrink-0 overflow-hidden rounded-lg bg-ground"><Picture pic={card?.pic ?? null} name="" fill={card?.kind === 'template'} className={card?.kind === 'template' ? '' : '!p-1'} /></span>
      <div className="min-w-44 flex-1 text-[13px]"><p className="truncate font-medium">{here ? <NavLink to={`/market/item/${i.id}`} className="rounded hover:underline">{i.name}</NavLink> : i.name}</p>
        <p className="text-xs text-soft">{g.how === 'bought' ? 'Bought' : 'Got'} on {day(g.at)}, {LICENCES[g.licence].name.toLowerCase()}{g.ended ? '. The payment was returned, so it is no longer yours to get' : g.hidden === 'removed' || g.hidden === 'held' ? '. The marketplace took it down' : isGone(i) ? '. No longer offered' : g.newer ? '. There is a newer version' : ''}</p>
        {g.credit && g.licence === 'credit' && <p className="text-xs text-soft">Credit: {g.credit}</p>}{error && <p role="alert" className="text-xs text-danger">{error}</p>}</div>
      {here && !g.ended && !g.hidden.match(/held|removed/) && <Button size="sm" disabled={!!work} onClick={() => void use()}>{work ? work.label : card?.kind === 'file' ? 'Add to my library' : 'Use again'}</Button>}</li>
  )
}
function Mine() {
  const { data, error, reload } = useOnline<{ items: Got[] }>('/market/me/got')
  if (!data) return <Loading error={error} />
  return data.items.length ? <><p className="mb-3 text-[13px] text-soft">The licence is the one you accepted. It stays as it was, even when the creator changes it later.</p><ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((g) => <GotRow key={g.item.id} g={g} again={reload} />)}</ul></> : <EmptyState icon={Package} title="You have not got anything yet" body="Templates you use and files you get are listed here, with the licence you accepted." />
}
function Following() {
  const { data, error } = useOnline<{ creators: Creator[]; items: ItemCard[] }>('/market/me/following')
  if (!data) return <Loading error={error} />
  return data.creators.length ? <><ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{data.creators.map((c) => <li key={c.id}><CreatorCard c={c} /></li>)}</ul>{data.items.length > 0 && <section className="mt-8"><h2 className="mb-4 text-base font-semibold">Newest from them</h2><ItemGrid items={data.items} /></section>}</> : <EmptyState icon={Users} title="You follow nobody yet" body="Follow a creator to see their new resources here and get a notification." />
}
function Bought() {
  const { data, error } = useOnline<{ items: Order[] }>('/market/me/orders'), STATE: Record<string, string> = { paid: 'Paid', refunded: 'Money returned', failed: 'Not paid' }
  if (!data) return <Loading error={error} />
  return data.items.length ? <ul className="divide-y divide-line rounded-xl border border-line text-[13px]">{data.items.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><span className="min-w-0"><span className="block truncate font-medium">{o.title}</span><span className="text-xs text-soft">{day(o.at)}, paid with {o.by}, {LICENCES[o.licence].name.toLowerCase()}</span></span><span className="text-right">{money(o.price, o.currency)}<span className="block text-xs text-soft">{STATE[o.state] ?? o.state}{o.refunded > 0 && o.state === 'paid' && `, ${money(o.refunded, o.currency)} returned`}</span></span></li>)}</ul> : <EmptyState icon={ReceiptText} title="No purchases" body="What you buy is listed here with its price and licence." />
}

export default function Yours() {
  return (
    <>
      <PageHead title="Saved and yours" />
      <SubTabs name="Yours" tabs={[['/market/yours', 'Saved'], ['/market/yours/got', 'Used and downloaded'], ['/market/yours/following', 'Following'], ['/market/yours/purchases', 'Purchases']]} />
      <Routes><Route index element={<Saved />} /><Route path="got" element={<Mine />} /><Route path="following" element={<Following />} /><Route path="purchases" element={<Bought />} /><Route path="*" element={<Navigate to="/market/yours" replace />} /></Routes>
    </>
  )
}
