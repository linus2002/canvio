import { Plug, Plus, Send, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Button, IconButton, Modal, Segmented, Spinner, Toggle } from '@/components/ui'
import { Notice, useAct, useOnline } from '@/features/online/parts'
import { api } from '@/services/workspace/api'
import { useTeam, useWorkspace } from '@/stores/workspace'
import { cx } from '@/utils'
import type { Issue } from './checks'
import { forSending, pictureBase, type Job } from './export'
import { picturesIn } from './html'
import { SERVICES, samplePerson, type Service } from './merge'
import { saveNow, setDoc, useMail } from './store'

interface Connection { id: string; service: Service; name: string; account: string; can: ('template' | 'test')[]; senders: { email: string; name: string }[]; pictures: 'kept' | 'attached' | 'web'; broken: boolean; teamId: string | null; mine: boolean }
/** Where each service keeps its keys, in its own words. */
const KEYS: Record<Service, { where: string; like: string }> = {
  mailchimp: { where: 'In Mailchimp: Account & billing, Extras, API keys.', like: 'Ends with a dash and letters, such as -us21' },
  brevo: { where: 'In Brevo: SMTP & API, API keys.', like: 'Starts with xkeysib-' },
  sendgrid: { where: 'In SendGrid: Settings, API Keys. Allow "Mail Send" and "Template Engine", and read access to "Sender Verification".', like: 'Starts with SG.' },
}

function Connect({ teamId, replace, onDone, onBack }: { teamId: string | null; replace?: Connection; onDone: () => void; onBack?: () => void }) {
  const [service, setService] = useState<Service>(replace?.service ?? 'mailchimp'), [key, setKey] = useState(''), [eu, setEu] = useState(false), [busy, act] = useAct()
  const save = () => void act(async () => { await api('POST', '/email/services', { service, key: key.trim(), eu, teamId, replace: replace?.id }); setKey(''); onDone() }, `${SERVICES[service].name} connected`)
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
      {!replace && <Segmented label="Service" value={service} options={(Object.keys(SERVICES) as Service[]).map((s) => ({ value: s, label: SERVICES[s].name }))} onChange={setService} />}
      <label className="block text-[13px]"><span className="mb-1 block text-soft">{SERVICES[service].name} API key</span><input type="password" autoComplete="off" spellCheck={false} className="field" value={key} maxLength={300} onChange={(e) => setKey(e.target.value)} /><span className="mt-1 block text-xs text-soft">{KEYS[service].where} {KEYS[service].like}.</span></label>
      {service === 'sendgrid' && <Toggle label="My SendGrid account is in the EU region" checked={eu} onChange={setEu} />}
      <p className="text-xs text-soft">The key is stored locked on the CANVIO server and never shown again.{teamId && ' Everyone who can make designs in this team can use it.'}</p>
      <div className="flex gap-2"><Button type="submit" variant="primary" icon={Plug} disabled={busy || key.trim().length < 10}>{busy ? 'Checking the key' : 'Connect'}</Button>{onBack && <Button onClick={onBack}>Back</Button>}</div>
    </form>
  )
}

