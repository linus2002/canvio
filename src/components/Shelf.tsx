import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconButton } from '@/components/ui'

/** A row that runs off the screen. It has no scrollbar, so the arrows are the way along it for a plain mouse. */
export function Shelf({ title, what, className, more, children }: { title: string; what: string; className: string; more?: ReactNode; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null)
  const [ends, setEnds] = useState({ start: true, end: false })
  const look = () => {
    const el = row.current
    if (!el) return
    const start = el.scrollLeft < 2, end = el.scrollLeft + el.clientWidth > el.scrollWidth - 2
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }))
  }
  useEffect(() => { look() })
  useEffect(() => { window.addEventListener('resize', look); return () => window.removeEventListener('resize', look) }, [])
  const slide = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <>
      <div className="mb-3 flex items-center justify-between px-4 sm:px-8">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex items-center gap-1">{more}
          <IconButton icon={ChevronLeft} label={`Earlier ${what}`} disabled={ends.start} onClick={() => slide(-1)} />
          <IconButton icon={ChevronRight} label={`More ${what}`} disabled={ends.end} onClick={() => slide(1)} />
        </div>
      </div>
      <ul ref={row} onScroll={look} className={`gap-2.5 overflow-x-auto px-4 pb-5 [scrollbar-width:none] sm:gap-3 sm:px-8 [&::-webkit-scrollbar]:hidden ${className}`}>{children}</ul>
    </>
  )
}
