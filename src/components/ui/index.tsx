import { X } from 'lucide-react'
import {
  createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type ComponentType, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { clamp, cx } from '@/utils'

export type IconType = ComponentType<{ size?: number | string; className?: string; strokeWidth?: number | string }>

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="logo inline-flex items-center gap-2">
      <img src="/brand/mark.webp" alt="CANVIO" width={26} height={28} className="h-7 w-auto shrink-0" draggable={false} />
      {!compact && <img src="/brand/word.webp" alt="" width={85} height={20} className="h-5 w-auto" draggable={false} />}
    </span>
  )
}

const VARIANTS = {
  primary: 'brand-action text-white',
  outline: 'border border-field bg-card hover:bg-ground',
  ghost: 'hover:bg-ground',
  soft: 'bg-brand-tint text-brand-deep hover:bg-brand-soft',
  danger: 'bg-danger text-white hover:bg-[#a42620]',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS
  icon?: IconType
  size?: 'sm' | 'md'
}

export function Button({ variant = 'outline', icon: Icon, size = 'md', className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        fallback(className, 'hidden', 'inline-flex'), 'shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'h-[30px] px-2.5 text-xs' : 'h-9 px-3.5 text-[13px]',
        VARIANTS[variant], className,
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 14 : 15} />}
      {children}
    </button>
  )
}

/** Tailwind orders utilities itself, so a default is only added when the caller did not choose one. */
const fallback = (className: string | undefined, prefix: string, value: string) => ((className ?? '').split(' ').some((c) => c.startsWith(prefix)) ? '' : value)

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconType
  label: string
  active?: boolean
  size?: number
  tip?: 'top' | 'bottom' | 'none'
}

export function IconButton({ icon: Icon, label, active, size = 16, tip = 'bottom', className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={tip === 'none' ? label : undefined}
      aria-pressed={active}
      className={cx(
        'group/tip relative shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-35',
        fallback(className, 'size-', 'size-8'), fallback(className, 'hidden', 'inline-flex'), active ? 'bg-brand-tint text-brand-deep' : 'hover:bg-ground', className,
      )}
      {...rest}
    >
      <Icon size={size} />
      {tip !== 'none' && (
        <span
          aria-hidden
          className={cx(
            'pointer-events-none absolute left-1/2 z-50 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-shade px-2 py-1 text-xs text-white group-hover/tip:block group-focus-visible/tip:block',
            tip === 'bottom' ? 'top-full mt-1' : 'bottom-full mb-1',
          )}
        >
          {label}
        </span>
      )}
    </button>
  )
}

/* Dialogs use the native element, which traps focus and closes on Escape. */
export function Modal({ title, onClose, children, footer, width = 480, bare }: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
  bare?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ width }}
      className="m-auto max-h-[92dvh] max-w-[calc(100vw-24px)] overflow-visible rounded-2xl bg-card p-0 text-ink shadow-pop backdrop:bg-scrim/45 open:flex"
    >
      <div className="flex max-h-[92dvh] min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 px-5 pb-2 pt-4">
          <h2 id={id} className="text-lg font-semibold">{title}</h2>
          <IconButton icon={X} label="Close" tip="none" onClick={onClose} />
        </header>
        <div data-scroll className={cx('thin-scroll min-h-0 flex-1 overflow-y-auto', !bare && 'px-5 pb-5')}>{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </dialog>,
    document.body,
  )
}

const CloseContext = createContext<() => void>(() => undefined)

/** A button with a floating panel, kept inside the viewport and closed by Escape or an outside press. */
export function Popover({ trigger, children, align = 'start', width, panelClass }: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  align?: 'start' | 'end'
  width?: number
  panelClass?: string
}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      const p = panel.current
      if (!a || !p) return
      const w = p.offsetWidth, h = p.offsetHeight
      const below = a.bottom + 6
      p.style.left = `${clamp(align === 'end' ? a.right - w : a.left, 8, Math.max(8, innerWidth - w - 8))}px`
      p.style.top = `${below + h > innerHeight - 8 ? Math.max(8, a.top - h - 6) : below}px`
      p.style.visibility = 'visible'
    }
    place()
    const ro = new ResizeObserver(place)
    if (panel.current) ro.observe(panel.current)
    const down = (e: PointerEvent) => {
      const t = e.target as Element
      if (panel.current?.contains(t) || anchor.current?.contains(t) || t.closest?.('[data-popover]')) return
      close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        close()
        anchor.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    addEventListener('resize', place)
    return () => {
      ro.disconnect()
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', key, true)
      removeEventListener('resize', place)
    }
  }, [open, align])

  // Inside a modal the panel has to join its top layer, or the dialog would cover it.
  const host = anchor.current?.closest('dialog') ?? document.body
  return (
    <span ref={anchor} className="inline-flex shrink-0">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && createPortal(
        <CloseContext.Provider value={close}>
          <div
            ref={panel}
            data-popover
            style={{ width, visibility: 'hidden' }}
            className={cx('thin-scroll fixed z-[60] max-h-[80dvh] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-line bg-card shadow-pop', panelClass)}
          >
            {typeof children === 'function' ? children(close) : children}
          </div>
        </CloseContext.Provider>,
        host,
      )}
    </span>
  )
}

export function MenuItem({ icon: Icon, children, onSelect, danger, disabled, hint }: {
  icon?: IconType
  children: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  hint?: string
}) {
  const close = useContext(CloseContext)
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); close(); onSelect() }}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-ground disabled:cursor-not-allowed disabled:opacity-40',
        danger && 'text-danger',
      )}
    >
      {Icon && <Icon size={16} className="shrink-0" />}
      <span className="flex-1">{children}</span>
      {hint && <span className="text-xs text-soft">{hint}</span>}
    </button>
  )
}

