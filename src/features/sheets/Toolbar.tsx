import {
  ArrowDownAZ, ArrowUpAZ, Baseline, Bold, ChartColumn, ChevronDown, Columns3, Copy, DecimalsArrowLeft, DecimalsArrowRight, Eraser, Funnel, Grid2x2, Grid2x2X, Italic, ListChecks, Lock, MessageSquare, PaintBucket, Paintbrush, PanelTop,
  Percent, Rows3, Search, Sigma, Snowflake, SquareFunction, Strikethrough, TableCellsMerge, TextAlignCenter, TextAlignEnd, TextAlignStart, Underline, BrushCleaning, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, WrapText,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Strip } from '@/components/Strip'
import { Button, IconButton, Menu, MenuDivider, MenuItem, Popover, Slider } from '@/components/ui'
import { ColorBoard } from '@/components/ui/ColorPicker'
import { FontPicker } from '@/editor/text/FontPicker'
import { ensureFonts } from '@/services/fonts'
import { askConfirm } from '@/stores/ui'
import type { BorderKind, CellStyle } from '@/types'
import { cx } from '@/utils'
import { borders, clear, copy, freeze, hasHeader, lostByMerge, merge, paste, places, showGrid, sort, style, tableAround, unmerge, type Clip, type Edge } from './commands'
import { show } from './engine/format'
import { autoSum, toggleFilter, toggleStyle } from './keys'
import { SIZE } from './model'
import { addChart } from './addChart'
import { useSession, useSheet, type Panel, type Session } from './session'
import { commit } from './typing'

const Bar = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />
const Tool = ({ className, ...p }: Parameters<typeof IconButton>[0]) => <IconButton tip="none" size={16} {...p} className={cx('size-8', className)} />
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48]

export const FORMATS: { name: string; nf?: string; example: number }[] = [
  { name: 'Automatic', example: 1234.5 }, { name: 'Number', nf: '#,##0.00', example: 1234.5 }, { name: 'Whole number', nf: '#,##0', example: 1234.5 }, { name: 'Percent', nf: '0.00%', example: 0.125 }, { name: 'Accounting', nf: '#,##0.00;[Red](#,##0.00)', example: -1234.5 },
  { name: 'Scientific', nf: '0.00E+00', example: 1234.5 }, { name: 'Date', nf: 'yyyy-mm-dd', example: 46023 }, { name: 'Long date', nf: 'd mmmm yyyy', example: 46023 }, { name: 'Weekday', nf: 'dddd', example: 46023 }, { name: 'Time', nf: 'h:mm AM/PM', example: 46023.604 }, { name: 'Date and time', nf: 'yyyy-mm-dd h:mm', example: 46023.604 }, { name: 'Duration', nf: '[h]:mm:ss', example: 1.254 }, { name: 'Plain text', nf: '@', example: 1234.5 },
]
export const MONEY: [string, string][] = [['US dollar', '$'], ['Euro', '€'], ['British pound', '£'], ['Philippine peso', '₱'], ['Japanese yen', '¥'], ['Indian rupee', '₹'], ['Korean won', '₩'], ['Singapore dollar', 'S$'], ['Australian dollar', 'A$'], ['Canadian dollar', 'C$'], ['Swiss franc', 'CHF ']]
const quote = (c: string) => (c === '$' || c === '€' || c === '£' || c === '¥' ? c : `"${c}"`)
export const moneyFormat = (c: string): string => `${quote(c)}#,##0${c === '¥' || c === '₩' ? '' : '.00'}`

/** The format of the active cell, for showing which buttons are on. */
export function useLook(): CellStyle { const s = useSession(); useSheet((x) => x.tick); const a = useSheet((x) => x.active); useSheet((x) => x.sheet); return s.view.styleAt(a.r, a.c) }
/** Commands work on what is typed as well, so that goes in first. */
export const act = (s: Session, fn: () => unknown) => (): void => { if (!commit(s)) return; s.run(fn); s.focus() }

