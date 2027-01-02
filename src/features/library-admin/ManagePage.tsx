import { Check, Eye, EyeOff, Library, MoreHorizontal, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, IconButton, Menu, MenuItem, Spinner, Toggle } from '@/components/ui'
import { categoryOf } from '@/features/discover/categories'
import { askAgain } from '@/features/discover/providers/server'
import { useTitle } from '@/hooks'
import { BASE, api } from '@/services/workspace/api'
import { askConfirm, toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { cx, errorMessage, formatBytes, timeAgo } from '@/utils'
import { factsOf, type Facts, type Item, type SourceState } from './files'
import { ItemForm } from './ItemForm'

const TABS = [['items', 'Elements'], ['sources', 'Libraries'], ['failures', 'Failed files']] as const
const STATES = [['', 'All'], ['live', 'Visible'], ['waiting', 'Waiting'], ['hidden', 'Hidden']] as const
const TIER = { free: 'Free', premium: 'Premium', subscription: 'Subscription', licensed: 'Licensed one by one' }
const fail = (e: unknown) => toast(errorMessage(e), 'error')

function Elements() {
  const [q, setQ] = useState(''), [state, setState] = useState<string>(''), [page, setPage] = useState(1), [d, setD] = useState<{ total: number; count: Record<string, number>; items: Item[] }>(), [form, setForm] = useState<Item | 'new' | null>(null)
  const load = useCallback(async () => { askAgain(); try { setD(await api('GET', `/library/manage/items?${new URLSearchParams({ q, status: state, page: String(page) })}`)) } catch (e) { fail(e) } }, [q, state, page])
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t) }, [load, q])
  const change = (i: Item, patch: object, said: string) => api('PATCH', `/library/items/${i.id}`, patch).then(() => { toast(said, 'success'); return load() }, fail)
  const remove = async (i: Item) => { if (await askConfirm({ title: `Delete ${i.name}?`, body: 'Nobody can find it any more. Designs that already use it keep their own copy.', confirmLabel: 'Delete', danger: true })) await api('DELETE', `/library/items/${i.id}`).then(load, fail) }
  const pages = Math.max(1, Math.ceil((d?.total ?? 0) / 40))
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative w-64 max-w-full"><span className="sr-only">Search the collection</span><Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-soft" /><input className="field !pl-8" placeholder="Search the collection" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} /></label>
        <div role="group" aria-label="State" className="flex gap-1.5">{STATES.map(([v, l]) => <button key={v} type="button" aria-pressed={state === v} onClick={() => { setState(v); setPage(1) }} className={cx('h-8 rounded-full border px-3 text-[13px]', state === v ? 'border-brand bg-brand-tint font-medium text-brand-deep' : 'border-field hover:bg-ground')}>{l}{v && d ? <span className="ml-1.5 text-xs text-soft">{d.count[v] ?? 0}</span> : null}</button>)}</div>
        <Button variant="primary" icon={Plus} className="ml-auto" onClick={() => setForm('new')}>Add elements</Button>
      </div>
      {!d ? <Spinner /> : !d.items.length ? <EmptyState icon={Library} title={q || state ? 'Nothing matches' : 'The collection is empty'} body={q || state ? 'Try another word or another state.' : 'Add pictures, icons, videos or sounds that everyone here may use.'} /> : (
        <ul className="divide-y divide-line rounded-xl border border-line">{d.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
            <span className="paper grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-ground p-1">{i.type === 'audio' || (i.type === 'video' && !i.thumb.includes('/thumb')) ? <span className="text-xs text-soft">{i.type === 'audio' ? 'Sound' : 'Video'}</span> : <img src={BASE + i.thumb} alt="" loading="lazy" className="max-h-full max-w-full" />}</span>
            <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-[13px] font-medium"><span className="truncate">{i.name}</span>{i.featured && <Star size={12} aria-label="Featured" className="shrink-0 fill-brand text-brand" />}</span><span className="block truncate text-xs text-soft">{[categoryOf(i.type).title, i.licence.name, TIER[i.tier], formatBytes(i.size), i.uses ? `used ${i.uses} ${i.uses === 1 ? 'time' : 'times'}` : '', i.offeredBy && i.status === 'waiting' ? `from ${i.offeredBy}` : '', timeAgo(i.added)].filter(Boolean).join(' · ')}</span></span>
            {i.status === 'waiting' ? <Button size="sm" icon={Check} onClick={() => void change(i, { status: 'live' }, `${i.name} is visible to everyone`)}>Accept</Button> : i.status === 'hidden' && <span className="rounded-full bg-ground px-2 py-0.5 text-xs text-soft">Hidden</span>}
            <Menu align="end" width={190} trigger={({ open, toggle }) => <IconButton icon={MoreHorizontal} label={`Options for ${i.name}`} aria-expanded={open} onClick={toggle} />}>
              <MenuItem icon={Pencil} onSelect={() => setForm(i)}>Edit</MenuItem>
              <MenuItem icon={Star} onSelect={() => void change(i, { featured: !i.featured }, i.featured ? 'No longer featured' : 'Featured on the first page')}>{i.featured ? 'Stop featuring' : 'Feature'}</MenuItem>
              <MenuItem icon={i.status === 'live' ? EyeOff : Eye} onSelect={() => void change(i, { status: i.status === 'live' ? 'hidden' : 'live' }, i.status === 'live' ? 'Hidden' : 'Visible to everyone')}>{i.status === 'live' ? 'Hide' : 'Show'}</MenuItem>
              <MenuItem icon={Trash2} danger onSelect={() => void remove(i)}>Delete</MenuItem>
            </Menu>
          </li>
        ))}</ul>
      )}
      {pages > 1 && <div className="mt-4 flex items-center justify-center gap-3 text-[13px]"><Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>Page {page} of {pages}<Button size="sm" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
      {form && <ItemForm admin start={form === 'new' ? undefined : factsOf(form)} onClose={() => setForm(null)} onSave={async (f?: Facts) => { if (f && form !== 'new') { await api('PATCH', `/library/items/${form.id}`, f); toast('Saved', 'success'); setForm(null) } await load() }} />}
    </>
  )
}

