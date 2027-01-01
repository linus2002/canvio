import { ChartColumn, Code, Copy, ExternalLink, Globe, KeyRound, Link2, Lock, RefreshCw, TriangleAlert, Unplug } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button, IconButton, Modal, Spinner, Toggle, type IconType } from '@/components/ui'
import { GoOnline } from '@/features/collaboration/ShareDialog'
import { Notice, copyText, fullTime, useAct, useOnline } from '@/features/online/parts'
import { api, atLeast } from '@/services/workspace/api'
import { editorOrNull } from '@/editor/canvas/EditorController'
import { useEditor } from '@/stores/editor'
import { useLibrary } from '@/stores/library'
import { REVIEW } from '@/features/email/reviewState'
import { askConfirm, toast } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { DesignMeta } from '@/types'
import { cx, errorMessage } from '@/utils'
import { openEnds, questionsIn } from './ask'
import { blockOf } from './links'
import { DEFAULTS, addressOf, onlyHere, publish, stampNow, wishesOf, type Mode, type PlayCard, type Wishes } from './online'

const MODES: { value: Mode; label: string; note: string; icon: IconType }[] = [
  { value: 'link', label: 'Anyone with the link', note: 'No account needed, and search engines are asked to leave it out', icon: Link2 },
  { value: 'public', label: 'Public', note: 'Search engines may list it too', icon: Globe },
  { value: 'password', label: 'With a password', note: 'People type the password you give them', icon: KeyRound },
  { value: 'people', label: 'Only people of this project', note: 'Those you shared it with, after signing in', icon: Lock },
]
const KEEP: [number, string][] = [[30, '30 days'], [90, '90 days'], [180, '180 days'], [365, 'A year'], [0, 'Until I delete them']]
const dayOf = (at: number) => { const x = new Date(at); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
const same = (a: Wishes, b: Wishes) => !a.password && (Object.keys(DEFAULTS) as (keyof Wishes)[]).every((k) => a[k] === b[k])

/** The address, and everything that can be done with a page that is there. */
function There({ p, d, title, set }: { p: PlayCard; d: DesignMeta; title: string; set: (p: PlayCard) => void }) {
  const [busy, act] = useAct(), url = addressOf(p.slug), base = useEditor((s) => s.base), change = (body: object, done: string) => void act(async () => set((await api<{ play: PlayCard }>('PATCH', `/projects/${d.id}/play`, body)).play), done)
  const code = `<iframe src="${url}" title="${title.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}" style="width:100%;aspect-ratio:${base.width}/${base.height};border:0" allow="fullscreen; autoplay" loading="lazy"></iframe>`
  const fresh = () => void askConfirm({ title: 'Make a new address?', body: 'The address people have now stops working. Answers and visits stay.', confirmLabel: 'Make a new address' }).then((yes) => { if (yes) void act(async () => set((await api<{ play: PlayCard }>('POST', `/projects/${d.id}/play/address`, {})).play), 'The page has a new address') })
  return (
    <section aria-label="Your page" className="rounded-xl border border-line p-4">
      <p className="mb-2 flex items-center gap-2 text-[13px]"><span aria-hidden className={cx('size-2 rounded-full', p.live ? 'bg-good' : 'bg-field')} /><span className="font-medium">{p.live ? 'Your page is online' : 'Your page is offline'}</span><span className="text-soft" title={fullTime(p.publishedAt)}>Published {new Date(p.publishedAt).toLocaleDateString()}</span></p>
      {p.live && <>
        <div className="flex items-center gap-1.5"><input readOnly aria-label="Address of the page" className="field h-9 min-w-0 flex-1" value={url} onFocus={(e) => e.target.select()} /><Button icon={Copy} className="h-9" onClick={() => void copyText(url, 'Link copied')}>Copy</Button>
          <a href={url} target="_blank" rel="noreferrer" aria-label="Open the page" title="Open the page" className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-ground"><ExternalLink size={16} /></a></div>
        {onlyHere() && <p className="mt-2 text-xs text-soft">This address works on this computer only. Other people can open the page once CANVIO runs on a web server with an address of its own.</p>}
        {p.embed && <div className="mt-3"><div className="mb-1 flex items-center justify-between text-[13px]"><span id="embed-code" className="flex items-center gap-1.5 font-medium"><Code size={14} />Code for your website</span><Button size="sm" icon={Copy} onClick={() => void copyText(code, 'Code copied')}>Copy code</Button></div><textarea readOnly aria-labelledby="embed-code" rows={3} className="field h-auto py-2 font-mono text-xs" value={code} onFocus={(e) => e.target.select()} /></div>}
      </>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Link to={`/interactive/${d.id}/results`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-medium hover:bg-ground"><ChartColumn size={14} />{p.answers ? `Results (${p.answers} ${p.answers === 1 ? 'answer' : 'answers'})` : 'Results'}</Link>
        {p.live && <Button size="sm" icon={RefreshCw} disabled={busy} onClick={fresh}>New address</Button>}
        {p.live ? <Button size="sm" icon={Unplug} disabled={busy} onClick={() => change({ live: false }, 'The page is offline. Its answers are still here.')}>Take offline</Button> : <Button size="sm" icon={Globe} disabled={busy} onClick={() => change({ live: true }, 'The page is online again')}>Put back online</Button>}
      </div>
    </section>
  )
}

function Settings({ p, d, set }: { p: PlayCard | null; d: DesignMeta; set: (p: PlayCard) => void }) {
  const { pages, title } = useEditor(), had = p ? wishesOf(p) : DEFAULTS, [w, setW] = useState<Wishes>(had), [doing, setDoing] = useState(''), [bad, setBad] = useState(''), stop = useRef<AbortController | null>(null), stamp = useMemo(() => stampNow(), [p]) // eslint-disable-line react-hooks/exhaustive-deps
  const put = (x: Partial<Wishes>) => { setW((o) => ({ ...o, ...x })); setBad('') }, asks = questionsIn(pages).length, ends = pages.some((x) => x.objects.some((o) => blockOf(o)?.kind === 'finish')), open = openEnds(pages).length
  const state = useLibrary((s) => s.designs.find((x) => x.id === d.id)?.online?.review) ?? 'none'
  const changed = !p || p.stamp !== stamp, dirty = !same(w, had)
  useEffect(() => () => stop.current?.abort(), [])
  const ready = (): boolean => { if (w.mode !== 'password' || w.password || p?.hasPassword) return true; setBad('Choose a password first.'); document.getElementById('play-password')?.focus(); return false }
  const body = (): Wishes => { const { password, ...rest } = w; return { ...rest, ...(w.mode === 'password' && password ? { password } : {}), embed: w.mode !== 'people' && w.embed } }
  const send = async () => {
    if (!ready()) return
    const c = new AbortController(); stop.current = c; setBad(''); setDoing('Preparing the pages')
    try {
      const r = await publish(d.id, body(), setDoing, c.signal)
      set(r.play); setW(wishesOf(r.play))
      if (r.missing.length) toast(`Published, but missing from your library: ${r.missing.join(', ')}`, 'error'); else toast(p?.live ? 'Your changes are on the page' : 'Your page is online', 'success')
    } catch (e) { if (!c.signal.aborted) setBad(errorMessage(e)) } finally { setDoing('') }
  }
  const save = async () => {
    if (!ready()) return
    setDoing('Saving')
    try { const r = (await api<{ play: PlayCard }>('PATCH', `/projects/${d.id}/play`, body())).play; set(r); setW(wishesOf(r)); toast('Saved', 'success') } catch (e) { setBad(errorMessage(e)) } finally { setDoing('') }
  }
  return (
    <>
      {p && <There p={p} d={d} title={title} set={(x) => { set(x) }} />}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-soft"><span className={cx('rounded-full px-2.5 py-0.5 font-medium', REVIEW[state].tone)}>{REVIEW[state].name}</span><button type="button" className="rounded font-medium text-brand-deep hover:underline" onClick={() => useEditor.setState({ dialog: 'review' })}>{state === 'none' ? 'Ask someone to look first' : 'Open the review'}</button></p>
      <fieldset disabled={!!doing} className="space-y-6">
        <section><h3 className="mb-2 font-medium" id="play-who">Who can open it</h3>
          <div role="radiogroup" aria-labelledby="play-who" className="grid gap-2 sm:grid-cols-2">{MODES.map((m) => (
            <label key={m.value} className={cx('flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-brand', w.mode === m.value ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}>
              <input type="radio" name="play-mode" aria-label={m.label} className="sr-only" checked={w.mode === m.value} onChange={() => put({ mode: m.value })} /><m.icon size={16} className="mt-0.5 shrink-0 text-brand-deep" /><span><span className="block text-[13px] font-medium">{m.label}</span><span className="block text-xs text-soft">{m.note}</span></span></label>))}</div>
          {w.mode === 'password' && <label className="mt-3 block text-[13px]"><span className="mb-1 block font-medium">Password</span><input id="play-password" type="text" autoComplete="off" maxLength={200} className="field h-9" placeholder={p?.hasPassword ? 'Leave empty to keep the one you have' : 'At least 4 characters'} value={w.password ?? ''} onChange={(e) => put({ password: e.target.value })} /><span className="mt-1 block text-xs text-soft">CANVIO cannot show it again later. A new password shuts out everybody who has the old one.</span></label>}
        </section>
        {asks > 0 && <section><h3 className="mb-2 font-medium">Answers</h3><div className="space-y-3">
          <Toggle label="Collect answers" hint="They arrive in Results. When this is off, people can still answer and see their score." checked={w.collect} onChange={(collect) => put({ collect })} />
          {w.collect && <>
            {!ends && <p role="status" className="flex gap-2 rounded-xl bg-warn-tint p-3 text-[13px] text-warn"><TriangleAlert size={15} className="mt-0.5 shrink-0" />Nobody can send their answers yet. Add Finish and result from the Interact panel, usually on the last page.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[13px]"><span className="mb-1 block font-medium">Delete answers after</span><select className="field h-9" value={w.keepDays} onChange={(e) => put({ keepDays: Number(e.target.value) })}>{KEEP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="text-[13px]"><span className="mb-1 block font-medium">Last day to answer</span><input type="date" className="field h-9" value={w.closesAt ? dayOf(w.closesAt) : ''} onChange={(e) => put({ closesAt: e.target.value ? new Date(`${e.target.value}T23:59:59`).getTime() : null })} /></label>
            </div>
            <label className="block text-[13px]"><span className="mb-1 block font-medium">What you use the answers for</span><textarea rows={2} maxLength={1000} className="field h-auto py-2" placeholder="For example: to plan the food for our open day" value={w.notice} onChange={(e) => put({ notice: e.target.value })} /><span className="mt-1 block text-xs text-soft">People read this before they send.</span></label>
            <Toggle label="Ask people to agree first" hint="Answers are only kept after they tick a box." checked={w.agree} onChange={(agree) => put({ agree })} />
          </>}
        </div></section>}
        <section><h3 className="mb-2 font-medium">Page</h3><div className="space-y-3">
          <Toggle label="Count visits" hint="Without cookies, names or internet addresses. People whose browser asks not to be tracked only add to the total." checked={w.counts} onChange={(counts) => put({ counts })} />
          {w.mode !== 'people' && <Toggle label="Allow it inside other websites" hint="Gives you a piece of code to put on your own site." checked={w.embed} onChange={(embed) => put({ embed })} />}
        </div></section>
      </fieldset>
      {open > 0 && <p className="text-[13px] text-warn">{open === 1 ? 'One interaction is not finished and will do nothing.' : `${open} interactions are not finished and will do nothing.`} Preview shows you which page they are on.</p>}
      {bad && <Notice tone="error">{bad}</Notice>}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-card px-5 py-3">
        {doing ? <><span role="status" className="mr-auto flex items-center gap-2 text-[13px] text-soft"><Spinner />{doing}</span>{stop.current && <Button onClick={() => stop.current?.abort()}>Cancel</Button>}</> : p && <span className="mr-auto text-[13px] text-soft">{changed ? 'The project has changed since you published it.' : dirty ? 'Your settings are not saved yet.' : 'The page shows the latest version.'}</span>}
        {p && dirty && <Button variant={changed ? 'outline' : 'primary'} disabled={!!doing} onClick={() => void save()}>Save settings</Button>}
        {(!p || changed || !dirty) && <Button variant={!p || changed ? 'primary' : 'outline'} icon={Globe} disabled={!!doing} onClick={() => void send()}>{!p ? 'Publish' : changed ? 'Publish changes' : 'Publish again'}</Button>}
      </div>
    </>
  )
}

function Online({ d }: { d: DesignMeta }) {
  const { data, error, set } = useOnline<{ play: PlayCard | null }>(`/projects/${d.id}/play`), manage = atLeast(d.online?.level, 'manage')
  if (!data) return error ? <Notice tone="error">{error.message}</Notice> : <Spinner label="Looking at the page" />
  if (!manage) return data.play?.live
    ? <div className="space-y-3"><p className="text-[13px] text-soft">This project is online. Only people who manage it can publish changes.</p><div className="flex gap-1.5"><input readOnly aria-label="Address of the page" className="field h-9 flex-1" value={addressOf(data.play.slug)} onFocus={(e) => e.target.select()} /><IconButton icon={Copy} label="Copy the link" onClick={() => void copyText(addressOf(data.play!.slug), 'Link copied')} /></div></div>
    : <Notice>Only people who manage this project can publish it.</Notice>
  return <Settings p={data.play} d={d} set={(play) => set({ play })} />
}

export default function PublishDialog({ designId, onClose }: { designId: string; onClose: () => void }) {
  const d = useLibrary((s) => s.designs.find((x) => x.id === designId)), phase = useWorkspace((s) => s.phase)
  if (!d) return null
  return (
    <Modal title="Publish" width={600} onClose={onClose}>
      <div className="space-y-6">
        {d.online ? <Online d={d} /> : phase === 'off' ? <Notice>Publishing needs the CANVIO server, which is not running here. You can still download the project as a web page from Preview.</Notice> : phase === 'checking' ? <Spinner label="Looking for the workspace" /> : (
          <section className="rounded-xl bg-ground p-4"><h3 className="font-medium">Give your project a page of its own</h3>
            <p className="mb-3 mt-1 text-[13px] text-soft">{phase === 'out' ? 'With an account you can publish it at its own address, choose who may open it, and collect answers.' : 'The project is only in this browser. Put it online first. Nobody else can open it until you publish.'}</p>
            <GoOnline d={d} before={() => editorOrNull()?.flush()} label="Put online" /></section>
        )}
      </div>
    </Modal>
  )
}