export function Toolbar({ comments, onComments }: { comments: boolean; onComments?: () => void }) {
  const s = useSession(), look = useLook(), panel = useSheet((x) => x.panel), ranges = useSheet((x) => x.ranges), editing = useSheet((x) => !!x.editing), v = s.view
  const set = (patch: Partial<Record<keyof CellStyle, unknown>>) => act(s, () => style(v, s.get().ranges, patch as Parameters<typeof style>[2] & object))
  const open = (p: Panel) => () => { if (commit(s)) s.set({ panel: s.get().panel === p ? null : p }) }
  const box = ranges.at(-1)!, merged = v.mergesIn(box).length > 0, many = box.r1 !== box.r2 || box.c1 !== box.c2
  const join = (how: 'all' | 'rows') => async () => {
    if (!commit(s)) return
    const lost = lostByMerge(v, box, how)
    if (lost && !(await askConfirm({ title: 'Merge these cells?', body: `Only the first value stays. ${lost === 1 ? 'One other value' : `${lost} other values`} will be removed.`, confirmLabel: 'Merge' }))) return
    s.run(() => merge(v, box, how)); s.focus()
  }
  const order = (desc: boolean) => act(s, () => { const a = s.get().active, t = many && box.r2 > box.r1 ? box : tableAround(v, a.r, a.c); sort(v, t, [{ c: a.c, desc }], hasHeader(v, t)) })
  return (
    <Strip role="toolbar" aria-label="Spreadsheet tools" className="flex h-11 shrink-0 items-center gap-0.5 border-b border-line bg-card px-2" onMouseDown={(e) => { if (editing && (e.target as HTMLElement).closest('button')) e.preventDefault() }}>
      <Painter s={s} />
      <Tool icon={Eraser} label="Clear formatting" onClick={act(s, () => clear(v, s.get().ranges, 'format'))} />
      <Bar />
      <NumberFormat look={look} set={(nf) => set({ nf })()} />
      <Tool icon={Percent} label="Show as percent" active={/%/.test(look.nf ?? '')} onClick={set({ nf: '0%' })} />
      <Tool icon={DecimalsArrowLeft} label="Fewer decimals" onClick={act(s, () => places(v, s.get().ranges, -1))} />
      <Tool icon={DecimalsArrowRight} label="More decimals" onClick={act(s, () => places(v, s.get().ranges, 1))} />
      <Bar />
      <FontPicker value={look.font ?? 'Poppins'} onChange={(f) => { void ensureFonts([{ family: f, weight: '400', style: 'normal', text: 'Aa09' }, { family: f, weight: '700', style: 'normal', text: 'Aa09' }]).then(() => { v.remeasure(); s.set({ tick: s.get().tick + 1 }) }); set({ font: f === 'Poppins' ? undefined : f })() }} />
      <SizeBox value={look.size ?? SIZE} onChange={(n) => set({ size: n === SIZE ? undefined : n })()} />
      <Tool icon={Bold} label="Bold" active={!!look.bold} onClick={act(s, () => toggleStyle(s, 'bold'))} />
      <Tool icon={Italic} label="Italic" active={!!look.italic} onClick={act(s, () => toggleStyle(s, 'italic'))} />
      <Tool icon={Underline} label="Underline" active={!!look.underline} onClick={act(s, () => toggleStyle(s, 'underline'))} />
      <Tool icon={Strikethrough} label="Strikethrough" active={!!look.strike} onClick={act(s, () => toggleStyle(s, 'strike'))} />
      <ColorTool label="Text colour" icon={Baseline} value={look.color} none="Automatic" onChange={(color) => set({ color })()} />
      <ColorTool label="Cell colour" icon={PaintBucket} value={look.fill} none="No colour" onChange={(fill) => set({ fill })()} />
      <Bar />
      <BorderTool s={s} />
      <Menu width={210} trigger={({ open: o, toggle }) => <Tool icon={TableCellsMerge} label="Merge cells" active={merged} aria-expanded={o} onClick={toggle} />}>
        <MenuItem disabled={!many} onSelect={() => void join('all')()}>Merge into one cell</MenuItem>
        <MenuItem disabled={box.c1 === box.c2} onSelect={() => void join('rows')()}>Merge each row</MenuItem>
        <MenuItem disabled={!merged} onSelect={act(s, () => unmerge(v, s.get().ranges))}>Unmerge</MenuItem>
      </Menu>
      <Bar />
      <AlignTool look={look} set={set} />
      <Tool icon={WrapText} label="Wrap text" active={!!look.wrap} onClick={set({ wrap: look.wrap ? undefined : true })} />
      <Bar />
      <Menu width={236} trigger={({ open: o, toggle }) => <Tool icon={Snowflake} label="Freeze" active={!!(v.freezeRows || v.freezeCols)} aria-expanded={o} onClick={toggle} />}>
        <MenuItem icon={Rows3} onSelect={act(s, () => freeze(v, 1, v.freezeCols))}>First row</MenuItem>
        <MenuItem icon={Columns3} onSelect={act(s, () => freeze(v, v.freezeRows, 1))}>First column</MenuItem>
        <MenuItem icon={PanelTop} disabled={!box.r1 && !box.c1} onSelect={act(s, () => freeze(v, box.r1, box.c1))}>Everything above and left</MenuItem>
        <MenuDivider />
        <MenuItem disabled={!v.freezeRows && !v.freezeCols} onSelect={act(s, () => freeze(v, 0, 0))}>Unfreeze</MenuItem>
      </Menu>
      <Tool icon={v.noGrid ? Grid2x2 : Grid2x2X} label={v.noGrid ? 'Show gridlines' : 'Hide gridlines'} onClick={act(s, () => showGrid(v, v.noGrid))} />
      <Bar />
      <Tool icon={ArrowDownAZ} label="Sort smallest first" onClick={order(false)} />
      <Tool icon={ArrowUpAZ} label="Sort largest first" onClick={order(true)} />
      <Tool icon={Funnel} label={v.filter ? 'Remove filter' : 'Filter'} active={!!v.filter} onClick={act(s, () => toggleFilter(s))} />
      <Bar />
      <Menu width={210} trigger={({ open: o, toggle }) => <Tool icon={Sigma} label="Totals" aria-expanded={o} onClick={toggle} />}>
        {([['Sum', 'SUM'], ['Average', 'AVERAGE'], ['Count numbers', 'COUNT'], ['Largest', 'MAX'], ['Smallest', 'MIN']] as const).map(([name, fn]) => <MenuItem key={fn} hint={fn === 'SUM' ? 'Alt =' : undefined} onSelect={() => { if (commit(s)) autoSum(s, fn) }}>{name}</MenuItem>)}
        <MenuDivider /><MenuItem icon={SquareFunction} onSelect={open('functions')}>All functions</MenuItem>
      </Menu>
      <Tool icon={ChartColumn} label="Add chart" active={panel === 'chart'} onClick={() => { if (!commit(s)) return; if (s.get().chart) s.set({ panel: panel === 'chart' ? null : 'chart' }); else addChart(s) }} />
      <Bar />
      <Tool icon={Paintbrush} label="Conditional formatting" active={panel === 'rules'} onClick={open('rules')} />
      <Tool icon={ListChecks} label="Data rules and dropdowns" active={panel === 'checks'} onClick={open('checks')} />
      <Tool icon={BrushCleaning} label="Clean up data" active={panel === 'clean'} onClick={open('clean')} />
      <Tool icon={Lock} label="Protected cells" active={panel === 'locks'} onClick={open('locks')} />
      <Tool icon={Search} label="Find and replace" active={panel === 'find'} onClick={open('find')} />
      {onComments && <Tool icon={MessageSquare} label="Comments" active={comments} onClick={onComments} />}
    </Strip>
  )
}

