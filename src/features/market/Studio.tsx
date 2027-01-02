import { Download, Eye, EyeOff, MoreHorizontal, PackagePlus, PencilLine, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { MOST, REASONS } from '@shared/market.mjs'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, IconButton, Menu, MenuItem, Spinner } from '@/components/ui'
import { Avatar, Notice, useAct, useOnline } from '@/features/online/parts'
import { Columns } from '@/features/social/charts'
import { csv } from '@/features/social/numbers'
import { Card, Label, PageHead, Pick } from '@/features/social/parts'
import { BASE, api } from '@/services/workspace/api'
import { askConfirm, askText } from '@/stores/ui'
import { canvasToBlob, cx, downloadBlob } from '@/utils'
import { CollectionForm } from './collections'
import { CollectionCard, FiveStars, Picture, Price, Stars, day, many, money } from './parts'
import { useMyPlace } from './place'
import { ReviewLine } from './Reviews'
import { SubTabs } from './Yours'
import type { Collection, Counted, Draft, Earnings, Numbers, OwnItem, OwnState, Review } from './types'

const STATES: Record<OwnState, [string, string]> = { live: ['On the shelves', 'bg-good-tint text-good'], waiting: ['Waiting for review', 'bg-brand-tint text-brand-deep'], changes: ['Changes asked for', 'bg-warn-tint text-warn'], rejected: ['Not approved', 'bg-bad-tint text-danger'], draft: ['Draft', 'bg-ground text-soft'], withdrawn: ['Taken off by you', 'bg-ground text-soft'], held: ['Held after a report', 'bg-warn-tint text-warn'], removed: ['Removed', 'bg-bad-tint text-danger'] }
export const Fact = ({ name, value, note }: { name: string; value: React.ReactNode; note?: string }) => <div className="rounded-2xl border border-line bg-card p-4"><dt className="text-[13px] text-soft">{name}</dt><dd className="mt-0.5 text-2xl font-semibold">{value}</dd>{note && <dd className="mt-0.5 text-xs text-soft">{note}</dd>}</div>
const Loading = ({ error }: { error?: Error }) => (error ? <Notice tone="error">{error.message}</Notice> : <Spinner />)

/* Resources */

/** Why something was taken down, and the maker's side of it. */
function TakenDown({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: d, reload } = useOnline<Draft>(`/market/me/items/${id}`), [busy, act] = useAct(), r = d?.reports[0]
  if (!d) return null
  const answer = async () => { const text = await askText({ title: 'Your side of it', label: 'Write why you may share this, or what you changed', value: r?.answer ?? '', confirmLabel: 'Send' }); if (text !== null && r) void act(async () => { await api('POST', `/market/reports/${r.id}/answer`, { text }); reload(); onDone() }, 'Sent to the reviewers') }
  return <div className="mt-2 rounded-lg bg-warn-tint p-3 text-[13px] text-warn"><p>{d.hiddenWhy}</p>{r && <><p className="mt-1">Reason given: {REASONS[r.reason]?.name ?? r.reason}{r.body && `. ${r.body}`}</p>{r.answer && <p className="mt-1">Your answer: {r.answer}</p>}{r.state === 'open' && <Button size="sm" className="mt-2" disabled={busy} onClick={() => void answer()}>{r.answer ? 'Change your answer' : 'Answer this'}</Button>}</>}</div>
}

