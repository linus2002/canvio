import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Image, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Minus, Plus, RemoveFormatting, SeparatorHorizontal, Strikethrough, Table2,
  Trash2, Underline, UnfoldVertical, X,
} from 'lucide-react'
import { RefreshCw, Unlink } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Button, IconButton, Menu, MenuDivider, MenuItem, NumberField, Popover, Toggle } from '@/components/ui'
import { PaintButton } from '@/components/ui/ColorPicker'
import { FontPicker } from '@/editor/text/FontPicker'
import { toast } from '@/stores/ui'
import { cx } from '@/utils'
import { STYLE_SIZES } from './sizes'
import { safeLink, type TableLook, type Variant } from './schema'
import { getEditor, refreshCharts, useDoc } from './store'

/** Draws again after every change to the text or the selection. */
export function useEditorTick(editor: Editor): void {
  useSyncExternalStore((cb) => { editor.on('transaction', cb); return () => { editor.off('transaction', cb) } }, () => editor.state)
}

const STYLES: { id: string; name: string; size: number; weight?: number }[] = [
  { id: 'body', name: 'Body text', size: 14 }, { id: 'title', name: 'Title', size: 22, weight: 700 }, { id: 'subtitle', name: 'Subtitle', size: 16 },
  { id: 'h1', name: 'Heading 1', size: 19, weight: 600 }, { id: 'h2', name: 'Heading 2', size: 17, weight: 600 }, { id: 'h3', name: 'Heading 3', size: 15, weight: 600 }, { id: 'h4', name: 'Heading 4', size: 14, weight: 600 },
  { id: 'lead', name: 'Introduction', size: 16 }, { id: 'caption', name: 'Caption', size: 12 }, { id: 'quote', name: 'Quote', size: 14 },
]
function styleOf(e: Editor): string {
  if (e.isActive('blockquote')) return 'quote'
  const level = e.getAttributes('heading').level as number | undefined
  if (e.isActive('heading') && level) return `h${level}`
  return (e.getAttributes('paragraph').variant as string | null) ?? 'body'
}
function applyStyle(e: Editor, id: string): void {
  const chain = e.chain().focus()
  if (id === 'quote') { chain.toggleBlockquote().run(); return }
  if (e.isActive('blockquote')) chain.lift('blockquote')
  if (id[0] === 'h' && id.length === 2) chain.setHeading({ level: Number(id[1]) as 1 }).run()
  else chain.setVariant(id === 'body' ? null : (id as Variant)).run()
}

const quoted = (family: string) => (/^[A-Za-z][\w-]*( [A-Za-z][\w-]*)*$/.test(family) ? family : `"${family.replace(/["\\]/g, '')}"`)
const Bar = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />
const Tool = (p: Parameters<typeof IconButton>[0]) => <IconButton tip="none" {...p} />

