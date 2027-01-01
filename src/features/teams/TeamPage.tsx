import { Copy, LogOut, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Navigate, useNavigate, useParams } from 'react-router'
import { Button, EmptyState, Modal, Spinner } from '@/components/ui'
import { Field } from '@/features/account/SignInPage'
import { ActivityList } from '@/features/online/happenings'
import { Avatar, Notice, PickPicture, ROLE_LABEL, ROLE_NOTE, RoleSelect, TeamLogo, copyText, fullTime, useAct, useOnline } from '@/features/online/parts'
import { useTitle } from '@/hooks'
import { api, type Invitation, type Member, type Role, type Team } from '@/services/workspace/api'
import { askConfirm } from '@/stores/ui'
import { loadTeams, onNews, setActive, useWorkspace } from '@/stores/workspace'
import { cx, timeAgo } from '@/utils'

const Card = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => <section className="rounded-2xl border border-line bg-card p-5"><h2 className="font-semibold">{title}</h2>{note && <p className="mt-1 text-[13px] text-soft">{note}</p>}<div className="mt-4">{children}</div></section>
const inviteUrl = (token: string) => `${location.origin}/invite/${token}`

function InviteDialog({ team, onClose, onDone }: { team: Team; onClose: () => void; onDone: () => void }) {
  const [to, setTo] = useState(''), [role, setRole] = useState<Role>('editor'), [busy, act] = useAct()
  const [made, setMade] = useState<{ invitation: Invitation; sent: boolean }>()
  return (
    <Modal title={`Invite people to ${team.name}`} width={500} onClose={onClose}>
      {made ? (
        <div className="space-y-4">
          <p className="text-sm">{made.invitation.person ? `${made.invitation.person.name} was notified in CANVIO and can accept there.` : made.sent ? `The invitation was sent to ${made.invitation.email}.` : `Send this link to ${made.invitation.email}. It can be used once, and works for 14 days.`}</p>
          {made.invitation.token && <div className="flex gap-2"><input readOnly aria-label="Invitation link" className="field" value={inviteUrl(made.invitation.token)} onFocus={(e) => e.target.select()} /><Button icon={Copy} onClick={() => void copyText(inviteUrl(made.invitation.token!), 'Link copied')}>Copy</Button></div>}
          <div className="flex justify-end gap-2"><Button onClick={() => { setMade(undefined); setTo('') }}>Invite someone else</Button><Button variant="primary" onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act(async () => { setMade(await api('POST', `/teams/${team.id}/invitations`, { to, role })); onDone() }) }}>
          <Field label="Username or email address" required autoFocus placeholder="@username or name@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
          <div><RoleSelect label="Role" className="h-9 w-full" admin={team.role === 'owner'} value={role} onChange={setRole} /><p className="mt-1.5 text-[13px] text-soft">{ROLE_NOTE[role]}</p></div>
          <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy || !to.trim()}>Invite</Button></div>
        </form>
      )}
    </Modal>
  )
}