export function SendDialog({ issues, onClose }: { issues: Issue[]; onClose: () => void }) {
  const phase = useWorkspace((s) => s.phase), me = useWorkspace((s) => s.me), team = useTeam(), teamId = team?.id ?? null, { pathname } = useLocation(), { title, doc } = useMail()
  const { data: list, error, reload } = useOnline<Connection[]>(phase === 'in' ? `/email/services${teamId ? `?team=${teamId}` : ''}` : null)
  const [at, setAt] = useState(''), [adding, setAdding] = useState(false), [kind, setKind] = useState<'template' | 'test'>('template'), [from, setFrom] = useState(''), [to, setTo] = useState(me?.email ?? ''), [busy, setBusy] = useState(''), [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null), [, act] = useAct()
  const c = list?.find((x) => x.id === at) ?? list?.[0], job = c && c.can.includes(kind) ? kind : c?.can[0] ?? 'template', senders = c?.senders ?? []
  useEffect(() => { setFrom(senders[0]?.email ?? ''); setAnswer(null) }, [c?.id]) // oxlint-disable-line react-hooks/exhaustive-deps
  const along = c && (c.pictures === 'kept' || (c.pictures === 'attached' && job === 'test')), needsWeb = !!c && !along && picturesIn(doc).size > 0, noWeb = needsWeb && !pictureBase(doc.pictures), needsFrom = !!c && (job === 'test' || c.service === 'brevo'), errors = issues.filter((i) => i.level === 'error').length
  const send = async () => {
    if (!c) return
    setBusy('Preparing'); setAnswer(null)
    try {
      await saveNow()
      const j: Job = { doc: useMail.getState().doc, title, tags: c.service, where: 'web', signal: new AbortController().signal, onProgress: (_, l) => setBusy(l) }, mail = await forSending(j, job, c.pictures, samplePerson(j.doc))
      setBusy(`Waiting for ${c.name}`)
      const r = await api<{ note?: string }>('POST', `/email/services/${c.id}/${job}`, { title, ...mail, subject: job === 'test' ? `[Test] ${mail.subject}` : mail.subject, from: needsFrom ? from : '', to: job === 'test' ? to : '' })
      setAnswer({ ok: true, text: job === 'test' ? `${c.name} accepted the test for ${to}. That does not mean it has arrived yet. Look in the inbox, and in spam.` : `${c.name} saved "${title}" as a template. ${r.note ?? ''}` })
    } catch (e) { setAnswer({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong' }); reload() } finally { setBusy('') }
  }
  return (
    <Modal title="Send to a service" width={500} onClose={onClose}>
      {phase !== 'in' ? (
        <div className="space-y-3 text-[13px]"><p>CANVIO designs the email. A service such as Mailchimp, Brevo or SendGrid sends it to your readers.</p>
          {phase === 'out' ? <p><Link className="font-medium text-brand-deep underline" to={`/signin?next=${encodeURIComponent(pathname)}`}>Sign in</Link> to connect one, because its key is kept on the server. Without an account you can download the email and import it yourself.</p> : <p className="text-soft">This needs the CANVIO server, which cannot be reached now. You can download the email and import it yourself.</p>}</div>
      ) : error ? <Notice tone="error">{error.message}</Notice> : !list ? <Spinner label="Looking for your services" /> : adding || !c ? <>
        {!list.length && <p className="mb-4 text-[13px] text-soft">CANVIO designs the email. Connect the service that sends it to your readers{team ? ` for ${team.name}` : ''}.</p>}
        {team && !['owner', 'admin'].includes(team.role) ? <Notice>Someone who runs {team.name} has to connect a service first.</Notice> : <Connect teamId={teamId} onDone={() => { setAdding(false); reload() }} onBack={list.length ? () => setAdding(false) : undefined} />}
      </> : (
        <div className="space-y-4">
          <ul aria-label="Services" className="space-y-1.5">{list.map((x) => (
            <li key={x.id} className={cx('flex items-center rounded-xl border pr-1.5', x.id === c.id ? 'border-brand bg-brand-tint' : 'border-line')}><button type="button" aria-pressed={x.id === c.id} onClick={() => setAt(x.id)} className="min-w-0 flex-1 px-3 py-2.5 text-left"><span className="block text-[13px] font-medium">{x.name}</span><span className={cx('block truncate text-xs', x.broken ? 'text-danger' : 'text-soft')}>{x.broken ? 'Needs a new key' : x.account}</span></button>{x.mine && <IconButton icon={Trash2} size={14} tip="none" className="size-8" label={`Disconnect ${x.name}, ${x.account}`} onClick={() => void act(async () => { await api('DELETE', `/email/services/${x.id}`); reload() }, `${x.name} disconnected`)} />}</li>))}</ul>
          {c.mine && <Button size="sm" icon={Plus} onClick={() => setAdding(true)}>Connect another</Button>}
          {c.broken ? c.mine ? <Connect teamId={teamId} replace={c} onDone={reload} /> : <Notice>Someone who runs the team has to connect {c.name} again.</Notice> : (
            <div className="space-y-4 border-t border-line pt-4">
              {c.can.length > 1 && <Segmented label="What to do" value={job} options={[{ value: 'template', label: 'Save as template', icon: Upload }, { value: 'test', label: 'Send a test', icon: Send }]} onChange={(k) => { setKind(k); setAnswer(null) }} />}
              <p className="text-[13px] text-soft">{job === 'test' ? 'One message to one address, filled in with the sample person. Links that the service fills in, such as unsubscribe, do not work in a test.' : `Puts the finished email in ${c.name}. You choose the readers and send it there.`}</p>
              {needsFrom && <label className="block text-[13px]"><span className="mb-1 block text-soft">From</span>{senders.length ? <select className="field" value={from} onChange={(e) => setFrom(e.target.value)}>{senders.map((s) => <option key={s.email} value={s.email}>{s.name ? `${s.name} (${s.email})` : s.email}</option>)}</select> : <input type="email" className="field" placeholder={`An address ${c.name} has confirmed`} value={from} onChange={(e) => setFrom(e.target.value)} />}</label>}
              {job === 'test' && <label className="block text-[13px]"><span className="mb-1 block text-soft">To</span><input type="email" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></label>}
              {needsWeb && <label className="block text-[13px]"><span className="mb-1 block text-soft">Address of the folder with the pictures</span><input className="field" placeholder="https://www.yourwebsite.com/mail" value={doc.pictures ?? ''} maxLength={500} onChange={(e) => setDoc({ pictures: e.target.value || undefined }, 'pictures')} /><span className="mt-1 block text-xs text-soft">{c.name} does not keep pictures. Download "Pictures only", put the files on your website and type the address of that folder here.</span></label>}
              {errors > 0 && <p className="rounded-lg bg-danger/10 px-3 py-2 text-[13px] text-danger">The check found {errors} {errors === 1 ? 'problem' : 'problems'} in this email. Fix {errors === 1 ? 'it' : 'them'} before it goes to your readers.</p>}
              {answer && <p role={answer.ok ? 'status' : 'alert'} className={cx('rounded-lg px-3 py-2 text-[13px]', answer.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-danger/10 text-danger')}>{answer.text}</p>}
              <Button variant="primary" icon={job === 'test' ? Send : Upload} disabled={!!busy || noWeb || !doc.subject.trim() || (needsFrom && !from) || (job === 'test' && !/^\S+@\S+\.\S+$/.test(to))} onClick={() => void send()}>{busy || (job === 'test' ? 'Send the test' : `Save in ${c.name}`)}</Button>
              {!doc.subject.trim() && <p className="text-xs text-danger">Write a subject first.</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