function LinkTool({ e }: { e: Editor }) {
  const [draft, setDraft] = useState<string | null>(null)
  const current = (e.getAttributes('link').href as string | undefined) ?? ''
  const apply = (close: () => void) => {
    const text = (draft ?? current).trim()
    if (!text) { e.chain().focus().extendMarkRange('link').unsetLink().run(); close(); return }
    const href = safeLink(text)
    if (!href) { toast('Type a web address such as example.com, or an email address', 'error'); return }
    const c = e.chain().focus()
    if (e.state.selection.empty && !e.isActive('link')) c.insertContent([{ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run()
    else c.extendMarkRange('link').setLink({ href }).run()
    setDraft(null)
    close()
  }
  return (
    <Popover width={320} panelClass="p-3.5" trigger={({ open, toggle }) => <Tool icon={Link2} label="Link" id="doc-link" active={e.isActive('link')} aria-expanded={open} onClick={() => { setDraft(null); toggle() }} />}>
      {(close) => (
        <form onSubmit={(ev) => { ev.preventDefault(); apply(close) }}>
          <label className="block text-[13px]"><span className="mb-1 block text-soft">Web or email address</span><input autoFocus className="field" placeholder="example.com" value={draft ?? current} onChange={(ev) => setDraft(ev.target.value)} /></label>
          <div className="mt-3 flex gap-2"><Button type="submit" size="sm" variant="primary">{current ? 'Update' : 'Add link'}</Button>{current && <Button size="sm" onClick={() => { e.chain().focus().extendMarkRange('link').unsetLink().run(); close() }}>Remove link</Button>}</div>
          <p className="mt-2.5 text-xs text-soft">Hold Ctrl and click a link in the text to open it.</p>
        </form>
      )}
    </Popover>
  )
}

function TableTool({ e }: { e: Editor }) {
  const [at, setAt] = useState<[number, number]>([3, 3])
  const [head, setHead] = useState(true)
  return (
    <Popover width={236} panelClass="p-3.5" trigger={({ open, toggle }) => <Tool icon={Table2} label="Insert table" aria-expanded={open} onClick={toggle} />}>
      {(close) => (
        <>
          <div role="group" aria-label="Table size" className="grid grid-cols-8 gap-1">
            {Array.from({ length: 48 }, (_, i) => { const r = Math.floor(i / 8) + 1, c = (i % 8) + 1; return (
              <button key={i} type="button" aria-label={`${c} by ${r}`} onPointerEnter={() => setAt([c, r])} onFocus={() => setAt([c, r])} onClick={() => { e.chain().focus().insertTable({ rows: r, cols: c, withHeaderRow: head }).run(); close() }}
                className={cx('aspect-square rounded border', c <= at[0] && r <= at[1] ? 'border-brand bg-brand-tint' : 'border-field bg-white')} />
            ) })}
          </div>
          <p className="my-2.5 text-center text-[13px]">{at[0]} columns, {at[1]} rows</p>
          <Toggle label="Heading row" checked={head} onChange={setHead} />
        </>
      )}
    </Popover>
  )
}

const LINES: [string, number | null][] = [['Tight', 1.15], ['Compact', 1.35], ['Standard', null], ['Relaxed', 1.8], ['Double', 2.2]]
const AFTER: [string, number | null][] = [['None', 0], ['Small', 4], ['Standard', null], ['Large', 14], ['Extra large', 24]]

function TableTools({ e }: { e: Editor }) {
  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => () => { fn(e.chain().focus()).run() }
  const text = 'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] hover:bg-ground disabled:opacity-40'
  const look = (e.getAttributes('table').look as TableLook | undefined) ?? 'grid'
  const fill = (e.getAttributes('tableCell').fill ?? e.getAttributes('tableHeader').fill ?? null) as string | null
  const even = () => {
    const { state, view } = e
    const { $from } = state.selection
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') {
      const tr = state.tr, start = $from.start(d)
      $from.node(d).descendants((n, pos) => { if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') { tr.setNodeMarkup(start + pos, undefined, { ...n.attrs, colwidth: null }); return false } return true })
      view.dispatch(tr)
      return
    }
  }
  return (
    <div role="toolbar" aria-label="Table" className="contents">
      <Menu width={210} trigger={({ open, toggle }) => <button type="button" className={text} aria-expanded={open} onClick={toggle}>Rows<ChevronDown size={14} /></button>}>
        <MenuItem icon={Plus} onSelect={run((c) => c.addRowBefore())}>Add row above</MenuItem>
        <MenuItem icon={Plus} onSelect={run((c) => c.addRowAfter())}>Add row below</MenuItem>
        <MenuItem icon={Trash2} onSelect={run((c) => c.deleteRow())}>Delete row</MenuItem>
        <MenuDivider />
        <MenuItem icon={Bold} onSelect={run((c) => c.toggleHeaderRow())}>Heading row</MenuItem>
      </Menu>
      <Menu width={210} trigger={({ open, toggle }) => <button type="button" className={text} aria-expanded={open} onClick={toggle}>Columns<ChevronDown size={14} /></button>}>
        <MenuItem icon={Plus} onSelect={run((c) => c.addColumnBefore())}>Add column left</MenuItem>
        <MenuItem icon={Plus} onSelect={run((c) => c.addColumnAfter())}>Add column right</MenuItem>
        <MenuItem icon={Trash2} onSelect={run((c) => c.deleteColumn())}>Delete column</MenuItem>
        <MenuDivider />
        <MenuItem icon={UnfoldVertical} onSelect={even}>Make columns even</MenuItem>
        <MenuItem icon={Bold} onSelect={run((c) => c.toggleHeaderColumn())}>Heading column</MenuItem>
      </Menu>
      <button type="button" className={text} disabled={!e.can().mergeCells()} onClick={run((c) => c.mergeCells())}>Merge cells</button>
      <button type="button" className={text} disabled={!e.can().splitCell()} onClick={run((c) => c.splitCell())}>Split cell</button>
      <PaintButton label="Cell colour" solidOnly allowNone value={fill ? { type: 'color', color: fill } : null} onChange={(p) => e.chain().setCellAttribute('fill', p?.type === 'color' ? p.color : null).run()} />
      <select aria-label="Table style" className="h-9 shrink-0 rounded-lg border border-field bg-white px-2 text-[13px]" value={look} onChange={(ev) => e.chain().updateAttributes('table', { look: ev.target.value }).run()}><option value="grid">Grid</option><option value="lines">Lines</option><option value="none">No lines</option></select>
      <Tool icon={Trash2} label="Delete table" onClick={run((c) => c.deleteTable())} />
    </div>
  )
}

function PictureTools({ e }: { e: Editor }) {
  const a = e.getAttributes('picture') as { width: number; align: string; alt: string; link?: { id: string } | null }, go = useNavigate()
  const set = (patch: object) => e.chain().updateAttributes('picture', patch).run()
  const [alt, setAlt] = useState<string | null>(null)
  return (
    <div role="toolbar" aria-label="Picture" className="contents">
      <NumberField label="Picture width" hideLabel suffix="%" className="w-20 shrink-0" value={a.width} min={5} max={100} onCommit={(width) => set({ width: Math.round(width) })} />
      {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([v, Icon]) => <Tool key={v} icon={Icon} label={`Picture ${v}`} active={a.align === v} onClick={() => set({ align: v })} />)}
      <Popover width={300} panelClass="p-3.5" trigger={({ open, toggle }) => <button type="button" aria-expanded={open} onClick={() => { setAlt(a.alt); toggle() }} className="h-9 shrink-0 rounded-lg px-2.5 text-[13px] hover:bg-ground">Description</button>}>
        {(close) => <form onSubmit={(ev) => { ev.preventDefault(); set({ alt: alt ?? '' }); close() }}><label className="block text-[13px]"><span className="mb-1 block text-soft">Describe the picture for people who cannot see it</span><input autoFocus className="field" maxLength={300} value={alt ?? ''} onChange={(ev) => setAlt(ev.target.value)} /></label><Button type="submit" size="sm" variant="primary" className="mt-3">Save</Button></form>}
      </Popover>
      {a.link && <Menu width={230} trigger={({ open, toggle }) => <button type="button" aria-expanded={open} onClick={toggle} className="h-9 shrink-0 rounded-lg px-2.5 text-[13px] hover:bg-ground">From a spreadsheet</button>}>
        <MenuItem icon={RefreshCw} onSelect={() => void refreshCharts(true)}>Update now</MenuItem>
        <MenuItem icon={Table2} onSelect={() => void go(`/sheet/${a.link!.id}`)}>Open the spreadsheet</MenuItem>
        <MenuItem icon={Unlink} onSelect={() => set({ link: null })}>Stop following it</MenuItem>
      </Menu>}
      <Tool icon={Trash2} label="Delete picture" onClick={() => e.chain().focus().deleteSelection().run()} />
    </div>
  )
}

export function Toolbar() {
  const e = getEditor()
  return e && <Tools key={useDoc.getState().id} e={e} />
}

function Tools({ e }: { e: Editor }) {
  useEditorTick(e)
  const style = styleOf(e)
  const mark = e.getAttributes('textStyle') as { fontFamily?: string; fontSize?: number; color?: string; backgroundColor?: string }
  const family = (mark.fontFamily || 'Poppins').split(',')[0].replace(/["']/g, '')
  const size = Number(mark.fontSize) || STYLE_SIZES[style] || 11
  const block = e.getAttributes(e.isActive('heading') ? 'heading' : 'paragraph') as { textAlign?: string; lineHeight?: number | null; spaceAfter?: number | null }
  const align = block.textAlign ?? 'left'
  const AlignIcon = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[align] ?? AlignLeft
  const chain = () => e.chain().focus()
  const inList = e.isActive('listItem')
  // Pressing a button must not take the cursor out of the text.
  const hold = (ev: React.PointerEvent | React.MouseEvent) => { if (!(ev.target as HTMLElement).closest('input,select')) ev.preventDefault() }
  const row = (label: string, list: [string, number | null][], value: number | null | undefined, set: (v: number | null) => void): ReactNode => (
    <><p className="px-2.5 pb-1 pt-2 text-xs text-soft">{label}</p>{list.map(([name, v]) => <MenuItem key={name} hint={(value ?? null) === v ? 'Current' : undefined} onSelect={() => set(v)}>{name}</MenuItem>)}</>
  )
  const extra = e.isActive('picture') ? <PictureTools e={e} /> : e.isActive('table') ? <TableTools e={e} /> : null
  return (
    <div className="relative z-10 shrink-0 border-b border-line bg-white" onMouseDown={hold}>
      <div role="toolbar" aria-label="Formatting" className="thin-scroll flex h-13 items-center gap-0.5 overflow-x-auto px-3">
        <Popover width={236} panelClass="p-1.5" trigger={({ open, toggle }) => <button type="button" aria-label={`Text style: ${STYLES.find((s) => s.id === style)?.name}`} aria-expanded={open} onClick={toggle} className="flex h-9 w-32 shrink-0 items-center justify-between gap-2 rounded-lg border border-field px-3 text-[13px] hover:bg-ground"><span className="truncate">{STYLES.find((s) => s.id === style)?.name}</span><ChevronDown size={14} className="shrink-0" /></button>}>
          {(close) => STYLES.map((s) => <button key={s.id} type="button" aria-pressed={s.id === style} onMouseDown={(ev) => ev.preventDefault()} onClick={() => { applyStyle(e, s.id); close() }} className={cx('block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-ground', s.id === style && 'bg-brand-tint', s.id === 'quote' && 'border-l-2 border-brand')} style={{ fontSize: s.size, fontWeight: s.weight }}>{s.name}</button>)}
        </Popover>
        <span className="w-1.5 shrink-0" />
        <FontPicker value={family} onChange={(f) => { const c = chain(); if (f === 'Poppins') c.unsetFontFamily().run(); else c.setFontFamily(quoted(f)).run() }} />
        <span className="w-1.5 shrink-0" />
        <Tool icon={Minus} label="Smaller text" size={15} className="size-8" onClick={() => chain().setTextSize(Math.max(4, Math.ceil(size) - 1)).run()} />
        <NumberField label="Text size" hideLabel className="w-13 shrink-0 [&_input]:px-1 [&_input]:text-center [&_input]:text-[13px]" value={size} min={4} max={300} onCommit={(v) => chain().setTextSize(Math.round(v * 2) / 2).run()} />
        <Tool icon={Plus} label="Larger text" size={15} className="size-8" onClick={() => chain().setTextSize(Math.min(300, Math.floor(size) + 1)).run()} />
        <Bar />
        <Tool icon={Bold} label="Bold (Ctrl B)" active={e.isActive('bold')} onClick={() => chain().toggleBold().run()} />
        <Tool icon={Italic} label="Italic (Ctrl I)" active={e.isActive('italic')} onClick={() => chain().toggleItalic().run()} />
        <Tool icon={Underline} label="Underline (Ctrl U)" active={e.isActive('underline')} onClick={() => chain().toggleUnderline().run()} />
        <Tool icon={Strikethrough} label="Strikethrough" active={e.isActive('strike')} onClick={() => chain().toggleStrike().run()} />
        <PaintButton label="Text colour" bar solidOnly allowNone value={{ type: 'color', color: mark.color || '#1b1226' }} onChange={(p) => { if (p?.type === 'color') e.chain().setColor(p.color).run(); else e.chain().unsetColor().run() }} />
        <PaintButton label="Highlight" solidOnly allowNone value={mark.backgroundColor ? { type: 'color', color: mark.backgroundColor } : null} onChange={(p) => { if (p?.type === 'color') e.chain().setBackgroundColor(p.color).run(); else e.chain().unsetBackgroundColor().run() }} />
        <LinkTool e={e} />
        <Bar />
        <Menu width={190} trigger={({ open, toggle }) => <Tool icon={AlignIcon} label={`Alignment: ${align}`} aria-expanded={open} onClick={toggle} />}>
          {([['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight], ['justify', 'Justify', AlignJustify]] as const).map(([v, name, Icon]) => <MenuItem key={v} icon={Icon} hint={align === v ? 'Current' : undefined} onSelect={() => chain().setTextAlign(v).run()}>{name}</MenuItem>)}
        </Menu>
        <Tool icon={List} label="Bullet list" active={e.isActive('bulletList')} onClick={() => chain().toggleBulletList().run()} />
        <Tool icon={ListOrdered} label="Numbered list" active={e.isActive('orderedList')} onClick={() => chain().toggleOrderedList().run()} />
        <Tool icon={IndentDecrease} label="Less indent" onClick={() => { if (inList) chain().liftListItem('listItem').run(); else chain().indentBy(-1).run() }} />
        <Tool icon={IndentIncrease} label="More indent" onClick={() => { if (inList) chain().sinkListItem('listItem').run(); else chain().indentBy(1).run() }} />
        <Menu width={190} trigger={({ open, toggle }) => <Tool icon={UnfoldVertical} label="Line and paragraph spacing" aria-expanded={open} onClick={toggle} />}>
          {row('Between lines', LINES, block.lineHeight, (lineHeight) => chain().setBlock({ lineHeight }).run())}
          <MenuDivider />
          {row('After the paragraph', AFTER, block.spaceAfter, (spaceAfter) => chain().setBlock({ spaceAfter }).run())}
        </Menu>
        <Bar />
        <TableTool e={e} />
        <Tool icon={Image} label="Insert picture" onClick={() => useDoc.setState({ panel: 'images' })} />
        <Tool icon={SeparatorHorizontal} label="Page break (Ctrl Enter)" onClick={() => chain().insertPageBreak().run()} />
        <Tool icon={Minus} label="Divider line" onClick={() => chain().setHorizontalRule().run()} />
        <Tool icon={RemoveFormatting} label="Clear formatting" onClick={() => chain().unsetAllMarks().setBlock({ lineHeight: null, spaceAfter: null }).unsetTextAlign().run()} />
      </div>
      {extra && <div className="thin-scroll flex h-12 items-center gap-1 overflow-x-auto border-t border-line px-3">{extra}<Tool icon={X} label="Done" className="ml-auto" onClick={() => { const at = e.state.selection.$to.after(1); e.chain().focus().setTextSelection(Math.min(at + 1, e.state.doc.content.size)).run() }} /></div>}
    </div>
  )
}
