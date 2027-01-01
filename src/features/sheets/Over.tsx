import { ArrowDownAZ, ArrowUpAZ, ChartColumn, ClipboardPaste, Copy, Eye, EyeOff, FunnelX, ImageDown, ListChecks, Lock, MessageSquare, Plus, Scissors, Search, Send, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, MenuDivider, MenuItem } from '@/components/ui'
import type { FilterRule, RuleTest } from '@/types'
import { cx } from '@/utils'
import { copyOut, putIn } from './clipboard'
import { clear, dropChart, fitColumns, hideLines, setFilterRule, sizeLines, sort, type as typeInto } from './commands'
import { HEAD } from './Grid'
import { addSheetLines, dropSheetLines, linesOf, wholeCols, wholeRows } from './keys'
import { TESTS } from './model'
import { addChart } from './addChart'
import { useSession, useSheet, type Session } from './session'
import { commit } from './typing'
import { Help } from './FormulaBar'

/* Small things that open over the grid: the right-click menu, the choices of a dropdown and the filter of a column. */

function Floating({ x, y, width, onClose, children, label, role = 'dialog' }: { x: number; y: number; width: number; onClose: () => void; children: ReactNode; label: string; role?: string }) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => { const el = ref.current!; el.style.left = `${Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))}px`; el.style.top = `${Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))}px` })
  useEffect(() => {
    const away = (e: Event) => { const t = e.target as Element; if (!ref.current?.contains(t) && !t.closest?.('[data-popover]')) close.current() }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close.current() } }
    const timer = setTimeout(() => addEventListener('pointerdown', away, true))
    addEventListener('keydown', esc, true)
    return () => { clearTimeout(timer); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true) }
  }, [])
  return createPortal(<div ref={ref} data-popover role={role} aria-label={label} className="thin-scroll fixed z-50 max-h-[80dvh] overflow-y-auto rounded-xl border border-line bg-white shadow-pop" style={{ width }} onContextMenu={(e) => e.preventDefault()}>{children}</div>, document.body)
}

/** Where a cell is on the screen. */
function spotOf(s: Session, r: number, c: number): { x: number; y: number; w: number } {
  const v = s.view, k = s.get().zoom, el = document.querySelector<HTMLElement>('[data-testid=grid] .sheet-scroll')
  if (!el) return { x: 0, y: 0, w: 100 }
  const b = el.getBoundingClientRect(), side = Math.max(38, 16 + String(v.rowCount).length * 7.5), m = v.mergeAt(r, c) ?? { r1: r, r2: r, c1: c, c2: c }
  return { x: b.left + side + v.cols.start[m.c1] * k - (c >= v.freezeCols ? el.scrollLeft : 0), y: b.top + HEAD + v.rows.start[m.r2 + 1] * k - (m.r2 >= v.freezeRows ? el.scrollTop : 0), w: (v.cols.start[m.c2 + 1] - v.cols.start[m.c1]) * k }
}

/** Help with a formula, right under the cell it is typed in. */
export function CellHelp() {
  const s = useSession(), e = useSheet((x) => x.editing), sheet = useSheet((x) => x.sheet)
  if (e?.in !== 'cell' || e.sheet !== sheet || e.text[0] !== '=') return null
  const p = spotOf(s, e.r, e.c), low = p.y + 190 > innerHeight
  return createPortal(<Help className="!fixed" style={{ left: Math.max(8, Math.min(p.x, innerWidth - 332)), ...(low ? { bottom: innerHeight - p.y + 30 } : { top: p.y + 4 }) }} />, document.body)
}

