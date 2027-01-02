import { Bell, CheckCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { Button, EmptyState, Popover, Spinner } from '@/components/ui'
import { useTitle } from '@/hooks'
import { api, type Notification } from '@/services/workspace/api'
import { countUnread, loadTeams, onNews, setActive, useWorkspace } from '@/stores/workspace'
import { cx, errorMessage, timeAgo } from '@/utils'
import { notice, placeOf } from './happenings'
import { Avatar, fullTime, useAct } from './parts'

type Page = { items: Notification[]; unread: number }
const GROUPS: Record<string, { label: string; has: (t: string) => boolean }> = {
  all: { label: 'Everything', has: () => true },
  comments: { label: 'Comments and mentions', has: (t) => ['comment', 'reply', 'mention'].includes(t) },
  invitations: { label: 'Invitations and shares', has: (t) => ['team-invite', 'project-shared', 'joined'].includes(t) },
  social: { label: 'Social media', has: (t) => t.startsWith('social-') },
  market: { label: 'Marketplace', has: (t) => t.startsWith('market-') },
  access: { label: 'Access and updates', has: (t) => !/^(social|market)-/.test(t) && !['comment', 'reply', 'mention', 'team-invite', 'project-shared', 'joined'].includes(t) },
}

function useNotifications(unreadOnly: boolean) {
  const [list, setList] = useState<Notification[]>(), [more, setMore] = useState(false), [error, setError] = useState('')
  const load = useCallback(() => { void api<Page>('GET', `/notifications${unreadOnly ? '?unread=1' : ''}`).then((p) => { setList(p.items); setMore(p.items.length >= 60); setError(''); useWorkspace.setState({ unread: p.unread }) }, (e) => setError(errorMessage(e))) }, [unreadOnly])
  useEffect(() => { load(); return onNews((n) => { if (n.type === 'ready' || n.type === 'notification' || n.type === 'notifications') load() }) }, [load])
  const older = () => { if (list?.length) void api<Page>('GET', `/notifications?before=${list[list.length - 1].at}${unreadOnly ? '&unread=1' : ''}`).then((p) => { setList([...list, ...p.items]); setMore(p.items.length >= 60) }, (e) => setError(errorMessage(e))) }
  return { list, more, error, load, older }
}
const mark = async (body: object) => { await api('POST', '/notifications/read', body); await countUnread() }

function Row({ n, onOpen, onChange }: { n: Notification; onOpen?: () => void; onChange: () => void }) {
  const go = useNavigate(), [busy, act] = useAct(), to = placeOf(n), invite = n.type === 'team-invite' ? String(n.data.invitationId) : null
  const open = () => { if (!n.readAt) void mark({ ids: [n.id] }).then(onChange, () => undefined); if (to && !invite) { onOpen?.(); if (n.type.startsWith('social-')) setActive(n.teamId); void go(to) } }
  const answer = (yes: boolean) => void act(async () => {
    const r = await api<{ team?: { id: string } }>('POST', `/invitations/${invite}/${yes ? 'accept' : 'decline'}`, {})
    if (yes && r.team) { await loadTeams(); setActive(r.team.id); onOpen?.(); void go('/') } else onChange()
  }, yes ? 'You joined the team' : 'Invitation declined')
  return (
    <li className={cx('flex gap-3 px-4 py-3 text-[13px]', !n.readAt && 'bg-brand-tint/50')}>
      <Avatar person={n.actor ?? { name: 'CANVIO' }} size={30} />
      <div className="min-w-0 flex-1">
        <button type="button" className="block w-full rounded text-left" onClick={open}><span className="line-clamp-3 break-words"><span className="font-medium">{n.actor?.name ?? (/^(social|market)-/.test(n.type) ? 'CANVIO' : 'Someone')}</span> {notice(n)}</span><time className="text-xs text-soft" title={fullTime(n.at)}>{timeAgo(n.at)}</time></button>
        {invite && <div className="mt-2 flex gap-2"><Button size="sm" variant="primary" disabled={busy} onClick={() => answer(true)}>Accept</Button><Button size="sm" disabled={busy} onClick={() => answer(false)}>Decline</Button></div>}
      </div>
      <button type="button" aria-label={n.readAt ? 'Mark as unread' : 'Mark as read'} title={n.readAt ? 'Mark as unread' : 'Mark as read'} className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-ground" onClick={() => void mark({ ids: [n.id], unread: !!n.readAt }).then(onChange, () => undefined)}><span className={cx('size-2.5 rounded-full border border-brand', !n.readAt && 'bg-brand')} /></button>
    </li>
  )
}

function Recent({ close }: { close: () => void }) {
  const { list, error, load } = useNotifications(false)
  return (
    <div>
      <div className="flex items-center justify-between px-4 pb-2 pt-3"><h2 className="font-semibold">Notifications</h2><Button size="sm" variant="ghost" icon={CheckCheck} disabled={!list?.some((n) => !n.readAt)} onClick={() => void mark({ all: true }).then(load)}>Mark all read</Button></div>
      <div className="thin-scroll max-h-[min(440px,60dvh)] overflow-y-auto border-y border-line">{list?.length ? <ul className="divide-y divide-line">{list.slice(0, 15).map((n) => <Row key={n.id} n={n} onOpen={close} onChange={load} />)}</ul> : <p className="px-4 py-8 text-center text-[13px] text-soft">{error || (list ? 'Nothing new' : 'Loading')}</p>}</div>
      <Link to="/notifications" onClick={close} className="block rounded-b-xl px-4 py-3 text-center text-[13px] font-medium text-brand-deep hover:bg-ground">See all notifications</Link>
    </div>
  )
}

export function NotificationBell() {
  const unread = useWorkspace((s) => s.unread)
  return (
    <Popover width={360} panelClass="p-0" trigger={({ open, toggle }) => <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open} onClick={toggle} className="relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-ground"><Bell size={18} />{unread > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}</button>}>
      {(close) => <Recent close={close} />}
    </Popover>
  )
}

export default function NotificationsPage() {
  const phase = useWorkspace((s) => s.phase), [unread, setUnread] = useState(false), [group, setGroup] = useState('all')
  const { list, more, error, load, older } = useNotifications(unread)
  useTitle('Notifications')
  if (phase === 'out' || phase === 'off') return <Navigate to="/signin?next=/notifications" replace />
  const shown = list?.filter((n) => GROUPS[group].has(n.type))
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold">Notifications</h1>
      <div className="my-5 flex flex-wrap items-center gap-2"><select aria-label="Kind of notification" className="field h-9 w-auto" value={group} onChange={(e) => setGroup(e.target.value)}>{Object.entries(GROUPS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}</select><select aria-label="Read or unread" className="field h-9 w-auto" value={unread ? 'unread' : 'all'} onChange={(e) => setUnread(e.target.value === 'unread')}><option value="all">Read and unread</option><option value="unread">Unread only</option></select><Button icon={CheckCheck} className="ml-auto" onClick={() => void mark({ all: true }).then(load)}>Mark all read</Button></div>
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      {!shown ? <Spinner label="Loading notifications" /> : shown.length ? <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">{shown.map((n) => <Row key={n.id} n={n} onChange={load} />)}</ul> : <EmptyState icon={Bell} title="Nothing here" body="Invitations, comments, mentions and changes to your access are kept here." />}
      {more && <Button className="mt-4" onClick={older}>Show older</Button>}
    </div>
  )
}
