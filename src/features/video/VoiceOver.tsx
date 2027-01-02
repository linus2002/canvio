import { Mic as MicIcon, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Spinner, Toggle } from '@/components/ui'
import { clock, support } from '@/features/recording/support'
import { recordVoice, type Mic, type Take } from './voice'

type Stage = { at: 'idle' | 'asking' | 'saving' } | { at: 'count'; left: number } | { at: 'on'; since: number }

const Clock = ({ since }: { since: number }) => {
  const [now, set] = useState(since)
  useEffect(() => { const t = setInterval(() => set(performance.now()), 250); return () => clearInterval(t) }, [])
  return <span className="tabular-nums">{clock((now - since) / 1000)}</span>
}

/** Records the microphone while the video plays, and puts the result where the playhead was. */
export function VoiceOver() {
  const [stage, setStage] = useState<Stage>({ at: 'idle' }), [mics, setMics] = useState<Mic[]>([]), [mic, setMic] = useState(''), [hear, setHear] = useState(false)
  const take = useRef<Take | null>(null), bar = useRef<HTMLSpanElement>(null), here = useRef(true), can = support()
  // Opening another tab of this panel ends the take and keeps it.
  useEffect(() => { here.current = true; return () => { here.current = false; take.current?.stop() } }, [])
  if (!can.recorder || !can.camera) return <p className="text-xs text-soft">{can.secure ? 'This browser cannot record sound. Chrome, Edge, Firefox and Safari can.' : 'A microphone only works when CANVIO is opened at an https address.'}</p>
  const start = async () => {
    setStage({ at: 'asking' })
    const t = await recordVoice({
      mic, hear, onMics: (l, used) => { setMics(l); setMic(used) }, onCount: (left) => setStage({ at: 'count', left }), onStart: () => setStage({ at: 'on', since: performance.now() }),
      onLevel: (v) => { if (bar.current) bar.current.style.width = `${Math.min(100, v * 130)}%` }, onSaving: () => setStage({ at: 'saving' }), onEnd: () => { take.current = null; setStage({ at: 'idle' }) },
    })
    take.current = t
    if (!t) setStage({ at: 'idle' })
    else if (!here.current) t.cancel()
  }
  const live = stage.at === 'count' || stage.at === 'on'
  return (
    <div className="space-y-3 rounded-xl border border-line p-3">
      {stage.at === 'saving' || stage.at === 'asking' ? <Spinner label={stage.at === 'saving' ? 'Saving your voice' : 'Waiting for the microphone'} />
        : live ? <>
          <div role="status" className="flex items-center gap-2 text-[13px] font-medium"><span className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" />{stage.at === 'count' ? `Starts in ${stage.left}` : <>Recording <Clock since={stage.since} /></>}</div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ground" title="How loud you are"><span ref={bar} className="block h-full rounded-full bg-brand" /></div>
          {stage.at === 'on' ? <div className="grid grid-cols-2 gap-2"><Button icon={X} onClick={() => take.current?.cancel()}>Discard</Button><Button variant="primary" icon={Square} onClick={() => take.current?.stop()}>Finish</Button></div> : <Button icon={X} className="w-full" onClick={() => take.current?.cancel()}>Cancel</Button>}
        </> : <>
          <Button icon={MicIcon} variant="soft" className="w-full" onClick={() => void start()}>Record a voice-over</Button>
          {mics.length > 1 && <select aria-label="Microphone" className="field" value={mic} onChange={(e) => setMic(e.target.value)}>{mics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}
          <Toggle label="Hear the video" hint="Wear headphones, or it ends up in the recording." checked={hear} onChange={setHear} />
          <p className="text-xs text-soft">The video plays from the playhead while you speak. Pausing it finishes the recording.</p>
        </>}
    </div>
  )
}
