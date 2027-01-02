import { Ban, BadgeCheck, ExternalLink, FolderOpen, MoreHorizontal, PencilLine, Star, Trash2, TriangleAlert, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router'
import { FILES, LICENCES, PROJECTS, REASONS } from '@shared/market.mjs'
import { Button, EmptyState, IconButton, Menu, MenuItem, Modal, Spinner } from '@/components/ui'
import { Avatar, Notice, fullTime, useAct, useOnline } from '@/features/online/parts'
import { designPath } from '@/features/projects/actions'
import { Label, PageHead, Pick } from '@/features/social/parts'
import { BASE, api, apiFile } from '@/services/workspace/api'
import { askConfirm, askText, toast } from '@/stores/ui'
import { cx, downloadBlob, errorMessage, formatBytes, timeAgo } from '@/utils'
import { CollectionForm } from './collections'
import { CollectionCard, FiveStars, LicenceBox, Long, MakerName, Pages, Picture, Price, Stars, day, many } from './parts'
import { useMyPlace } from './place'
import { Fact } from './Studio'
import { copyOf } from './take'
import { SubTabs } from './Yours'
import type { Collection, Creator, ItemCard, MarketFile, Paged, Report, Review, Shelf, Taken, Waiting, WaitingFull } from './types'

/* The desk of the people who look after the marketplace. Every decision here is checked by the server and written down. */

interface Summary { boss: boolean; waiting: number; reports: number; live: number; creators: number; reviews: number; views: number; gets: number; saves: number }
const Loading = ({ error }: { error?: Error }) => (error ? <Notice tone="error">{error.message}</Notice> : <Spinner />)
const askWhy = (title: string, label: string, confirmLabel: string) => askText({ title, label, value: '', confirmLabel })
const Empty = ({ children }: { children: string }) => <p className="text-[13px] text-soft">{children}</p>

/* What people sent in */

function Look({ id, onDone, onClose }: { id: string; onDone: () => void; onClose: () => void }) {
  const go = useNavigate(), { data: v, error } = useOnline<WaitingFull>(`/market/manage/versions/${id}`), [busy, act] = useAct(), [work, setWork] = useState('')
  const decide = async (to: 'live' | 'changes' | 'rejected') => {
    const reason = to === 'live' ? '' : await askWhy(to === 'changes' ? 'What has to change?' : 'Why is this not approved?', 'The creator reads this', to === 'changes' ? 'Ask for changes' : 'Do not approve')
    if (reason === null) return
    await act(async () => { await api('POST', `/market/manage/versions/${id}/decide`, { to, reason }); onDone() }, to === 'live' ? 'Approved. Everybody can see it now' : 'The creator was told')
  }
  const open = async () => { setWork('Making a copy to look at'); try { const t = await api<Taken>('GET', `/market/manage/versions/${id}/content`), d = await copyOf({ ...t, title: `Review: ${t.title}` }, (_, l) => setWork(l), v?.pics[0]); if (d) void go(designPath(d)) } catch (e) { toast(errorMessage(e), 'error'); setWork('') } }
  const get = (f: MarketFile) => act(async () => downloadBlob(await apiFile(`/market/files/${f.id}`), f.name))
  return (
    <Modal title={v?.title ?? 'Review'} width={820} onClose={onClose} footer={v && <><Button variant="danger" disabled={busy} onClick={() => void decide('rejected')}>Do not approve</Button><Button disabled={busy} onClick={() => void decide('changes')}>Ask for changes</Button><Button variant="primary" disabled={busy} onClick={() => void decide('live')}>Approve</Button></>}>
      {!v ? <Loading error={error} /> : <div className="space-y-5 text-[13px]">
        {v.alerts.length > 0 && <ul className="space-y-1.5 rounded-xl bg-warn-tint p-3.5 text-warn">{v.alerts.map((a, k) => <li key={k} className="flex gap-2"><TriangleAlert size={14} className="mt-0.5 shrink-0" /><span>{a.kind === 'same' ? <>The file {a.file} is the same as one in <Link to={`/market/item/${a.item}`} className="underline">{a.title}</Link> by {a.by}.</> : a.kind === 'font' ? `${a.file} is a font. Check that its licence lets people pass it on.` : `${many(a.n ?? 0, 'earlier report')} about this creator turned out to be right.`}</span></li>)}</ul>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{v.pics.map((p, k) => <li key={p.id} className="h-32 overflow-hidden rounded-lg border border-line bg-ground"><a href={`${BASE}${p.url}`} target="_blank" rel="noreferrer" className="block size-full"><Picture pic={p} name={`Picture ${k + 1}`} className="!p-1" /></a></li>)}</ul>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-3"><p className="text-soft">By <MakerName maker={v.creator} /></p>{v.maker && <p className="text-xs text-soft">{many(v.maker.resources, 'resource')} on the shelves, creator since {day(v.maker.since)}</p>}<Long text={v.about} /><p className="text-xs text-soft">Tags: {v.tags.split(',').join(', ')}</p>{v.note && <p><span className="font-medium">New in version {v.n}:</span> {v.note}</p>}</div>
          <div className="space-y-3"><Price item={{ plan: v.plan, price: v.price, currency: v.currency, sale: null, saleUntil: null }} /><LicenceBox licence={v.licence || 'own'} terms={v.terms} credit={v.credit} short /></div></div>
        {v.old && <div className="rounded-xl bg-ground p-3.5"><p className="font-medium">On the shelves now, version {v.old.n}</p><p>{v.old.title}, {v.old.licence && LICENCES[v.old.licence].name.toLowerCase()}</p>{v.old.about !== v.about && <p className="text-soft">The description changed.</p>}</div>}
        {!!v.facts.sources?.length && <div><p className="font-medium">Work by others in it</p><ul>{v.facts.sources.map((s, k) => <li key={k}>{s.page ? <a href={s.page} target="_blank" rel="noreferrer noopener" className="text-brand-deep underline">{s.name}</a> : s.name}{s.author && `, by ${s.author}`}, {s.licence}</li>)}</ul></div>}
        {v.files.length > 0 && <div><p className="mb-1 font-medium">{many(v.files.length, 'file')}</p><ul className="thin-scroll max-h-40 overflow-y-auto">{v.files.map((f) => <li key={f.id} className="flex items-center justify-between gap-3 py-0.5"><span className="truncate">{f.name}</span><button type="button" disabled={busy} onClick={() => void get(f)} className="shrink-0 rounded text-xs text-brand-deep hover:underline">Download, {formatBytes(f.size)}</button></li>)}</ul></div>}
        {v.kind === 'template' && <div><Button size="sm" icon={FolderOpen} disabled={!!work} onClick={() => void open()}>{work || 'Open a copy'}</Button><p className="mt-1 text-xs text-soft">The copy goes in your own projects. Delete it when you are done.</p></div>}
        {v.past.length > 0 && <div><p className="font-medium">Earlier versions</p><ul className="text-soft">{v.past.map((p) => <li key={p.n}>Version {p.n}{p.at && `, ${day(p.at)}`}{p.reason && `: ${p.reason}`}</li>)}</ul></div>}
      </div>}
    </Modal>
  )
}
function Queue({ again }: { again: () => void }) {
  const { data, error, reload } = useOnline<Paged<Waiting>>('/market/manage/queue'), { place } = useMyPlace(), [open, setOpen] = useState<string>()
  if (!data) return <Loading error={error} />
  return <>{data.items.length ? <ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-3 px-3 py-3 text-[13px]"><span className="size-14 shrink-0 overflow-hidden rounded-lg bg-ground"><Picture pic={v.pics[0] ?? null} name="" className="!p-1" /></span><span className="min-w-44 flex-1"><span className="block truncate font-medium">{v.title}</span><span className="text-xs text-soft">{place?.categories.find((c) => c.id === v.category)?.one ?? v.category} by {v.creator.name}, {v.first ? 'first version' : `version ${v.n}`}{v.sentAt && `, sent ${timeAgo(v.sentAt)}`}</span></span>{v.alerts.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-warn"><TriangleAlert size={13} />{many(v.alerts.length, 'thing')} to check</span>}<Button size="sm" onClick={() => setOpen(v.id)}>Review</Button></li>)}</ul> : <EmptyState icon={UserCheck} title="Nothing is waiting" body="What creators send in appears here, oldest first." />}{open && <Look id={open} onClose={() => setOpen(undefined)} onDone={() => { setOpen(undefined); reload(); again() }} />}</>
}

