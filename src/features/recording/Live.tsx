import { useEffect, useRef, useState } from 'react'
import { cx } from '@/utils'

/** What a stream shows right now, without its sound. */
export function LiveVideo({ stream, label, className, onRatio }: { stream: MediaStream; label: string; className?: string; onRatio?: (heightOverWidth: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.srcObject = stream
    void el.play().catch(() => undefined)
    return () => { el.srcObject = null }
  }, [stream])
  const tell = () => { const el = ref.current!; if (el.videoWidth) onRatio?.(el.videoHeight / el.videoWidth) }
  return <video ref={ref} muted playsInline aria-label={label} onLoadedMetadata={tell} onResize={tell} className={className} />
}

/** A bar that follows the loudness, and a word when nothing was heard yet. */
export function Level({ stream, quiet, silent }: { stream: MediaStream; quiet?: boolean; silent: string }) {
  const bar = useRef<HTMLSpanElement>(null), [heard, setHeard] = useState<boolean | null>(null)
  useEffect(() => {
    setHeard(null)
    const ctx = new AudioContext(), source = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())), look = ctx.createAnalyser()
    look.fftSize = 1024
    source.connect(look)
    void ctx.resume().catch(() => undefined)
    const data = new Float32Array(look.fftSize), began = performance.now()
    let frame = 0, shown = 0, told = false
    const step = () => {
      look.getFloatTimeDomainData(data)
      const loud = Math.sqrt(data.reduce((n, v) => n + v * v, 0) / data.length), level = loud > 0 ? Math.min(1, Math.max(0, (20 * Math.log10(loud) + 60) / 54)) : 0
      shown = Math.max(level, shown * 0.92)
      if (bar.current) bar.current.style.transform = `scaleX(${shown.toFixed(3)})`
      if (!told && level > 0.25) { told = true; setHeard(true) } else if (!told && performance.now() - began > 5000) setHeard(false)
      frame = requestAnimationFrame(step)
    }
    step()
    return () => { cancelAnimationFrame(frame); source.disconnect(); void ctx.close() }
  }, [stream])
  return (
    <div data-testid="level" data-heard={heard ?? ''}>
      <div aria-hidden className={cx('h-1.5 overflow-hidden rounded-full bg-line', quiet && 'opacity-40')}><span ref={bar} className="block h-full origin-left rounded-full bg-[#1f9d61]" style={{ transform: 'scaleX(0)' }} /></div>
      {heard === false && !quiet && <p role="status" className="mt-1.5 text-xs text-warn">{silent}</p>}
    </div>
  )
}
