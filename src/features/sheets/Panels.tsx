import { ArrowDown, ArrowUp, BrushCleaning, Crosshair, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, EmptyState, IconButton, Segmented, Spinner, Toggle } from '@/components/ui'
import { ColorBoard } from '@/components/ui/ColorPicker'
import { useCommentStore } from '@/features/collaboration/comments'
import { onRoom } from '@/features/online/room'
import { api } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { toast } from '@/stores/ui'
import type { CellCheck, CellRule, PublicUser, RuleTest, SheetChart } from '@/types'
import { cx, errorMessage } from '@/utils'
import { cleanup, desk, dropChart, dropLock, dropRule, duplicates, find, hasHeader, moveRule, removeDuplicates, replace, saveChart, saveLock, saveRule, setCheck, showFormula, sort, splitText, type Cleanup, type FindOptions, type SortKey } from './commands'
import { FUNCTIONS, type Group } from './engine/functions'
import { boxName, colName, quoteName, readBox, unquoteName, type Box } from './engine/parse'
import { TESTS, type SheetView } from './model'
import { goTo } from './FormulaBar'
import { CHARTS, PALETTE, heads, readChart } from './plot'
import { useSession, useSheet, type Panel, type Session } from './session'
import { startEdit } from './typing'

export const PANEL_NAMES: Record<Panel, string> = { chart: 'Chart', rules: 'Conditional formatting', checks: 'Data rules and dropdowns', locks: 'Protected cells', find: 'Find and replace', functions: 'Functions', comments: 'Comments', changes: 'Changes', clean: 'Clean up data' }

export const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-b border-line py-3.5 first:pt-0 last:border-0"><h3 className="mb-2 text-[13px] font-medium">{title}</h3>{children}</section>
const Label = ({ text, children }: { text: string; children: ReactNode }) => <label className="block text-xs"><span className="mb-1 block text-soft">{text}</span>{children}</label>

/** Reads `B2:C9`, `B:C`, or a range on another sheet. */
export function readRange(s: Session, text: string, on: SheetView = s.view): { view: SheetView; box: Box } | null {
  const cut = text.lastIndexOf('!'), id = cut < 0 ? on.id : s.model.book.sheetId(unquoteName(text.slice(0, cut).trim())), view = id ? s.model.views.get(id) : undefined, b = readBox(text.slice(cut + 1).trim())
  return view && b ? { view, box: { r1: Math.min(b.r1 ?? 0, view.rowCount - 1), c1: Math.min(b.c1 ?? 0, view.colCount - 1), r2: Math.min(b.r2 ?? view.rowCount - 1, view.rowCount - 1), c2: Math.min(b.c2 ?? view.colCount - 1, view.colCount - 1) } } : null
}
/** The name of a range, with whole columns written as `B:C`. */
export const nameOf = (v: SheetView, b: Box): string => (b.r1 === 0 && b.r2 >= v.rowCount - 1 ? `${colName(b.c1)}:${colName(b.c2)}` : b.c1 === 0 && b.c2 >= v.colCount - 1 ? `${b.r1 + 1}:${b.r2 + 1}` : boxName(b))
function RangeField({ label, value, onChange }: { label: string; value: string; onChange: (t: string) => void }) {
  const s = useSession(), [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const done = () => { if (text !== value) { if (readRange(s, text)) onChange(text); else { toast('Type a range such as A1:C10', 'error'); setText(value) } } }
  return <Label text={label}><span className="flex gap-1.5"><input className="field" value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done() } }} /><IconButton icon={Crosshair} label="Use the selected cells" tip="none" className="size-9 border border-field" onClick={() => { const v = s.view; onChange(nameOf(v, s.range)) }} /></span></Label>
}
const Swatch = ({ color, on, label, onClick }: { color: string; on?: boolean; label: string; onClick: () => void }) => <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={cx('size-6 rounded-md ring-1 ring-inset ring-ink/15', on && 'outline-2 outline-offset-1 outline-brand')} style={{ background: color }} />
function ColorRow({ label, value, onChange, none }: { label: string; value: string | undefined; onChange: (c: string | undefined) => void; none?: string }) {
  const [open, setOpen] = useState(false)
  return <div><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-lg border border-line px-2.5 py-2 text-[13px] hover:bg-ground"><span className={cx('size-5 rounded-md ring-1 ring-inset ring-ink/15', !value && 'check')} style={{ background: value }} />{label}</button>{open && <div className="mt-2 rounded-lg border border-line p-2.5"><ColorBoard value={value ?? null} onChange={onChange} />{none && <button type="button" className="mt-2 w-full rounded-lg border border-line py-1.5 text-xs hover:bg-ground" onClick={() => onChange(undefined)}>{none}</button>}</div>}</div>
}

/* Charts */