/* Resources */

function Resources({ boss }: { boss: boolean }) {
  const [q, setQ] = useState(''), [state, setState] = useState(''), [page, setPage] = useState(1), { data, error, reload } = useOnline<Paged<ItemCard & { hidden: string; hiddenWhy: string }>>(`/market/manage/items?q=${encodeURIComponent(q)}&state=${state}&page=${page}`), [, act] = useAct()
  const patch = (id: string, b: object, done: string) => act(async () => { await api('PATCH', `/market/manage/items/${id}`, b); reload() }, done)
  const remove = async (i: ItemCard) => { const reason = await askWhy(`Remove "${i.name}"?`, 'Why? The creator reads this', 'Remove'); if (reason !== null) void patch(i.id, { hidden: 'removed', reason }, 'Removed from the marketplace') }
  const NAME: Record<string, string> = { withdrawn: 'Taken off by its maker', held: 'Held after a report', removed: 'Removed' }
  return <><div className="mb-4 flex flex-wrap gap-2"><input type="search" aria-label="Find a resource" placeholder="Find a resource" className="field h-9 max-w-64" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} /><Pick label="State" value={state} onChange={(v) => { setState(v); setPage(1) }} options={[['', 'All'], ['live', 'On the shelves'], ['featured', 'Featured and picks'], ['withdrawn', 'Taken off by makers'], ['held', 'Held'], ['removed', 'Removed']]} /></div>
    {!data ? <Loading error={error} /> : data.items.length ? <ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-[13px]"><span className="size-12 shrink-0 overflow-hidden rounded-lg bg-ground"><Picture pic={i.pic} name="" className="!p-1" /></span><span className="min-w-44 flex-1"><Link to={`/market/item/${i.id}`} className="block truncate rounded font-medium hover:underline">{i.name}</Link><span className="text-xs text-soft">{i.creator.name}, got by {many(i.got, 'person', 'people')}{i.hidden && <span className="text-warn">. {NAME[i.hidden]}{i.hiddenWhy && `: ${i.hiddenWhy}`}</span>}</span></span>{i.featured && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs text-brand-deep">Featured</span>}{i.pick && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs text-brand-deep">Editors' pick</span>}
      <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={MoreHorizontal} label={`More for ${i.name}`} active={open} onClick={toggle} />}>{boss && !i.hidden && <><MenuItem icon={Star} onSelect={() => void patch(i.id, { featured: !i.featured }, i.featured ? 'No longer featured' : 'Featured on the front page')}>{i.featured ? 'Stop featuring' : 'Feature'}</MenuItem><MenuItem icon={Star} onSelect={() => void patch(i.id, { pick: !i.pick }, i.pick ? 'No longer a pick' : "Added to the editors' picks")}>{i.pick ? 'Remove from picks' : 'Add to picks'}</MenuItem></>}{i.hidden === 'removed' ? <MenuItem icon={BadgeCheck} onSelect={() => void patch(i.id, { hidden: '' }, 'It is back in the marketplace')}>Put back</MenuItem> : <MenuItem icon={Ban} danger onSelect={() => void remove(i)}>Remove</MenuItem>}</Menu></li>)}</ul> : <Empty>Nothing found.</Empty>}{data && <Pages page={data.page} pages={data.pages} onPage={setPage} />}</>
}

