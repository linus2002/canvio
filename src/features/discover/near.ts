import { useLayoutEffect, useState, type RefObject } from 'react'

/* Long lists only draw what is near the screen, so a few thousand pieces cost no more than a few dozen. */

const BEYOND = 900, STEP = 240
/** How wide the list is, and which part of it is near the screen, in pixels from its top. */
export function useWindowed(ref: RefObject<HTMLElement | null>, on: boolean): { width: number; from: number; to: number } {
  const [at, setAt] = useState({ width: 0, from: 0, to: 2400 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let frame = 0
    const measure = () => {
      frame = 0
      const box = el.getBoundingClientRect(), width = el.clientWidth
      // In steps, so scrolling a little changes nothing.
      const from = on ? Math.max(0, Math.floor((-box.top - BEYOND) / STEP) * STEP) : 0, to = on ? Math.ceil((window.innerHeight - box.top + BEYOND) / STEP) * STEP : 0
      setAt((was) => (was.width === width && was.from === from && was.to === to ? was : { width, from, to }))
    }
    const later = () => { frame ||= requestAnimationFrame(measure) }
    const size = new ResizeObserver(later)
    size.observe(el)
    measure()
    if (on) { document.addEventListener('scroll', later, { capture: true, passive: true }); window.addEventListener('resize', later) }
    return () => { cancelAnimationFrame(frame); size.disconnect(); document.removeEventListener('scroll', later, true); window.removeEventListener('resize', later) }
  }, [ref, on])
  return at
}
/** From this many on. Shorter lists are simply all there. */
export const MANY = 60

/** Rows of the same height: which ones to draw, and the room the others take. */
export function rowsNear(count: number, height: number, from: number, to: number): { first: number; last: number; above: number; below: number } {
  const first = Math.min(count, Math.max(0, Math.floor(from / height))), last = Math.min(count, Math.max(first, Math.ceil(to / height)))
  return { first, last, above: first * height, below: (count - last) * height }
}
