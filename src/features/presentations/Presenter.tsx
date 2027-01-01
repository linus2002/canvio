import { ChevronLeft, ChevronRight, Expand, NotebookText, Pause, Play, Shrink, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '@/components/ui'
import { PageScene } from '@/editor/canvas/render'
import { TRANSITION_SECONDS, drawTransition } from '@/features/animation/engine'
import { onOneSize } from '@/features/templates/fit'
import { usePageThumb } from '@/hooks'
import type { PageDoc } from '@/types'
import { cx, formatTime } from '@/utils'

const Preview = ({ page, w, h }: { page: PageDoc; w: number; h: number }) => { const url = usePageThumb(page, w, h, 0); return url ? <img src={url} alt="" className="max-h-40 w-full rounded object-contain" /> : null }

/** Keeps the slides near the current one rendered and ready; the rest are thrown away. */
class Slides {
  private scenes = new Map<number, Promise<PageScene>>()
  constructor(private pages: PageDoc[], private w: number, private h: number, private scale: number) {}
  get(i: number): Promise<PageScene> {
    let s = this.scenes.get(i)
    if (!s) { s = PageScene.create(this.pages[i], this.w, this.h, this.scale); this.scenes.set(i, s) }
    return s
  }
  keep(i: number): void {
    for (const [k, s] of this.scenes) if (Math.abs(k - i) > 1) { this.scenes.delete(k); void s.then((x) => x.dispose()) }
    for (const n of [i, i + 1, i - 1]) if (n >= 0 && n < this.pages.length) void this.get(n)
  }
  dispose(): void { for (const s of this.scenes.values()) void s.then((x) => x.dispose()); this.scenes.clear() }
}

interface Props { pages: PageDoc[]; width: number; height: number; start: number; onClose: () => void }

/** Every slide fills the same screen, so pages with a size of their own are fitted first. */
export default function Presenter(props: Props) {
  const [first] = useState(props), [deck, setDeck] = useState(() => (first.pages.some((p) => p.size) ? null : first.pages))
  useEffect(() => { if (!deck) void onOneSize(first.pages, first).then(setDeck, () => setDeck(first.pages.map((p) => ({ ...p, size: undefined })))) }, [deck, first])
  return deck && <Deck {...props} pages={deck} />
}

function Deck({ pages, width, height, start, onClose }: Props) {
  // The deck is fixed when presenting starts, so background saves cannot restart a slide.
  const [deck] = useState(() => { const seen = pages.filter((p) => !p.hidden); return seen.length ? seen : pages })
  const [i, setI] = useState(() => { const first = pages.slice(start).find((p) => deck.includes(p)); return first ? deck.indexOf(first) : deck.length - 1 })
  const [auto, setAuto] = useState(false)
  const [notes, setNotes] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [full, setFull] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const slides = useRef<Slides | null>(null)
  const shown = useRef<number | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  const go = useCallback((n: number) => setI((c) => Math.max(0, Math.min(deck.length - 1, c + n))), [deck])
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void root.current?.requestFullscreen?.().catch(() => undefined)
  }, [])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const px = Math.max(screen.width, screen.height) * Math.min(2, devicePixelRatio)
    const set = new Slides(deck, width, height, Math.min(px / Math.max(width, height), 3))
    slides.current = set
    root.current?.focus()
    void root.current?.requestFullscreen?.().catch(() => undefined)
    let wasFull = false
    const onFull = () => {
      setFull(!!document.fullscreenElement)
      // Leaving full screen with Escape also ends the presentation, because the browser hides that key press.
      if (wasFull && !document.fullscreenElement) close.current()
      wasFull = !!document.fullscreenElement
    }
    document.addEventListener('fullscreenchange', onFull)
    const began = Date.now()
    const timer = setInterval(() => setElapsed((Date.now() - began) / 1000), 1000)
    return () => {
      document.removeEventListener('fullscreenchange', onFull)
      clearInterval(timer)
      set.dispose()
      if (document.fullscreenElement) void document.exitFullscreen()
      before?.focus?.()
    }
  }, [deck, width, height])

  useEffect(() => {
    const set = slides.current!, c = canvas.current!
    let raf = 0, live = true, hold = 0
    const from = shown.current
    void (async () => {
      const scene = await set.get(i)
      const prev = from !== null && from !== i ? await set.get(from).catch(() => null) : null
      if (!live) return
      shown.current = i
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      const ctx = c.getContext('2d')!
      const first = scene.draw(still ? Infinity : 0)
      const last = document.createElement('canvas')
      if (prev) { last.width = c.width; last.height = c.height; if (c.width) last.getContext('2d')!.drawImage(c, 0, 0) }
      c.width = first.width
      c.height = first.height
      const kind = deck[i].transition
      const join = prev && kind !== 'none' && !still ? deck[i].transitionDuration ?? TRANSITION_SECONDS : 0
      const began = performance.now()
      const frame = () => {
        if (!live) return
        const t = (performance.now() - began) / 1000
        const page = scene.draw(still ? Infinity : Math.max(0, t - join), auto)
        if (t < join) drawTransition(ctx, c.width, c.height, last, page, kind, t / join)
        else { ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(page, 0, 0) }
        if (t < join + (still ? 0 : scene.settle) + 0.05) raf = requestAnimationFrame(frame)
      }
      frame()
      set.keep(i)
      if (auto) hold = window.setTimeout(() => (i < deck.length - 1 ? go(1) : setAuto(false)), (deck[i].duration + join) * 1000)
    })()
    return () => { live = false; cancelAnimationFrame(raf); clearTimeout(hold) }
  }, [i, auto, deck, go])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key
      const run = (fn: () => void) => { e.preventDefault(); e.stopPropagation(); fn() }
      if (['ArrowRight', 'ArrowDown', 'PageDown', 'Enter'].includes(k) || (k === ' ' && !e.shiftKey)) { if ((k === 'Enter' || k === ' ') && (e.target as HTMLElement).closest('button')) return; run(() => go(1)) }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k) || (k === ' ' && e.shiftKey)) run(() => go(-1))
      else if (k === 'Home') run(() => setI(0))
      else if (k === 'End') run(() => setI(deck.length - 1))
      else if (k === 'Escape') run(() => close.current())
      else if (k === 'f') run(toggleFull)
      else if (k === 'n') run(() => setNotes((v) => !v))
      else if (k === 'p') run(() => setAuto((v) => !v))
    }
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  }, [deck, go, toggleFull])

  useEffect(() => {
    let timer = 0
    const wake = () => { setQuiet(false); clearTimeout(timer); timer = window.setTimeout(() => setQuiet(true), 2500) }
    wake()
    const el = root.current!
    el.addEventListener('pointermove', wake)
    el.addEventListener('focusin', wake)
    return () => { clearTimeout(timer); el.removeEventListener('pointermove', wake); el.removeEventListener('focusin', wake) }
  }, [])

  const dark = '!text-white hover:!bg-white/15 disabled:!text-white/40'
  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label="Presentation" tabIndex={-1} className="fixed inset-0 z-50 flex bg-black outline-none">
      <div className={cx('relative min-w-0 flex-1', quiet && !notes && 'cursor-none')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); go(e.clientX - r.left < r.width * 0.25 ? -1 : 1) }}>
        <canvas ref={canvas} role="img" aria-label={`Page ${i + 1} of ${deck.length}: ${deck[i].name}`} className="absolute inset-0 size-full object-contain" />
        <div onClick={(e) => e.stopPropagation()} className={cx('absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl bg-shade/85 p-1 text-white transition-opacity', quiet && !notes && 'opacity-0 focus-within:opacity-100')}>
          <IconButton icon={ChevronLeft} tip="none" label="Previous" className={dark} disabled={i === 0} onClick={() => go(-1)} />
          <span className="min-w-16 text-center text-[13px] tabular-nums" data-testid="slide-number">{i + 1} of {deck.length}</span>
          <IconButton icon={ChevronRight} tip="none" label="Next" className={dark} disabled={i === deck.length - 1} onClick={() => go(1)} />
          <span className="min-w-14 text-center text-[13px] tabular-nums text-white/80" role="timer" aria-label="Time presenting">{formatTime(elapsed)}</span>
          <IconButton icon={auto ? Pause : Play} tip="none" label={auto ? 'Stop autoplay' : 'Autoplay'} className={dark} onClick={() => setAuto(!auto)} />
          <IconButton icon={NotebookText} tip="none" label="Speaker notes" aria-pressed={notes} className={dark} onClick={() => setNotes(!notes)} />
          <IconButton icon={full ? Shrink : Expand} tip="none" label={full ? 'Leave full screen' : 'Full screen'} className={dark} onClick={toggleFull} />
          <IconButton icon={X} tip="none" label="End presentation" className={dark} onClick={onClose} />
        </div>
      </div>
      {notes && (
        <aside className="thin-scroll flex w-80 shrink-0 flex-col gap-5 overflow-y-auto bg-shade p-5 text-white max-sm:absolute max-sm:inset-x-0 max-sm:bottom-20 max-sm:max-h-[45dvh] max-sm:w-auto">
          <p className="text-2xl font-semibold tabular-nums">{formatTime(elapsed)}</p>
          {deck[i + 1] ? <div><p className="mb-2 text-[13px] text-white/70">Next: {deck[i + 1].name}</p><Preview page={deck[i + 1]} w={width} h={height} /></div> : <p className="text-[13px] text-white/70">This is the last page</p>}
          <p className="whitespace-pre-wrap text-lg leading-relaxed">{deck[i].notes || <span className="text-sm text-white/70">No notes for this page</span>}</p>
        </aside>
      )}
    </div>, document.body)
}