/* Reports */

function Reports({ boss, again }: { boss: boolean; again: () => void }) {
  const [state, setState] = useState('open'), [page, setPage] = useState(1), { data, error, reload } = useOnline<Paged<Report>>(`/market/manage/reports?state=${state}&page=${page}`), [busy, act] = useAct()
  const decide = async (r: Report, to: 'held' | 'upheld' | 'dismissed') => {
    const text = to === 'held' ? '' : await askWhy(to === 'upheld' ? `The report is right` : 'The report is not right', to === 'upheld' ? 'Why? The creator reads this' : 'Why?', to === 'upheld' ? (r.about === 'creator' ? 'Close the account' : 'Remove it') : 'Leave it as it is')
    if (text !== null) void act(async () => { await api('POST', `/market/manage/reports/${r.id}`, { to, text }); reload(); again() }, to === 'held' ? 'Taken off the shelves while you look' : 'Decided')
  }
  return <><div className="mb-4"><Pick label="Reports" value={state} onChange={(v) => { setState(v); setPage(1) }} options={[['open', 'Open reports'], ['done', 'Decided reports']]} /></div>
    {!data ? <Loading error={error} /> : data.items.length ? <ul className="space-y-3">{data.items.map((r) => <li key={r.id} className="rounded-xl border border-line p-4 text-[13px]"><p className="flex flex-wrap items-center gap-2"><span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', REASONS[r.reason]?.rights ? 'bg-bad-tint text-danger' : 'bg-ground text-soft')}>{REASONS[r.reason]?.name ?? r.reason}</span>{r.held && r.state === 'open' && <span className="rounded-full bg-warn-tint px-2 py-0.5 text-xs text-warn">Off the shelves for now</span>}<span className="text-xs text-soft">{fullTime(r.at)}</span></p>
      <p className="mt-2 font-medium">{r.about === 'review' ? 'A review of ' : r.about === 'creator' ? 'The creator ' : ''}{r.item ? <Link to={`/market/item/${r.item}`} className="rounded hover:underline">{r.title}</Link> : r.title}{r.creator && r.about === 'item' && <span className="font-normal text-soft"> by {r.creator.name}{r.upheld > 0 && `, ${many(r.upheld, 'earlier report')} upheld`}</span>}</p><div className="mt-1"><Long text={r.text} /></div>
      {r.original && <p className="mt-1">Original work: {/^https:\/\//.test(r.original) ? <a href={r.original} target="_blank" rel="noreferrer noopener nofollow" className="inline-flex items-center gap-1 break-all text-brand-deep underline">{r.original}<ExternalLink size={12} /></a> : r.original}</p>}
      <p className="mt-1 text-xs text-soft">From {r.by?.name ?? r.contact?.name ?? 'a visitor'}{r.contact && `, ${r.contact.name}, ${r.contact.email}`}</p>{r.answer && <div className="mt-2 rounded-lg bg-ground p-3"><p className="text-xs text-soft">Answer of the creator</p><p className="whitespace-pre-wrap">{r.answer}</p></div>}
      {r.state === 'open' ? <div className="mt-3 flex flex-wrap gap-2">{r.about === 'item' && !r.held && <Button size="sm" disabled={busy} onClick={() => void decide(r, 'held')}>Take down while you look</Button>}{(r.about !== 'creator' || boss) && <Button size="sm" variant="danger" disabled={busy} onClick={() => void decide(r, 'upheld')}>{r.about === 'creator' ? 'Close the creator account' : r.about === 'review' ? 'Remove the review' : 'Remove the resource'}</Button>}<Button size="sm" disabled={busy} onClick={() => void decide(r, 'dismissed')}>Leave it as it is</Button></div> : <p className="mt-2 text-xs text-soft">{r.state === 'upheld' ? 'Agreed' : 'Left as it is'} by {r.decidedBy ?? 'someone who left'}{r.decidedAt && `, ${day(r.decidedAt)}`}. {r.decision}</p>}</li>)}</ul> : <Empty>{state === 'open' ? 'No open reports.' : 'Nothing was decided yet.'}</Empty>}{data && <Pages page={data.page} pages={data.pages} onPage={setPage} />}</>
}

function Reviews() {
  const [page, setPage] = useState(1), { data, error, reload } = useOnline<Paged<Review>>(`/market/manage/reviews?page=${page}`), [busy, act] = useAct()
  const hide = async (r: Review) => { const reason = r.hidden ? '' : await askWhy('Hide this review?', 'Why? Its writer reads this', 'Hide'); if (reason !== null) void act(async () => { await api('PATCH', `/market/manage/reviews/${r.id}`, { hidden: !r.hidden, reason }); reload() }, r.hidden ? 'Shown again' : 'Hidden') }
  return !data ? <Loading error={error} /> : data.items.length ? <><ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((r) => <li key={r.id} className={cx('flex flex-wrap items-start gap-3 px-4 py-3 text-[13px]', r.hidden && 'opacity-70')}><span className="min-w-44 flex-1"><span className="flex flex-wrap items-center gap-2"><FiveStars value={r.stars} size={12} /><Link to={`/market/item/${r.item}`} className="rounded font-medium hover:underline">{r.title}</Link><span className="text-xs text-soft">{r.by?.name ?? 'Someone who left'}, {day(r.at)}</span></span>{r.body && <span className="mt-1 block whitespace-pre-wrap break-words">{r.body}</span>}{r.hidden && <span className="text-xs text-warn">Hidden. {r.hiddenWhy}</span>}</span><Button size="sm" disabled={busy} onClick={() => void hide(r)}>{r.hidden ? 'Show' : 'Hide'}</Button></li>)}</ul><Pages page={data.page} pages={data.pages} onPage={setPage} /></> : <Empty>No reviews yet.</Empty>
}

function Creators({ boss }: { boss: boolean }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), { data, error, reload } = useOnline<Paged<Creator & { blocked: boolean }>>(`/market/manage/creators?q=${encodeURIComponent(q)}&page=${page}`), [, act] = useAct()
  const patch = (c: Creator, b: object, done: string) => act(async () => { await api('PATCH', `/market/manage/creators/${c.id}`, b); reload() }, done)
  const close = async (c: Creator & { blocked: boolean }) => { if (c.blocked || await askConfirm({ title: `Close the creator account of ${c.name}?`, body: 'Their resources disappear from the marketplace and they cannot publish. Their own projects are not touched, and you can open the account again.', confirmLabel: 'Close account', danger: true })) void patch(c, { blocked: !c.blocked }, c.blocked ? 'The account is open again' : 'The account is closed') }
  return <><input type="search" aria-label="Find a creator" placeholder="Find a creator" className="field mb-4 h-9 max-w-64" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />{!data ? <Loading error={error} /> : data.items.length ? <ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]"><Avatar person={c} size={32} /><span className="min-w-44 flex-1"><Link to={`/market/creator/${c.username}`} className="rounded font-medium hover:underline">{c.name}</Link><span className="block text-xs text-soft">{many(c.resources, 'resource')}, {many(c.followers, 'follower')}{c.verified && ', verified'}{c.featured && ', featured'}{c.blocked && <span className="text-danger">, closed</span>}</span></span><Stars value={c.stars} count={c.reviews} />{boss && <Menu align="end" trigger={({ open, toggle }) => <IconButton icon={MoreHorizontal} label={`More for ${c.name}`} active={open} onClick={toggle} />}><MenuItem icon={BadgeCheck} onSelect={() => void patch(c, { verified: !c.verified }, c.verified ? 'No longer verified' : 'Verified')}>{c.verified ? 'Remove verified mark' : 'Mark as verified'}</MenuItem><MenuItem icon={Star} onSelect={() => void patch(c, { featured: !c.featured }, c.featured ? 'No longer featured' : 'Featured on the front page')}>{c.featured ? 'Stop featuring' : 'Feature'}</MenuItem><MenuItem icon={Ban} danger={!c.blocked} onSelect={() => void close(c)}>{c.blocked ? 'Open the account again' : 'Close the account'}</MenuItem></Menu>}</li>)}</ul> : <Empty>No creators found.</Empty>}{data && <Pages page={data.page} pages={data.pages} onPage={setPage} />}</>
}

