import { ChevronDown, Copy, Eye, EyeOff, List, Minus, MoveLeft, MoveRight, Palette, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconButton, Menu, MenuDivider, MenuItem } from '@/components/ui'
import { askConfirm } from '@/stores/ui'
import { clamp, cx } from '@/utils'
import { copySheet, deleteSheet, moveSheet, newSheet, renameSheet, setSheet, tally } from './commands'
import { show } from './engine/format'
import type { Peer } from './Grid'
import { useSession, useSheet } from './session'
import { commit } from './typing'

const TINTS: [string, string][] = [['Purple', '#7100d6'], ['Pink', '#e0399b'], ['Red', '#cf0a2a'], ['Orange', '#ec6c0c'], ['Yellow', '#dd9a00'], ['Green', '#0b7d2a'], ['Teal', '#00a58c'], ['Blue', '#3f8ff0'], ['Grey', '#8a7d9c']]

/** The sheets of the file, and what is in the selection. */
export function Tabs({ peers = [] }: { peers?: Peer[] }) {
  const s = useSession(), sheet = useSheet((x) => x.sheet), m = s.model, bar = useRef<HTMLDivElement>(null)
  useSheet((x) => x.tick)
  const [name, setName] = useState<{ id: string; text: string } | null>(null), [over, setOver] = useState<{ id: string; after: boolean } | null>(null), held = useRef<string | null>(null)
  useEffect(() => { bar.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [sheet])
  const hidden = m.order.filter((id) => m.views.get(id)?.hidden), shown = m.shown
  const open = (id: string) => { const e = s.get().editing; if (e && e.text[0] !== '=' && !commit(s)) return; s.open(id); s.focus() }
  const add = () => { if (!commit(s)) return; const id = s.run(() => newSheet(m, sheet)); if (id) { s.open(id); s.focus() } }
  const done = () => { if (name) { const { id, text } = name; setName(null); if (text.trim() && text.trim() !== m.views.get(id)?.name) s.run(() => renameSheet(m, id, text)) } }
  const drop = (id: string) => async () => { const v = m.views.get(id)!, filled = v.calc.columns.size > 0 || v.charts.size > 0; if (filled && !(await askConfirm({ title: `Delete ${v.name}?`, body: 'Everything on this sheet goes with it. Formulas on other sheets that use it will show #REF!. You can take this back with Undo.', confirmLabel: 'Delete sheet', danger: true }))) return; s.run(() => deleteSheet(m, id)) }
  const place = (id: string, by: number) => { const at = m.order.indexOf(id), next = shown[shown.findIndex((x) => x.id === id) + by]; if (next && at >= 0) s.run(() => moveSheet(m, id, m.order.indexOf(next.id))) }
  return (
    <div className="flex h-9 min-w-0 flex-1 items-center gap-1">
      {!s.readOnly && <IconButton icon={Plus} label="Add sheet" tip="none" size={16} className="size-7" onClick={add} />}
      <Menu width={220} trigger={({ open: o, toggle }) => <IconButton icon={List} label="All sheets" tip="none" size={15} className="size-7" aria-expanded={o} onClick={toggle} />}>
        {shown.map((v) => <MenuItem key={v.id} onSelect={() => open(v.id)}>{v.name}</MenuItem>)}
        {hidden.length > 0 && !s.readOnly && <><MenuDivider /><p className="px-2.5 py-1 text-xs text-soft">Hidden</p>{hidden.map((id) => <MenuItem key={id} icon={Eye} onSelect={() => { s.run(() => setSheet(m, id, { hidden: false })); s.open(id) }}>{m.views.get(id)!.name}</MenuItem>)}</>}
      </Menu>
      <div ref={bar} role="group" aria-label="Sheets" className="thin-scroll flex h-full min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]" onWheel={(e) => { if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY }}>
        {shown.map((v, i) => {
          const on = v.id === sheet, here = peers.filter((p) => p.sheet === v.id)
          return (
            <div key={v.id} className={cx('relative flex shrink-0 items-center border-r border-line', on ? 'bg-brand-tint font-medium text-brand-deep' : 'hover:bg-ground', over?.id === v.id && (over.after ? 'shadow-[inset_-2px_0_0_var(--color-brand)]' : 'shadow-[inset_2px_0_0_var(--color-brand)]'))}
              draggable={!s.readOnly && !name} onDragStart={(e) => { held.current = v.id; e.dataTransfer.setData('text/plain', v.name); e.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => { held.current = null; setOver(null) }}
              onDragOver={(e) => { if (!held.current) return; e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(); setOver({ id: v.id, after: e.clientX > b.left + b.width / 2 }) }}
              onDrop={(e) => { e.preventDefault(); const id = held.current, to = over; setOver(null); held.current = null; if (!id || !to || id === v.id) return; const from = m.order.indexOf(id), at = m.order.indexOf(v.id) + (to.after ? 1 : 0); s.run(() => moveSheet(m, id, at > from ? at - 1 : at)) }}>
              {name?.id === v.id
                ? <input autoFocus aria-label="Sheet name" className="mx-1.5 h-6 w-32 rounded border border-brand px-1.5 text-xs outline-none" value={name.text} maxLength={60} onFocus={(e) => e.target.select()} onChange={(e) => setName({ id: v.id, text: e.target.value })} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setName(null) }} />
                : <button type="button" aria-current={on ? "true" : undefined} className="h-full max-w-48 truncate px-3 text-xs" onMouseDown={(e) => { if (s.get().editing) e.preventDefault() }} onClick={() => open(v.id)} onDoubleClick={() => { if (!s.readOnly) setName({ id: v.id, text: v.name }) }}>{v.name}</button>}
              {here.length > 0 && <span className="mr-1.5 flex -space-x-1">{here.slice(0, 3).map((p) => <span key={p.id} title={p.name} className="size-2 rounded-full ring-1 ring-white" style={{ background: p.color }} />)}</span>}
              {on && !s.readOnly && !name && (
                <Menu width={200} trigger={({ open: o, toggle }) => <button type="button" aria-label={`Options for ${v.name}`} aria-expanded={o} onClick={toggle} className="mr-1 grid size-6 place-items-center rounded hover:bg-white"><ChevronDown size={13} /></button>}>
                  <MenuItem icon={Pencil} onSelect={() => setName({ id: v.id, text: v.name })}>Rename</MenuItem>
                  <MenuItem icon={Copy} onSelect={() => { const id = s.run(() => copySheet(m, v.id)); if (id) s.open(id) }}>Duplicate</MenuItem>
                  <MenuItem icon={MoveLeft} disabled={i === 0} onSelect={() => place(v.id, -1)}>Move left</MenuItem>
                  <MenuItem icon={MoveRight} disabled={i === shown.length - 1} onSelect={() => place(v.id, 1)}>Move right</MenuItem>
                  <MenuItem icon={EyeOff} disabled={shown.length < 2} onSelect={() => s.run(() => setSheet(m, v.id, { hidden: true }))}>Hide</MenuItem>
                  <div className="flex items-center gap-1 px-2.5 py-2" role="group" aria-label="Tab colour"><Palette size={14} className="mr-1 text-soft" />{TINTS.map(([n, c]) => <button key={c} type="button" aria-label={n} title={n} aria-pressed={v.color === c} onClick={() => s.run(() => setSheet(m, v.id, { color: v.color === c ? null : c }))} className={cx('size-3.5 rounded-full', v.color === c && 'ring-2 ring-ink ring-offset-1')} style={{ background: c }} />)}</div>
                  <MenuDivider />
                  <MenuItem icon={Trash2} danger disabled={shown.length < 2} onSelect={() => void drop(v.id)()}>Delete</MenuItem>
                </Menu>
              )}
              {v.color && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: v.color }} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function StatusBar({ peers }: { peers?: Peer[] }) {
  const s = useSession(), ranges = useSheet((x) => x.ranges), tick = useSheet((x) => x.tick), waiting = useSheet((x) => x.waiting), zoom = useSheet((x) => x.zoom), sheet = useSheet((x) => x.sheet), active = useSheet((x) => x.active)
  // The totals of a big selection can wait until the hand stops.
  const [t, setT] = useState<ReturnType<typeof tally> | null>(null)
  useEffect(() => { const b = ranges[0]; if (ranges.length === 1 && b.r1 === b.r2 && b.c1 === b.c2) { setT(null); return } const timer = setTimeout(() => setT(tally(s.view, ranges)), 80); return () => clearTimeout(timer) }, [ranges, tick, sheet, s])
  const nf = useMemo(() => s.view.styleAt(active.r, active.c).nf, [s, active, tick, sheet]) // eslint-disable-line react-hooks/exhaustive-deps
  const said = (n: number, k = nf) => show(Number(n.toPrecision(12)), k && k !== '@' && !/[ymdhs]/i.test(k.replace(/"[^"]*"|\[[^\]]*\]|Red/g, '')) ? k : Number.isInteger(Number(n.toPrecision(12))) ? '#,##0' : '#,##0.###').text
  const set = (z: number) => s.set({ zoom: clamp(Math.round(z * 10) / 10, 0.4, 3) }), v = s.view, sifted = v.sifted.size, f = v.filter && v.place(v.filter.range)
  return (
    <footer className="flex h-9 shrink-0 items-center gap-3 border-t border-line bg-white px-2 text-xs text-soft">
      <Tabs peers={peers} />
      <span className="hidden shrink-0 items-center gap-3 md:flex" data-testid="tally" aria-live="polite">
        {waiting > 0 && <span>Working out {waiting.toLocaleString()} formulas…</span>}
        {sifted > 0 && f && <span>{(f.r2 - f.r1 - sifted).toLocaleString()} of {(f.r2 - f.r1).toLocaleString()} rows</span>}
        {t && t.count > 0 && <>{t.numbers > 0 && <><span>Sum <b className="font-medium text-ink">{said(t.sum)}</b></span><span>Average <b className="font-medium text-ink">{said(t.sum / t.numbers)}</b></span><span className="hidden xl:inline">Min <b className="font-medium text-ink">{said(t.min)}</b></span><span className="hidden xl:inline">Max <b className="font-medium text-ink">{said(t.max)}</b></span></>}<span>Count <b className="font-medium text-ink">{t.count.toLocaleString()}</b></span></>}
      </span>
      <span className="flex shrink-0 items-center"><IconButton icon={Minus} label="Zoom out" tip="none" size={14} className="size-7" onClick={() => set(zoom - 0.1)} /><button type="button" aria-label="Zoom to 100%" className="w-10 text-center tabular-nums text-ink" onClick={() => set(1)}>{Math.round(zoom * 100)}%</button><IconButton icon={Plus} label="Zoom in" tip="none" size={14} className="size-7" onClick={() => set(zoom + 0.1)} /></span>
    </footer>
  )
}
