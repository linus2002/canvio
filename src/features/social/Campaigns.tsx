import { ArrowLeft, CalendarDays, Copy, Ellipsis, FolderKanban, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { PLATFORMS } from '../../../shared/social.mjs'
import { Button, EmptyState, IconButton, Menu, MenuDivider, MenuItem, Modal, Segmented, Spinner } from '@/components/ui'
import { pickAssets } from '@/features/assets/workspace'
import { Avatar, useAct, useOnline } from '@/features/online/parts'
import { askConfirm } from '@/stores/ui'
import { cx } from '@/utils'
import { NumberTiles, PostTable } from './Analytics'
import CalendarPage from './CalendarPage'
import { fromAsset } from './media'
import { Preparing, postable, usePreparing } from './MediaField'
import { Card, Label, MediaThumb, PageHead, Pick, PlatformMark } from './parts'
import { PostRows } from './PostRow'
import { send, usePosts, useSocial, useSocialNews, withTeam } from './store'
import { fromFields, showDate, toFields } from './time'
import type { Campaign, CampaignStatus, NumbersPage, UsedMedia } from './types'

export const CAMPAIGN: Record<CampaignStatus, { label: string; ink: string; tint: string }> = { planned: { label: 'Planned', ink: '#4b00a8', tint: '#f2e6ff' }, active: { label: 'Active', ink: '#17653a', tint: '#e3f5ea' }, paused: { label: 'Paused', ink: '#84500a', tint: '#fff2dc' }, done: { label: 'Finished', ink: '#5f5570', tint: '#f3f0f7' } }
const Badge = ({ status }: { status: CampaignStatus }) => <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium" style={{ color: CAMPAIGN[status].ink, background: CAMPAIGN[status].tint }}>{CAMPAIGN[status].label}</span>
const COLORS = ['#7100D6', '#1F8FC4', '#2E9A5B', '#C77700', '#D9449A', '#C2312B', '#5F5570'], GOALS = ['Awareness', 'Engagement', 'Traffic', 'Sales', 'New followers', 'Education', 'Event']
const span = (c: Campaign, zone: string) => (c.startsAt || c.endsAt ? `${c.startsAt ? showDate(c.startsAt, zone) : 'Any time'} to ${c.endsAt ? showDate(c.endsAt, zone) : 'open end'}` : 'No dates')

function CampaignDialog({ campaign, onClose, onSaved }: { campaign?: Campaign; onClose: () => void; onSaved: (c: Campaign) => void }) {
  const { accounts, zone, teamId } = useSocial(), [busy, act] = useAct()
  const [f, setF] = useState({ name: campaign?.name ?? '', description: campaign?.description ?? '', objective: campaign?.objective ?? '', color: campaign?.color ?? COLORS[0], status: campaign?.status ?? ('planned' as CampaignStatus), from: campaign?.startsAt ? toFields(campaign.startsAt, zone).date : '', to: campaign?.endsAt ? toFields(campaign.endsAt, zone).date : '', accounts: campaign?.accounts ?? [], tags: (campaign?.tags ?? []).map((t) => `#${t}`).join(' ') }), put = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const wrong = !!f.from && !!f.to && f.to < f.from
  const save = () => void act(async () => {
    const body = { name: f.name.trim(), description: f.description, objective: f.objective, color: f.color, status: f.status, startsAt: f.from ? fromFields(f.from, '00:00', zone) : null, endsAt: f.to ? fromFields(f.to, '23:59', zone) : null, accounts: f.accounts, tags: f.tags.split(/[\s,]+/).map((t) => t.replace(/^#+/, '')).filter(Boolean) }
    onSaved(campaign ? await send<Campaign>('PATCH', `/social/campaigns/${campaign.id}`, body) : await send<Campaign>('POST', '/social/campaigns', { team: teamId, ...body })); onClose()
  }, campaign ? 'Campaign saved' : 'Campaign created')
  return (
    <Modal title={campaign ? 'Edit campaign' : 'New campaign'} width={600} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !f.name.trim() || wrong} onClick={save}>{campaign ? 'Save' : 'Create campaign'}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (f.name.trim() && !wrong) save() }}>
        <Label text="Name"><input autoFocus className="field h-9 font-normal" maxLength={100} value={f.name} onChange={(e) => put({ name: e.target.value })} /></Label>
        <Label text="Description"><textarea className="field min-h-20 font-normal" maxLength={2000} value={f.description} onChange={(e) => put({ description: e.target.value })} /></Label>
        <div className="grid gap-4 sm:grid-cols-2"><Label text="Objective"><input list="campaign-goals" className="field h-9 font-normal" maxLength={200} placeholder="What it should achieve" value={f.objective} onChange={(e) => put({ objective: e.target.value })} /><datalist id="campaign-goals">{GOALS.map((g) => <option key={g} value={g} />)}</datalist></Label><Label text="Status"><Pick label="Status" className="w-full font-normal" value={f.status} onChange={(v) => put({ status: v as CampaignStatus })} options={(Object.keys(CAMPAIGN) as CampaignStatus[]).map((s) => [s, CAMPAIGN[s].label])} /></Label><Label text="First day"><input type="date" className="field h-9 font-normal" value={f.from} onChange={(e) => put({ from: e.target.value })} /></Label><Label text="Last day"><input type="date" className="field h-9 font-normal" min={f.from} value={f.to} onChange={(e) => put({ to: e.target.value })} /></Label></div>
        {wrong && <p role="alert" className="text-[13px] text-danger">The campaign ends before it starts.</p>}
        <Label text="Hashtags of the campaign" hint="Offered while you write posts for it."><input className="field h-9 font-normal" placeholder="#spring #sale" value={f.tags} onChange={(e) => put({ tags: e.target.value })} /></Label>
        <fieldset><legend className="mb-1.5 text-[13px] font-medium">Colour</legend><div className="flex gap-2">{COLORS.map((c, i) => <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={f.color === c} onClick={() => put({ color: c })} className={cx('size-8 rounded-full', f.color === c && 'outline-2 outline-offset-2 outline-brand')} style={{ background: c }} />)}</div></fieldset>
        {accounts.length > 0 && <fieldset><legend className="mb-1.5 text-[13px] font-medium">Accounts</legend><div className="grid gap-2 sm:grid-cols-2">{accounts.map((a) => <label key={a.id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={f.accounts.includes(a.id)} onChange={(e) => put({ accounts: e.target.checked ? [...f.accounts, a.id] : f.accounts.filter((x) => x !== a.id) })} /><PlatformMark platform={a.platform} size={18} named />{a.name}</label>)}</div></fieldset>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export default function Campaigns() {
  const { campaignId } = useParams(), { campaigns, zone, may } = useSocial(), [making, setMaking] = useState(false), go = useNavigate(), campaign = campaigns.find((c) => c.id === campaignId)
  if (campaignId) return campaign ? <One key={campaign.id} campaign={campaign} /> : <EmptyState icon={FolderKanban} title="This campaign was not found" body="It may have been deleted, or belongs to another workspace." action={<Button onClick={() => void go('/social/campaigns')}>All campaigns</Button>} />
  return (
    <div>
      <PageHead title="Campaigns" note="Keep the posts, pictures and results of one plan together.">{may('create') && <Button variant="primary" icon={Plus} onClick={() => setMaking(true)}>New campaign</Button>}</PageHead>
      {campaigns.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{campaigns.map((c) => { const total = Object.values(c.posts).reduce((a, b) => a + b, 0); return <li key={c.id}><Link to={`/social/campaigns/${c.id}`} className="block h-full rounded-2xl border border-line bg-white p-5 hover:border-field"><span className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ background: c.color }} /><span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span><Badge status={c.status} /></span><span className="mt-2 line-clamp-2 block text-[13px] text-soft">{c.description || c.objective || 'No description'}</span><span className="mt-3 block text-xs text-soft">{span(c, zone)}</span><span className="mt-1 block text-xs text-soft">{total} {total === 1 ? 'post' : 'posts'}, {c.posts.published ?? 0} published{c.posts.scheduled ? `, ${c.posts.scheduled} planned` : ''}</span></Link></li> })}</ul>
        : <EmptyState icon={FolderKanban} title="No campaigns yet" body="A campaign has its own calendar, files and results." action={may('create') ? <Button onClick={() => setMaking(true)}>New campaign</Button> : undefined} />}
      {making && <CampaignDialog onClose={() => setMaking(false)} onSaved={(c) => void go(`/social/campaigns/${c.id}`)} />}
    </div>
  )
}

type Tab = 'posts' | 'calendar' | 'media' | 'results'
function One({ campaign: c }: { campaign: Campaign }) {
  const { zone, may, accounts, reload, teamId } = useSocial(), [q, setQ] = useSearchParams(), tab = (['posts', 'calendar', 'media', 'results'] as const).find((t) => t === q.get('tab')) ?? 'posts', [editing, setEditing] = useState(false), [, act] = useAct(), go = useNavigate()
  const remove = async () => { if (await askConfirm({ title: `Delete "${c.name}"?`, body: 'Its posts are kept, without a campaign.', confirmLabel: 'Delete', danger: true }) && await act(() => send('DELETE', `/social/campaigns/${c.id}`), 'Campaign deleted')) void go('/social/campaigns') }
  const again = () => void act(async () => { const n = await send<Campaign>('POST', '/social/campaigns', { team: teamId, name: `${c.name.slice(0, 90)} (copy)`, description: c.description, objective: c.objective, color: c.color, accounts: c.accounts, tags: c.tags }); void go(`/social/campaigns/${n.id}`) }, 'Campaign copied, without its posts')
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <IconButton icon={ArrowLeft} label="All campaigns" onClick={() => void go('/social/campaigns')} />
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="size-3.5 rounded-full" style={{ background: c.color }} /><h1 className="text-xl font-semibold">{c.name}</h1><Badge status={c.status} /></div>{c.description && <p className="mt-1 max-w-2xl whitespace-pre-wrap text-sm text-soft">{c.description}</p>}<p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-soft"><span>{span(c, zone)}</span>{c.objective && <span>Objective: {c.objective}</span>}{c.tags.length > 0 && <span>{c.tags.map((t) => `#${t}`).join(' ')}</span>}<span className="flex gap-1">{accounts.filter((a) => c.accounts.includes(a.id)).map((a) => <span key={a.id} title={`${a.name}, ${PLATFORMS[a.platform].name}`}><PlatformMark platform={a.platform} size={18} named /></span>)}</span>{c.createdBy && <span className="inline-flex items-center gap-1.5"><Avatar person={c.createdBy} size={18} />{c.createdBy.name}</span>}</p></div>
        {may('create') && <><Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button><Link to={`/social/new?campaign=${c.id}`} className="brand-action inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium text-white"><Plus size={17} />Add post</Link><Menu align="end" trigger={({ open, toggle }) => <IconButton icon={Ellipsis} label="More" aria-expanded={open} onClick={toggle} />}><MenuItem icon={Copy} onSelect={again}>Duplicate without posts</MenuItem><MenuDivider /><MenuItem icon={Trash2} danger onSelect={() => void remove()}>Delete</MenuItem></Menu></>}
      </div>
      <div className="mb-5 max-w-md"><Segmented label="Show" value={tab} onChange={(v: Tab) => setQ((x) => { x.set('tab', v); return x }, { replace: true })} options={[{ value: 'posts', label: 'Posts' }, { value: 'calendar', label: 'Calendar' }, { value: 'media', label: 'Files' }, { value: 'results', label: 'Results' }]} /></div>
      {tab === 'posts' ? <Posts id={c.id} /> : tab === 'calendar' ? <CalendarPage campaign={c.id} /> : tab === 'media' ? <Files id={c.id} /> : <Results campaign={c} />}
      {editing && <CampaignDialog campaign={c} onClose={() => setEditing(false)} onSaved={reload} />}
    </div>
  )
}
function Posts({ id }: { id: string }) {
  const { posts, total } = usePosts({ campaign: id, size: 200 })
  return !posts ? <Spinner label="Loading posts" /> : posts.length ? <Card className="py-1"><PostRows posts={posts} />{total > posts.length && <p className="py-3 text-[13px] text-soft">Showing {posts.length} of {total}. Search under Posts for the others.</p>}</Card> : <EmptyState icon={CalendarDays} title="No posts in this campaign" body="Add a new post, or move one here from its menu." />
}
function Files({ id }: { id: string }) {
  const { teamId, may } = useSocial(), { data, reload } = useOnline<UsedMedia[]>(withTeam('/social/media', teamId)), { work, run, cancel } = usePreparing(), [busy, act] = useAct(), list = data?.filter((m) => m.campaigns.includes(id))
  useSocialNews(teamId, reload)
  const add = () => pickAssets({ title: 'Add files to the campaign', accepts: postable, multiple: true, onPick: (l) => void run(async (o) => { for (const [i, a] of l.entries()) await fromAsset(a, { teamId, campaign: id }, { ...o, onProgress: (f, t) => o.onProgress((i + f) / l.length, t) }) }).then(reload) })
  return (
    <div className="space-y-4">
      {may('create') && !work && <Button icon={Upload} onClick={add}>Add files</Button>}{work && <Preparing work={work} onCancel={cancel} />}
      {!list ? <Spinner label="Loading files" /> : list.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{list.map((m) => <li key={m.id} className="rounded-xl border border-line bg-white p-2"><MediaThumb media={m} label={m.name} className="h-32 rounded-lg" /><p className="mt-1.5 truncate text-xs font-medium">{m.name}</p><p className="flex items-center justify-between text-xs text-soft">{m.posts.length ? `In ${m.posts.length} ${m.posts.length === 1 ? 'post' : 'posts'}` : 'Not posted yet'}{!m.posts.length && may('create') && <IconButton icon={Trash2} size={14} className="size-7" disabled={busy} label={`Remove ${m.name}`} onClick={() => void act(() => send('DELETE', `/social/campaigns/${id}/media/${m.id}`)).then(reload)} />}</p></li>)}</ul> : <EmptyState icon={Upload} title="No files yet" body="Pictures and videos of the campaign's posts show up here, and you can add more to use later." />}
    </div>
  )
}
function Results({ campaign }: { campaign: Campaign }) {
  const { teamId } = useSocial(), { data, reload } = useOnline<NumbersPage>(withTeam('/social/numbers', teamId, { campaign: campaign.id }))
  useSocialNews(teamId, reload)
  return !data ? <Spinner label="Loading results" /> : data.posts.length ? <div className="space-y-5"><NumberTiles posts={data.posts} /><PostTable posts={data.posts} /></div> : <EmptyState icon={FolderKanban} title="No results yet" body="They appear once a post of this campaign is published." />
}