function Members({ team }: { team: Team }) {
  const lead = team.can.includes('members'), me = useWorkspace((s) => s.me), go = useNavigate()
  const { data, error, reload } = useOnline<Member[]>(`/teams/${team.id}/members`), open = useOnline<Invitation[]>(lead ? `/teams/${team.id}/invitations` : null)
  const [inviting, setInviting] = useState(false), [find, setFind] = useState(''), [, act] = useAct(), again = open.reload
  useEffect(() => onNews((n) => { if (n.type === 'ready' || (n.type === 'team' && n.teamId === team.id)) { reload(); again() } }), [team.id, reload, again])
  if (error && !data) return <Notice tone="error">{error.message}</Notice>
  if (!data) return <Spinner label="Loading members" />
  const q = find.trim().toLowerCase(), list = data.filter((m) => !q || `${m.name} ${m.username} ${m.email ?? ''}`.toLowerCase().includes(q))
  const remove = async (m: Member) => { if (await askConfirm({ title: `Remove ${m.name} from the team?`, body: 'They lose access right away. Projects they made here stay with the team.', confirmLabel: 'Remove', danger: true })) void act(async () => { await api('DELETE', `/teams/${team.id}/members/${m.id}`); reload() }, `${m.name} was removed`) }
  const leave = async () => { if (await askConfirm({ title: `Leave ${team.name}?`, body: 'You lose access to its projects and files. Projects you made here stay with the team.', confirmLabel: 'Leave', danger: true })) void act(async () => { await api('DELETE', `/teams/${team.id}/members/${me!.id}`); setActive(null); await loadTeams(); void go('/') }, 'You left the team') }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2"><input type="search" aria-label="Search members" placeholder="Search members" className="field h-9 max-w-xs" value={find} onChange={(e) => setFind(e.target.value)} />{lead && <Button variant="primary" icon={UserPlus} onClick={() => setInviting(true)}>Invite people</Button>}</div>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {list.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar person={m} size={40} online={m.online} />
            <div className="min-w-40 flex-1"><p className="truncate text-sm font-medium">{m.name}{m.id === me?.id && <span className="font-normal text-soft"> (you)</span>}</p><p className="truncate text-xs text-soft">@{m.username}{m.email ? `, ${m.email}` : ''}</p>{m.bio && <p className="mt-0.5 line-clamp-2 text-xs text-soft">{m.bio}</p>}</div>
            <span className="text-xs text-soft">{m.projects} {m.projects === 1 ? 'project' : 'projects'}, joined {timeAgo(m.joinedAt)}</span>
            {m.manageable ? <><RoleSelect label={`Role of ${m.name}`} admin={team.role === 'owner'} value={m.role} onChange={(role) => void act(async () => { await api('PATCH', `/teams/${team.id}/members/${m.id}`, { role }); reload() }, 'Role changed')} /><Button size="sm" onClick={() => void remove(m)}>Remove</Button></> : <span className="text-[13px] text-soft">{ROLE_LABEL[m.role]}</span>}
          </li>
        ))}
        {!list.length && <li className="px-4 py-6 text-center text-sm text-soft">Nobody matches this search</li>}
      </ul>
      {lead && !!open.data?.length && <Card title="Open invitations"><ul className="divide-y divide-line">{open.data.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm"><span className="min-w-40 flex-1"><span className="block truncate">{i.person ? `${i.person.name} (@${i.person.username})` : i.email}</span><span className="text-xs text-soft">{ROLE_LABEL[i.role]}, ends {fullTime(i.expiresAt)}</span></span>{i.token && <Button size="sm" icon={Copy} onClick={() => void copyText(inviteUrl(i.token!), 'Link copied')}>Copy link</Button>}<Button size="sm" onClick={() => void act(async () => { await api('DELETE', `/invitations/${i.id}`); again() }, 'Invitation withdrawn')}>Withdraw</Button></li>)}</ul></Card>}
      {team.role !== 'owner' && <Button icon={LogOut} onClick={() => void leave()}>Leave team</Button>}
      {inviting && <InviteDialog team={team} onClose={() => setInviting(false)} onDone={again} />}
    </div>
  )
}