function Row({ i, onChange }: { i: OwnItem; onChange: () => void }) {
  const go = useNavigate(), [, act] = useAct(), [name, look] = STATES[i.state], down = i.hidden === 'held' || i.hidden === 'removed'
  const recall = () => act(async () => { await api('POST', `/market/items/${i.id}/recall`); void go(`/market/publish?item=${i.id}`) })
  const show = (shown: boolean) => act(async () => { await api('PATCH', `/market/items/${i.id}`, { shown }); onChange() }, shown ? 'It is on the shelves again' : 'Taken off the shelves. People who got it keep it.')
  const remove = async () => { if (await askConfirm({ title: `Delete "${i.name}"?`, body: i.live ? 'It disappears from the marketplace with its reviews and numbers. Copies people already made stay theirs. This cannot be undone.' : 'This draft is deleted. Your own project or files stay.', confirmLabel: 'Delete', danger: true })) void act(async () => { await api('DELETE', `/market/items/${i.id}`); onChange() }, 'Deleted') }
  return (
    <li className="px-3 py-3"><div className="flex flex-wrap items-center gap-3"><span className="size-14 shrink-0 overflow-hidden rounded-lg bg-ground"><Picture pic={i.pic} name="" fill={i.kind === 'template'} className={i.kind === 'template' ? '' : '!p-1'} /></span>
      <div className="min-w-44 flex-1 text-[13px]"><p className="truncate font-medium"><Link to={i.live && !down ? `/market/item/${i.id}` : `/market/publish?item=${i.id}`} className="rounded hover:underline">{i.name}</Link></p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-soft"><span className={cx('rounded-full px-2 py-0.5 font-medium', look)}>{name}</span>{i.live && i.open && i.state !== 'live' && !down && <span>Version {i.live} is on the shelves</span>}{i.live && !i.open && <span>Version {i.live}</span>}<span>Changed {day(i.updatedAt)}</span></p>{i.open?.reason && !down && <p className="mt-1 line-clamp-2 text-xs text-warn">{i.open.reason}</p>}</div>
      {i.live && <p className="text-right text-xs text-soft"><Price item={i} className="text-[13px] text-ink" /><span className="block">Got by {many(i.got, 'person', 'people')}</span>{i.stars !== null && <Stars value={i.stars} count={i.reviews} />}</p>}
      <div className="flex gap-1.5">{i.state !== 'removed' && (i.open?.state === 'waiting' ? <Button size="sm" icon={Undo2} onClick={() => void recall()}>Take back</Button> : <Button size="sm" icon={PencilLine} onClick={() => void go(`/market/publish?item=${i.id}`)}>{i.open ? 'Continue' : 'Edit'}</Button>)}
        {!down && <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={MoreHorizontal} label={`More for ${i.name}`} active={open} onClick={toggle} />}>{i.live && (i.hidden === 'withdrawn' ? <MenuItem icon={Eye} onSelect={() => void show(true)}>Put back on the shelves</MenuItem> : <MenuItem icon={EyeOff} onSelect={() => void show(false)}>Take off the shelves</MenuItem>)}<MenuItem icon={Trash2} danger onSelect={() => void remove()}>Delete</MenuItem></Menu>}</div></div>
      {down && <TakenDown id={i.id} onDone={onChange} />}</li>
  )
}
const GROUPS: [string, string, (i: OwnItem) => boolean][] = [['all', 'All', () => true], ['live', 'On the shelves', (i) => !!i.live && !i.hidden], ['draft', 'Drafts', (i) => i.open?.state === 'draft'], ['waiting', 'Waiting', (i) => i.open?.state === 'waiting'], ['back', 'Sent back', (i) => i.open?.state === 'changes' || i.open?.state === 'rejected'], ['off', 'Off the shelves', (i) => !!i.hidden]]
function Resources() {
  const { data, error, reload } = useOnline<{ items: OwnItem[] }>('/market/me/items'), [group, setGroup] = useState('all')
  if (!data) return <Loading error={error} />
  if (!data.items.length) return <EmptyState icon={PackagePlus} title="You have not shared anything yet" body="Share a design people can change, or files such as pictures, icons, sounds and fonts." action={<Link to="/market/publish" className="brand-action inline-flex h-9 items-center rounded-lg px-4 text-[13px] font-medium text-white">Publish something</Link>} />
  const shown = data.items.filter(GROUPS.find((g) => g[0] === group)![2])
  return <><div role="group" aria-label="State" className="mb-4 flex flex-wrap gap-1.5">{GROUPS.map(([id, l, has]) => { const n = data.items.filter(has).length; return (n > 0 || id === group) && <button key={id} type="button" aria-pressed={id === group} onClick={() => setGroup(id)} className={cx('h-7 rounded-full border px-2.5 text-xs', id === group ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-line hover:bg-ground')}>{l} ({n})</button> })}</div>{shown.length ? <ul className="divide-y divide-line rounded-xl border border-line">{shown.map((i) => <Row key={i.id} i={i} onChange={reload} />)}</ul> : <p className="text-[13px] text-soft">Nothing here.</p>}</>
}

/* Numbers */

const WHAT: [keyof Counted, string, string][] = [['view', 'Views', 'view'], ['get', 'Got', 'time got'], ['save', 'Saves', 'save']]
const rate = (c: Counted) => (c.view ? `${Math.round((c.get / c.view) * 1000) / 10}%` : 'None yet')
/** Days on the server start at midnight UTC, so they are named in UTC too. */
const dayName = (at: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
function NumbersView() {
  const [days, setDays] = useState('30'), [item, setItem] = useState(''), [what, setWhat] = useState<keyof Counted>('view'), [table, setTable] = useState(false), { data: n, error } = useOnline<Numbers>(`/market/me/numbers?days=${days}${item ? `&item=${item}` : ''}`), names = useOnline<{ items: OwnItem[] }>('/market/me/items').data?.items.filter((i) => i.live) ?? []
  if (!n) return <Loading error={error} />
  const size = n.days > 200 ? 30 : n.days > 45 ? 7 : 1, list: { label: string; c: Counted }[] = []
  for (let k = 0; k < n.series.length; k += size) { const part = n.series.slice(k, k + size); list.push({ label: dayName(part[0].day), c: part.reduce((o, s) => ({ view: o.view + s.view, get: o.get + s.get, save: o.save + s.save }), { view: 0, get: 0, save: 0 }) }) }
  const per = size === 1 ? 'per day' : size === 7 ? 'per week' : 'per 30 days', [, title, unit] = WHAT.find((w) => w[0] === what)!, than = (k: keyof Counted) => (n.before ? `${n.before[k].toLocaleString()} in the ${n.days} days before` : undefined)
  const file = () => downloadBlob(new Blob([csv([['Resource', 'Views', 'Got', 'Saves', 'Reviews', 'Average stars'], ...n.items.map((i) => [i.title, i.view, i.get, i.save, i.reviews, i.stars])])], { type: 'text/csv' }), `Marketplace ${n.days} days.csv`)
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2"><Pick label="Period" value={days} onChange={setDays} options={[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']]} /><Pick label="Resource" value={item} onChange={setItem} options={[['', 'All resources'], ...names.map((i) => [i.id, i.name] as [string, string])]} className="max-w-60" /><Button icon={Download} disabled={!n.items.length} onClick={file}>Download CSV</Button></div>
      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5"><Fact name="Views" value={n.sum.view.toLocaleString()} note={than('view')} /><Fact name="Got" value={n.sum.get.toLocaleString()} note={than('get')} /><Fact name="Got per view" value={rate(n.sum)} /><Fact name="Saves" value={n.sum.save.toLocaleString()} note={than('save')} /><Fact name="New followers" value={n.followers.toLocaleString()} /></dl>
      <Card title={`${title} ${per}`} action={<div className="flex gap-2"><Pick label="What to show" value={what} onChange={(v) => setWhat(v as keyof Counted)} options={WHAT.map((w) => [w[0], w[1]])} /><Button size="sm" aria-pressed={table} className="!h-9" onClick={() => setTable(!table)}>{table ? 'Show as a chart' : 'Show as a table'}</Button></div>}>
        {table ? <div className="thin-scroll max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="Numbers as a table"><table className="w-full text-[13px]"><thead><tr className="border-b border-line text-left text-xs text-soft"><th scope="col" className="py-2 font-medium">From</th>{WHAT.map((w) => <th key={w[0]} scope="col" className="py-2 text-right font-medium">{w[1]}</th>)}</tr></thead><tbody>{list.map((r, k) => <tr key={k} className="border-b border-line last:border-0"><th scope="row" className="py-1.5 text-left font-normal">{r.label}</th>{WHAT.map((w) => <td key={w[0]} className="text-right tabular-nums">{r.c[w[0]].toLocaleString()}</td>)}</tr>)}</tbody></table></div> : <Columns name={`${title} ${per}`} unit={unit} points={list.map((r) => ({ label: r.label, value: r.c[what] }))} />}
        <p className="mt-3 text-xs text-soft">Somebody who looks twice on the same day counts once. Your own visits are not counted.</p>
      </Card>
      {n.items.length > 0 && <Card title="Per resource" className="mt-5"><Strip className="flex"><table className="w-full min-w-[560px] text-[13px]"><thead><tr className="border-b border-line text-left text-xs text-soft"><th scope="col" className="py-2 font-medium">Resource</th>{['Views', 'Got', 'Got per view', 'Saves', 'Rating', 'Sold'].map((h) => <th key={h} scope="col" className="py-2 pl-3 text-right font-medium">{h}</th>)}</tr></thead><tbody>{[...n.items].sort((a, b) => b.get - a.get || b.view - a.view).map((i) => <tr key={i.id} className="border-b border-line last:border-0"><th scope="row" className="max-w-56 truncate py-2 text-left font-normal"><Link to={`/market/item/${i.id}`} className="rounded hover:underline">{i.title}</Link></th>{[i.view, i.get, rate(i), i.save].map((v, k) => <td key={k} className="pl-3 text-right tabular-nums">{v.toLocaleString()}</td>)}<td className="pl-3 text-right">{i.stars === null ? <span className="text-soft">None yet</span> : <Stars value={i.stars} count={i.reviews} />}</td><td className="pl-3 text-right">{i.sold && Object.keys(i.sold).length ? Object.entries(i.sold).map(([c, v]) => money(v, c)).join(', ') : <span className="text-soft">None</span>}</td></tr>)}</tbody></table></Strip></Card>}
    </>
  )
}

/* Money */

function EarningsView() {
  const { data: e, error, reload } = useOnline<Earnings>('/market/me/earnings'), [busy, act] = useAct(), STATE: Record<string, string> = { paid: 'Paid', refunded: 'Returned', sending: 'On its way', sent: 'Sent', unsure: 'Not confirmed', failed: 'Failed' }
  if (!e) return <Loading error={error} />
  return (
    <div className="space-y-5">
      {!e.connected && <Notice>No payment service is connected to this CANVIO, so nothing can be sold and nothing is paid out yet. You can already set prices. An administrator has to connect a service first.</Notice>}
      {e.connected && <Notice>Only payments that {e.provider} confirmed are counted here. CANVIO keeps {e.percent}%. Money can be paid out {many(e.holdDays, 'day')} after a sale, because a buyer may ask for it back until then.</Notice>}
      {e.balances.map((b) => <Card key={b.currency} title={`In ${b.currency}`} action={e.canPayOut && <Button size="sm" variant="primary" disabled={busy || b.available <= 0} onClick={async () => { if (await askConfirm({ title: `Pay out ${money(b.available, b.currency)}?`, body: 'The payment service sends it to the account you gave there.', confirmLabel: 'Pay out' })) void act(async () => { await api('POST', '/market/me/payouts', { currency: b.currency }); reload() }, 'Payout asked for') }}>Pay out</Button>}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-4">{([['Sales', b.sales.toLocaleString()], ['Gross', money(b.gross, b.currency)], ['Returned', money(b.refunds, b.currency)], ['Fees', money(b.fees, b.currency)], ['Net', money(b.net, b.currency)], ['Pending', money(b.pending, b.currency)], ['Available', money(b.available, b.currency)], ['Paid out', money(b.paidOut, b.currency)]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-soft">{k}</dt><dd className="text-base font-medium">{v}</dd></div>)}</dl></Card>)}
      <Card title="Sales">{e.sales.length ? <ul className="divide-y divide-line text-[13px]">{e.sales.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2.5"><span><span className="font-medium">{s.title}</span><span className="block text-xs text-soft">{day(s.at)}, {s.confirmed ? 'confirmed' : 'not confirmed yet'}</span></span><span className="text-right">{money(s.price, s.currency)}<span className="block text-xs text-soft">{STATE[s.state] ?? s.state}{s.fee > 0 && `, fee ${money(s.fee, s.currency)}`}</span></span></li>)}</ul> : <p className="text-[13px] text-soft">No sales yet.</p>}</Card>
      <Card title="Payouts">{e.payouts.length ? <ul className="divide-y divide-line text-[13px]">{e.payouts.map((p) => <li key={p.id} className="flex justify-between py-2.5"><span>{day(p.at)}{p.note && <span className="block text-xs text-soft">{p.note}</span>}</span><span className="text-right">{money(p.amount, p.currency)}<span className="block text-xs text-soft">{STATE[p.state] ?? p.state}</span></span></li>)}</ul> : <p className="text-[13px] text-soft">No payouts yet.</p>}</Card>
    </div>
  )
}

function ReviewsView() {
  const { data, error, reload } = useOnline<{ items: Review[] }>('/market/me/reviews')
  if (!data) return <Loading error={error} />
  return data.items.length ? <ul className="divide-y divide-line">{data.items.map((r) => <ReviewLine key={r.id} r={r} answer onChange={reload}><p className="text-xs"><Link to={`/market/item/${r.item}`} className="text-brand-deep hover:underline">{r.title}</Link></p></ReviewLine>)}</ul> : <EmptyState title="No reviews yet" body="People who got a resource of yours can review it. You can answer here." />
}
function Followers() {
  const { data, error } = useOnline<{ people: { id?: string; name?: string; username?: string; at: number }[] }>('/market/me/followers')
  if (!data) return <Loading error={error} />
  return data.people.length ? <><p className="mb-3 text-[13px] text-soft">{many(data.people.length, 'person follows', 'people follow')} you and hear about your new resources.</p><ul className="divide-y divide-line rounded-xl border border-line">{data.people.map((p, k) => <li key={p.id ?? k} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><Avatar person={{ name: p.name ?? 'Someone who left', ...p }} size={28} /><span className="flex-1">{p.name ?? 'Someone who left'}<span className="block text-xs text-soft">@{p.username}</span></span><span className="text-xs text-soft">Since {day(p.at)}</span></li>)}</ul></> : <EmptyState title="Nobody follows you yet" body="People can follow you on your creator page and on your resources." />
}
function Collections() {
  const { data, error, reload } = useOnline<{ items: Collection[] }>('/market/me/collections'), [make, setMake] = useState(false)
  if (!data) return <Loading error={error} />
  return <><div className="mb-4 flex items-center justify-between gap-3"><p className="text-[13px] text-soft">Lists of resources you like, your own or those of others. They are shown on your creator page.</p><Button size="sm" onClick={() => setMake(true)}>New collection</Button></div>{data.items.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.items.map((c) => <li key={c.id}><CollectionCard c={c} /></li>)}</ul> : <EmptyState title="No collections yet" body="Put resources that belong together in one list." />}{make && <CollectionForm onClose={() => setMake(false)} onSaved={() => { setMake(false); reload() }} />}</>
}

/** A wide picture, cut from the middle and made small enough to load fast. */
async function wide(file: Blob): Promise<Blob> {
  const b = await createImageBitmap(file).catch(() => { throw new Error('This file is not a picture that can be used here.') }), c = document.createElement('canvas'), h = Math.min(b.height, b.width / 4)
  c.width = 1600; c.height = 400
  c.getContext('2d')!.drawImage(b, 0, (b.height - h) / 2, b.width, h, 0, 0, 1600, 400); b.close()
  return canvasToBlob(c, 'image/webp', 0.84)
}
function Profile() {
  const { place, reload } = useMyPlace(), c = place?.creator, [about, setAbout] = useState(''), [links, setLinks] = useState<string[]>([]), [busy, act] = useAct(), loaded = useRef(false)
  useEffect(() => { if (place && !loaded.current) { loaded.current = true; setAbout(place.creator?.about ?? ''); setLinks(place.creator?.links ?? []) } }, [place])
  if (!place) return <Spinner />
  const cover = (f?: File) => f && act(async () => { const blob = await wide(f); await api('PUT', '/market/me/cover', undefined, { blob }); reload() }, 'Cover changed')
  return (
    <div className="max-w-2xl space-y-5">
      <Card title="Cover" action={<div className="flex gap-2"><label className="inline-flex h-[30px] cursor-pointer items-center rounded-lg border border-field px-2.5 text-xs font-medium hover:bg-ground focus-within:outline-2 focus-within:outline-brand">Choose a picture<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void cover(e.target.files?.[0]); e.target.value = '' }} /></label>{c?.cover && <Button size="sm" disabled={busy} onClick={() => void act(async () => { await api('PATCH', '/market/me', { cover: null }); reload() }, 'Cover removed')}>Remove</Button>}</div>}><div className="aspect-[4/1] overflow-hidden rounded-xl bg-ground">{c?.cover ? <img src={`${BASE}/market/covers/${c.cover}`} alt="Your cover" className="size-full object-cover" /> : <p className="grid size-full place-items-center text-[13px] text-soft">No cover yet</p>}</div></Card>
      <Card title="About you" note={<>Your name and picture come from <Link to="/account" className="text-brand-deep underline">your account</Link>.</>}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api('PATCH', '/market/me', { about, links: links.map((l) => l.trim()).filter(Boolean) }); reload() }, 'Saved') }}>
        <Label text="Biography"><textarea className="field min-h-28" maxLength={1000} value={about} onChange={(e) => setAbout(e.target.value)} /></Label>
        <fieldset><legend className="mb-1.5 text-[13px] font-medium">Links</legend><div className="space-y-2">{[...links, ...(links.length < MOST.links ? [''] : [])].map((l, k) => <input key={k} type="url" aria-label={`Link ${k + 1}`} placeholder="https://" className="field" value={l} onChange={(e) => setLinks(k < links.length ? links.map((x, j) => (j === k ? e.target.value : x)) : [...links, e.target.value])} />)}</div><p className="mt-1 text-xs text-soft">Your website or social media, up to {MOST.links}</p></fieldset>
        <div className="flex gap-2"><Button type="submit" variant="primary" disabled={busy}>Save</Button>{c?.username && <Link to={`/market/creator/${c.username}`} className="inline-flex h-9 items-center rounded-lg border border-field px-3 text-[13px] font-medium hover:bg-ground">See your page</Link>}</div>
      </form></Card>
    </div>
  )
}