export function Over({ onComment, onPicture, onSend }: { onComment?: () => void; onPicture?: () => void; onSend?: () => void }) {
  const s = useSession(), over = useSheet((x) => x.over), close = () => { s.set({ over: null }); s.focus() }
  if (!over) return null
  if (over.kind === 'menu') return <CellMenu s={s} at={over} close={close} onComment={onComment} onPicture={onPicture} onSend={onSend} />
  const p = spotOf(s, over.r, over.c)
  if (over.kind === 'list') return <Floating key={`${over.r},${over.c}`} x={p.x} y={p.y + 2} width={Math.max(160, Math.min(320, p.w))} onClose={close} label="Choices"><Choices s={s} r={over.r} c={over.c} close={close} /></Floating>
  return <Floating key={over.c} x={p.x + p.w - 290 < 8 ? p.x : p.x + p.w - 290} y={p.y + 2} width={290} onClose={close} label="Filter"><FilterBox s={s} c={over.c} close={close} /></Floating>
}

function Choices({ s, r, c, close }: { s: Session; r: number; c: number; close: () => void }) {
  const v = s.view, k = v.checkAt(r, c), list = useMemo(() => (k ? v.optionsOf(k) : []), [k, v]), [q, setQ] = useState(''), hits = list.filter((x) => x.toLowerCase().includes(q.toLowerCase())), [on, setOn] = useState(Math.max(0, list.indexOf(v.text(r, c))))
  const pick = (t: string) => { s.run(() => typeInto(v, [{ r1: r, r2: r, c1: c, c2: c }], t, { r, c })); close() }
  return (
    <div onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOn((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length)) } if (e.key === 'Enter' && hits[on] !== undefined) { e.preventDefault(); pick(hits[on]) } }}>
      <input autoFocus aria-label="Find a choice" placeholder="Find a choice" className={cx('w-full border-b border-line px-3 py-2 text-[13px] outline-none', list.length < 8 && 'sr-only')} value={q} onChange={(e) => { setQ(e.target.value); setOn(0) }} />
      <ul role="listbox" aria-label="Choices" className="thin-scroll max-h-64 overflow-y-auto p-1">{hits.slice(0, 300).map((t, i) => <li key={t} role="option" aria-selected={i === on} ref={i === on ? (el) => { el?.scrollIntoView({ block: 'nearest' }) } : undefined} onPointerEnter={() => setOn(i)} onClick={() => pick(t)} className={cx('cursor-pointer truncate rounded-md px-2.5 py-1.5 text-[13px]', i === on && 'bg-brand-tint')}>{t}</li>)}</ul>
      {!hits.length && <p className="px-3 py-3 text-[13px] text-soft">{list.length ? 'No choice has that text' : 'This list has no choices yet'}</p>}
      {v.value(r, c) !== null && <button type="button" onClick={() => { s.run(() => clear(v, [{ r1: r, r2: r, c1: c, c2: c }])); close() }} className="w-full border-t border-line px-3 py-2 text-left text-xs text-soft hover:bg-ground">Empty this cell</button>}
    </div>
  )
}