/* Categories, collections and people */

type Cat = Shelf & { place: number; hidden: boolean; built: boolean }
const KINDS: Record<string, string> = { design: 'Designs', animation: 'Animations', whiteboard: 'Whiteboards', video: 'Videos', document: 'Documents', sheet: 'Spreadsheets', email: 'Emails' }, GROUPS: Record<string, string> = { picture: 'Pictures', drawing: 'Drawings', photo: 'Photos', video: 'Video files', audio: 'Sounds', font: 'Fonts', pdf: 'PDF files' }
function Category({ c, last, onClose, onSaved }: { c?: Cat; last: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: c?.name ?? '', about: c?.about ?? '', place: c?.place ?? last + 1, hidden: c?.hidden ?? false, projects: c?.projects ?? [], files: c?.files ?? [] }), [busy, act] = useAct(), id = c?.id ?? f.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  const tick = (k: 'projects' | 'files', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  return <Modal title={c ? `Edit ${c.name}` : 'New category'} width={480} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || id.length < 2 || (!c && !f.projects.length && !f.files.length)} onClick={() => void act(async () => { await api('PUT', `/market/manage/categories/${id}`, f); onSaved() }, 'Category saved')}>Save</Button></>}>
    <div className="space-y-4"><Label text="Name"><input className="field" maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Label><Label text="Description"><input className="field" maxLength={200} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></Label><Label text="Place in the list" hint="Lower numbers come first"><input type="number" min={0} max={10000} className="field w-28" value={f.place} onChange={(e) => setF({ ...f, place: Number(e.target.value) || 0 })} /></Label>
      {!c?.built && ([['projects', 'Projects it takes', PROJECTS, KINDS], ['files', 'Files it takes', Object.keys(FILES), GROUPS]] as const).map(([k, l, all, names]) => <fieldset key={k}><legend className="mb-1.5 text-[13px] font-medium">{l}</legend><div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">{all.map((v) => <label key={v} className="flex items-center gap-1.5"><input type="checkbox" className="accent-brand" checked={f[k].includes(v)} onChange={() => tick(k, v)} />{names[v]}</label>)}</div></fieldset>)}
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked })} />Hide it from the marketplace</label></div></Modal>
}
function Categories({ boss }: { boss: boolean }) {
  const { data, error, reload } = useOnline<{ items: Cat[] }>('/market/manage/categories'), { reload: again } = useMyPlace(), [edit, setEdit] = useState<Cat | 'new'>(), [, act] = useAct(), done = () => { reload(); again() }
  if (!data) return <Loading error={error} />
  const remove = async (c: Cat) => { if (await askConfirm({ title: `Delete ${c.name}?`, body: 'Only an empty category can be deleted.', confirmLabel: 'Delete', danger: true })) void act(async () => { await api('DELETE', `/market/manage/categories/${c.id}`); done() }, 'Category deleted') }
  return <>{boss && <div className="mb-4"><Button size="sm" onClick={() => setEdit('new')}>New category</Button></div>}<ul className="divide-y divide-line rounded-xl border border-line">{data.items.map((c) => <li key={c.id} className="flex items-center gap-2 px-4 py-2 text-[13px]"><span className="min-w-0 flex-1"><span className={c.hidden ? 'text-soft' : 'font-medium'}>{c.name}</span><span className="block truncate text-xs text-soft">{many(c.n, 'resource')}{c.hidden && ', hidden'}, takes {[...c.projects.map((p) => KINDS[p]), ...c.files.map((x) => GROUPS[x])].join(', ').toLowerCase()}</span></span>{boss && <><IconButton icon={PencilLine} label={`Edit ${c.name}`} onClick={() => setEdit(c)} />{!c.built && <IconButton icon={Trash2} label={`Delete ${c.name}`} onClick={() => void remove(c)} />}</>}</li>)}</ul>{edit && <Category c={edit === 'new' ? undefined : edit} last={Math.max(...data.items.map((c) => c.place))} onClose={() => setEdit(undefined)} onSaved={() => { setEdit(undefined); done() }} />}</>
}
function Collections({ boss }: { boss: boolean }) {
  const { data, error, reload } = useOnline<{ items: Collection[] }>('/market/manage/collections'), [edit, setEdit] = useState<Collection | 'new'>()
  if (!data) return <Loading error={error} />
  return <><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[13px] text-soft">Lists on the front page. Seasonal ones are shown between two dates.</p>{boss && <Button size="sm" onClick={() => setEdit('new')}>New collection</Button>}</div>{data.items.length ? <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{data.items.map((c) => <li key={c.id}><CollectionCard c={c} /><p className="mt-1 flex items-center justify-between text-xs text-soft"><span>{c.kind === 'season' ? `${c.startsAt ? day(c.startsAt) : 'Now'} to ${c.endsAt ? day(c.endsAt) : 'open end'}` : c.live ? 'Shown' : 'Not shown'}</span>{boss && <button type="button" className="rounded text-brand-deep hover:underline" onClick={() => setEdit(c)}>Edit</button>}</p></li>)}</ul> : <Empty>No collections yet.</Empty>}{edit && <CollectionForm kinds start={edit === 'new' ? undefined : edit} onClose={() => setEdit(undefined)} onSaved={() => { setEdit(undefined); reload() }} />}</>
}
function Staff({ boss }: { boss: boolean }) {
  const { data, error, reload } = useOnline<{ admins: Creator[]; reviewers: Creator[] }>('/market/manage/staff'), [who, setWho] = useState(''), [busy, act] = useAct()
  if (!data) return <Loading error={error} />
  const Line = ({ p, what, off }: { p: Creator; what: string; off?: boolean }) => <li className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><Avatar person={p} size={28} /><span className="flex-1">{p.name}<span className="block text-xs text-soft">{what}</span></span>{off && <Button size="sm" disabled={busy} onClick={async () => { if (await askConfirm({ title: `Remove ${p.name} as a reviewer?`, body: 'What they decided stays as it is.', confirmLabel: 'Remove' })) void act(async () => { await api('DELETE', `/market/manage/staff/${p.id}`); reload() }, 'Removed') }}>Remove</Button>}</li>
  return <div className="max-w-xl"><p className="mb-4 text-[13px] text-soft">Reviewers look at what is sent in, reports and reviews. Only administrators can feature resources, change categories and manage people.</p>{boss && <form className="mb-5 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api('PUT', '/market/manage/staff', { who }); setWho(''); reload() }, 'Added as a reviewer') }}><div className="flex-1"><Label text="Add a reviewer"><input className="field" placeholder="Email address or username" value={who} onChange={(e) => setWho(e.target.value)} /></Label></div><Button type="submit" variant="primary" disabled={busy || !who.trim()}>Add</Button></form>}<ul className="divide-y divide-line rounded-xl border border-line">{data.admins.map((p) => <Line key={p.id} p={p} what="Administrator" />)}{data.reviewers.map((p) => <Line key={p.id} p={p} what="Reviewer" off={boss} />)}</ul></div>
}
function Activity() {
  const { data, error } = useOnline<{ items: { at: number; action: string; by: string; detail: Record<string, unknown> }[] }>('/market/manage/log')
  if (!data) return <Loading error={error} />
  const say = (d: Record<string, unknown>) => [d.title, d.name, d.reason].filter((x): x is string => typeof x === 'string' && !!x).join(', ')
  return data.items.length ? <ul className="divide-y divide-line rounded-xl border border-line text-[13px]">{data.items.map((l, k) => <li key={k} className="flex flex-wrap justify-between gap-2 px-4 py-2"><span><span className="font-medium">{l.by}</span>: {l.action}{say(l.detail) && <span className="text-soft">. {say(l.detail)}</span>}</span><time className="text-xs text-soft">{fullTime(l.at)}</time></li>)}</ul> : <Empty>Nothing happened yet.</Empty>
}

export default function Manage() {
  const { data: s, error, reload } = useOnline<Summary>('/market/manage')
  if (!s) return error ? <EmptyState title="Only reviewers can open this" body={error.status === 403 ? 'An administrator of this CANVIO can make you a reviewer.' : error.message} /> : <Spinner />
  return (
    <>
      <PageHead title="Review" note="Look after what people share here. Everything you decide is written down with your name." />
      <dl className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4"><Fact name="Waiting for review" value={s.waiting.toLocaleString()} /><Fact name="Open reports" value={s.reports.toLocaleString()} /><Fact name="On the shelves" value={s.live.toLocaleString()} note={`By ${many(s.creators, 'creator')}`} /><Fact name="Got in 30 days" value={s.gets.toLocaleString()} note={`${many(s.views, 'view')}, ${many(s.saves, 'save')}`} /></dl>
      <SubTabs name="Review" tabs={[['/market/manage', 'Waiting'], ['/market/manage/reports', 'Reports'], ['/market/manage/resources', 'Resources'], ['/market/manage/reviews', 'Reviews'], ['/market/manage/creators', 'Creators'], ['/market/manage/collections', 'Collections'], ['/market/manage/categories', 'Categories'], ['/market/manage/people', 'Reviewers'], ['/market/manage/activity', 'Activity']]} />
      <Routes><Route index element={<Queue again={reload} />} /><Route path="reports" element={<Reports boss={s.boss} again={reload} />} /><Route path="resources" element={<Resources boss={s.boss} />} /><Route path="reviews" element={<Reviews />} /><Route path="creators" element={<Creators boss={s.boss} />} /><Route path="collections" element={<Collections boss={s.boss} />} /><Route path="categories" element={<Categories boss={s.boss} />} /><Route path="people" element={<Staff boss={s.boss} />} /><Route path="activity" element={<Activity />} /><Route path="*" element={<Navigate to="/market/manage" replace />} /></Routes>
    </>
  )
}
