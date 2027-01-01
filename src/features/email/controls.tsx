import { ChevronDown, Link2, Tags, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react'
import { Button, IconButton, Menu, MenuDivider, MenuItem, NumberField, Popover, Segmented } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { FontPicker } from '@/editor/text/FontPicker'
import type { EmailLook } from '@/types'
import { cx } from '@/utils'
import { wrongLink } from './checks'
import { SAFE, stack } from './html'
import { SYSTEM, cleanHref } from './merge'
import { useMail } from './store'

/* Small controls the panels of the email editor share. */

export const ALIGNS = [{ value: 'left' as const, label: 'Left', icon: AlignLeft }, { value: 'center' as const, label: 'Centre', icon: AlignCenter }, { value: 'right' as const, label: 'Right', icon: AlignRight }]
export const LINES = [{ value: 'solid' as const, label: 'Solid' }, { value: 'dashed' as const, label: 'Dashed' }, { value: 'dotted' as const, label: 'Dotted' }]

/** Colours that are already in this email, offered first. */
export function useMailColors(): string[] {
  const s = useMail((x) => x.doc.style)
  return [...new Set([s.button, s.link, s.heading, s.text, s.body, s.page])]
}
/** With `or`, leaving it empty follows the look of the email. */
export function Swatch({ label, value, onChange, or, none }: { label: string; value?: string; onChange: (c: string | undefined) => void; or?: string; none?: string }) {
  const colors = useMailColors(), empty = or !== undefined || none !== undefined
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 text-[13px]">
      <span>{label}{!value && empty && <span className="block text-xs text-soft">{none ?? 'Same as the email'}</span>}</span>
      <span className="flex items-center">
        {value && empty && <IconButton icon={X} label={`Reset ${label.toLowerCase()}`} tip="none" size={14} className="size-7" onClick={() => onChange(undefined)} />}
        <PaintButton solidOnly label={label} designColors={colors} value={value ?? or ? { type: 'color', color: (value ?? or)! } : null} onChange={(p) => onChange(p?.type === 'color' ? p.color : undefined)} />
      </span>
    </div>
  )
}

export function Words({ label, value, onChange, lines, placeholder, max = 300, hint }: { label: string; value: string; onChange: (v: string) => void; lines?: number; placeholder?: string; max?: number; hint?: string }) {
  const id = useId(), common = { id, value, placeholder, maxLength: max, 'aria-describedby': hint ? `${id}h` : undefined }
  return (
    <div className="text-[13px]">
      <label htmlFor={id} className="mb-1 block text-soft">{label}</label>
      {lines ? <textarea {...common} rows={lines} className="field h-auto resize-y py-2" onChange={(e) => onChange(e.target.value)} /> : <input {...common} className="field" onChange={(e) => onChange(e.target.value)} />}
      {hint && <p id={`${id}h`} className="mt-1 text-xs text-soft">{hint}</p>}
    </div>
  )
}

/** An address. It is only kept once it can be one, and says what is wrong until then. */
export function Address({ label = 'Link', value, onChange, placeholder = 'example.com' }: { label?: string; value: string; onChange: (href: string) => void; placeholder?: string }) {
  const [draft, setDraft] = useState(value), [bad, setBad] = useState(false), id = useId()
  useEffect(() => { setDraft(value); setBad(false) }, [value])
  const commit = () => {
    const t = draft.trim(), href = t && !/^[a-z]+:/i.test(t) && /^[^\s@/]+@[^\s@]+\.[a-z]{2,}$/i.test(t) ? `mailto:${t}` : cleanHref(t)
    if (t && !href) return setBad(true)
    setBad(false)
    setDraft(href)
    if (href !== value) onChange(href)
  }
  const wrong = bad ? 'This cannot be used as a link' : value && wrongLink(value) ? `This link ${wrongLink(value)}` : ''
  return (
    <div className="text-[13px]">
      <label htmlFor={id} className="mb-1 block text-soft">{label}</label>
      <span className="flex gap-1.5">
        <input id={id} className={cx('field min-w-0 flex-1', wrong && 'border-danger')} aria-invalid={!!wrong} aria-describedby={wrong ? `${id}e` : undefined} placeholder={placeholder} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
        <Menu width={248} align="end" trigger={({ open, toggle }) => <button type="button" aria-label="Special links" title="Special links" aria-expanded={open} onClick={toggle} className="grid size-9 shrink-0 place-items-center rounded-lg border border-field hover:bg-ground"><Link2 size={15} /></button>}>
          {SYSTEM.map((s) => <MenuItem key={s.key} onSelect={() => onChange(`{{${s.key}}}`)}>{s.label}</MenuItem>)}
          {value && <><MenuDivider /><MenuItem onSelect={() => onChange('')}>Remove the link</MenuItem></>}
        </Menu>
      </span>
      {wrong && <p id={`${id}e`} className="mt-1 text-xs text-danger">{wrong}</p>}
    </div>
  )
}