export function ChartPanel({ extra }: { extra?: (id: string) => ReactNode }) {
  const s = useSession(), id = useSheet((x) => x.chart), v = s.view
  useSheet((x) => x.tick)
  const c = id ? v.charts.get(id) : undefined
  if (!id || !c) return v.charts.size ? <div className="space-y-1.5"><p className="mb-2 text-[13px] text-soft">Pick a chart to change it.</p>{[...v.charts].map(([k, x]) => <button key={k} type="button" className="block w-full truncate rounded-lg border border-line px-3 py-2 text-left text-[13px] hover:border-brand" onClick={() => s.set({ chart: k })}>{x.title || `${CHARTS.find((y) => y.id === x.kind)!.name} chart`}</button>)}</div> : <EmptyState title="No chart yet" body="Select the cells with your numbers and press the chart button." />
  return <ChartForm key={id} s={s} id={id} c={c} v={v} extra={extra} />
}
function ChartForm({ s, id, c, v, extra }: { s: Session; id: string; c: SheetChart; v: SheetView; extra?: (id: string) => ReactNode }) {
  const src = (c.sheet && s.model.views.get(c.sheet)) || v, at = src.place(c.range), data = readChart(v, c), h = heads(src, c), [pick, setPick] = useState<number | null>(null), round = c.kind === 'pie' || c.kind === 'donut'
  const set = (p: Partial<SheetChart>) => s.run(() => saveChart(v, id, { ...c, ...p }))
  const names = round ? data.labels.slice(0, 8) : data.series.map((x) => x.name).slice(0, 8), text = (key: 'title' | 'xTitle' | 'yTitle', label: string) => <Field label={label} value={c[key] ?? ''} onSave={(t) => set({ [key]: t })} />
  const range = (t: string) => { const r = readRange(s, t, src); if (r) set({ range: r.view.ref(r.box, true), sheet: r.view.id === v.id ? undefined : r.view.id, headRow: undefined, headCol: undefined }) }
  return (
    <div>
      <Section title="Kind"><div role="radiogroup" aria-label="Kind of chart" className="grid grid-cols-3 gap-1.5">{CHARTS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={c.kind === k.id} onClick={() => set({ kind: k.id, ...(k.id === 'pie' || k.id === 'donut' ? (c.legend === 'bottom' ? { legend: 'right' } : {}) : {}) })} className={cx('flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs', c.kind === k.id ? 'border-brand bg-brand-tint text-brand-deep' : 'border-line hover:border-brand')}><KindIcon id={k.id} />{k.name}</button>)}</div></Section>
      <Section title="Data"><div className="space-y-2.5">
        <RangeField label="Cells" value={at ? `${src === v ? '' : `${quoteName(src.name)}!`}${nameOf(src, at)}` : ''} onChange={range} />
        <Segmented label="Series" value={c.byRow ? 'row' : 'col'} options={[{ value: 'col', label: 'By column' }, { value: 'row', label: 'By row' }]} onChange={(x) => set({ byRow: x === 'row' })} />
        <Toggle label="First row has names" checked={h.headRow} onChange={(headRow) => set({ headRow })} />
        <Toggle label="First column has names" checked={h.headCol} onChange={(headCol) => set({ headCol })} />
      </div></Section>
      <Section title="Titles"><div className="space-y-2.5">{text('title', 'Chart title')}{!round && c.kind !== 'radar' && <>{text('xTitle', c.kind === 'bar' ? 'Title beside the bars' : 'Title below')}{text('yTitle', c.kind === 'bar' ? 'Title below' : 'Title at the side')}</>}</div></Section>
      <Section title="Look"><div className="space-y-2.5">
        <Label text="Legend"><select className="field" value={c.legend} onChange={(e) => set({ legend: e.target.value as SheetChart['legend'] })}><option value="none">None</option><option value="top">Top</option><option value="right">Right</option><option value="bottom">Bottom</option></select></Label>
        <Toggle label={round ? 'Show shares' : 'Show values'} checked={!!c.values} onChange={(values) => set({ values })} />
        {['column', 'bar', 'area', 'combo'].includes(c.kind) && <Toggle label="Stack the series" checked={!!c.stacked} onChange={(stacked) => set({ stacked })} />}
        {['line', 'area', 'combo'].includes(c.kind) && <Toggle label="Smooth lines" checked={!!c.smooth} onChange={(smooth) => set({ smooth })} />}
        {!round && <div className="grid grid-cols-2 gap-2"><Field label="Axis from" value={c.min === undefined ? '' : String(c.min)} placeholder="Automatic" onSave={(t) => set({ min: num(t) })} /><Field label="Axis to" value={c.max === undefined ? '' : String(c.max)} placeholder="Automatic" onSave={(t) => set({ max: num(t) })} /></div>}
      </div></Section>
      {names.length > 0 && <Section title={round ? 'Colours' : 'Series'}><ul className="space-y-1.5">{names.map((n, i) => <li key={i}>
        <div className="flex items-center gap-2"><Swatch color={c.colors[i] || PALETTE[i]} label={`Colour of ${n}`} on={pick === i} onClick={() => setPick(pick === i ? null : i)} /><span className="min-w-0 flex-1 truncate text-[13px]">{n}</span>
          {c.kind === 'combo' && <select aria-label={`How ${n} is drawn`} className="rounded-md border border-field px-1.5 py-1 text-xs" value={c.as?.[i] ?? (i === data.series.length - 1 && i > 0 ? 'line' : 'column')} onChange={(e) => set({ as: { ...c.as, [i]: e.target.value as 'column' | 'line' } })}><option value="column">Columns</option><option value="line">Line</option></select>}</div>
        {pick === i && <div className="mt-2 rounded-lg border border-line p-2.5"><ColorBoard value={c.colors[i] || PALETTE[i]} onChange={(color) => { const colors = Array.from({ length: Math.max(c.colors.length, i + 1) }, (_, k) => c.colors[k] ?? PALETTE[k] ?? '#a79fb3'); colors[i] = color; set({ colors }) }} /></div>}
      </li>)}</ul>{c.colors.length > 0 && <button type="button" className="mt-2 text-xs text-brand-deep hover:underline" onClick={() => set({ colors: [] })}>Use the standard colours</button>}</Section>}
      {extra && <Section title="Use this chart">{extra(id)}</Section>}
      <Button size="sm" variant="ghost" className="mt-3 text-danger" onClick={() => { s.run(() => dropChart(v, id)); s.focus() }}><Trash2 size={14} />Delete chart</Button>
    </div>
  )
}
const num = (t: string): number | undefined => { const n = Number(t.replace(/,/g, '')); return t.trim() && Number.isFinite(n) ? n : undefined }
/** Saves when it is left or Enter is pressed, so typing a title is one step to undo. */
export function Field({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (t: string) => void; placeholder?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const done = () => { if (text !== value) onSave(text) }
  return <Label text={label}><input className="field" value={text} placeholder={placeholder} maxLength={200} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setText(value) }} /></Label>
}
function KindIcon({ id }: { id: SheetChart['kind'] }) {
  const p: Record<SheetChart['kind'], ReactNode> = {
    column: <path d="M4 18V10M9 18V5M14 18V12M19 18V8" />, bar: <path d="M4 5H16M4 10H20M4 15H12M4 20H9" />, line: <path d="M3 17L9 10L14 14L21 5" />, area: <path d="M3 19V14L9 9L14 12L21 5V19Z" fill="currentColor" fillOpacity=".25" />,
    pie: <><circle cx="12" cy="12" r="8" /><path d="M12 12V4M12 12L18.500 16" /></>, donut: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.500" /></>, scatter: <path d="M6 16h.01M9 10h.01M13 14h.01M16 7h.01M19 11h.01" strokeWidth="3.500" />, radar: <><path d="M12 3L20 9L17 19H7L4 9Z" /><path d="M12 8L16 10.500L14 16H9L8 10Z" /></>, combo: <><path d="M5 19V13M11 19V10M17 19V14" /><path d="M4 9L11 5L19 8" /></>,
  }
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{p[id]}</svg>
}

