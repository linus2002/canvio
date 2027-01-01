import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button, Logo, Spinner } from '@/components/ui'
import { useTitle } from '@/hooks'
import { Notice } from '@/features/online/parts'
import { ApiError, BASE, api } from '@/services/workspace/api'
import { useProfile } from '@/stores/profile'
import { enter, useWorkspace } from '@/stores/workspace'
import { errorMessage } from '@/utils'

type Mode = 'in' | 'up' | 'forgot' | 'reset'
const TITLE: Record<Mode, string> = { in: 'Sign in to CANVIO', up: 'Create your account', forgot: 'Get a new password', reset: 'Choose a new password' }

/** Where to go afterwards. Only places inside the app count. */
export const nextOf = (q: URLSearchParams): string => { const n = q.get('next') ?? '/'; return /^\/(?![/\\])[^\s\\]*$/.test(n) ? n : '/' }

export const Frame = ({ children }: { children: React.ReactNode }) => (
  <main className="grid min-h-dvh place-items-center bg-ground p-4">
    <div className="w-full max-w-[420px]">
      <Link to="/" aria-label="CANVIO home" className="mx-auto mb-6 block w-fit rounded-lg"><Logo /></Link>
      <div className="rounded-2xl border border-line bg-white p-6 sm:p-8">{children}</div>
    </div>
  </main>
)
export const Field = ({ label, hint, ...rest }: { label: string; hint?: string } & React.ComponentProps<'input'>) => (
  <label className="block text-[13px] font-medium">{label}<input className="field mt-1.5 h-9 font-normal" {...rest} />{hint && <span className="mt-1 block text-xs font-normal text-soft">{hint}</span>}</label>
)

export default function SignInPage() {
  const [q] = useSearchParams(), go = useNavigate(), { pathname, hash } = useLocation()
  const { phase, providers, mail } = useWorkspace()
  const [mode, setMode] = useState<Mode>(pathname.endsWith('/reset') ? 'reset' : q.get('new') ? 'up' : 'in')
  const [f, setF] = useState({ name: useProfile.getState().name, username: '', email: '', password: '' })
  const [error, setError] = useState(q.get('problem') ?? ''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false)
  // The secret part of the link is read once and then taken out of the address.
  const [token] = useState(() => hash.slice(1))
  useEffect(() => { if (token) history.replaceState(history.state, '', pathname) }, [token, pathname])
  useTitle(TITLE[mode])
  const next = nextOf(q)
  const put = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) })
  const change = (m: Mode) => { setMode(m); setError(''); setSent(false) }

  if (phase === 'checking') return <Frame><Spinner label="Checking your account" /></Frame>
  if (phase === 'in' && mode !== 'reset' && !busy) return <Navigate to={next} replace />
  if (phase === 'off') return <Frame><h1 className="text-xl font-semibold">Accounts are not available here</h1><p className="mt-2 text-sm text-soft">This copy of CANVIO runs without its workspace server, so projects stay in this browser. Everything else works as usual.</p><Button variant="primary" className="mt-5" onClick={() => void go('/')}>Go home</Button></Frame>

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (mode === 'forgot') { await api('POST', '/auth/forgot', { email: f.email }); setSent(true); return }
      if (mode === 'reset') await enter('/auth/reset', { token, password: f.password })
      else if (mode === 'in') await enter('/auth/login', { email: f.email, password: f.password })
      else await enter('/auth/register', { name: f.name, email: f.email, password: f.password, ...(f.username.trim() ? { username: f.username } : {}) })
      void go(next, { replace: true })
    } catch (x) { setError(x instanceof ApiError && x.code === 'no-mail' ? 'Email is not set up on this server. Ask the person who runs it for a reset link.' : errorMessage(x)) } finally { setBusy(false) }
  }
  const swap = 'rounded font-medium text-brand-deep hover:underline'
  return (
    <Frame>
      <h1 className="text-xl font-semibold">{TITLE[mode]}</h1>
      <p className="mt-1.5 text-sm text-soft">{mode === 'forgot' ? 'We send a link to the email address of your account.' : mode === 'reset' ? 'You are signed out everywhere else when it changes.' : 'Work with other people and open your projects on any computer.'}</p>
      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      {sent ? <div className="mt-5 space-y-4"><Notice>If there is an account with this address, the link is on its way. It works for an hour.</Notice><Button className="w-full" onClick={() => change('in')}>Back to sign in</Button></div> : (
        <form className="mt-5 space-y-4" onSubmit={(e) => void submit(e)}>
          {mode === 'up' && <><Field label="Full name" autoComplete="name" required maxLength={80} {...put('name')} /><Field label="Username" autoComplete="username" placeholder="Made from your name if left empty" maxLength={31} hint="Small letters, numbers and _. Others use it to mention you." {...put('username')} /></>}
          {mode === 'in' && <Field label="Email address or username" autoComplete="username" required {...put('email')} />}
          {(mode === 'up' || mode === 'forgot') && <Field label="Email address" type="email" autoComplete="email" required {...put('email')} />}
          {mode !== 'forgot' && <Field label={mode === 'reset' ? 'New password' : 'Password'} type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'in' ? undefined : 10} maxLength={200} hint={mode === 'in' ? undefined : 'At least 10 characters'} {...put('password')} />}
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>{busy ? 'One moment' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : mode === 'forgot' ? 'Send the link' : 'Save and sign in'}</Button>
        </form>
      )}
      {(mode === 'in' || mode === 'up') && providers.length > 0 && <div className="mt-4 space-y-2 border-t border-line pt-4">{providers.map((p) => <a key={p.id} href={`${BASE}/auth/${p.id}/start?next=${encodeURIComponent(next)}`} className="flex h-9 items-center justify-center rounded-lg border border-field text-sm font-medium hover:bg-ground">Continue with {p.name}</a>)}</div>}
      <p className="mt-5 text-center text-[13px] text-soft">
        {mode === 'in' ? <>New here? <button type="button" className={swap} onClick={() => change('up')}>Create an account</button>{mail && <> · <button type="button" className={swap} onClick={() => change('forgot')}>Forgot your password?</button></>}</>
          : mode !== 'reset' && <>Already have an account? <button type="button" className={swap} onClick={() => change('in')}>Sign in</button></>}
      </p>
      <p className="mt-3 text-center text-xs text-soft">Projects already in this browser stay private until you share them.</p>
    </Frame>
  )
}
