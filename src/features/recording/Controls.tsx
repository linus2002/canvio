import { Mic, MicOff, Pause, PictureInPicture2, Play, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '@/components/ui'
import { askConfirm } from '@/stores/ui'
import { cx, formatBytes } from '@/utils'
import { cancel, pause, resume, setQuiet, stop, useSession } from './session'
import { Turn } from './Slides'
import { clock, support } from './support'

async function throwAway(ask: boolean) {
  const was = useSession.getState().phase
  if (was === 'recording') pause()
  if (!ask || (await askConfirm({ title: 'Throw this recording away?', body: 'What was recorded so far will be deleted. This cannot be undone.', confirmLabel: 'Throw away', danger: true }))) void cancel()
  else if (was === 'recording') resume()
}

/** Always in sight while something is being recorded. `small` is the version in the floating window. */
export function Controls({ small }: { small?: boolean }) {
  const { phase, seconds, bytes, left, mic, quiet, count } = useSession(), paused = phase === 'paused', dark = 'text-white hover:bg-white/15 disabled:opacity-40'
  return (
    <div role="group" aria-label="Recording" className={cx('flex items-center gap-1 bg-shade text-white', small ? 'h-dvh justify-center px-2' : 'rounded-full py-1.5 pl-4 pr-2 shadow-lg')}>
      <span className="flex items-center gap-2 text-sm font-medium tabular-nums"><span aria-hidden className={cx('size-2.5 rounded-full', paused ? 'bg-white/50' : 'animate-pulse bg-[#ff5470] motion-reduce:animate-none')} />
        <span data-testid="clock" className={cx(phase !== 'countdown' && (seconds < 600 ? 'w-9' : seconds < 3600 ? 'w-12' : 'w-16'))}>{phase === 'countdown' ? count ? `Starts in ${count}` : 'Starting' : clock(seconds)}</span><span role="status" className="sr-only">{paused ? 'Recording is paused' : phase === 'recording' ? 'Recording' : ''}</span></span>
      {!small && phase !== 'countdown' && <span className="ml-1 min-w-16 text-xs text-white/70 max-sm:hidden">{paused ? 'Paused' : left !== null && left < 1200 ? `Room for about ${Math.max(1, Math.round(left / 60))} min` : bytes ? formatBytes(bytes) : null}</span>}
      <span className="w-2" />
      {phase !== 'countdown' && <>
        <Turn dark />
        <IconButton icon={paused ? Play : Pause} label={paused ? 'Resume' : 'Pause'} className={dark} onClick={() => (paused ? resume() : pause())} />
        {mic && <IconButton icon={quiet ? MicOff : Mic} label={quiet ? 'Turn microphone on' : 'Mute microphone'} className={cx(dark, quiet && 'bg-white/20')} onClick={() => setQuiet(!quiet)} />}
      </>}
      <button type="button" onClick={() => void stop()} className="mx-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-[#d4264a] px-3.5 text-[13px] font-medium hover:bg-[#b81d3e]">{phase === 'countdown' ? <X size={14} /> : <Square size={12} fill="currentColor" />}{phase === 'countdown' ? 'Cancel' : 'Stop'}</button>
      {phase !== 'countdown' && !small && <IconButton icon={X} label="Throw away" className={dark} onClick={() => void throwAway(true)} />}
    </div>
  )
}

/** The controls in a little window that stays on top of other programs, where the browser can do that. */
export function Floating() {
  const [win, setWin] = useState<Window | null>(null)
  useEffect(() => () => win?.close(), [win])
  if (!support().floating) return null
  const open = async () => {
    const pip = (window as unknown as { documentPictureInPicture: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture
    const w = await pip.requestWindow({ width: useSession.getState().deck ? 420 : 290, height: 56 }).catch(() => null)
    if (!w) return
    for (const el of document.querySelectorAll('style, link[rel=stylesheet]')) w.document.head.append(el.cloneNode(true))
    w.document.documentElement.className = document.documentElement.className
    Object.assign(w.document.documentElement.dataset, document.documentElement.dataset)
    w.document.title = 'Recording'
    w.addEventListener('pagehide', () => setWin(null))
    setWin(w)
  }
  return <>
    {!win && <button type="button" onClick={() => void open()} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-deep hover:bg-brand-soft"><PictureInPicture2 size={14} />Keep these buttons on top of other windows</button>}
    {win && createPortal(<Controls small />, win.document.body)}
  </>
}