/* Conditional formatting */

const LOOKS: { name: string; style: NonNullable<CellRule['style']> }[] = [{ name: 'Green', style: { fill: '#d9f2df', color: '#0b5c22' } }, { name: 'Yellow', style: { fill: '#fdf0c4', color: '#6b4e00' } }, { name: 'Red', style: { fill: '#fbdcdc', color: '#98151b' } }, { name: 'Purple', style: { fill: '#eadcfb', color: '#4b00a8' } }, { name: 'Bold', style: { bold: true } }]
const SCALES: [string, string[]][] = [['White to purple', ['#ffffff', '#b98ae8']], ['White to green', ['#ffffff', '#7fcf95']], ['Red to green', ['#f29a9a', '#fdf0c4', '#8fd6a2']], ['Green to red', ['#8fd6a2', '#fdf0c4', '#f29a9a']], ['Blue to orange', ['#8fb9f2', '#ffffff', '#f5b27a']]]
const BARS = ['#cfb0f3', '#a9d9b6', '#b5d0f7', '#f7cda6', '#f4b8da']
const blank = (): Omit<CellRule, 'range' | 'order'> => ({ kind: 'test', test: 'gt', a: '', style: LOOKS[0].style })
function RulesPanel() {
  const s = useSession(), v = s.view, [edit, setEdit] = useState<{ id: string | null; range: string; rule: Omit<CellRule, 'range' | 'order'>; order?: number } | null>(null)
  useSheet((x) => x.tick); const sheet = useSheet((x) => x.sheet)
  useEffect(() => setEdit(null), [sheet])
  const list = v.placed(v.rules).sort((a, b) => a.v.order - b.v.order)
  const words = (r: CellRule) => (r.kind === 'scale' ? 'Colour scale' : r.kind === 'bar' ? 'Bars in cells' : `${TESTS.find((t) => t.id === r.test)?.name ?? ''}${r.a ? ` ${showFormula(v, r.a)}` : ''}${r.b ? ` and ${showFormula(v, r.b)}` : ''}`)
  if (edit) {
    const { rule } = edit, set = (p: Partial<CellRule>) => setEdit({ ...edit, rule: { ...rule, ...p } }), needs = TESTS.find((t) => t.id === rule.test)?.needs ?? 0
    const save = () => {
      const r = readRange(s, edit.range); if (!r || r.view !== v) { toast('Type a range on this sheet, such as A1:C10', 'error'); return }
      if (rule.kind === 'test' && needs && !rule.a?.trim()) { toast('Fill in the value to compare with', 'error'); return }
      if (s.run(() => saveRule(v, edit.id, { ...rule, range: v.ref(r.box, true), order: edit.order }))) setEdit(null)
    }
    return (
      <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); save() }}>
        <RangeField label="Cells" value={edit.range} onChange={(range) => setEdit({ ...edit, range })} />
        <Segmented label="Kind of rule" value={rule.kind} options={[{ value: 'test', label: 'Condition' }, { value: 'scale', label: 'Scale' }, { value: 'bar', label: 'Bars' }]} onChange={(kind) => setEdit({ ...edit, rule: kind === 'test' ? blank() : kind === 'scale' ? { kind, colors: SCALES[0][1] } : { kind, colors: [BARS[0]] } })} />
        {rule.kind === 'test' && <>
          <Label text="When a cell is"><select className="field" value={rule.test} onChange={(e) => set({ test: e.target.value as RuleTest })}>{TESTS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Label>
          {needs > 0 && <div className="flex gap-2"><input aria-label="Value" className="field" placeholder={rule.test === 'formula' ? '=B2>C2' : rule.test === 'top' || rule.test === 'bottom' ? 'How many, such as 10' : 'Value or =formula'} value={rule.a ?? ''} onChange={(e) => set({ a: e.target.value })} />{needs === 2 && <input aria-label="Second value" className="field" placeholder="and" value={rule.b ?? ''} onChange={(e) => set({ b: e.target.value })} />}</div>}
          <div><p className="mb-1.5 text-xs text-soft">Show it like this</p><div className="flex flex-wrap gap-1.5">{LOOKS.map((l) => <button key={l.name} type="button" aria-label={l.name} aria-pressed={JSON.stringify(l.style) === JSON.stringify(rule.style)} onClick={() => set({ style: l.style })} className="rounded-md border border-line px-2.5 py-1 text-xs aria-pressed:outline-2 aria-pressed:outline-brand" style={{ background: l.style.fill, color: l.style.color, fontWeight: l.style.bold ? 700 : 400 }}>123</button>)}</div></div>
          <ColorRow label="Cell colour" value={rule.style?.fill} none="No colour" onChange={(fill) => set({ style: { ...rule.style, fill } })} />
          <ColorRow label="Text colour" value={rule.style?.color} none="As it is" onChange={(color) => set({ style: { ...rule.style, color } })} />
          <div className="flex gap-4 text-[13px]">{(['bold', 'italic', 'strike'] as const).map((k) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" className="accent-brand" checked={!!rule.style?.[k]} onChange={(e) => set({ style: { ...rule.style, [k]: e.target.checked || undefined } })} />{k === 'strike' ? 'Struck out' : k[0].toUpperCase() + k.slice(1)}</label>)}</div>
        </>}
        {rule.kind === 'scale' && <div className="space-y-1.5" role="radiogroup" aria-label="Colours">{SCALES.map(([n, c]) => <button key={n} type="button" role="radio" aria-checked={String(c) === String(rule.colors)} onClick={() => set({ colors: c })} className={cx('flex w-full items-center gap-2.5 rounded-lg border p-1.5 text-xs', String(c) === String(rule.colors) ? 'border-brand' : 'border-line')}><span className="h-5 w-20 rounded" style={{ background: `linear-gradient(90deg, ${c.join(',')})` }} />{n}</button>)}</div>}
        {rule.kind === 'bar' && <div className="flex gap-2">{BARS.map((c, i) => <Swatch key={c} color={c} label={`Bar colour ${i + 1}`} on={rule.colors?.[0] === c} onClick={() => set({ colors: [c] })} />)}</div>}
        <div className="flex gap-2 pt-1"><Button type="submit" size="sm" variant="primary">Save rule</Button><Button size="sm" onClick={() => setEdit(null)}>Cancel</Button></div>
      </form>
    )
  }
  return (
    <div>
      <Button size="sm" variant="primary" onClick={() => setEdit({ id: null, range: nameOf(v, s.range), rule: blank() })}><Plus size={14} />Add a rule</Button>
      <p className="my-3 text-xs text-soft">Rules colour cells by what is in them. When two rules disagree, the upper one wins.</p>
      <ul className="space-y-2">{list.map(({ id, at, v: r }, i) => (
        <li key={id} className="rounded-lg border border-line p-2.5 text-[13px]"><div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-5 w-8 shrink-0 place-items-center rounded text-[10px] ring-1 ring-inset ring-ink/10" style={{ background: r.kind === 'scale' ? `linear-gradient(90deg, ${r.colors!.join(',')})` : r.kind === 'bar' ? r.colors![0] : r.style?.fill, color: r.style?.color, fontWeight: r.style?.bold ? 700 : 400 }}>{r.kind === 'test' && '12'}</span>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { goTo(s, nameOf(v, at)) }}><span className="block truncate">{words(r)}</span><span className="text-xs text-soft">{nameOf(v, at)}</span></button></div>
          <div className="mt-1.5 flex justify-end"><IconButton icon={ArrowUp} label="Move up" tip="none" size={14} className="size-7" disabled={i === 0} onClick={() => s.run(() => moveRule(v, id, -1))} /><IconButton icon={ArrowDown} label="Move down" tip="none" size={14} className="size-7" disabled={i === list.length - 1} onClick={() => s.run(() => moveRule(v, id, 1))} /><IconButton icon={Pencil} label="Change rule" tip="none" size={14} className="size-7" onClick={() => { const { range: _r, order, ...rest } = r; setEdit({ id, range: nameOf(v, at), order, rule: { ...rest, a: rest.a && showFormula(v, rest.a), b: rest.b && showFormula(v, rest.b) } }) }} /><IconButton icon={Trash2} label="Delete rule" tip="none" size={14} className="size-7" onClick={() => s.run(() => dropRule(v, id))} /></div>
        </li>
      ))}</ul>
    </div>
  )
}