function FilterBox({ s, c, close }: { s: Session; c: number; close: () => void }) {
  const v = s.view, f = v.filter!, at = f && v.place(f.range), was: FilterRule = f?.rules[v.colId(c)] ?? {}
  const all = useMemo(() => { const seen = new Map<string, number>(); if (at) for (let r = at.r1 + 1; r <= Math.min(at.r2, v.calc.used().r); r++) { const t = v.text(r, c); seen.set(t, (seen.get(t) ?? 0) + 1) } return [...seen].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))) }, [v, c]) // eslint-disable-line react-hooks/exhaustive-deps
  const [on, setOn] = useState<Set<string>>(() => new Set(was.values ?? all.map(([t]) => t))), [q, setQ] = useState(''), [rule, setRule] = useState<FilterRule>(was), [more, setMore] = useState(!!was.test)
  if (!at) return null
  const hits = all.filter(([t]) => t.toLowerCase().includes(q.toLowerCase())), full = hits.every(([t]) => on.has(t))
  const save = () => {
    const values = on.size === all.length && all.every(([t]) => on.has(t)) ? undefined : [...on], need = (t?: RuleTest) => TESTS.find((x) => x.id === t)?.needs ?? 0
    const ok1 = more && rule.test && (!need(rule.test) || rule.a), ok2 = ok1 && rule.test2 && (!need(rule.test2) || rule.a2)
    const next: FilterRule = { ...(values ? { values } : {}), ...(ok1 ? { test: rule.test, a: rule.a, b: rule.b } : {}), ...(ok2 ? { join: rule.join ?? 'and', test2: rule.test2, a2: rule.a2, b2: rule.b2 } : {}) }
    s.run(() => setFilterRule(v, c, Object.keys(next).length ? next : null)); close()
  }
  const order = (desc: boolean) => { s.run(() => sort(v, at, [{ c, desc }], true)); close() }
  const test = (n: '' | '2') => {
    const t = rule[`test${n}` as 'test'], needs = TESTS.find((x) => x.id === t)?.needs ?? 0
    return <div className="space-y-1.5"><select aria-label={n ? 'Second condition' : 'Condition'} className="field" value={t ?? ''} onChange={(e) => setRule({ ...rule, [`test${n}`]: e.target.value || undefined })}><option value="">No condition</option>{TESTS.filter((x) => !x.for).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      {needs > 0 && <div className="flex gap-1.5"><input aria-label="Value" className="field" placeholder="Value" value={rule[`a${n}` as 'a'] ?? ''} onChange={(e) => setRule({ ...rule, [`a${n}`]: e.target.value })} />{needs === 2 && <input aria-label="Second value" className="field" placeholder="and" value={rule[`b${n}` as 'b'] ?? ''} onChange={(e) => setRule({ ...rule, [`b${n}`]: e.target.value })} />}</div>}</div>
  }
  return (
    <form className="p-2" onSubmit={(e) => { e.preventDefault(); save() }}>
      <MenuItem icon={ArrowDownAZ} onSelect={() => order(false)}>Sort smallest first</MenuItem>
      <MenuItem icon={ArrowUpAZ} onSelect={() => order(true)}>Sort largest first</MenuItem>
      <MenuDivider />
      <div className="px-1 pb-1">
        <label className="relative block"><span className="sr-only">Find a value</span><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-soft" /><input autoFocus className="field pl-8" placeholder="Find a value" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="my-1.5 flex items-center justify-between text-xs"><button type="button" className="text-brand-deep hover:underline" onClick={() => setOn((now) => { const n = new Set(now); for (const [t] of hits) if (full) n.delete(t); else n.add(t); return n })}>{full ? 'Untick all' : 'Tick all'}</button>{q && <button type="button" className="text-brand-deep hover:underline" onClick={() => setOn(new Set(hits.map(([t]) => t)))}>Only these</button>}</div>
        <div className="thin-scroll max-h-44 overflow-y-auto rounded-lg border border-line p-1">
          {hits.slice(0, 500).map(([t, n]) => <label key={t} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-ground"><input type="checkbox" className="accent-brand" checked={on.has(t)} onChange={() => setOn((now) => { const x = new Set(now); if (x.has(t)) x.delete(t); else x.add(t); return x })} /><span className={cx('min-w-0 flex-1 truncate', !t && 'text-soft')}>{t || 'Empty cells'}</span><span className="text-xs text-soft">{n}</span></label>)}
          {hits.length > 500 && <p className="px-1.5 py-1 text-xs text-soft">{hits.length - 500} more. Type to find them.</p>}
          {!hits.length && <p className="px-1.5 py-2 text-xs text-soft">Nothing has that text</p>}
        </div>
        <button type="button" aria-expanded={more} className="mt-2 text-xs text-brand-deep hover:underline" onClick={() => setMore(!more)}>{more ? 'Without conditions' : 'Add conditions'}</button>
        {more && <div className="mt-2 space-y-2">{test('')}{rule.test && <><div role="radiogroup" aria-label="How the conditions go together" className="flex gap-3 text-[13px]">{(['and', 'or'] as const).map((j) => <label key={j} className="flex items-center gap-1.5"><input type="radio" className="accent-brand" checked={(rule.join ?? 'and') === j} onChange={() => setRule({ ...rule, join: j })} />{j === 'and' ? 'Both' : 'Either'}</label>)}</div>{test('2')}</>}</div>}
        <div className="mt-3 flex gap-2"><Button type="submit" size="sm" variant="primary">Apply</Button><Button size="sm" disabled={!f.rules[v.colId(c)]} onClick={() => { s.run(() => setFilterRule(v, c, null)); close() }}><FunnelX size={14} />Clear</Button></div>
      </div>
    </form>
  )
}

function CellMenu({ s, at, close, onComment, onPicture, onSend }: { s: Session; at: { x: number; y: number; on: 'cell' | 'row' | 'col' }; close: () => void; onComment?: () => void; onPicture?: () => void; onSend?: () => void }) {
  const v = s.view, { ranges, chart } = s.get(), b = s.range, ro = s.readOnly, act = (fn: () => unknown) => () => { s.set({ over: null }); if (commit(s)) s.run(fn); s.focus() }
  if (chart) return (
    <Floating x={at.x} y={at.y} width={210} onClose={close} label="Chart" role="menu"><div className="p-1.5">
      {!ro && <MenuItem icon={ChartColumn} onSelect={() => s.set({ over: null, panel: 'chart' })}>Edit chart</MenuItem>}
      <MenuItem icon={ImageDown} onSelect={() => { s.set({ over: null }); onPicture?.() }}>Download as picture</MenuItem>
      {onSend && <MenuItem icon={Send} onSelect={() => { s.set({ over: null }); onSend() }}>Use in a project</MenuItem>}
      {!ro && <><MenuDivider /><MenuItem icon={Trash2} danger onSelect={act(() => dropChart(v, chart))}>Delete chart</MenuItem></>}
    </div></Floating>
  )
  const rows = linesOf([b], 'row'), cols = linesOf([b], 'col'), nr = rows.length, nc = cols.length, allRows = wholeRows(s), allCols = wholeCols(s), many = (n: number, w: string) => (n === 1 ? w : `${n} ${w}s`)
  const gone = (axis: 'row' | 'col', list: number[]) => list.filter((i) => (axis === 'row' ? v.calc.rows.info[`h${v.rowId(i)}`] : v.calc.cols.info[`h${v.colId(i)}`]))
  const hiddenRows = allRows || at.on === 'row' ? gone('row', rows) : [], hiddenCols = allCols || at.on === 'col' ? gone('col', cols) : []
  return (
    <Floating x={at.x} y={at.y} width={244} onClose={close} label="Cells" role="menu">
      <div className="p-1.5">
        {!ro && <MenuItem icon={Scissors} hint="Ctrl X" onSelect={() => { s.set({ over: null }); void copyOut(s, true); s.focus() }}>Cut</MenuItem>}
        <MenuItem icon={Copy} hint="Ctrl C" onSelect={() => { s.set({ over: null }); void copyOut(s, false); s.focus() }}>Copy</MenuItem>
        {!ro && <>
          <MenuItem icon={ClipboardPaste} hint="Ctrl V" onSelect={() => { s.set({ over: null }); void putIn(s).then(() => s.focus()) }}>Paste</MenuItem>
          <div className="flex flex-wrap gap-1 px-2.5 pb-1.5 pt-0.5" role="group" aria-label="Paste only">{([['values', 'Values'], ['formulas', 'Formulas'], ['formats', 'Format'], ['turned', 'Turned']] as const).map(([m, t]) => <button key={m} type="button" className="rounded-md border border-line px-2 py-1 text-[11px] hover:border-brand hover:bg-brand-tint" onClick={() => { s.set({ over: null }); void putIn(s, m).then(() => s.focus()) }}>{t}</button>)}</div>
          <MenuDivider />
          {!allCols && <><MenuItem icon={Plus} onSelect={() => { s.set({ over: null }); addSheetLines(s, 'row', 'before') }}>Insert {many(nr, 'row')} above</MenuItem><MenuItem icon={Plus} onSelect={() => { s.set({ over: null }); addSheetLines(s, 'row', 'after') }}>Insert {many(nr, 'row')} below</MenuItem></>}
          {!allRows && <><MenuItem icon={Plus} onSelect={() => { s.set({ over: null }); addSheetLines(s, 'col', 'before') }}>Insert {many(nc, 'column')} left</MenuItem><MenuItem icon={Plus} onSelect={() => { s.set({ over: null }); addSheetLines(s, 'col', 'after') }}>Insert {many(nc, 'column')} right</MenuItem></>}
          {!allCols && <MenuItem icon={Trash2} onSelect={() => { s.set({ over: null }); dropSheetLines(s, 'row') }}>Delete {many(linesOf(ranges, 'row').length, 'row')}</MenuItem>}
          {!allRows && <MenuItem icon={Trash2} onSelect={() => { s.set({ over: null }); dropSheetLines(s, 'col') }}>Delete {many(linesOf(ranges, 'col').length, 'column')}</MenuItem>}
          {(at.on === 'row' || allRows) && !allCols && <><MenuDivider /><MenuItem icon={EyeOff} onSelect={act(() => hideLines(v, 'row', linesOf(ranges, 'row')))}>Hide {many(nr, 'row')}</MenuItem>{hiddenRows.length > 0 && <MenuItem icon={Eye} onSelect={act(() => hideLines(v, 'row', hiddenRows, false))}>Show hidden rows</MenuItem>}<MenuItem onSelect={act(() => sizeLines(v, 'row', linesOf(ranges, 'row'), null))}>Fit height to text</MenuItem><SizeRow label="Row height" value={Math.round(v.rows.size(b.r1))} onSet={(n) => act(() => sizeLines(v, 'row', linesOf(ranges, 'row'), n))()} /></>}
          {(at.on === 'col' || allCols) && !allRows && <><MenuDivider /><MenuItem icon={EyeOff} onSelect={act(() => hideLines(v, 'col', linesOf(ranges, 'col')))}>Hide {many(nc, 'column')}</MenuItem>{hiddenCols.length > 0 && <MenuItem icon={Eye} onSelect={act(() => hideLines(v, 'col', hiddenCols, false))}>Show hidden columns</MenuItem>}<MenuItem onSelect={act(() => fitColumns(v, linesOf(ranges, 'col')))}>Fit width to text</MenuItem><SizeRow label="Column width" value={Math.round(v.cols.size(b.c1))} onSet={(n) => act(() => sizeLines(v, 'col', linesOf(ranges, 'col'), n))()} /></>}
          <MenuDivider />
          <MenuItem icon={ChartColumn} onSelect={() => { s.set({ over: null }); addChart(s) }}>Add chart</MenuItem>
          <MenuItem icon={ListChecks} onSelect={() => s.set({ over: null, panel: 'checks' })}>Data rules and dropdowns</MenuItem>
          <MenuItem icon={Lock} onSelect={() => s.set({ over: null, panel: 'locks' })}>Protect these cells</MenuItem>
        </>}
        {onComment && <MenuItem icon={MessageSquare} onSelect={() => { s.set({ over: null }); onComment() }}>Comment</MenuItem>}
        {onPicture && <MenuItem icon={ImageDown} onSelect={() => { s.set({ over: null }); onPicture() }}>Save selection as picture</MenuItem>}
        {onSend && <MenuItem icon={Send} onSelect={() => { s.set({ over: null }); onSend() }}>Use in a project</MenuItem>}
      </div>
    </Floating>
  )
}
function SizeRow({ label, value, onSet }: { label: string; value: number; onSet: (n: number) => void }) {
  const [t, setT] = useState(String(value))
  return <form className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[13px]" onSubmit={(e) => { e.preventDefault(); const n = Number(t); if (n >= 4 && n <= 1200) onSet(Math.round(n)) }}><label htmlFor="line-size">{label}</label><span className="flex gap-1"><input id="line-size" inputMode="numeric" className="h-7 w-14 rounded-md border border-field px-2 text-xs" value={t} onChange={(e) => setT(e.target.value)} /><button type="submit" className="rounded-md border border-line px-2 text-xs hover:bg-ground">Set</button></span></form>
}
