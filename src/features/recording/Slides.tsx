import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { IconButton } from '@/components/ui'
import { usePageThumb } from '@/hooks'
import type { PageDoc } from '@/types'
import { isTyping } from '@/utils'
import { goSlide, useSession } from './session'

const Small = ({ page, w, h }: { page: PageDoc; w: number; h: number }) => { const url = usePageThumb(page, w, h, 0); return <span className="block overflow-hidden rounded-lg bg-stage" style={{ aspectRatio: `${w}/${h}` }}>{url && <img src={url} alt="" className="size-full object-contain" />}</span> }

/** Back and forth between the slides, also with the keys of a presenter. */
export function Turn({ dark }: { dark?: boolean }) {
  const { deck, slide, into } = useSession(), look = dark ? 'text-white hover:bg-white/15 disabled:opacity-40' : ''
  if (!deck || into) return null
  return <span className="flex items-center"><IconButton icon={ChevronLeft} label="Previous slide" className={look} disabled={slide === 0} onClick={() => goSlide(slide - 1)} /><span data-testid="slide" className="min-w-14 text-center text-xs tabular-nums">{slide + 1} of {deck.pages.length}</span><IconButton icon={ChevronRight} label="Next slide" className={look} disabled={slide === deck.pages.length - 1} onClick={() => goSlide(slide + 1)} /></span>
}

export function useSlideKeys(on: boolean): void {
  useEffect(() => {
    if (!on) return
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, { slide, deck } = useSession.getState()
      // The camera is moved with the arrows too, and a button is pressed with the space bar.
      if (!deck || e.ctrlKey || e.metaKey || e.altKey || isTyping(el) || document.querySelector('dialog[open]') || el.closest('[data-testid=camera], [role=radio], [role=slider], [role=switch], select, input')) return
      const to = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey && !el.closest('button, a, summary')) ? slide + 1
        : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey && !el.closest('button, a, summary')) ? slide - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? deck.pages.length - 1 : null
      if (to === null) return
      e.preventDefault()
      goSlide(to)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [on])
}

/** What only you see while the slides are recorded. */
export function Notes() {
  const { deck, slide, into } = useSession()
  if (!deck) return null
  const page = deck.pages[slide], next = into ? undefined : deck.pages[slide + 1]
  return (
    <aside aria-label="Speaker notes" className="flex min-h-0 flex-col gap-4 bg-card p-4 max-md:flex-none md:w-[316px] md:overflow-y-auto md:border-l md:border-line">
      <div className="flex items-center justify-between"><h2 className="min-w-0 truncate text-[13px] font-semibold">{page.name}</h2><Turn /></div>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed" data-testid="notes">{page.notes || <span className="text-[13px] text-soft">No notes for this slide.</span>}</p>
      {next && <div className="mt-auto"><p className="mb-1.5 text-xs text-soft">Next: {next.name}</p><Small page={next} w={deck.width} h={deck.height} /></div>}
      <p className="text-xs text-soft">{into ? 'Only this slide is recorded again. Press Stop when you are done.' : 'Notes are not in the recording. Change slides with the arrow keys, the space bar or a presenter remote.'}</p>
    </aside>
  )
}
