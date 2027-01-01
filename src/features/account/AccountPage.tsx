import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button, Modal, Segmented, Spinner, Toggle } from '@/components/ui'
import { ActivityList } from '@/features/online/happenings'
import { Avatar, LEVEL_LABEL, Notice, PickPicture, ROLE_LABEL, TeamLogo, useAct, useOnline } from '@/features/online/parts'
import { designPath } from '@/features/projects/actions'
import { useTitle } from '@/hooks'
import { ApiError, BASE, api, type Me } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { checkSession, setActive, setMe, signOut, useWorkspace } from '@/stores/workspace'
import { errorMessage, timeAgo } from '@/utils'
import { Field } from './SignInPage'

const Card = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => <section className="rounded-2xl border border-line bg-white p-5"><h2 className="font-semibold">{title}</h2>{note && <p className="mt-1 text-[13px] text-soft">{note}</p>}<div className="mt-4">{children}</div></section>

function Profile({ me }: { me: Me }) {
  const [f, setF] = useState({ name: me.name, username: me.username, bio: me.bio }), [busy, act] = useAct()
  const same = f.name === me.name && f.username === me.username && f.bio === me.bio
  return (
    <Card title="Profile" note="Shown to people you work with.">
      <div className="mb-5 flex items-center gap-4"><Avatar person={me} size={72} /><div className="flex flex-wrap gap-2"><PickPicture label={me.picture ? 'Change picture' : 'Add a picture'} disabled={busy} onPick={(blob) => void act(async () => setMe(await api<Me>('PUT', '/me/picture', undefined, { blob })), 'Picture saved')} />{me.picture && <Button size="sm" disabled={busy} onClick={() => void act(async () => setMe(await api<Me>('DELETE', '/me/picture')))}>Remove</Button>}</div></div>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { const m = await api<Me>('PATCH', '/me', f); setMe(m); setF({ name: m.name, username: m.username, bio: m.bio }) }, 'Profile saved') }}>
        <Field label="Full name" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Field label="Username" required maxLength={31} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        <label className="block text-[13px] font-medium sm:col-span-2">About you<textarea className="field mt-1.5 min-h-20 resize-y font-normal" maxLength={400} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
        <Button type="submit" variant="primary" className="w-fit" disabled={busy || same}>Save profile</Button>
      </form>
    </Card>
  )
}