/* Dropdowns and other rules for what may go in */

const KINDS: [CellCheck['kind'], string][] = [['list', 'Dropdown list'], ['checkbox', 'Checkbox'], ['number', 'Number'], ['whole', 'Whole number'], ['date', 'Date'], ['length', 'Length of the text'], ['formula', 'Your own formula']]
const NUMERIC: RuleTest[] = ['gt', 'gte', 'lt', 'lte', 'eq', 'ne', 'between', 'not-between'], DATES: RuleTest[] = ['before', 'after', 'eq', 'between', 'not-between']
function ChecksPanel() {
  const s = useSession(), v = s.view, a = useSheet((x) => x.active), ranges = useSheet((x) => x.ranges), here = v.checkAt(a.r, a.c), name = nameOf(v, ranges.at(-1)!)
  const tick = useSheet((x) => x.tick), sheet = useSheet((x) => x.sheet)
  const sourceName = (k: CellCheck) => { if (!k.source) return ''; const [id, ref] = k.source.includes('!') ? k.source.split('!') : [v.id, k.source], on = s.model.views.get(id), at = on?.place(ref); return on && at ? `${on === v ? '' : `${quoteName(on.name)}!`}${nameOf(on, at)}` : '' }
  const key = `${sheet}|${here?.range ?? name}`
  const start = () => ({ kind: here?.kind ?? ('list' as CellCheck['kind']), options: (here?.options ?? []).join('\n'), from: here?.source ? 'cells' : 'typed', source: here ? sourceName(here) : '', test: here?.test, a: showFormula(v, here?.a), b: showFormula(v, here?.b), action: here?.action ?? ('stop' as CellCheck['action']), help: here?.help ?? '' })
  const [d, setD] = useState(start), set = (p: Partial<typeof d>) => setD({ ...d, ...p })
  useEffect(() => setD(start()), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  void tick
  const tests = d.kind === 'date' ? DATES : NUMERIC, needs = TESTS.find((t) => t.id === d.test)?.needs ?? 0
  const save = () => {
    const options = [...new Set(d.options.split('\n').map((t) => t.trim()).filter(Boolean))], src = d.kind === 'list' && d.from === 'cells' ? readRange(s, d.source) : null
    if (d.kind === 'list' && (d.from === 'cells' ? !src : !options.length)) { toast(d.from === 'cells' ? 'Type the range with the choices, such as Lists!A1:A9' : 'Type at least one choice', 'error'); return }
    if (d.kind === 'formula' && d.a[0] !== '=') { toast('Start the formula with =, such as =B2>0', 'error'); return }
    if (needs && ['number', 'whole', 'date', 'length'].includes(d.kind) && (!d.a || (needs === 2 && !d.b))) { toast('Fill in the value to compare with', 'error'); return }
    const c: Omit<CellCheck, 'range'> = { kind: d.kind, action: d.action, ...(d.help.trim() ? { help: d.help.trim() } : {}), ...(d.kind === 'list' ? (src ? { source: `${src.view === v ? '' : `${src.view.id}!`}${src.view.ref(src.box, true)}` } : { options }) : {}), ...(d.kind === 'formula' ? { a: d.a } : {}), ...(['number', 'whole', 'date', 'length'].includes(d.kind) && d.test ? { test: d.test, a: d.a, b: needs === 2 ? d.b : undefined } : {}) }
    if (s.run(() => { for (const b of ranges) setCheck(v, b, c); return true })) toast(d.kind === 'list' ? 'Dropdown added' : 'Rule added', 'success')
  }
  return (
    <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); save() }}>
      <p className="text-[13px]">For <b className="font-medium">{ranges.length > 1 ? `${ranges.length} ranges` : name}</b>{here && <span className="text-soft"> (has a rule now)</span>}</p>
      <Label text="These cells hold"><select className="field" value={d.kind} onChange={(e) => set({ kind: e.target.value as CellCheck['kind'], test: undefined, a: '', b: '' })}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Label>
      {d.kind === 'list' && <><Segmented label="Where the choices are" value={d.from as 'typed' | 'cells'} options={[{ value: 'typed', label: 'Typed here' }, { value: 'cells', label: 'In cells' }]} onChange={(from) => set({ from })} />
        {d.from === 'typed' ? <Label text="Choices, one on each line"><textarea rows={5} className="field h-auto py-2" value={d.options} onChange={(e) => set({ options: e.target.value })} /></Label> : <Label text="Range with the choices"><input className="field" placeholder="Lists!A1:A9" value={d.source} onChange={(e) => set({ source: e.target.value })} /></Label>}</>}
      {['number', 'whole', 'date', 'length'].includes(d.kind) && <><Label text="Which is"><select className="field" value={d.test ?? ''} onChange={(e) => set({ test: (e.target.value || undefined) as RuleTest | undefined })}><option value="">Anything</option>{tests.map((t) => <option key={t} value={t}>{TESTS.find((x) => x.id === t)!.name}</option>)}</select></Label>
        {needs > 0 && <div className="flex gap-2"><input aria-label="Value" className="field" placeholder={d.kind === 'date' ? '2026-01-31' : 'Value'} value={d.a} onChange={(e) => set({ a: e.target.value })} />{needs === 2 && <input aria-label="Second value" className="field" placeholder="and" value={d.b} onChange={(e) => set({ b: e.target.value })} />}</div>}</>}
      {d.kind === 'formula' && <Label text="The formula has to be TRUE"><input className="field" placeholder="=B2>0" value={d.a} onChange={(e) => set({ a: e.target.value })} /></Label>}
      {d.kind !== 'checkbox' && <><Segmented label="Other values" value={d.action} options={[{ value: 'stop', label: 'Refuse others' }, { value: 'warn', label: 'Mark others' }]} onChange={(action) => set({ action })} />
        <Label text="What to tell people (optional)"><input className="field" maxLength={200} value={d.help} onChange={(e) => set({ help: e.target.value })} /></Label></>}
      <div className="flex gap-2"><Button type="submit" size="sm" variant="primary">Apply</Button><Button size="sm" disabled={!ranges.some((b) => v.placed(v.checks).some(({ at }) => at.r1 <= b.r2 && at.r2 >= b.r1 && at.c1 <= b.c2 && at.c2 >= b.c1))} onClick={() => s.run(() => ranges.forEach((b) => setCheck(v, b, null)))}>Remove</Button></div>
    </form>
  )
}

