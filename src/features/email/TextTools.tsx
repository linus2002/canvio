import { AlignCenter, AlignLeft, AlignRight, Bold, Check, ChevronDown, Highlighter, Italic, Link2, List, ListOrdered, Monitor, RemoveFormatting, Smartphone, Strikethrough, Underline } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import { useState, useSyncExternalStore } from 'react'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Menu, MenuItem, NumberField, Popover, Segmented } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { toast } from '@/stores/ui'
import type { EmailBlock } from '@/types'
import { cx } from '@/utils'
import { FieldMenu, MailFont, useMailColors } from './controls'
import { typeOf } from './html'
import { SYSTEM, cleanHref } from './merge'
import { patch, select, useMail, useSelected, useTyping } from './store'

/** The words keep the cursor while a button is pressed, so typing simply goes on. */
const Tool = (p: Parameters<typeof IconButton>[0]) => <IconButton tip="none" onMouseDown={(e) => e.preventDefault()} {...p} />
const Bar = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />

function LinkTool({ e }: { e: Editor }) {
  const [draft, setDraft] = useState<string | null>(null), current = (e.getAttributes('link').href as string | undefined) ?? ''
  const put = (href: string, close: () => void) => {
    const c = e.chain().focus()
    if (e.state.selection.empty && !e.isActive('link')) c.insertContent([{ type: 'text', text: SYSTEM.find((s) => `{{${s.key}}}` === href)?.label ?? draft ?? href, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run()
    else c.extendMarkRange('link').setLink({ href }).run()
    close()
  }
  const apply = (close: () => void) => {
    const text = (draft ?? current).trim()
    if (!text) { e.chain().focus().extendMarkRange('link').unsetLink().run(); close(); return }
    const href = cleanHref(/^[^\s@/:]+@[^\s@]+\.[a-z]{2,}$/i.test(text) ? `mailto:${text}` : text)
    if (!href) return toast('Type a web address such as example.com, or an email address', 'error')
    put(href, close)
  }
  return (
    <Popover width={320} panelClass="p-3.5" trigger={({ open, toggle }) => <Tool icon={Link2} label="Link" id="mail-link" active={e.isActive('link')} aria-expanded={open} onClick={() => { setDraft(null); toggle() }} />}>
      {(close) => (
        <form onSubmit={(ev) => { ev.preventDefault(); apply(close) }}>
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Web or email address</span><input autoFocus className="field" placeholder="example.com" value={draft ?? current} onChange={(ev) => setDraft(ev.target.value)} /></label>
          <div className="mt-3 flex gap-2"><Button type="submit" size="sm" variant="primary">{current ? 'Update' : 'Add link'}</Button>{current && <Button size="sm" onClick={() => { e.chain().focus().extendMarkRange('link').unsetLink().run(); close() }}>Remove link</Button>}</div>
          <div className="mt-3 border-t border-line pt-2">{SYSTEM.map((s) => <button key={s.key} type="button" className="block w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-ground" onClick={() => put(`{{${s.key}}}`, close)}>{s.label}</button>)}</div>
        </form>
      )}
    </Popover>
  )
}

/** Tools for the words being typed. With nothing selected they apply to what comes next. */
function Typing({ e, b }: { e: Editor; b: Extract<EmailBlock, { type: 'heading' | 'text' }> }) {
  useSyncExternalStore((cb) => { e.on('transaction', cb); return () => { e.off('transaction', cb) } }, () => e.state)
  const s = useMail((x) => x.doc.style), colors = useMailColors(), look = e.getAttributes('textStyle') as { fontFamily?: string; fontSize?: number; color?: string; backgroundColor?: string }
  const base = typeOf(s, b.look, b.type === 'heading' ? b.level : undefined), run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => () => { fn(e.chain().focus()).run() }
  const kind = e.isActive('blockquote') ? 'Quote' : e.isActive('heading', { level: 2 }) ? 'Heading' : e.isActive('heading', { level: 3 }) ? 'Small heading' : 'Paragraph'
  const plain = (c: ReturnType<Editor['chain']>) => (e.isActive('blockquote') ? c.toggleBlockquote() : c).setParagraph()
  const align = (v: 'left' | 'center' | 'right') => patch(b.id, { look: { ...b.look, align: v } }, `${b.id}:align`)
  return (
    <>
      {b.type === 'text' && <Menu width={200} trigger={({ open, toggle }) => <button type="button" aria-label={`Style: ${kind}`} aria-expanded={open} onClick={toggle} className="flex h-9 w-32 shrink-0 items-center justify-between gap-2 rounded-lg border border-field px-3 text-[13px] hover:bg-ground">{kind}<ChevronDown size={14} /></button>}>
        <MenuItem onSelect={run(plain)}>Paragraph</MenuItem><MenuItem onSelect={run((c) => plain(c).setHeading({ level: 2 }))}>Heading</MenuItem><MenuItem onSelect={run((c) => plain(c).setHeading({ level: 3 }))}>Small heading</MenuItem><MenuItem onSelect={run((c) => c.toggleBlockquote())}>Quote</MenuItem>
      </Menu>}
      <MailFont value={look.fontFamily?.replace(/["']/g, '') ?? base.font} onChange={(f) => e.chain().focus().setFontFamily(f).run()} />
      <NumberField label="Text size" hideLabel className="w-16 shrink-0" min={8} max={96} value={look.fontSize ?? base.size} onCommit={(v) => e.chain().focus().setPixels(Math.round(v)).run()} />
      <Bar />
      <Tool icon={Bold} label="Bold" active={e.isActive('bold')} onClick={run((c) => c.toggleBold())} /><Tool icon={Italic} label="Italic" active={e.isActive('italic')} onClick={run((c) => c.toggleItalic())} /><Tool icon={Underline} label="Underline" active={e.isActive('underline')} onClick={run((c) => c.toggleUnderline())} /><Tool icon={Strikethrough} label="Strikethrough" active={e.isActive('strike')} onClick={run((c) => c.toggleStrike())} />
      <PaintButton bar solidOnly label="Colour of the words" designColors={colors} value={{ type: 'color', color: look.color ?? base.color }} onChange={(p) => p?.type === 'color' && e.chain().setColor(p.color).run()} />
      <span className="relative"><PaintButton solidOnly allowNone label="Highlight" designColors={colors} value={look.backgroundColor ? { type: 'color', color: look.backgroundColor } : null} onChange={(p) => (p?.type === 'color' ? e.chain().setBackgroundColor(p.color) : e.chain().unsetBackgroundColor()).run()} />{!look.backgroundColor && <Highlighter aria-hidden size={13} className="pointer-events-none absolute inset-0 m-auto" />}</span>
      <Bar />
      <Tool icon={AlignLeft} label="Align left" active={base.align === 'left'} onClick={() => align('left')} /><Tool icon={AlignCenter} label="Align centre" active={base.align === 'center'} onClick={() => align('center')} /><Tool icon={AlignRight} label="Align right" active={base.align === 'right'} onClick={() => align('right')} />
      {b.type === 'text' && <><Tool icon={List} label="Bullet list" active={e.isActive('bulletList')} onClick={run((c) => c.toggleBulletList())} /><Tool icon={ListOrdered} label="Numbered list" active={e.isActive('orderedList')} onClick={run((c) => c.toggleOrderedList())} /></>}
      <Bar />
      <LinkTool e={e} />
      <Tool icon={RemoveFormatting} label="Clear formatting" onClick={run((c) => c.unsetAllMarks())} />
      <FieldMenu compact onPick={(t) => e.chain().focus().insertContent(t).run()} />
      <Button size="sm" className="ml-auto shrink-0" icon={Check} onClick={() => select(b.id)}>Done</Button>
    </>
  )
}

/** One bar that is always there, so the email does not jump when typing starts. */
export function MailBar({ errors, warnings }: { errors: number; warnings: number }) {
  const e = useTyping((s) => s.editor), typing = useMail((s) => s.typing), b = useSelected(), device = useMail((s) => s.device), total = errors + warnings
  return (
    <Strip role="toolbar" aria-label={e ? 'Text' : 'View'} className="flex h-12 shrink-0 items-center gap-0.5 border-b border-line bg-card px-3">
      {e && b && b.id === typing && (b.type === 'heading' || b.type === 'text') ? <Typing key={b.id} e={e} b={b} /> : <>
        <div className="w-44 shrink-0 [&_button]:h-7"><Segmented label="Screen" value={device} options={[{ value: 'computer', label: 'Computer', icon: Monitor }, { value: 'phone', label: 'Phone', icon: Smartphone }]} onChange={(d) => useMail.setState({ device: d })} /></div>
        <span className="ml-2 truncate text-xs text-soft max-sm:hidden">{b ? 'Settings of this block are on the right' : 'Click anything in the email to change it'}</span>
        <button type="button" onClick={() => useMail.setState({ panel: 'check' })} className={cx('ml-auto h-8 shrink-0 rounded-full px-3 text-[13px] font-medium', errors ? 'bg-danger/10 text-danger' : total ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800')}>{total ? `${total} ${total === 1 ? 'thing' : 'things'} to check` : 'Ready to go'}</button>
      </>}
    </Strip>
  )
}