const plainFonts = Object.keys(SAFE)
/** Fonts every computer has come first. The others only show where the mailbox can fetch them. */
export function MailFont({ value, onChange, wide }: { value: string; onChange: (f: string) => void; wide?: boolean }) {
  return (
    <div className={cx('flex items-center gap-1.5', wide ? 'min-w-0 [&>*]:min-w-0 [&>*]:flex-1' : 'shrink-0')}>
      <Popover width={248} trigger={({ open, toggle }) => <button type="button" aria-label={`Font: ${value}`} aria-expanded={open} onClick={toggle} className="flex h-9 w-36 items-center justify-between gap-2 rounded-lg border border-field px-3 text-[13px] hover:bg-ground"><span className="truncate" style={{ fontFamily: stack(value) }}>{value}</span><ChevronDown size={14} className="shrink-0" /></button>}>
        {(close) => <div className="p-1.5">
          <p className="px-3 pb-1 pt-2 text-xs text-soft">Looks the same in every mailbox</p>
          {plainFonts.map((f) => <button key={f} type="button" aria-pressed={f === value} onClick={() => { onChange(f); close() }} className={cx('block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-ground', f === value && 'bg-brand-tint text-brand-deep')} style={{ fontFamily: stack(f) }}>{f}</button>)}
          <div className="mt-1.5 border-t border-line px-3 py-2.5"><p className="mb-2 text-xs text-soft">Other fonts show in Apple Mail and some others. Gmail and Outlook use Arial or Georgia instead.</p><FontPicker value={plainFonts.includes(value) ? 'More fonts' : value} onChange={onChange} /></div>
        </div>}
      </Popover>
    </div>
  )
}

export const WEIGHTS = [400, 500, 600, 700, 800]
/** Type of a whole block. */
export function LookFields({ look, base, onChange, align = true }: { look: EmailLook; base: { font: string; size: number; weight: number; line: number }; onChange: (l: EmailLook) => void; align?: boolean }) {
  const put = (p: Partial<EmailLook>) => onChange(Object.fromEntries(Object.entries({ ...look, ...p }).filter(([, v]) => v !== undefined)) as EmailLook)
  const own = look.fontFamily !== undefined || look.size !== undefined || look.weight !== undefined || look.line !== undefined || look.spacing !== undefined || look.color !== undefined
  return (
    <div className="space-y-3">
      {align && <Segmented label="Alignment" value={look.align ?? 'left'} options={ALIGNS} onChange={(a) => put({ align: a })} />}
      <MailFont wide value={look.fontFamily ?? base.font} onChange={(fontFamily) => put({ fontFamily })} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Size" suffix="px" min={8} max={96} value={look.size ?? base.size} onCommit={(size) => put({ size: Math.round(size) })} />
        <label className="block text-[13px]"><span className="mb-1 block text-soft">Weight</span><select className="field" value={look.weight ?? base.weight} onChange={(e) => put({ weight: Number(e.target.value) })}>{[...new Set([...WEIGHTS, look.weight ?? base.weight])].sort((a, b) => a - b).map((w) => <option key={w} value={w}>{{ 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[w] ?? w}</option>)}</select></label>
        <NumberField label="Line height" min={0.8} max={3} value={look.line ?? base.line} onCommit={(line) => put({ line })} />
        <NumberField label="Letter spacing" suffix="px" min={-3} max={20} value={look.spacing ?? 0} onCommit={(spacing) => put({ spacing })} />
      </div>
      <Swatch label="Text colour" value={look.color} or="" onChange={(color) => put({ color })} />
      {own && <Button size="sm" onClick={() => onChange(look.align ? { align: look.align } : {})}>Use the email's text style</Button>}
    </div>
  )
}

/** Puts a field such as {{first_name}} somewhere. */
export function FieldMenu({ onPick, label = 'Insert a field', compact }: { onPick: (tag: string) => void; label?: string; compact?: boolean }) {
  const fields = useMail((s) => s.doc.fields)
  return (
    <Menu width={240} align="end" trigger={({ open, toggle }) => <button type="button" aria-label={label} title={label} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={toggle} className={cx('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] hover:bg-ground', !compact && 'border border-field')}><Tags size={15} /><span className={cx(compact && 'max-lg:hidden')}>Field</span></button>}>
      {fields.map((f) => <MenuItem key={f.key} onSelect={() => onPick(`{{${f.key}}}`)}>{f.label}</MenuItem>)}
      <MenuDivider />
      <MenuItem onSelect={() => useMail.setState({ panel: 'fields' })}>Edit fields</MenuItem>
    </Menu>
  )
}