/** Copies the look of a cell to the next cells that are selected. */
function Painter({ s }: { s: Session }) {
  const [clip, setClip] = useState<Clip | null>(null)
  const start = () => {
    if (clip) { setClip(null); return }
    if (!commit(s)) return
    const c = s.run(() => copy(s.view, s.range))
    if (!c) return
    setClip(c)
    let from = s.get().ranges
    const off = s.store.subscribe((x) => {
      if (x.ranges === from) return
      from = x.ranges
      off()
      // The whole drag counts, so it waits for the button to be let go.
      const put = () => { removeEventListener('pointerup', put); setClip((now) => { if (now) s.run(() => { const b = paste(s.view, s.range, c, 'formats'); return b }); return null }) }
      if (pressed) addEventListener('pointerup', put); else put()
    })
  }
  return <Tool icon={Copy} label="Copy formatting to other cells" className={clip ? 'animate-pulse' : ''} active={!!clip} onClick={start} />
}
let pressed = false
if (typeof window !== 'undefined') { addEventListener('pointerdown', () => { pressed = true }, true); addEventListener('pointerup', () => { pressed = false }, true) }

function NumberFormat({ look, set }: { look: CellStyle; set: (nf: string | undefined) => void }) {
  const [own, setOwn] = useState('')
  const name = !look.nf ? 'Automatic' : FORMATS.find((f) => f.nf === look.nf)?.name ?? (/[$€£¥₱₹₩]|CHF/.test(look.nf) ? 'Currency' : /%/.test(look.nf) ? 'Percent' : /[ymdhs]/i.test(look.nf.replace(/"[^"]*"|\[[^\]]*\]/g, '')) ? 'Date' : 'Number')
  const row = (label: string, nf: string | undefined, example: number, close: () => void) => (
    <button key={label} type="button" role="menuitem" aria-current={look.nf === nf} onClick={() => { set(nf); close() }} className={cx('flex w-full items-center justify-between gap-4 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-ground', look.nf === nf && 'bg-brand-tint')}><span>{label}</span><span className="truncate text-xs text-soft">{show(example, nf).text}</span></button>
  )
  return (
    <Popover width={272} panelClass="p-1.5" trigger={({ open, toggle }) => <button type="button" aria-label={`Number format: ${name}`} aria-expanded={open} onClick={() => { setOwn(look.nf ?? ''); toggle() }} className="flex h-8 w-28 shrink-0 items-center justify-between gap-1 rounded-lg border border-field px-2.5 text-xs hover:border-brand"><span className="truncate">{name}</span><ChevronDown size={14} className="shrink-0 text-soft" /></button>}>
      {(close) => <div role="menu">
        {FORMATS.map((f) => row(f.name, f.nf, f.example, close))}
        <p className="px-2.5 pb-1 pt-2 text-xs text-soft">Currency</p>
        {MONEY.map(([label, c]) => row(label, moneyFormat(c), 1234.5, close))}
        <form className="mt-1 border-t border-line p-2.5" onSubmit={(e) => { e.preventDefault(); set(own.trim() || undefined); close() }}>
          <label className="block text-xs"><span className="mb-1 block text-soft">Your own format, such as #,##0.0 "kg"</span><span className="flex gap-1.5"><input className="field" value={own} maxLength={120} onChange={(e) => setOwn(e.target.value)} /><Button size="sm" type="submit" className="h-9">Use</Button></span></label>
          {own && <p className="mt-1.5 truncate text-xs text-soft">1234.5 shows as {show(1234.5, own).text}</p>}
        </form>
      </div>}
    </Popover>
  )
}
function SizeBox({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const done = () => { const n = Number(text); if (text !== null && n >= 5 && n <= 200 && n !== value) onChange(Math.round(n * 2) / 2); setText(null) }
  return (
    <span className="flex h-8 shrink-0 items-center rounded-lg border border-field focus-within:border-brand">
      <input aria-label="Font size" inputMode="decimal" className="h-full w-8 bg-transparent text-center text-xs outline-none" value={text ?? String(value)} onFocus={(e) => { setText(String(value)); e.target.select() }} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done() } }} />
      <Menu width={96} trigger={({ open, toggle }) => <button type="button" aria-label="Pick a font size" aria-expanded={open} onClick={toggle} className="grid h-full w-6 place-items-center"><ChevronDown size={13} className="text-soft" /></button>}>{SIZES.map((n) => <MenuItem key={n} onSelect={() => onChange(n)}>{n}</MenuItem>)}</Menu>
    </span>
  )
}
export function ColorTool({ label, icon: Icon, value, none, onChange }: { label: string; icon: typeof Baseline; value: string | undefined; none: string; onChange: (c: string | undefined) => void }) {
  return (
    <Popover width={296} panelClass="p-3.5" trigger={({ open, toggle }) => (
      <button type="button" aria-label={label} title={label} aria-expanded={open} onClick={toggle} className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-ground"><span className="flex flex-col items-center gap-0.5"><Icon size={15} /><span className="h-[3px] w-4 rounded-full ring-1 ring-inset ring-ink/10" style={{ background: value ?? '#ffffff' }} /></span></button>
    )}>
      <ColorBoard value={value ?? null} onChange={onChange} />
      <button type="button" onClick={() => onChange(undefined)} className="mt-3 w-full rounded-lg border border-line py-2 text-[13px] hover:bg-ground">{none}</button>
    </Popover>
  )
}
const EDGES: [Edge, string][] = [['all', 'All borders'], ['outer', 'Outside border'], ['inner', 'Inside borders'], ['top', 'Top border'], ['bottom', 'Bottom border'], ['left', 'Left border'], ['right', 'Right border'], ['none', 'No borders']]
function EdgeIcon({ edge }: { edge: Edge }) {
  const on = (e: string) => edge === 'all' || edge === e || (edge === 'outer' && e !== 'inner'), line = (d: string, yes: boolean) => <path d={d} stroke="currentColor" strokeWidth={yes ? 1.8 : 1} strokeDasharray={yes ? undefined : '1 2'} opacity={yes ? 1 : 0.55} />
  return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>{line('M2 2H16', on('top'))}{line('M2 16H16', on('bottom'))}{line('M2 2V16', on('left'))}{line('M16 2V16', on('right'))}{line('M9 2V16M2 9H16', on('inner'))}</svg>
}
function BorderTool({ s }: { s: Session }) {
  const [kind, setKind] = useState<BorderKind>('thin'), [color, setColor] = useState('#1b1226'), [pick, setPick] = useState(false)
  return (
    <Popover width={pick ? 296 : 232} panelClass="p-3" trigger={({ open, toggle }) => <button type="button" aria-label="Borders" title="Borders" aria-expanded={open} onClick={toggle} className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-ground"><EdgeIcon edge="all" /></button>}>
      <div className="grid grid-cols-4 gap-1.5">{EDGES.map(([e, name]) => <button key={e} type="button" aria-label={name} title={name} onClick={act(s, () => borders(s.view, s.get().ranges, e, { kind, color }))} className="grid h-10 place-items-center rounded-lg border border-line hover:border-brand hover:bg-brand-tint"><EdgeIcon edge={e} /></button>)}</div>
      <label className="mt-3 block text-xs"><span className="mb-1 block text-soft">Line</span><select className="field" value={kind} onChange={(e) => setKind(e.target.value as BorderKind)}>{(['thin', 'medium', 'thick', 'dashed', 'dotted', 'double'] as const).map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select></label>
      <button type="button" aria-expanded={pick} onClick={() => setPick(!pick)} className="mt-2 flex w-full items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-[13px] hover:bg-ground"><span className="size-4 rounded ring-1 ring-inset ring-ink/15" style={{ background: color }} />Line colour</button>
      {pick && <div className="mt-3"><ColorBoard value={color} onChange={setColor} /></div>}
    </Popover>
  )
}
function AlignTool({ look, set }: { look: CellStyle; set: (p: Partial<Record<keyof CellStyle, unknown>>) => () => void }) {
  const row = (label: string, list: [string, string, typeof Bold][], key: 'align' | 'valign', now: string | undefined): ReactNode => (
    <div><p className="mb-1.5 text-xs text-soft">{label}</p><div className="flex gap-1">{list.map(([v, name, I]) => <IconButton key={v} icon={I} label={name} tip="none" active={now === v} className="h-9 flex-1" onClick={set({ [key]: now === v ? undefined : v })} />)}</div></div>
  )
  return (
    <Popover width={232} panelClass="space-y-3 p-3" trigger={({ open, toggle }) => <Tool icon={look.align === 'center' ? TextAlignCenter : look.align === 'right' ? TextAlignEnd : TextAlignStart} label="Alignment and rotation" active={!!(look.align || look.valign || look.angle)} aria-expanded={open} onClick={toggle} />}>
      {row('Across', [['left', 'Align left', TextAlignStart], ['center', 'Align centre', TextAlignCenter], ['right', 'Align right', TextAlignEnd]], 'align', look.align)}
      {row('Up and down', [['top', 'Align top', AlignVerticalJustifyStart], ['middle', 'Align middle', AlignVerticalJustifyCenter], ['bottom', 'Align bottom', AlignVerticalJustifyEnd]], 'valign', look.valign ?? 'bottom')}
      <Slider label="Rotate text" min={-90} max={90} step={5} value={look.angle ?? 0} format={(n) => `${n}°`} resetTo={0} onChange={(n) => set({ angle: n || undefined })()} />
    </Popover>
  )
}