/* Protection */

function LocksPanel({ online }: { online: boolean }) {
  const s = useSession(), v = s.view, me = useWorkspace((x) => x.me), people = useCommentStore((x) => x.people), [edit, setEdit] = useState<{ id: string | null; range: string; name: string; who: string[] } | null>(null)
  useSheet((x) => x.tick)
  const list = v.placed(v.locks), others = people.filter((p) => p.id !== me?.id), nameFor = (id: string) => (id === me?.id ? 'you' : people.find((p) => p.id === id)?.name ?? 'someone else'), mayChange = (by?: string) => !by || by === me?.id || desk.owner
  const save = () => {
    if (!edit) return
    const r = readRange(s, edit.range); if (!r || r.view !== v) { toast('Type a range on this sheet, such as A1:C10', 'error'); return }
    const old = edit.id ? v.locks.get(edit.id) : undefined
    if (s.run(() => { saveLock(v, edit.id, { range: v.ref(r.box, true), name: edit.name.trim(), people: edit.who, by: old?.by ?? me?.id }); return true })) setEdit(null)
  }
  return (
    <div>
      {edit ? <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); save() }}>
        <RangeField label="Cells" value={edit.range} onChange={(range) => setEdit({ ...edit, range })} />
        <Label text="Name (optional)"><input className="field" placeholder="Prices" maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Label>
        {online && others.length > 0 && <fieldset><legend className="mb-1.5 text-xs text-soft">Who else may change them</legend><div className="thin-scroll max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line p-2">{others.map((p) => <label key={p.id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={edit.who.includes(p.id)} onChange={() => setEdit({ ...edit, who: edit.who.includes(p.id) ? edit.who.filter((x) => x !== p.id) : [...edit.who, p.id] })} />{p.name}</label>)}</div></fieldset>}
        <div className="flex gap-2"><Button type="submit" size="sm" variant="primary">Protect</Button><Button size="sm" onClick={() => setEdit(null)}>Cancel</Button></div>
      </form> : <Button size="sm" variant="primary" onClick={() => setEdit({ id: null, range: nameOf(v, s.range), name: '', who: [] })}><Plus size={14} />Protect the selected cells</Button>}
      <p className="my-3 text-xs text-soft">{online ? 'Only you, the people you pick and the owner of the project can change protected cells. The server checks this too.' : 'Protection matters once the spreadsheet is online and other people can edit it. On this computer you can still change every cell.'}</p>
      <ul className="space-y-2">{list.map(({ id, at, v: l }) => <li key={id} className="flex items-center gap-2 rounded-lg border border-line p-2.5 text-[13px]"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => goTo(s, nameOf(v, at))}><span className="block truncate">{l.name || nameOf(v, at)}</span><span className="block truncate text-xs text-soft">{nameOf(v, at)}{l.by && online ? `, protected by ${nameFor(l.by)}` : ''}{l.people.length ? `, open to ${l.people.map(nameFor).join(', ')}` : ''}</span></button>
        {mayChange(l.by) && <><IconButton icon={Pencil} label="Change protection" tip="none" size={14} className="size-7" onClick={() => setEdit({ id, range: nameOf(v, at), name: l.name, who: l.people })} /><IconButton icon={Trash2} label="Remove protection" tip="none" size={14} className="size-7" onClick={() => s.run(() => dropLock(v, id))} /></>}</li>)}</ul>
    </div>
  )
}

