import { Copy, FileDown, Globe, Link2, Mail, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Button, IconButton, Modal, Spinner } from '@/components/ui'
import { Avatar, LEVEL_LABEL, LevelSelect, Notice, ROLE_LABEL, copyText, fullTime, useAct, useOnline } from '@/features/online/parts'
import { putOnline } from '@/features/online/projects'
import { onRoom } from '@/features/online/room'
import { keepWindow } from '@/features/online/whole'
import { downloadPackage } from '@/services/packageFile'
import { api, atLeast, type SharedLink, type SharedPerson, type Sharing } from '@/services/workspace/api'
import { patchDesign, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import { onNews, useWorkspace } from '@/stores/workspace'
import type { AccessLevel, DesignMeta, PublicUser } from '@/types'
import { errorMessage, uid } from '@/utils'
import { collabServer } from './session'

const ACCESS: { value: AccessLevel; label: string; note: string }[] = [
  { value: 'view', label: 'Can view', note: 'See the design and present it' },
  { value: 'comment', label: 'Can comment', note: 'View, and leave feedback' },
  { value: 'edit', label: 'Can edit', note: 'Change anything in the design' },
]
const urlFor = (token: string) => `${location.origin}/s/${token}`
type Before = (() => void | Promise<void>) | undefined

/** Puts a project that is only in this browser into the workspace, which sharing and versions need. */
export function GoOnline({ d, before, label = 'Put online and share', from = 'share' }: { d: DesignMeta; before?: Before; label?: string; from?: 'share' | 'history' | 'publish' }) {
  const phase = useWorkspace((s) => s.phase), { pathname } = useLocation()
  const [busy, act] = useAct(), [doing, setDoing] = useState('')
  if (phase === 'out') return <Link to={`/signin?next=${encodeURIComponent(pathname)}`} className="inline-block rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-deep">Sign in to continue</Link>
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary" icon={Globe} disabled={busy || phase !== 'in'} onClick={() => void act(async () => { await before?.(); keepWindow(d.id, from); await putOnline(d.id, null, setDoing) }, 'The project is online. Only you can open it until you share it.')}>{label}</Button>
      {busy ? <Spinner label={doing || 'Starting'} /> : phase !== 'in' && <span className="text-[13px] text-soft">The workspace cannot be reached right now.</span>}
    </div>
  )
}

