import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type HTMLAttributes, type Ref } from 'react'
import { cx } from '@/utils'

interface Props extends HTMLAttributes<HTMLElement> { as?: 'div' | 'nav' | 'ol' | 'ul'; ref?: Ref<HTMLElement | null>; [data: `data-${string}`]: unknown }
/** The colour a row lies on, so that it can fade out under its arrows. None on a picture or a gradient. */
const ground = (from: HTMLElement) => {
  for (let el: HTMLElement | null = from; el; el = el.parentElement) {
    const { backgroundColor: c, backgroundImage } = getComputedStyle(el)
    if (backgroundImage !== 'none') return ''
    if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return /rgba|\//.test(c) ? '' : c
  }
  return ''
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** A row that can run off the side. Instead of a scrollbar it has an arrow at each end that has more; swiping and the keyboard work as well. */
export function Strip({ as: Tag = 'div', ref, className, children, onScroll, ...rest }: Props) {
  const own = useRef<HTMLElement | null>(null), [more, setMore] = useState({ left: false, right: false, gap: 0, pad: 0, paint: '' })
  const look = () => {
    const el = own.current
    if (!el) return
    const over = el.scrollWidth - el.clientWidth > 4, left = over && el.scrollLeft > 4, right = over && el.scrollLeft + el.clientWidth < el.scrollWidth - 4, css = getComputedStyle(el), gap = parseFloat(css.columnGap) || 0, pad = parseFloat(css.paddingRight) || 0, paint = left || right ? ground(el) : ''
    setMore((m) => (m.left === left && m.right === right && m.gap === gap && m.pad === pad && m.paint === paint ? m : { left, right, gap, pad, paint }))
  }
  useEffect(() => { look() })
  useEffect(() => { const o = new ResizeObserver(look); if (own.current) o.observe(own.current); const t = new MutationObserver(look); t.observe(document.documentElement, { attributeFilter: ['data-theme'] }); return () => { o.disconnect(); t.disconnect() } }, [])
  const set = (el: HTMLElement | null) => { own.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el }
  const Cell = Tag === 'ol' || Tag === 'ul' ? 'li' : 'span'
  // They take no room in the row, so nothing moves when one appears. Without a mouse they are not needed: what gets the focus scrolls into view.
  const arrow = (way: -1 | 1) => (
    <Cell aria-hidden className={cx('pointer-events-none sticky z-20 flex w-0 shrink-0 items-center self-stretch', way < 0 ? 'left-0' : 'right-0 justify-end')} style={way < 0 ? { marginRight: -more.gap } : { marginLeft: -more.gap }}>
      {more.paint && <span className="absolute inset-y-0" style={{ width: more.pad + 56, [way < 0 ? 'left' : 'right']: -more.pad, background: `linear-gradient(to ${way < 0 ? 'left' : 'right'}, transparent, ${more.paint} 24px)` }} />}
      <button type="button" tabIndex={-1} data-strip={way < 0 ? 'back' : 'on'} className="pointer-events-auto relative mx-1 grid size-6 shrink-0 place-items-center rounded-full border border-line bg-raise text-ink shadow-pop hover:bg-brand-soft" onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); own.current?.scrollBy({ left: way * own.current.clientWidth * 0.7, behavior: calm() ? 'auto' : 'smooth' }) }}>{way < 0 ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}</button>
    </Cell>
  )
  // Some rows stand upright on a wide screen, and keep their bar there.
  return (
    <Tag {...rest} ref={set as never} onScroll={(e) => { look(); onScroll?.(e as never) }} className={cx('overflow-x-auto', className?.includes('md:flex-col') ? 'thin-scroll max-md:no-bar' : 'no-bar', className)}>
      {more.left && arrow(-1)}{children}{more.right && arrow(1)}
    </Tag>
  )
}
