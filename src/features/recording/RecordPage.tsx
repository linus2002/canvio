import { CircleAlert, Clapperboard, Download, Globe, Info, Play, RotateCcw, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker, useNavigate, useSearchParams } from 'react-router'
import { Button, IconButton, Logo, Spinner } from '@/components/ui'
import { usePlayback, type Player } from '@/features/video/player'
import { VideoViewer } from '@/features/video/Preview'
import { slideParts, type SlidePart } from '@/features/video/ripple'
import { useTitle } from '@/hooks'
import { patchDesign, trashDesign, useLibrary } from '@/stores/library'
import { askConfirm, toast } from '@/stores/ui'
import type { VideoDoc } from '@/types'
import { cx } from '@/utils'
import { Controls, Floating } from './Controls'
import { videoOf } from './finish'
import { LAYOUTS } from './layouts'
import { isLive, leave, oldTake, openDeck, reset, setLayout, useSession } from './session'
import { Setup } from './Setup'
import { Notes, useSlideKeys } from './Slides'
import { Stage } from './Stage'
import { clock, support } from './support'

const Middle = ({ children }: { children: ReactNode }) => <main className="grid min-h-0 flex-1 place-items-center overflow-y-auto p-6"><div className="w-full max-w-md text-center">{children}</div></main>

/** Each slide of a recorded presentation, to look at again or to say once more. */
function Parts({ doc, id, player }: { doc: VideoDoc; id: string; player: Player | null }) {
  const go = useNavigate(), parts = useMemo(() => slideParts(doc), [doc]), time = usePlayback((s) => s.time), until = useRef(Infinity)
  useEffect(() => usePlayback.subscribe((s) => { if (s.playing && s.time >= until.current - 0.03) { until.current = Infinity; player?.pause() } else if (!s.playing) until.current = Infinity }), [player])
  if (!doc.deck || !parts.length) return null
  const replay = (p: SlidePart) => { player?.pause(); player?.seek(p.from + 0.01); player?.play(); until.current = p.to }
  const again = (p: SlidePart) => { reset(); void go(`/record?design=${doc.deck!.id}&into=${id}&clip=${p.clips[0]}`) }
  return (
    <section aria-label="Slides" className="mx-auto mt-6 max-w-2xl">
      <h2 className="text-sm font-semibold">Slides</h2><p className="mt-0.5 text-[13px] text-soft">Not happy with one? Record it again, and the rest stays as it is.</p>
      <ul className="mt-3 space-y-1.5">{parts.map((p, i) => <li key={p.clips[0]} className={cx('flex items-center gap-2 rounded-xl bg-card py-1.5 pl-3.5 pr-2', time >= p.from && time < p.to && 'ring-1 ring-brand')}>
        <span className="min-w-0 flex-1 truncate text-[13px]"><span className="font-medium">{p.name}</span><span className="ml-2 text-xs tabular-nums text-soft">{clock(Math.max(1, Math.round(p.to - p.from)))}</span></span>
        <IconButton icon={Play} label={`Play ${p.name}, part ${i + 1}`} onClick={() => replay(p)} /><Button size="sm" icon={RotateCcw} aria-label={`Record ${p.name} again, part ${i + 1}`} onClick={() => again(p)}>Record again</Button></li>)}</ul>
    </section>
  )
}

function Done() {
  const made = useSession((s) => s.made)!, before = useSession((s) => s.before), [player, setPlayer] = useState<Player | null>(null), [params] = useSearchParams(), deck = params.get('design'), go = useNavigate(), d = useLibrary((s) => s.designs.find((x) => x.id === made.id)), [doc, setDoc] = useState<VideoDoc | null>(null), [name, setName] = useState(made.title)
  const read = () => void videoOf(made.id).then((v) => setDoc(v ?? null))
  useEffect(read, [made.id])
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
          <Button icon={Globe} onClick={() => void go(`/video/${made.id}`, { state: { open: 'publish' } })}>Publish</Button>
          <Button icon={RotateCcw} onClick={() => { reset(); if (params.has('into')) void go(`/record?design=${deck}`) }}>{params.has('into') ? 'Record everything again' : 'Record again'}</Button>
          <IconButton icon={Trash2} label="Delete recording" onClick={() => void remove()} />
        </div>
        {before && <p className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-good-tint px-3.5 py-2 text-[13px] text-good"><span className="flex-1">The new take is in its place.</span><Button size="sm" icon={Undo2} onClick={() => void oldTake().then(read, () => toast('The old take could not be put back', 'error'))}>Use the old take</Button></p>}
        {doc ? <VideoViewer doc={doc} width={made.width} height={made.height} onPlayer={setPlayer} /> : <div className="py-20"><Spinner label="Opening the recording" /></div>}
        {doc && <Parts doc={doc} id={made.id} player={player} />}
        <p className="mt-4 text-center text-[13px] text-soft">Saved as a project. {doc?.deck ? 'Slides' : 'Screen'}, camera and voice are separate, so you can still move the camera, change a volume or cut a part out. The files are in your media library, in the folder Recordings.</p>
      </div>
    </main>
  )
}

export default function RecordPage() {
  const s = useSession(), { phase } = s, [params] = useSearchParams(), go = useNavigate(), can = support(), live = isLive(phase), busy = live || phase === 'saving'
  useTitle(phase === 'recording' ? `● ${clock(s.seconds)} Recording` : phase === 'paused' ? 'Paused, recording' : 'Record')
  const asked = params.get('layout'), design = params.get('design'), into = params.get('into'), clip = params.get('clip'), slides = !!s.deck
  useEffect(() => { if (useSession.getState().phase === 'setup' && LAYOUTS.some((l) => l.id === asked)) setLayout(asked as (typeof LAYOUTS)[number]['id']) }, [asked])
  useEffect(() => { if (!can.screen && can.camera && !design && useSession.getState().phase === 'setup') setLayout('camera') }, [can.screen, can.camera, design])
  // The slides come back by themselves for another take.
  useEffect(() => { if (phase === 'setup' && design && can.recorder) void openDeck(design, into && clip ? { id: into, clip } : null) }, [phase, design, into, clip, can.recorder])
  useSlideKeys(slides && phase !== 'saving' && phase !== 'done')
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
    : !can.recorder || (!can.screen && !can.camera && !design) ? 'This browser cannot record. Open CANVIO in a current version of Chrome, Edge, Firefox or Safari.' : null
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
                  {live && <div className="mt-4 flex flex-col items-center gap-2"><Controls />{phase !== 'countdown' && <><Floating /><p className="max-w-md text-center text-xs text-soft">{slides ? 'Only the slide, your camera and your voice are recorded, not this page around it.' : 'You can switch to other windows and programs. Recording goes on until you press Stop here, or stop sharing.'}</p></>}</div>}
                  {!live && !can.screen && !design && <p className="mt-3 flex items-start justify-center gap-1.5 text-xs text-soft"><Info size={14} className="shrink-0" />Phones and tablets do not let a website record the screen, so only the camera and microphone are offered here.</p>}
                </main>
                {!live ? <Setup /> : slides && <Notes />}
              </div>}
    </div>
  )
}
