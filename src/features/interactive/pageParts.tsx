import { ChartColumn, Code, Copy, ExternalLink, Globe, KeyRound, Link2, Lock, RefreshCw, Unplug } from 'lucide-react'
import { Link } from 'react-router'
import { Button, IconButton, Modal, Spinner, Toggle, type IconType } from '@/components/ui'
import { GoOnline } from '@/features/collaboration/ShareDialog'
import { Notice, copyText, fullTime, useAct, useOnline } from '@/features/online/parts'
import { api, atLeast } from '@/services/workspace/api'
import { useLibrary } from '@/stores/library'
import { askConfirm } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { DesignMeta } from '@/types'
import { cx } from '@/utils'
import { DEFAULTS, addressOf, onlyHere, type Mode, type PlayCard, type Wishes } from './page'

/* What publishing looks like for every kind of project. Nothing here needs an editor. */

const MODES: { value: Mode; label: string; note: string; icon: IconType }[] = [
  { value: 'link', label: 'Anyone with the link', note: 'No account needed, and search engines are asked to leave it out', icon: Link2 },
  { value: 'public', label: 'Public', note: 'Search engines may list it too', icon: Globe },
  { value: 'password', label: 'With a password', note: 'People type the password you give them', icon: KeyRound },
  { value: 'people', label: 'Only people of this project', note: 'Those you shared it with, after signing in', icon: Lock },
]
export const same = (a: Wishes, b: Wishes) => !a.password && (Object.keys(DEFAULTS) as (keyof Wishes)[]).every((k) => a[k] === b[k])

/** The address, and everything that can be done with a page that is there. */
export function There({ p, d, title, ratio, set }: { p: PlayCard; d: DesignMeta; title: string; /** Width / height. */ ratio: string; set: (p: PlayCard) => void }) {
  const [busy, act] = useAct(), url = addressOf(p.slug), change = (body: object, done: string) => void act(async () => set((await api<{ play: PlayCard }>('PATCH', `/projects/${d.id}/play`, body)).play), done)
  const code = `<iframe src="${url}" title="${title.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}" style="width:100%;aspect-ratio:${ratio};border:0" allow="fullscreen; autoplay" loading="lazy"></iframe>`
  const fresh = () => void askConfirm({ title: 'Make a new address?', body: `The address people have now stops working. ${p.film ? 'Visits' : 'Answers and visits'} stay.`, confirmLabel: 'Make a new address' }).then((yes) => { if (yes) void act(async () => set((await api<{ play: PlayCard }>('POST', `/projects/${d.id}/play/address`, {})).play), 'The page has a new address') })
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
        {p.live ? <Button size="sm" icon={Unplug} disabled={busy} onClick={() => change({ live: false }, p.film ? 'The page is offline' : 'The page is offline. Its answers are still here.')}>Take offline</Button> : <Button size="sm" icon={Globe} disabled={busy} onClick={() => change({ live: true }, 'The page is online again')}>Put back online</Button>}
      </div>
    </section>
  )
}