function People({ d, s, reload }: { d: DesignMeta; s: Sharing; reload: () => void }) {
  const me = useWorkspace((x) => x.me?.id), manage = atLeast(s.level, 'manage'), [busy, act] = useAct()
  const [to, setTo] = useState(''), [level, setLevel] = useState<AccessLevel>('edit')
  const base = `/projects/${d.id}`
  const add = () => void act(async () => {
    const r = await api<{ added?: PublicUser; invitation?: { token: string }; sent?: boolean }>('POST', `${base}/people`, { to: to.trim(), level })
    setTo('')
    toast(r.added ? `${r.added.name} can open the project now` : r.sent ? 'Invitation sent' : 'Invitation made. Copy its link below and send it.', 'success')
  }).then(reload)
  const change = (p: SharedPerson, v: AccessLevel | 'none') => void act(() => api('PUT', `${base}/people/${p.id}`, { level: v })).then(reload)
  const remove = (p: SharedPerson) => void act(() => api('DELETE', `${base}/people/${p.id}`)).then(reload)
  return (
    <section>
      <h3 className="mb-2 font-medium">People</h3>
      {manage && (
        <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (to.trim()) add() }}>
          <input aria-label="Username or email" className="field h-9 min-w-40 flex-1" placeholder="Username or email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />
          <LevelSelect label="Access for this person" value={level} onChange={setLevel} className="h-9" />
          <Button type="submit" icon={UserPlus} disabled={busy || !to.trim()}>Add</Button>
        </form>
      )}
      <ul aria-label="People with access" className="divide-y divide-line rounded-xl border border-line text-[13px]">
        {s.people.map((p) => {
          const fixed = p.owner || p.role === 'owner' || p.role === 'admin'
          return (
            <li key={p.id} className="flex min-h-12 items-center gap-2.5 px-3 py-1.5">
              <Avatar person={p} size={28} online={p.online} />
              <span className="min-w-0 flex-1"><span className="block truncate">{p.name}{p.id === me && <span className="text-soft"> (you)</span>}</span><span className="block truncate text-xs text-soft">@{p.username}{p.role ? `, ${ROLE_LABEL[p.role].toLowerCase()} of ${s.team?.name ?? 'the team'}` : ''}</span></span>
              {!manage || fixed || p.level === 'manage' ? <span className="text-soft">{p.owner ? 'Owner' : LEVEL_LABEL[p.level]}</span> : <LevelSelect label={`Access for ${p.name}`} value={p.level as AccessLevel | 'none'} none={!!p.role} onChange={(v) => change(p, v)} />}
              {manage && !fixed && (!p.role || p.direct) && <IconButton icon={Trash2} size={15} tip="none" className="size-8" disabled={busy} label={p.role ? `Give ${p.name} the access of their role again` : `Remove ${p.name}`} onClick={() => remove(p)} />}
            </li>
          )
        })}
        {s.invitations.map((i) => (
          <li key={i.id} className="flex min-h-12 items-center gap-2 px-3 py-1.5">
            <Mail size={16} className="mx-1.5 shrink-0 text-soft" /><span className="min-w-0 flex-1"><span className="block truncate">{i.email}</span><span className="block text-xs text-soft">Invited, {LEVEL_LABEL[i.level].toLowerCase()}, until {new Date(i.expiresAt).toLocaleDateString()}</span></span>
            <IconButton icon={Copy} size={15} tip="none" className="size-8" label={`Copy the invitation for ${i.email}`} onClick={() => void copyText(`${location.origin}/invite/${i.token}`, 'Invitation link copied')} />
            <IconButton icon={Trash2} size={15} tip="none" className="size-8" disabled={busy} label={`Withdraw the invitation for ${i.email}`} onClick={() => void act(() => api('DELETE', `/invitations/${i.id}`)).then(reload)} />
          </li>
        ))}
      </ul>
      {s.team && manage && (
        <label className="mt-3 flex items-center justify-between gap-3 text-[13px]"><span>Everyone in {s.team.name}</span>
          <select aria-label="Team access" className="rounded-md border border-line bg-card px-2 py-1" value={s.teamAccess} disabled={busy} onChange={(e) => void act(() => api('PATCH', base, { teamAccess: e.target.value })).then(reload)}>
            <option value="role">Has the access of their role</option><option value="none">Has no access unless added</option>
          </select>
        </label>
      )}
    </section>
  )
}