export function Menu({ trigger, children, align, width = 216 }: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode
  children: ReactNode
  align?: 'start' | 'end'
  width?: number
}) {
  return (
    <Popover trigger={trigger} align={align} width={width} panelClass="p-1.5">
      <div role="menu">{children}</div>
    </Popover>
  )
}

export const MenuDivider = () => <div className="my-1.5 h-px bg-line" />

export function Slider({ label, value, min, max, step = 1, onChange, format, resetTo, typed }: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format?: (v: number) => string
  resetTo?: number
  /** The number can be typed too. */
  typed?: boolean
}) {
  const id = useId()
  return (
    <div>
      <div className="flex items-center justify-between text-[13px]">
        <label htmlFor={id}>{label}</label>
        <span className="flex items-center gap-2 tabular-nums text-soft">
          {resetTo !== undefined && value !== resetTo && (
            <button type="button" className="text-xs text-brand-deep underline-offset-2 hover:underline" onClick={() => onChange(resetTo)}>Reset</button>
          )}
          {typed ? <Typed label={label} value={value} min={min} max={max} onChange={onChange} /> : format ? format(value) : Math.round(value * 100) / 100}
        </span>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

function Typed({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = () => { const n = parseFloat(draft ?? ''); if (!Number.isNaN(n)) onChange(clamp(Math.round(n), min, max)); setDraft(null) }
  return <input inputMode="decimal" aria-label={`Type a number for ${label.toLowerCase()}`} className="h-6 w-11 rounded-md bg-ground px-1.5 text-right text-xs text-ink hover:bg-brand-soft" value={draft ?? String(Math.round(value))} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.stopPropagation() } }} />
}

/** Free typing, committed on Enter or blur, so half-typed values never reach the canvas. */
export function NumberField({ label, value, onCommit, min = -Infinity, max = Infinity, suffix, hideLabel, className, digits = 2, step = 1, disabled }: {
  label: string
  value: number
  onCommit: (v: number) => void
  /** Decimals that are shown, and what one press of an arrow key adds. */
  digits?: number
  step?: number
  disabled?: boolean
  min?: number
  max?: number
  suffix?: string
  hideLabel?: boolean
  className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = String(Math.round(value * 10 ** digits) / 10 ** digits)
  // `value` follows a commit a moment later. Until then, going straight back to the old number is still a change.
  const sent = useRef(value)
  useEffect(() => { sent.current = value }, [value])
  // Escape leaves the field too, and leaving must not send what was just taken back.
  const dropped = useRef(false)
  const commit = () => {
    if (dropped.current) { dropped.current = false; return }
    if (draft !== null) {
      const n = parseFloat(draft)
      if (!Number.isNaN(n) && (n !== value || n !== sent.current)) onCommit((sent.current = clamp(n, min, max)))
      setDraft(null)
    }
  }
  return (
    <label className={cx('block text-[13px]', className)}>
      <span className={hideLabel ? 'sr-only' : 'mb-1 block text-soft'}>{label}</span>
      <span className="relative block">
        <input
          inputMode="decimal" disabled={disabled}
          className={cx('field tabular-nums', suffix && 'pr-9')}
          value={draft ?? shown}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { commit(); e.currentTarget.blur() }
            if (e.key === 'Escape') { dropped.current = true; setDraft(null); e.currentTarget.blur() }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              setDraft(null)
              onCommit(clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1) * step, min, max))
            }
          }}
        />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-soft">{suffix}</span>}
      </span>
    </label>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange, tight }: {
  /** Smaller words, for many choices in a narrow place. */
  tight?: boolean
  label: string
  value: T
  options: { value: T; label: string; icon?: IconType }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-ground p-1">
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={value === o.value} aria-label={o.label} title={o.icon ? o.label : undefined}
          onClick={() => onChange(o.value)}
          className={cx('flex h-8 flex-1 items-center justify-center whitespace-nowrap rounded-md', tight ? 'px-1 text-xs' : 'px-2.5 text-[13px]', value === o.value ? 'bg-raise font-medium shadow-sm' : 'text-soft hover:text-ink')}
        >
          {o.icon ? <o.icon size={16} /> : o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="relative flex cursor-pointer items-center justify-between gap-4 text-sm">
      <span>{label}{hint && <span className="block text-xs text-soft">{hint}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-6 w-10 shrink-0 rounded-full bg-field transition-colors after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" />
    </label>
  )
}

export function EmptyState({ title, body, action, icon: Icon }: { title: string; body: string; action?: ReactNode; icon?: IconType }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-field px-6 py-12 text-center">
      {Icon && <span className="mb-3 grid size-11 place-items-center rounded-xl bg-brand-tint text-brand-deep"><Icon size={20} /></span>}
      <p className="font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-soft">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export const Spinner = ({ label = 'Loading' }: { label?: string }) => (
  <span role="status" className="inline-flex items-center gap-2 text-sm text-soft">
    <span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />
    {label}
  </span>
)

/** The logo, moving, for waits that fill the page. Its styles are in index.html. */
export const PageLoader = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" aria-label={label} className="grid h-dvh place-items-center">
    <div className="logo-loader"><div className="mark"><i /><i /><i /><i /><i /></div><div className="word" /></div>
  </div>
)

/** Takes away the opening screen in index.html once its logo has drawn itself in. The app is already running underneath. */
export function hideSplash(): void {
  const el = document.getElementById('splash')
  if (!el || el.dataset.leaving) return
  el.dataset.leaving = '1'
  setTimeout(() => {
    el.classList.add('done')
    setTimeout(() => el.remove(), 300)
  }, Math.max(0, Number(el.dataset.at ?? performance.now()) + 1100 - performance.now()))
}