/** Who may open the page, and its password. */
export function Who({ p, w, put }: { p: PlayCard | null; w: Wishes; put: (x: Partial<Wishes>) => void }) {
  return (
    <section><h3 className="mb-2 font-medium" id="play-who">Who can open it</h3>
      <div role="radiogroup" aria-labelledby="play-who" className="grid gap-2 sm:grid-cols-2">{MODES.map((m) => (
        <label key={m.value} className={cx('flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-brand', w.mode === m.value ? 'border-brand bg-brand-tint' : 'border-line hover:bg-ground')}>
          <input type="radio" name="play-mode" aria-label={m.label} className="sr-only" checked={w.mode === m.value} onChange={() => put({ mode: m.value })} /><m.icon size={16} className="mt-0.5 shrink-0 text-brand-deep" /><span><span className="block text-[13px] font-medium">{m.label}</span><span className="block text-xs text-soft">{m.note}</span></span></label>))}</div>
      {w.mode === 'password' && <label className="mt-3 block text-[13px]"><span className="mb-1 block font-medium">Password</span><input id="play-password" type="text" autoComplete="off" maxLength={200} className="field h-9" placeholder={p?.hasPassword ? 'Leave empty to keep the one you have' : 'At least 4 characters'} value={w.password ?? ''} onChange={(e) => put({ password: e.target.value })} /><span className="mt-1 block text-xs text-soft">CANVIO cannot show it again later. A new password shuts out everybody who has the old one.</span></label>}
    </section>
  )
}
/** Visits, and other websites. */
export const PageToggles = ({ w, put }: { w: Wishes; put: (x: Partial<Wishes>) => void }) => (
  <>
    <Toggle label="Count visits" hint="Without cookies, names or internet addresses. People whose browser asks not to be tracked only add to the total." checked={w.counts} onChange={(counts) => put({ counts })} />
    {w.mode !== 'people' && <Toggle label="Allow it inside other websites" hint="Gives you a piece of code to put on your own site." checked={w.embed} onChange={(embed) => put({ embed })} />}
  </>
)
/** False, with the field in view, while a password is wanted and there is none. */
export function passwordReady(p: PlayCard | null, w: Wishes): boolean {
  if (w.mode !== 'password' || w.password || p?.hasPassword) return true
  document.getElementById('play-password')?.focus()
  return false
}
export const wishBody = (w: Wishes): Wishes => { const { password, ...rest } = w; return { ...rest, ...(w.mode === 'password' && password ? { password } : {}), embed: w.mode !== 'people' && w.embed } }

type Inside = (p: PlayCard | null, d: DesignMeta, set: (p: PlayCard) => void) => React.ReactNode
function Online({ d, children }: { d: DesignMeta; children: Inside }) {
  const { data, error, set } = useOnline<{ play: PlayCard | null }>(`/projects/${d.id}/play`), manage = atLeast(d.online?.level, 'manage')
  if (!data) return error ? <Notice tone="error">{error.message}</Notice> : <Spinner label="Looking at the page" />
  if (!manage) return data.play?.live
    ? <div className="space-y-3"><p className="text-[13px] text-soft">This project is online. Only people who manage it can publish changes.</p><div className="flex gap-1.5"><input readOnly aria-label="Address of the page" className="field h-9 flex-1" value={addressOf(data.play.slug)} onFocus={(e) => e.target.select()} /><IconButton icon={Copy} label="Copy the link" onClick={() => void copyText(addressOf(data.play!.slug), 'Link copied')} /></div></div>
    : <Notice>Only people who manage this project can publish it.</Notice>
  return children(data.play, d, (play) => set({ play }))
}

/** The window around both kinds of page: it puts the project online first when it is only in this browser. */
export function PublishWindow({ designId, onClose, title, hint, without, before, children }: { designId: string; onClose: () => void; /** For somebody without an account yet. */ title: string; hint: string; without: string; before: () => void | Promise<void>; children: Inside }) {
  const d = useLibrary((s) => s.designs.find((x) => x.id === designId)), phase = useWorkspace((s) => s.phase)
  if (!d) return null
  return (
    <Modal title="Publish" width={600} onClose={onClose}>
      <div className="space-y-6">
        {d.online ? <Online d={d}>{children}</Online> : phase === 'off' ? <Notice>Publishing needs the CANVIO server, which is not running here. {without}</Notice> : phase === 'checking' ? <Spinner label="Looking for the workspace" /> : (
          <section className="rounded-xl bg-ground p-4"><h3 className="font-medium">{title}</h3>
            <p className="mb-3 mt-1 text-[13px] text-soft">{phase === 'out' ? hint : 'The project is only in this browser. Put it online first. Nobody else can open it until you publish.'}</p>
            <GoOnline d={d} before={before} label="Put online" from="publish" /></section>
        )}
      </div>
    </Modal>
  )
}
