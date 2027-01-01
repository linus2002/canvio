import { CircleAlert, Clapperboard, Download, Info, RotateCcw, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useBlocker, useNavigate, useSearchParams } from 'react-router'
import { Button, IconButton, Logo, Spinner } from '@/components/ui'
import { VideoViewer } from '@/features/video/Preview'
import { useTitle } from '@/hooks'
import { patchDesign, trashDesign, useLibrary } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import type { VideoDoc } from '@/types'
import { Controls, Floating } from './Controls'
import { videoOf } from './finish'
import { LAYOUTS } from './layouts'
import { isLive, leave, reset, setLayout, useSession } from './session'
import { Setup } from './Setup'
import { Stage } from './Stage'
import { clock, support } from './support'

const Middle = ({ children }: { children: ReactNode }) => <main className="grid min-h-0 flex-1 place-items-center overflow-y-auto p-6"><div className="w-full max-w-md text-center">{children}</div></main>

function Done() {
  const made = useSession((s) => s.made)!, go = useNavigate(), d = useLibrary((s) => s.designs.find((x) => x.id === made.id)), [doc, setDoc] = useState<VideoDoc | null>(null), [name, setName] = useState(made.title)
  useEffect(() => { void videoOf(made.id).then((v) => setDoc(v ?? null)) }, [made.id])
  const rename = () => { const title = name.trim(); if (title && title !== d?.title) void patchDesign(made.id, { title }, true); else if (!title) setName(d?.title ?? made.title) }
  const remove = async () => {
    if (!(await askConfirm({ title: 'Delete this recording?', body: 'It moves to Recently deleted, where you can still bring it back. Its files stay in your media library.', confirmLabel: 'Delete', danger: true }))) return
    await trashDesign(made.id); reset(); toast('Recording moved to Recently deleted')
  }
  return (
    <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="min-w-0 flex-1 basis-60"><span className="sr-only">Name</span><input className="field font-medium" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          <Button variant="primary" icon={Clapperboard} onClick={() => void go(`/video/${made.id}`)}>Edit in Video Studio</Button>
          <Button icon={Download} onClick={() => void go(`/video/${made.id}`, { state: { open: 'download' } })}>Download</Button>
          <Button icon={RotateCcw} onClick={reset}>Record again</Button>
          <IconButton icon={Trash2} label="Delete recording" onClick={() => void remove()} />
        </div>
        {doc ? <VideoViewer doc={doc} width={made.width} height={made.height} /> : <div className="py-20"><Spinner label="Opening the recording" /></div>}
        <p className="mt-4 text-center text-[13px] text-soft">Saved as a project. Screen, camera and voice are separate, so you can still move the camera, change a volume or cut a part out. The files are in your media library, in the folder Recordings.</p>
      </div>
    </main>
  )
}

export default function RecordPage() {
  const s = useSession(), { phase } = s, [params] = useSearchParams(), go = useNavigate(), can = support(), live = isLive(phase), busy = live || phase === 'saving'
  useTitle(phase === 'recording' ? `● ${clock(s.seconds)} Recording` : phase === 'paused' ? 'Paused, recording' : 'Record')
  const asked = params.get('layout')
  useEffect(() => { if (useSession.getState().phase === 'setup' && LAYOUTS.some((l) => l.id === asked)) setLayout(asked as (typeof LAYOUTS)[number]['id']) }, [asked])
  useEffect(() => { if (!can.screen && can.camera && useSession.getState().phase === 'setup') setLayout('camera') }, [can.screen, can.camera])
  // Nothing may go on listening once this screen is gone.
  useEffect(() => { addEventListener('pagehide', leave); return () => { removeEventListener('pagehide', leave); leave() } }, [])
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [busy])
  const blocker = useBlocker(({ currentLocation: a, nextLocation: b }) => live && a.pathname !== b.pathname)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void askConfirm({ title: 'Stop recording and leave?', body: 'What was recorded so far is kept. You will find it on the Recordings page, under unfinished recordings.', confirmLabel: 'Stop and leave' }).then((ok) => (ok ? blocker.proceed() : blocker.reset()))
  }, [blocker])

  const cannot = !can.secure ? 'Recording only works at a secure address, one that starts with https, or on this computer itself.'
    : !can.recorder || (!can.screen && !can.camera) ? 'This browser cannot record. Open CANVIO in a current version of Chrome, Edge, Firefox or Safari.' : null
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ground">
      <header className="brand-bar relative z-20 flex h-14 shrink-0 items-center gap-2 px-3">
        <Link to="/" aria-label="CANVIO home" className="mr-1 rounded-lg"><Logo compact /></Link>
        <h1 className="text-sm font-semibold">{phase === 'done' ? 'Your recording' : 'Record'}</h1>
        <IconButton icon={X} label="Close" className="ml-auto" onClick={() => void go('/recordings')} />
      </header>
      {s.note && <div role="alert" className="flex items-start gap-2 bg-warn-tint px-4 py-2.5 text-[13px] text-warn"><CircleAlert size={16} className="mt-0.5 shrink-0" /><span className="flex-1">{s.note}</span><button type="button" aria-label="Dismiss" onClick={() => useSession.setState({ note: null })}><X size={15} /></button></div>}
      {cannot ? <Middle><CircleAlert size={26} className="mx-auto mb-3 text-warn" /><p className="text-sm">{cannot}</p></Middle>
        : phase === 'done' ? <Done key={s.made!.id} />
          : phase === 'saving' ? <Middle><p className="text-sm font-medium" role="status">{s.progress.label}…</p><div role="progressbar" aria-label="Saving" aria-valuenow={Math.round(s.progress.share * 100)} className="mx-auto mt-4 h-2 max-w-xs overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand transition-[width]" style={{ width: `${s.progress.share * 100}%` }} /></div><p className="mt-4 text-[13px] text-soft">{clock(s.seconds)} recorded. Keep this tab open for a moment.</p></Middle>
            : phase === 'failed' ? <Middle><CircleAlert size={26} className="mx-auto mb-3 text-warn" /><p role="alert" className="text-sm">{s.error}</p><div className="mt-5 flex justify-center gap-2"><Button onClick={reset}>Start over</Button><Button variant="primary" onClick={() => void go('/recordings')}>Go to recordings</Button></div></Middle>
              : <div className="flex min-h-0 flex-1 flex-col max-md:overflow-y-auto md:flex-row">
                <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-stage p-5 max-md:min-h-[46dvh] max-md:flex-none max-md:p-3">
                  <div className="min-h-0 flex-1 max-md:h-[38dvh] max-md:flex-none"><Stage>{phase === 'countdown' && s.count > 0 && <div className="absolute inset-0 grid place-items-center bg-black/45 text-white"><span aria-live="assertive" className="text-7xl font-semibold tabular-nums">{s.count}</span></div>}</Stage></div>
                  {live && <div className="mt-4 flex flex-col items-center gap-2"><Controls />{phase !== 'countdown' && <><Floating /><p className="max-w-md text-center text-xs text-soft">You can switch to other windows and programs. Recording goes on until you press Stop here, or stop sharing.</p></>}</div>}
                  {!live && !can.screen && <p className="mt-3 flex items-start justify-center gap-1.5 text-xs text-soft"><Info size={14} className="shrink-0" />Phones and tablets do not let a website record the screen, so only the camera and microphone are offered here.</p>}
                </main>
                {!live && <Setup />}
              </div>}
    </div>
  )
}