function Libraries() {
  const [list, setList] = useState<SourceState[]>(), [busy, setBusy] = useState('')
  useEffect(() => { void api<{ list: SourceState[] }>('GET', '/library/manage/sources').then((r) => setList(r.list), fail) }, [])
  const put = (s: SourceState) => { askAgain(); setList((l) => l?.map((x) => (x.id === s.id ? s : x))) }
  const check = (s: SourceState) => { setBusy(s.id); void api<SourceState>('POST', `/library/manage/sources/${s.id}/check`).then(put, fail).finally(() => setBusy('')) }
  const state = (s: SourceState) => (!s.connected ? `Needs ${s.keys.join(' and ')} in the settings of the server` : s.off ? 'Switched off' : (s.failed ?? 0) > (s.ok ?? 0) ? `${s.why} Last tried ${timeAgo(s.failed!)}.` : s.ok ? `Answered ${timeAgo(s.ok).toLowerCase()}` : 'Not asked yet since the server started')
  if (!list) return <Spinner />
  return <ul className="divide-y divide-line rounded-xl border border-line">{list.map((s) => (
    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <span className="min-w-52 flex-1"><span className="block text-[13px] font-medium">{s.name}</span><span className={cx('block text-xs', s.connected && !s.off && (s.failed ?? 0) > (s.ok ?? 0) ? 'text-danger' : 'text-soft')}>{state(s)}</span></span>
      {s.connected && s.id !== 'own' && <Button size="sm" disabled={busy === s.id} onClick={() => check(s)}>{busy === s.id ? 'Checking' : 'Check now'}</Button>}
      {s.connected && <Toggle label={`Use ${s.name}`} checked={!s.off} onChange={(on) => void api<SourceState>('PATCH', `/library/manage/sources/${s.id}`, { off: !on }).then(put, fail)} />}
    </li>
  ))}</ul>
}

function Failures() {
  const [list, setList] = useState<{ id: number; at: number; name: string; why: string }[]>()
  const load = () => void api<{ list: { id: number; at: number; name: string; why: string }[] }>('GET', '/library/manage/failures').then((r) => setList(r.list), fail)
  useEffect(load, [])
  if (!list) return <Spinner />
  if (!list.length) return <EmptyState icon={Check} title="No failed files" body="Files the server did not accept are listed here, with the reason." />
  return <><div className="mb-3 flex justify-end"><Button size="sm" onClick={() => void api('DELETE', '/library/manage/failures').then(load, fail)}>Clear list</Button></div><ul className="divide-y divide-line rounded-xl border border-line">{list.map((f) => <li key={f.id} className="px-4 py-2.5 text-[13px]"><span className="font-medium">{f.name}</span><span className="block text-xs text-soft">{f.why} {timeAgo(f.at)}</span></li>)}</ul></>
}

/** For the people who run this CANVIO. The server checks every step again, so this page alone opens nothing. */
export default function ManagePage() {
  useTitle('Shared collection')
  const { me, phase } = useWorkspace(), [params, setParams] = useSearchParams(), tab = TABS.find((t) => t[0] === params.get('view'))?.[0] ?? 'items'
  if (phase === 'checking') return <Spinner />
  if (!me?.admin) return <EmptyState icon={Library} title="Only for administrators" body="The person who runs this server can make you one." action={<Link to="/library" className="text-[13px] text-brand-deep underline">Go to your media library</Link>} />
  return (
    <>
      <h1 className="text-xl font-semibold">Shared collection</h1>
      <p className="mt-1 text-soft">What everyone who uses this CANVIO finds under Elements.</p>
      <Strip role="tablist" aria-label="Shared collection" className="mb-6 mt-5 flex gap-1 border-b border-line">{TABS.map(([id, name]) => <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setParams(id === 'items' ? {} : { view: id })} className={cx('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px]', tab === id ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}>{name}</button>)}</Strip>
      {tab === 'items' ? <Elements /> : tab === 'sources' ? <Libraries /> : <Failures />}
    </>
  )
}