/* Finding */

function FindPanel() {
  const s = useSession(), [o, setO] = useState<FindOptions>({ text: '', match: false, whole: false, formulas: false }), [where, setWhere] = useState<'sheet' | 'all' | 'range'>('sheet'), [by, setBy] = useState(''), [i, setI] = useState(0)
  const tick = useSheet((x) => x.tick), sheet = useSheet((x) => x.sheet), [box, setBox] = useState<{ sheet: string; box: Box } | null>(null)
  const opts = useMemo<FindOptions>(() => ({ ...o, sheet: where === 'all' ? undefined : where === 'range' ? box?.sheet : sheet, box: where === 'range' ? box?.box : undefined }), [o, where, sheet, box])
  const hits = useMemo(() => (o.text ? find(s.model, opts) : []), [s, opts, o.text, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { s.set({ found: hits.slice(0, 2000) }); setI((n) => Math.min(n, Math.max(0, hits.length - 1))) }, [s, hits])
  useEffect(() => () => { s.set({ found: [] }) }, [s])
  const go = (n: number) => { if (!hits.length) return; const k = (n + hits.length) % hits.length, h = hits[k]; setI(k); if (s.model.views.get(h.sheet)?.hidden) { toast(`That one is on the hidden sheet ${s.model.views.get(h.sheet)!.name}`); return } s.open(h.sheet); s.go(h.r, h.c) }
  const swap = (all: boolean) => { const n = s.run(() => replace(s.model, all ? hits : [hits[i]], opts, by)); if (n !== undefined && all) toast(n === 1 ? 'Replaced in 1 cell' : `Replaced in ${n} cells`, 'success') }
  const tickBox = (k: 'match' | 'whole' | 'formulas', label: string) => <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} />{label}</label>
  return (
    <div className="space-y-3.5">
      <Label text="Find"><input autoFocus className="field" value={o.text} onChange={(e) => { setO({ ...o, text: e.target.value }); setI(0) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? i - 1 : hits.length && s.get().found.length && isAt(s, hits[i]) ? i + 1 : i) } if (e.key === 'Escape') { s.set({ panel: null }); s.focus() } }} /></Label>
      <div className="flex items-center justify-between text-xs text-soft"><span role="status">{!o.text ? 'Type what you are looking for' : hits.length ? `${i + 1} of ${hits.length.toLocaleString()}` : 'Nothing found'}</span><span className="flex"><IconButton icon={ArrowUp} label="Previous" tip="none" size={14} className="size-7" disabled={!hits.length} onClick={() => go(i - 1)} /><IconButton icon={ArrowDown} label="Next" tip="none" size={14} className="size-7" disabled={!hits.length} onClick={() => go(isAt(s, hits[i]) ? i + 1 : i)} /></span></div>
      <Label text="Look in"><select className="field" value={where} onChange={(e) => { const w = e.target.value as typeof where; if (w === 'range') setBox({ sheet: s.get().sheet, box: s.range }); setWhere(w) }}><option value="sheet">This sheet</option><option value="all">All sheets</option><option value="range">{box && where === 'range' ? nameOf(s.view, box.box) : 'Selected cells'}</option></select></Label>
      <div className="space-y-1.5">{tickBox('match', 'Same capitals')}{tickBox('whole', 'Whole cell only')}{tickBox('formulas', 'Look in formulas')}</div>
      {!s.readOnly && <><Label text="Replace with"><input className="field" value={by} onChange={(e) => setBy(e.target.value)} /></Label><div className="flex gap-2"><Button size="sm" disabled={!hits.length} onClick={() => swap(false)}>Replace</Button><Button size="sm" disabled={!hits.length} onClick={() => swap(true)}>Replace all</Button></div></>}
    </div>
  )
}
const isAt = (s: Session, h?: { sheet: string; r: number; c: number }) => { const x = s.get(); return !!h && x.sheet === h.sheet && x.active.r === h.r && x.active.c === h.c }

/* Functions */