function Settings({ team }: { team: Team }) {
  const [f, setF] = useState({ name: team.name, description: team.description }), [bill, setBill] = useState(team.billing ?? { name: '', email: '', address: '', taxId: '' }), [busy, act] = useAct(), go = useNavigate()
  const members = useOnline<Member[]>(team.role === 'owner' ? `/teams/${team.id}/members` : null), audit = useOnline<{ id: number; at: number; action: string; person: { name: string } | null; project: string | null }[]>(`/teams/${team.id}/audit`)
  const [heir, setHeir] = useState(''), [ending, setEnding] = useState(false), [word, setWord] = useState('')
  const saved = async (fn: () => Promise<unknown>) => { await fn(); await loadTeams() }
  const transfer = async () => {
    const m = members.data?.find((x) => x.id === heir)
    if (m && await askConfirm({ title: `Make ${m.name} the owner?`, body: 'They get full control of the team. You become an admin.', confirmLabel: 'Hand over' })) void act(() => saved(() => api('POST', `/teams/${team.id}/transfer`, { userId: heir })), `${m.name} owns the team now`)
  }
  return (
    <div className="space-y-5">
      <Card title="Team details">
        <div className="mb-5 flex items-center gap-4"><TeamLogo team={team} size={64} /><PickPicture label={team.logo ? 'Change logo' : 'Add a logo'} disabled={busy} onPick={(blob) => void act(() => saved(() => api('PUT', `/teams/${team.id}/logo`, undefined, { blob })), 'Logo saved')} />{team.logo && <Button size="sm" onClick={() => void act(() => saved(() => api('DELETE', `/teams/${team.id}/logo`)))}>Remove</Button>}</div>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act(() => saved(() => api('PATCH', `/teams/${team.id}`, f)), 'Team saved') }}><Field label="Team name" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><label className="block text-[13px] font-medium">Description<textarea className="field mt-1.5 min-h-20 font-normal" maxLength={400} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label><Button type="submit" variant="primary" disabled={busy || !f.name.trim()}>Save details</Button></form>
      </Card>
      {team.can.includes('billing') && <Card title="Billing details" note="Only you can see these. CANVIO takes no payments; they are kept for when a payment service is connected."><form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void act(() => saved(() => api('PATCH', `/teams/${team.id}`, { billing: bill })), 'Billing details saved') }}><Field label="Name or company" maxLength={120} value={bill.name} onChange={(e) => setBill({ ...bill, name: e.target.value })} /><Field label="Email for invoices" type="email" value={bill.email} onChange={(e) => setBill({ ...bill, email: e.target.value })} /><Field label="Address" maxLength={400} value={bill.address} onChange={(e) => setBill({ ...bill, address: e.target.value })} /><Field label="Tax number" maxLength={60} value={bill.taxId} onChange={(e) => setBill({ ...bill, taxId: e.target.value })} /><Button type="submit" className="w-fit" disabled={busy}>Save billing details</Button></form></Card>}
      <Card title="Security log" note="Changes to access and settings, kept for a year.">{audit.error ? <Notice tone="error">{audit.error.message}</Notice> : !audit.data ? <Spinner label="Loading" /> : audit.data.length ? <ul className="thin-scroll max-h-72 divide-y divide-line overflow-y-auto text-[13px]">{audit.data.map((a) => <li key={a.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{a.action[0].toUpperCase() + a.action.slice(1)}{a.project ? `: ${a.project}` : ''}<span className="text-soft"> by {a.person?.name ?? 'someone who left'}</span></span><time className="shrink-0 text-soft">{fullTime(a.at)}</time></li>)}</ul> : <p className="text-sm text-soft">Nothing logged yet.</p>}</Card>
      {team.role === 'owner' && <>
        <Card title="Hand over the team" note="The new owner gets full control, and you become an admin."><div className="flex gap-2"><select aria-label="New owner" className="field h-9 max-w-xs" value={heir} onChange={(e) => setHeir(e.target.value)}><option value="">Choose a member</option>{members.data?.filter((m) => m.role !== 'owner').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select><Button disabled={!heir || busy} onClick={() => void transfer()}>Hand over</Button></div></Card>
        <Card title="Delete the team" note="Its projects, files and brand kits are deleted for everyone."><Button className="text-danger" onClick={() => setEnding(true)}>Delete team</Button></Card>
      </>}
      {ending && <Modal title={`Delete ${team.name}?`} onClose={() => setEnding(false)} footer={<><Button onClick={() => setEnding(false)}>Cancel</Button><Button variant="primary" disabled={busy || word !== team.name} onClick={() => void act(async () => { await api('POST', `/teams/${team.id}/delete`, { name: word }); setActive(null); await loadTeams(); void go('/') }, 'Team deleted')}>Delete for good</Button></>}><p className="mb-4 text-sm text-soft">This cannot be undone.</p><Field label={`Type ${team.name} to confirm`} value={word} onChange={(e) => setWord(e.target.value)} /></Modal>}
    </div>
  )
}

export default function TeamPage() {
  const { id = '', tab = 'members' } = useParams(), { teams, phase, active } = useWorkspace(), team = teams.find((t) => t.id === id)
  useTitle(team?.name ?? 'Team')
  // Opening a team's page by its address also switches to that team.
  useEffect(() => { if (team && active !== team.id) setActive(team.id) }, [team, active])
  if (phase === 'checking') return <Spinner label="Loading the team" />
  if (phase === 'out') return <Navigate to={`/signin?next=/team/${id}/${tab}`} replace />
  if (!team) return <EmptyState icon={Users} title="This team is not one of yours" body="You may have left it, or it was deleted." />
  const settings = team.can.includes('settings'), tabs = [['members', 'Members'], ['activity', 'Activity'], ...(settings ? [['settings', 'Settings']] : [])]
  if (!tabs.some(([k]) => k === tab)) return <Navigate to={`/team/${id}/members`} replace />
  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center gap-4"><TeamLogo team={team} size={52} /><div className="min-w-0"><h1 className="truncate text-xl font-semibold">{team.name}</h1><p className="line-clamp-2 text-sm text-soft">{team.description || `${team.members} ${team.members === 1 ? 'member' : 'members'}. You are ${ROLE_LABEL[team.role].toLowerCase()}.`}</p></div></div>
      <nav aria-label="Team pages" className="mb-6 mt-5 flex gap-1 border-b border-line">{tabs.map(([k, l]) => <NavLink key={k} to={`/team/${id}/${k}`} className={({ isActive }) => cx('-mb-px border-b-2 px-3 py-2 text-sm', isActive ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}>{l}</NavLink>)}</nav>
      {tab === 'members' ? <Members key={id} team={team} /> : tab === 'activity' ? <ActivityList key={id} path={`/teams/${id}/activity`} teamId={id} /> : <Settings key={id} team={team} />}
    </div>
  )
}