function Security({ me }: { me: Me }) {
  const { providers, mail } = useWorkspace(), [busy, act] = useAct()
  const [email, setEmail] = useState({ email: me.email, password: '' }), [pass, setPass] = useState({ current: '', password: '' })
  const sessions = useOnline<{ id: string; seenAt: number; agent: string; current: boolean }[]>('/me/sessions')
  const [leaving, setLeaving] = useState(false), [word, setWord] = useState(''), go = useNavigate()
  const browser = (a: string) => `${/Edg\//.test(a) ? 'Edge' : /Firefox\//.test(a) ? 'Firefox' : /Chrome\//.test(a) ? 'Chrome' : /Safari\//.test(a) ? 'Safari' : 'A browser'} on ${/iPhone|iPad/.test(a) ? 'iOS' : /Android/.test(a) ? 'Android' : /Windows/.test(a) ? 'Windows' : /Mac/.test(a) ? 'macOS' : /Linux/.test(a) ? 'Linux' : 'a computer'}`
  return (
    <div className="space-y-5">
      <Card title="Email address" note={me.emailOk ? 'Confirmed.' : mail ? 'Not confirmed yet. Until it is, people can only find you by your username.' : 'This server does not send email, so the address cannot be confirmed. People can find you by your username.'}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { setMe(await api<Me>('POST', '/me/email', email)); setEmail((x) => ({ ...x, password: '' })) }, 'Email address saved') }}>
          <Field label="Email address" type="email" required value={email.email} onChange={(e) => setEmail({ ...email, email: e.target.value })} />
          {me.hasPassword && email.email !== me.email && <Field label="Your password" type="password" autoComplete="current-password" required value={email.password} onChange={(e) => setEmail({ ...email, password: e.target.value })} />}
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={busy || email.email === me.email}>Change address</Button>{mail && !me.emailOk && <Button disabled={busy} onClick={() => void act(() => api('POST', '/me/confirm-email', {}), 'The link is on its way')}>Send the confirmation link</Button>}</div>
        </form>
      </Card>
      <Card title={me.hasPassword ? 'Password' : 'Add a password'} note="Changing it signs you out on every other device.">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { setMe(await api<Me>('POST', '/me/password', pass)); setPass({ current: '', password: '' }); sessions.reload() }, 'Password saved') }}>
          {me.hasPassword && <Field label="Current password" type="password" autoComplete="current-password" required value={pass.current} onChange={(e) => setPass({ ...pass, current: e.target.value })} />}
          <Field label="New password" type="password" autoComplete="new-password" required minLength={10} maxLength={200} value={pass.password} onChange={(e) => setPass({ ...pass, password: e.target.value })} />
          <Button type="submit" className="w-fit sm:col-span-2" disabled={busy}>Save password</Button>
        </form>
      </Card>
      {(providers.length > 0 || me.providers.length > 0) && <Card title="Other ways to sign in"><ul className="space-y-2">{providers.map((p) => <li key={p.id} className="flex items-center justify-between text-sm">{p.name}{me.providers.includes(p.id) ? <Button size="sm" disabled={busy} onClick={() => void act(async () => setMe(await api<Me>('DELETE', `/me/providers/${p.id}`)), `${p.name} disconnected`)}>Disconnect</Button> : <a className="rounded-lg border border-field px-3 py-1.5 text-[13px] font-medium hover:bg-ground" href={`${BASE}/auth/${p.id}/start?next=/account`}>Connect</a>}</li>)}</ul></Card>}
      <Card title="Notifications"><Toggle label="Send me important notifications by email" hint={mail ? (me.emailOk ? undefined : 'Confirm your email address first') : 'This server does not send email yet'} checked={me.settings.email} onChange={(on) => void act(async () => setMe(await api<Me>('PATCH', '/me', { settings: { email: on } })))} /></Card>
      <Card title="Where you are signed in">
        {!sessions.data ? <Spinner label="Loading" /> : <ul className="divide-y divide-line">{sessions.data.map((s) => <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm"><span className="min-w-0 flex-1"><span className="block truncate">{browser(s.agent)}</span><span className="text-xs text-soft">{s.current ? 'This device' : `Last used ${timeAgo(s.seenAt)}`}</span></span>{!s.current && <Button size="sm" onClick={() => void act(async () => { await api('DELETE', `/me/sessions/${s.id}`); sessions.reload() }, 'Signed out there')}>Sign out</Button>}</li>)}</ul>}
      </Card>
      <Card title="Delete your account" note="Your personal online projects are deleted for everyone. Projects you made in teams stay with those teams. Designs that only live in this browser are not touched.">
        <Button className="text-danger" onClick={() => setLeaving(true)}>Delete account</Button>
        {leaving && <Modal title="Delete your account?" onClose={() => setLeaving(false)} footer={<><Button onClick={() => setLeaving(false)}>Cancel</Button><Button variant="primary" disabled={busy || !word} onClick={() => void act(async () => { await api('POST', '/me/delete', me.hasPassword ? { password: word } : { username: word }); await checkSession(); void go('/') }, 'Account deleted')}>Delete for good</Button></>}><p className="mb-4 text-sm text-soft">This cannot be undone.</p><Field label={me.hasPassword ? 'Your password' : `Type ${me.username} to confirm`} type={me.hasPassword ? 'password' : 'text'} value={word} onChange={(e) => setWord(e.target.value)} /></Modal>}
      </Card>
    </div>
  )
}

function Work() {
  const teams = useWorkspace((s) => s.teams), designs = useLibrary((s) => s.designs), go = useNavigate()
  const shared = designs.filter((d) => d.online && d.origin === 'shared' && !d.trashedAt)
  return (
    <div className="space-y-5">
      <Card title="Teams">{teams.length ? <ul className="divide-y divide-line">{teams.map((t) => <li key={t.id} className="flex items-center gap-3 py-2.5"><TeamLogo team={t} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.name}</span><span className="text-xs text-soft">{ROLE_LABEL[t.role]}, {t.members} {t.members === 1 ? 'member' : 'members'}</span></span><Button size="sm" onClick={() => { setActive(t.id); void go('/') }}>Open</Button></li>)}</ul> : <p className="text-sm text-soft">You are not in a team yet. Make one from the menu at the top of the sidebar.</p>}</Card>
      <Card title="Shared with you">{shared.length ? <ul className="divide-y divide-line">{shared.map((d) => <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><Link to={designPath(d)} className="min-w-0 truncate rounded font-medium hover:underline">{d.title}</Link><span className="shrink-0 text-xs text-soft">{d.sharedBy ? `${d.sharedBy}, ` : ''}{LEVEL_LABEL[d.online!.level].toLowerCase()}</span></li>)}</ul> : <p className="text-sm text-soft">Projects that people share with you are listed here.</p>}</Card>
      <Card title="Recent activity"><ActivityList path="/me/activity" /></Card>
    </div>
  )
}

function Confirm() {
  const { hash } = useLocation(), [state, setState] = useState<'wait' | 'ok' | string>('wait')
  const [token] = useState(() => hash.slice(1))
  useEffect(() => {
    history.replaceState(history.state, '', '/account/confirm')
    void api('POST', '/auth/confirm', { token }).then(() => { setState('ok'); void checkSession() }, (e: ApiError) => setState(errorMessage(e)))
  }, [token])
  return state === 'wait' ? <Spinner label="Confirming your address" /> : <Notice tone={state === 'ok' ? 'info' : 'error'}>{state === 'ok' ? 'Your email address is confirmed.' : state}</Notice>
}

export default function AccountPage() {
  const { me, phase } = useWorkspace(), { pathname } = useLocation(), [q] = useSearchParams(), go = useNavigate()
  const [tab, setTab] = useState<'profile' | 'work' | 'security'>('profile')
  const confirming = pathname.endsWith('/confirm')
  useTitle('Your account')
  if (phase === 'checking') return <Spinner label="Loading your account" />
  if (!me) return confirming ? <div className="mx-auto max-w-2xl"><Confirm /></div> : <Navigate to="/signin?next=/account" replace />
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-semibold">Your account</h1><Button onClick={() => void signOut().then(() => { toast('Signed out'); void go('/') }, (e) => toast(errorMessage(e), 'error'))}>Sign out</Button></div>
      {confirming && <Confirm />}
      {q.get('problem') && <Notice tone="error">{q.get('problem')}</Notice>}
      {phase === 'away' && <Notice>The workspace cannot be reached right now. Changes here need a connection.</Notice>}
      <Segmented label="Part of your account" value={tab} onChange={setTab} options={[{ value: 'profile', label: 'Profile' }, { value: 'work', label: 'Teams and activity' }, { value: 'security', label: 'Sign-in and settings' }]} />
      {tab === 'profile' ? <Profile key={me.username} me={me} /> : tab === 'work' ? <Work /> : <Security key={me.email} me={me} />}
    </div>
  )
}
