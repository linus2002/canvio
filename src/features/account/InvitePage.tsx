import { useNavigate, useParams } from 'react-router'
import { Button, Spinner } from '@/components/ui'
import { Avatar, LEVEL_LABEL, ROLE_LABEL, ROLE_NOTE, TeamLogo, useAct, useOnline } from '@/features/online/parts'
import { refreshProjects } from '@/features/online/projects'
import { useTitle } from '@/hooks'
import { api, type Role } from '@/services/workspace/api'
import { loadTeams, setActive, useWorkspace } from '@/stores/workspace'
import type { AccessLevel, ProjectKind, PublicUser } from '@/types'
import { Frame } from './SignInPage'

interface Invited { role: string; by: PublicUser | null; team: { id: string; name: string; logo: string | null; description: string } | null; project: { title: string; kind: ProjectKind } | null; member: boolean }

export default function InvitePage() {
  const { token = '' } = useParams(), go = useNavigate(), me = useWorkspace((s) => s.me), phase = useWorkspace((s) => s.phase)
  const { data, error } = useOnline<Invited>(phase === 'checking' ? null : `/invitations/${encodeURIComponent(token)}`)
  const [busy, act] = useAct()
  useTitle('Invitation')
  if (error) return <Frame><h1 className="text-xl font-semibold">This invitation does not open</h1><p className="mt-2 text-sm text-soft">{error.message}</p><Button variant="primary" className="mt-5" onClick={() => void go('/')}>Go home</Button></Frame>
  if (!data) return <Frame><Spinner label="Opening the invitation" /></Frame>
  const accept = () => void act(async () => {
    const r = await api<{ team?: { id: string }; project?: { id: string; kind: ProjectKind } }>('POST', `/invitations/${encodeURIComponent(token)}/accept`, {})
    await loadTeams(); await refreshProjects()
    if (r.team) { setActive(r.team.id); void go('/') } else if (r.project) void go(`/${r.project.kind}/${r.project.id}`)
  })
  const decline = () => void act(async () => { await api('POST', `/invitations/${encodeURIComponent(token)}/decline`, {}); void go('/') }, 'Invitation declined')
  const back = `/invite/${token}`
  return (
    <Frame>
      <div className="flex items-center gap-3">{data.team ? <TeamLogo team={data.team} size={44} /> : data.by && <Avatar person={data.by} size={44} />}<h1 className="text-xl font-semibold">{data.team?.name ?? data.project?.title}</h1></div>
      <p className="mt-3 text-sm">{data.by?.name ?? 'Someone'} invited you to {data.team ? `this team as ${ROLE_LABEL[data.role as Role].toLowerCase()}` : 'this project'}.</p>
      <p className="mt-1 text-[13px] text-soft">{data.team ? ROLE_NOTE[data.role as Role] : LEVEL_LABEL[data.role as AccessLevel]}</p>
      {data.team?.description && <p className="mt-3 whitespace-pre-wrap text-[13px] text-soft">{data.team.description}</p>}
      {data.member ? <><p className="mt-5 text-sm">You are already in this team.</p><Button variant="primary" className="mt-3 w-full" onClick={() => { setActive(data.team!.id); void go('/') }}>Open the team</Button></>
        : me ? <div className="mt-6 flex gap-2"><Button className="flex-1" disabled={busy} onClick={decline}>Decline</Button><Button variant="primary" className="flex-1" disabled={busy} onClick={accept}>Accept</Button></div>
          : <div className="mt-6 space-y-2"><Button variant="primary" className="w-full" onClick={() => void go(`/signin?new=1&next=${encodeURIComponent(back)}`)}>Create an account to join</Button><Button className="w-full" onClick={() => void go(`/signin?next=${encodeURIComponent(back)}`)}>I already have one</Button></div>}
      {me && <p className="mt-4 text-center text-xs text-soft">Signed in as {me.name} (@{me.username})</p>}
    </Frame>
  )
}