export default function Studio() {
  const { place } = useMyPlace()
  if (place?.blocked) return <Notice tone="error">Your creator account is closed, so you cannot publish. Ask an administrator of this CANVIO why.</Notice>
  return (
    <>
      <PageHead title="Creator studio" note={place?.creator ? <span className="inline-flex flex-wrap items-center gap-x-3">{many(place.creator.resources, 'resource')} on the shelves<span>{many(place.creator.followers, 'follower')}</span>{place.creator.stars !== null && <FiveStars value={Math.round(place.creator.stars)} size={12} />}</span> : undefined} />
      <SubTabs name="Creator studio" tabs={[['/market/studio', 'Resources'], ['/market/studio/numbers', 'Numbers'], ['/market/studio/earnings', 'Earnings'], ['/market/studio/reviews', 'Reviews'], ['/market/studio/followers', 'Followers'], ['/market/studio/collections', 'Collections'], ['/market/studio/profile', 'Your page']]} />
      <Routes><Route index element={<Resources />} /><Route path="numbers" element={<NumbersView />} /><Route path="earnings" element={<EarningsView />} /><Route path="reviews" element={<ReviewsView />} /><Route path="followers" element={<Followers />} /><Route path="collections" element={<Collections />} /><Route path="profile" element={<Profile />} /><Route path="*" element={<Navigate to="/market/studio" replace />} /></Routes>
    </>
  )
}