const GROUPS: Group[] = ['Maths', 'Statistics', 'Logic', 'Text', 'Lookup', 'Date', 'Information', 'Money']
function FunctionsPanel() {
  const s = useSession(), [q, setQ] = useState(''), all = useMemo(() => [...FUNCTIONS.values()].sort((a, b) => (a.name < b.name ? -1 : 1)), []), hits = all.filter((f) => `${f.name} ${f.about}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <input aria-label="Find a function" className="field mb-3" placeholder="Find a function" value={q} onChange={(e) => setQ(e.target.value)} />
      {GROUPS.map((g) => { const l = hits.filter((f) => f.group === g); return l.length > 0 && <details key={g} open={!!q || g === 'Maths'} className="mb-1.5 rounded-lg border border-line"><summary className="cursor-pointer px-3 py-2 text-[13px] font-medium">{g} <span className="font-normal text-soft">{l.length}</span></summary><ul className="border-t border-line p-1">{l.map((f) => <li key={f.name}><button type="button" disabled={s.readOnly} className="w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-ground" onClick={() => { startEdit(s, { text: `=${f.name}(` }); s.focus() }}><span className="block break-words font-medium">{f.name}<span className="font-normal text-soft">({f.args})</span></span><span className="block text-soft">{f.about}</span></button></li>)}</ul></details> })}
      {!hits.length && <p className="text-[13px] text-soft">No function fits that</p>}
    </div>
  )
}

/* Sorting by several columns, repeated rows and tidying */

function CleanPanel() {
  const s = useSession(), v = s.view, ranges = useSheet((x) => x.ranges)
  useSheet((x) => x.tick)
  const box = ranges.at(-1)!, head = useMemo(() => hasHeader(v, box), [v, box]), [header, setHeader] = useState<boolean | null>(null), h = header ?? head
  const cols = Array.from({ length: Math.min(60, box.c2 - box.c1 + 1) }, (_, i) => box.c1 + i), title = (c: number) => (h && v.text(box.r1, c)) || `Column ${colName(c)}`
  const [keys, setKeys] = useState<SortKey[]>([{ c: box.c1, desc: false }]), [use, setUse] = useState<number[]>(cols), [by, setBy] = useState(',')
  const id = nameOf(v, box)
  useEffect(() => { setKeys([{ c: box.c1, desc: false }]); setUse(cols); setHeader(null) }, [id, v]) // eslint-disable-line react-hooks/exhaustive-deps
  const tidy = (what: Cleanup, done: (n: number) => string) => () => { const n = s.run(() => cleanup(v, ranges, what)); if (n !== undefined) toast(n ? done(n) : 'There was nothing to change') }, cells = (n: number) => `Changed ${n === 1 ? '1 cell' : `${n.toLocaleString()} cells`}`
  const extra = useMemo(() => (use.length ? duplicates(v, box, use, h).length : 0), [v, box, use, h, s.get().tick]) // eslint-disable-line react-hooks/exhaustive-deps
  if (box.r1 === box.r2 && box.c1 === box.c2) return <EmptyState icon={BrushCleaning} title="Select the cells to clean up" body="Drag over them, or press Ctrl A for the whole table." />
  return (
    <div>
      <p className="mb-2 text-[13px]">For <b className="font-medium">{id}</b></p>
      <div className="mb-3"><Toggle label="First row has names" checked={h} onChange={setHeader} /></div>
      <Section title="Sort"><div className="space-y-2">{keys.map((k, i) => <div key={i} className="flex gap-1.5"><select aria-label={i ? 'Then by' : 'Sort by'} className="field min-w-0 flex-1" value={k.c} onChange={(e) => setKeys(keys.map((x, j) => (j === i ? { ...x, c: Number(e.target.value) } : x)))}>{cols.map((c) => <option key={c} value={c}>{title(c)}</option>)}</select><select aria-label="Order" className="field w-24" value={k.desc ? 'z' : 'a'} onChange={(e) => setKeys(keys.map((x, j) => (j === i ? { ...x, desc: e.target.value === 'z' } : x)))}><option value="a">A to Z</option><option value="z">Z to A</option></select>{keys.length > 1 && <IconButton icon={X} label="Remove" tip="none" size={14} className="size-9" onClick={() => setKeys(keys.filter((_, j) => j !== i))} />}</div>)}</div>
        <div className="mt-2.5 flex gap-2"><Button size="sm" variant="primary" onClick={() => s.run(() => sort(v, box, keys, h))}>Sort</Button>{keys.length < Math.min(5, cols.length) && <Button size="sm" onClick={() => setKeys([...keys, { c: cols.find((c) => !keys.some((k) => k.c === c)) ?? cols[0], desc: false }])}>Then by</Button>}</div></Section>
      <Section title="Repeated rows"><p className="mb-2 text-xs text-soft">Rows are the same when these columns are:</p><div className="thin-scroll max-h-32 space-y-1 overflow-y-auto">{cols.map((c) => <label key={c} className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={use.includes(c)} onChange={() => setUse(use.includes(c) ? use.filter((x) => x !== c) : [...use, c])} />{title(c)}</label>)}</div>
        <p className="my-2 text-[13px]" role="status">{extra ? `${extra === 1 ? '1 row is' : `${extra.toLocaleString()} rows are`} repeated` : 'No row is repeated'}</p>
        <div className="flex gap-2"><Button size="sm" disabled={!extra} onClick={() => { const n = s.run(() => removeDuplicates(v, box, use, h)); if (n) toast(n === 1 ? 'Removed 1 row' : `Removed ${n} rows`, 'success') }}>Remove them</Button><Button size="sm" onClick={() => { s.run(() => saveRule(v, null, { kind: 'test', test: 'duplicate', range: v.ref(box, true), style: LOOKS[1].style })) }}>Mark repeats</Button></div></Section>
      <Section title="Text"><div className="grid grid-cols-2 gap-1.5">{([['trim', 'Remove extra spaces'], ['lines', 'Remove line breaks'], ['numbers', 'Text to numbers'], ['proper', 'Capital Each Word'], ['upper', 'ALL CAPITALS'], ['lower', 'no capitals']] as [Cleanup, string][]).map(([k, n]) => <button key={k} type="button" className="rounded-lg border border-line px-2 py-2 text-xs hover:border-brand hover:bg-brand-tint" onClick={tidy(k, cells)}>{n}</button>)}</div>
        <button type="button" className="mt-1.5 w-full rounded-lg border border-line px-2 py-2 text-xs hover:border-brand hover:bg-brand-tint" onClick={tidy('blank-rows', (n) => `Deleted ${n === 1 ? '1 empty row' : `${n} empty rows`}`)}>Delete empty rows</button></Section>
      <Section title="Split one column"><div className="flex gap-1.5"><select aria-label="Split at" className="field" value={by} onChange={(e) => setBy(e.target.value)}><option value=",">At every comma</option><option value=";">At every semicolon</option><option value=" ">At every space</option><option value="-">At every dash</option><option value="/">At every slash</option></select><Button size="sm" className="h-9" onClick={() => { const n = s.run(() => splitText(v, box, by)); if (n !== undefined) toast(n ? `Split ${n === 1 ? '1 cell' : `${n} cells`}` : 'There was nothing to split') }}>Split</Button></div></Section>
    </div>
  )
}

/* Who changed what */

interface ChangeRow { id: number; at: number; kind: string; sheetId: string; sheetName: string; spot: string; count: number; before: unknown; after: unknown; user: PublicUser | null }
function ChangesPanel({ id }: { id: string }) {
  const s = useSession(), [rows, setRows] = useState<ChangeRow[] | null>(null), [more, setMore] = useState(false), [only, setOnly] = useState(false), a = useSheet((x) => x.active), sheet = useSheet((x) => x.sheet), cell = only ? s.view.key(a.r, a.c) : ''
  const [error, setError] = useState('')
  const load = (before?: number) => api<{ more: boolean; items: ChangeRow[] }>('GET', `/projects/${id}/changes?${new URLSearchParams({ ...(before ? { before: String(before) } : {}), ...(cell ? { sheet, cell } : {}) })}`).then((x) => { setError(''); setRows((now) => (before && now ? [...now, ...x.items] : x.items)); setMore(x.more) }, (e) => setError(errorMessage(e)))
  useEffect(() => { void load(); let timer: ReturnType<typeof setTimeout> | undefined; const off = onRoom(id, (m) => { if (m.type === 'activity' || m.type === 'kept') { clearTimeout(timer); timer = setTimeout(() => void load(), 700) } }), every = setInterval(() => void load(), 15_000); return () => { off(); clearTimeout(timer); clearInterval(every) } }, [id, cell]) // eslint-disable-line react-hooks/exhaustive-deps
  const say = (x: unknown, v?: SheetView): string => { if (x === null || x === undefined) return 'empty'; if (typeof x === 'object' && 'f' in x) { const f = String((x as { f: unknown }).f); try { return v ? showFormula(v, f[0] === '=' ? f : `=${f}`) : 'a formula' } catch { return 'a formula' } } return typeof x === 'boolean' ? String(x).toUpperCase() : String(x) }
  const spot = (r: ChangeRow) => { const v = s.model.views.get(r.sheetId); if (!v || !r.spot) return ''; const [y, x] = r.spot.split('_'), i = v.calc.rows.pos(y), j = v.calc.cols.pos(x); return i < 0 || j < 0 ? '' : `${colName(j)}${i + 1}` }
  const words = (r: ChangeRow): ReactNode => {
    const v = s.model.views.get(r.sheetId), at = spot(r)
    switch (r.kind) {
      case 'cell': return <>{at || 'A deleted cell'}: <span className="text-soft line-through">{say(r.before, v)}</span> to <b className="font-medium">{say(r.after, v)}</b></>
      case 'cells': return `Changed ${r.count.toLocaleString()} cells${at ? ` from ${at}` : ''}`
      case 'rows-added': return `Added ${r.count === 1 ? 'a row' : `${r.count} rows`}`
      case 'rows-deleted': return `Deleted ${r.count === 1 ? 'a row' : `${r.count} rows`}`
      case 'cols-added': return `Added ${r.count === 1 ? 'a column' : `${r.count} columns`}`
      case 'cols-deleted': return `Deleted ${r.count === 1 ? 'a column' : `${r.count} columns`}`
      case 'sheet-added': return 'Added this sheet'
      case 'sheet-deleted': return 'Deleted this sheet'
      case 'sheet-renamed': return `Renamed ${say(r.before)} to ${say(r.after)}`
      case 'lock': return `Protected ${say(r.after) || 'some cells'}`
      case 'lock-off': return 'Removed protection'
      default: return 'Changed something'
    }
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between"><label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only the selected cell</label><IconButton icon={RotateCcw} label="Refresh" tip="none" size={14} className="size-7" onClick={() => void load()} /></div>
      {error ? <p className="text-[13px] text-soft">{error}</p> : !rows ? <Spinner /> : !rows.length ? <p className="text-[13px] text-soft">{only ? 'Nobody has changed this cell since the project went online.' : 'Changes appear here from now on.'}</p> : <ol className="space-y-2.5">{rows.map((r) => <li key={r.id}><button type="button" className="w-full rounded-lg border border-line p-2.5 text-left text-[13px] hover:border-brand" onClick={() => { const at = spot(r), v = s.model.views.get(r.sheetId); if (v && !v.hidden) { s.open(v.id); if (at) goTo(s, at) } }}><span className="block break-words">{words(r)}</span><span className="mt-0.5 block text-xs text-soft">{r.user?.name ?? 'Someone'} on {r.sheetName}, {new Date(r.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></button></li>)}</ol>}
      {more && rows && <Button size="sm" className="mt-3" onClick={() => void load(rows.at(-1)!.id)}>Older changes</Button>}
    </div>
  )
}

export function SidePanel({ id, online, comments, chartUse }: { id: string; online: boolean; comments?: ReactNode; chartUse?: (chart: string) => ReactNode }) {
  const s = useSession(), panel = useSheet((x) => x.panel)
  if (!panel) return null
  return (
    <aside aria-label={PANEL_NAMES[panel]} data-testid="sheet-panel" className="thin-scroll absolute inset-x-0 bottom-0 z-20 max-h-[60dvh] overflow-y-auto border-t border-line bg-white p-4 shadow-pop md:static md:max-h-none md:w-[288px] md:shrink-0 md:border-l md:border-t-0 md:shadow-none">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{PANEL_NAMES[panel]}</h2><IconButton icon={X} size={16} tip="none" label="Close" className="size-8" onClick={() => { s.set({ panel: null }); s.focus() }} /></div>
      {panel === 'chart' && <ChartPanel extra={chartUse} />}
      {panel === 'rules' && <RulesPanel />}
      {panel === 'checks' && <ChecksPanel />}
      {panel === 'locks' && <LocksPanel online={online} />}
      {panel === 'find' && <FindPanel />}
      {panel === 'functions' && <FunctionsPanel />}
      {panel === 'clean' && <CleanPanel />}
      {panel === 'changes' && <ChangesPanel id={id} />}
      {panel === 'comments' && comments}
    </aside>
  )
}