const DAY = 86_400_000
/** For a date field, in this computer's time zone. */
const dayOf = (at: number) => { const x = new Date(at); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
/** The end of the chosen day. */
const endOf = (day: string) => new Date(`${day}T23:59:59`).getTime()

function Links({ d, s, reload }: { d: DesignMeta; s: Sharing; reload: () => void }) {
  const [busy, act] = useAct(), [level, setLevel] = useState<AccessLevel>('view'), [until, setUntil] = useState('')
  const base = `/projects/${d.id}/links`
  const make = () => void act(async () => { const l = await api<SharedLink>('POST', base, { level, expiresAt: until ? endOf(until) : null }); await copyText(urlFor(l.token), 'Link copied') }).then(reload)
  const change = (l: SharedLink, patch: object) => void act(() => api('PATCH', `${base}/${l.id}`, patch)).then(reload)
  return (
    <section>
      <h3 className="mb-2 font-medium">Links</h3>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 basis-32 text-[13px]"><span className="mb-1 block text-soft">Whoever has the link</span><LevelSelect label="Link access" value={level} onChange={setLevel} className="h-9 w-full" /></label>
        <label className="flex-1 basis-32 text-[13px]"><span className="mb-1 block text-soft">Works until</span><input type="date" aria-label="Works until" className="field h-9" min={dayOf(Date.now())} value={until} onChange={(e) => setUntil(e.target.value)} /></label>
        <Button icon={Link2} disabled={busy} onClick={make}>Create link</Button>
      </div>
      <p className="mt-1.5 text-[13px] text-soft">{level === 'view' ? 'No account needed.' : `Without an account the link only shows the project. ${level === 'comment' ? 'Commenting' : 'Editing'} needs signing in.`} {until ? '' : 'Leave the date empty for a link that keeps working.'}</p>
      {s.links.length > 0 && (
        <ul aria-label="Working links" className="mt-3 divide-y divide-line rounded-xl border border-line text-[13px]">
          {s.links.map((l) => (
            <li key={l.id} className="px-3 py-2">
              <div className="flex items-center gap-1.5">
                <input readOnly aria-label={`${l.level} link`} className="min-w-0 flex-1 truncate rounded bg-transparent text-soft" value={urlFor(l.token)} onFocus={(e) => e.target.select()} />
                <IconButton icon={Copy} size={15} tip="none" className="size-8" label="Copy this link" onClick={() => void copyText(urlFor(l.token), 'Link copied')} />
                <IconButton icon={Trash2} size={15} tip="none" className="size-8" disabled={busy} label="Turn off this link" onClick={() => void act(() => api('DELETE', `${base}/${l.id}`), 'The link no longer works').then(reload)} />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <LevelSelect label="Access of this link" value={l.level} onChange={(v) => change(l, { level: v })} />
                <label className="flex items-center gap-1.5 text-soft">until <input type="date" aria-label="This link works until" className="rounded-md border border-line bg-card px-2 py-0.5 text-ink" min={dayOf(Date.now())} value={l.expiresAt ? dayOf(l.expiresAt) : ''} onChange={(e) => change(l, { expiresAt: e.target.value ? endOf(e.target.value) : null })} /></label>
                <span className="text-xs text-soft" title={l.expiresAt ? `Until ${fullTime(l.expiresAt)}` : undefined}>{l.expiresAt && l.expiresAt - Date.now() < DAY ? 'Ends within a day. ' : ''}Opened by {l.uses} {l.uses === 1 ? 'person' : 'people'} with an account</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OnlinePart({ d }: { d: DesignMeta }) {
  const { data: s, error, reload } = useOnline<Sharing>(`/projects/${d.id}/sharing`)
  useEffect(() => {
    const offs = [onRoom(d.id, (m) => { if (m.type === 'activity') reload() }), onNews((n) => { if (n.type === 'project' && n.project.id === d.id) reload() })]
    return () => offs.forEach((f) => f())
  }, [d.id, reload])
  if (!s) return error ? <Notice tone="error">{error.message}</Notice> : <Spinner label="Reading who has access" />
  return (
    <>
      <People d={d} s={s} reload={reload} />
      {atLeast(s.level, 'manage') ? <Links d={d} s={s} reload={reload} /> : <p className="text-[13px] text-soft">Only people who manage this project can change who opens it.</p>}
    </>
  )
}

/** Sharing without an account: a file for other computers, and links that open in this browser. */
function LocalPart({ d }: { d: DesignMeta }) {
  const [access, setAccess] = useState<AccessLevel>('view')
  const [email, setEmail] = useState('')
  const link = async (level: AccessLevel) => {
    const found = d.shares.find((s) => s.access === level)
    if (found) return found
    const fresh = { token: uid() + uid(), access: level, createdAt: Date.now() }
    await patchDesign(d.id, { shares: [...d.shares, fresh] })
    return fresh
  }
  const invite = async () => {
    const address = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(address)) return toast('Enter a full email address', 'error')
    const l = await link(access)
    await patchDesign(d.id, { collaborators: [...d.collaborators.filter((c) => c.email !== address), { id: uid(), email: address, access, addedAt: Date.now() }], shares: useLibrary.getState().designs.find((x) => x.id === d.id)!.shares })
    setEmail('')
    location.href = `mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(`Invitation to "${d.title}"`)}&body=${encodeURIComponent(`Open the design in CANVIO:\n${urlFor(l.token)}`)}`
  }
  return (
    <>
      <section>
        <h3 className="mb-2 font-medium">Link and invitations</h3>
        <p className="mb-2 text-[13px] text-soft"><span className="font-medium text-ink">These links open in this browser only.</span> To give the design to someone on another computer, send the file.</p>
        <div className="flex flex-wrap gap-2">
          <div className="flex-1 basis-40"><select aria-label="Access" className="field h-9" value={access} onChange={(e) => setAccess(e.target.value as AccessLevel)}>{ACCESS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select></div>
          <Button icon={Copy} onClick={() => void link(access).then((l) => copyText(urlFor(l.token), 'Link copied'))}>Copy link</Button>
        </div>
        <p className="mt-1.5 text-[13px] text-soft">{ACCESS.find((a) => a.value === access)!.note}</p>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void invite() }}>
          <input type="email" aria-label="Email address" className="field" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" icon={Mail} title="Opens a draft in your email app">Invite</Button>
        </form>
      </section>
      {(d.shares.length > 0 || d.collaborators.length > 0) && (
        <section>
          <h3 className="mb-2 font-medium">People and links</h3>
          <ul className="divide-y divide-line rounded-xl border border-line text-[13px]">
            <li className="flex items-center justify-between px-3 py-2.5"><span>{d.owner}</span><span className="text-soft">Owner</span></li>
            {d.collaborators.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-1.5"><span className="min-w-0 flex-1 truncate">{c.email}</span>
                <LevelSelect label={`Access for ${c.email}`} value={c.access} onChange={(v) => void patchDesign(d.id, { collaborators: d.collaborators.map((x) => (x.id === c.id ? { ...x, access: v } : x)) })} />
                <IconButton icon={Trash2} size={15} tip="none" label={`Remove ${c.email}`} className="size-8" onClick={() => void patchDesign(d.id, { collaborators: d.collaborators.filter((x) => x.id !== c.id) })} />
              </li>
            ))}
            {d.shares.map((s) => (
              <li key={s.token} className="flex items-center gap-2 px-3 py-1.5"><Link2 size={15} className="shrink-0 text-soft" /><input readOnly aria-label={`${s.access} link`} className="min-w-0 flex-1 truncate rounded bg-transparent text-soft" value={urlFor(s.token)} onFocus={(e) => e.target.select()} /><span className="text-soft">{ACCESS.find((a) => a.value === s.access)!.label}</span>
                <IconButton icon={Trash2} size={15} tip="none" label="Turn off this link" className="size-8" onClick={() => void patchDesign(d.id, { shares: d.shares.filter((x) => x.token !== s.token) })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-[13px] text-soft">{collabServer ? 'Live editing is on through your collaboration server. Everyone who opens the .canvio file edits this design together.' : 'Open the design in two windows to edit it side by side. Changes and cursors appear live.'}</p>
    </>
  )
}

export function ShareDialog({ designId, onClose, beforeExport }: { designId: string; onClose: () => void; beforeExport?: Before }) {
  const d = useLibrary((s) => s.designs.find((x) => x.id === designId)), phase = useWorkspace((s) => s.phase)
  if (!d) return null
  const account = phase !== 'off' && phase !== 'checking'
  return (
    <Modal title="Share this design" width={560} onClose={onClose}>
      <div className="space-y-6">
        {d.online ? <OnlinePart d={d} /> : account && (
          <section className="rounded-xl bg-ground p-4">
            <h3 className="font-medium">Work on this with other people</h3>
            <p className="mb-3 mt-1 text-[13px] text-soft">{phase === 'out' ? 'With an account you can invite people, choose what each of them may do, and edit together from different computers.' : 'The project is only in this browser. Put it online to invite people and edit together from different computers.'}</p>
            <GoOnline d={d} before={beforeExport} />
          </section>
        )}
        <section>
          <h3 className="mb-2 font-medium">Send the file</h3>
          <Button variant={account ? 'outline' : 'primary'} icon={FileDown} onClick={() => void (async () => { await beforeExport?.(); await downloadPackage(d); toast('File ready to send', 'success') })().catch((e) => toast(errorMessage(e), 'error'))}>Download .canvio file</Button>
          <p className="mt-2 text-[13px] text-soft">It includes every image and font. They open it from Create a design.</p>
        </section>
        {!d.online && (phase !== 'in' && phase !== 'away' || d.shares.length > 0) && <LocalPart d={d} />}
      </div>
    </Modal>
  )
}
